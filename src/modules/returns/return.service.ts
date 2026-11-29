import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovementType } from '../../../generated/prisma/client';
import { ownedByShopWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { nextDocumentCode } from '../../common/document-number';
import { roundMoney, sumMoney, toMoneyString } from '../../common/money';
import { runSerializable } from '../../common/prisma/serializable-transaction';
import { postLedger, voidLedger } from '../ledger/ledger.helper';
import { changeProductStock } from '../order/order-stock';
import {
  findOneInvoiceDues,
  findOneOrderDues,
  refundableOnReturn,
} from '../payment/dues';
import { recordPayment } from '../payment/payment-recording';
import { PrismaService } from '../prisma/prisma.service';
import {
  CostLine,
  postCostMoves,
  voidCostMoves,
} from '../stock-cost/stock-cost.helper';
import {
  CreateReturnDto,
  RefundDto,
  ReturnLineDto,
  ReturnQueryDto,
} from './dto/return.dto';
import { returnLineAmount, ReturnedSoFar } from './return-pricing';
import {
  findReturnedByLine,
  loadInvoiceSource,
  loadOrderSource,
  ReturnSource,
} from './return-source';
import { LoadedReturn, presentReturn, returnInclude } from './return.types';

type StockStep = 'post' | 'cancel';

const NOTHING_RETURNED: ReturnedSoFar = {
  quantity: 0,
  amount: new Prisma.Decimal(0),
};

function stockMovementFor(
  productReturn: LoadedReturn,
  step: StockStep,
): { type: StockMovementType; direction: 1 | -1 } {
  if (step === 'cancel') {
    return {
      type: 'CORRECTION',
      direction: productReturn.kind === 'CUSTOMER' ? -1 : 1,
    };
  }
  if (productReturn.kind === 'CUSTOMER')
    return { type: 'RETURN', direction: 1 };
  return { type: 'SUPPLIER_RETURN', direction: -1 };
}

function restockedMillilitresByProduct(productReturn: LoadedReturn) {
  const totals = new Map<number, number>();
  for (const item of productReturn.items) {
    if (!item.restock) continue;
    totals.set(
      item.productId,
      (totals.get(item.productId) ?? 0) + item.quantityMl,
    );
  }
  return totals;
}

@Injectable()
export class ReturnService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUser, query: ReturnQueryDto) {
    const returns = await this.prisma.productReturn.findMany({
      where: {
        ...ownedByShopWhere(user),
        ...(query.orderId ? { orderId: query.orderId } : {}),
        ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
        ...(query.kind ? { kind: query.kind } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      include: returnInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: query.skip,
      take: query.limit,
    });
    return returns.map((productReturn) => presentReturn(productReturn));
  }

  async findOne(id: number, user: AuthUser) {
    return presentReturn(await this.findManaged(this.prisma, id, user));
  }

  async returnableForOrder(orderId: number, user: AuthUser) {
    return this.describeReturnable(
      await loadOrderSource(this.prisma, orderId, user),
    );
  }

  async returnableForInvoice(invoiceId: number, user: AuthUser) {
    return this.describeReturnable(
      await loadInvoiceSource(this.prisma, invoiceId, user),
    );
  }

  create(dto: CreateReturnDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const source = await this.loadSource(transaction, dto, user);
      const returned = await findReturnedByLine(transaction, source);
      const items = this.priceLines(source, dto.lines, returned);
      const total = sumMoney(items.map((item) => item.amount));
      if (!total.greaterThan(0)) {
        throw new BadRequestException('A return must be worth more than zero');
      }

      const created = await transaction.productReturn.create({
        data: {
          shopId: source.shopId,
          code: await nextDocumentCode(transaction, source.shopId, 'RETURN'),
          kind: source.kind,
          orderId: source.orderId,
          invoiceId: source.invoiceId,
          reason: dto.reason,
          total,
          note: dto.note,
          createdById: user.id,
          items: { create: items },
        },
        include: returnInclude,
      });
      await this.moveReturnStock(transaction, created, 'post', user);
      await postCostMoves(
        transaction,
        { source: 'RETURN', sourceId: created.id },
        await this.returnCostLines(transaction, created),
      );
      if (source.supplierId) {
        await postLedger(
          transaction,
          {
            shopId: source.shopId,
            source: 'RETURN',
            sourceId: created.id,
            createdById: user.id,
          },
          [{ account: 'SUPPLIER', ownerId: source.supplierId, amount: total }],
        );
      }
      if (dto.refund) {
        await this.refund(transaction, created, source, dto.refund, user);
      }
      return presentReturn(
        await this.findManaged(transaction, created.id, user),
      );
    });
  }

  cancel(id: number, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const productReturn = await this.findManaged(transaction, id, user);
      if (productReturn.status !== 'POSTED') {
        throw new BadRequestException('Return is already cancelled');
      }
      if (productReturn.payments.length > 0) {
        throw new BadRequestException('Void the refunds of this return first');
      }
      await this.moveReturnStock(transaction, productReturn, 'cancel', user);
      await voidCostMoves(transaction, { source: 'RETURN', sourceId: id });
      await voidLedger(transaction, 'RETURN', id, user.id);
      const cancelled = await transaction.productReturn.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
        include: returnInclude,
      });
      return presentReturn(cancelled);
    });
  }

  private transaction<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  ) {
    return runSerializable(
      this.prisma,
      operation,
      'Return changed concurrently; reload and try again',
    );
  }

  private async findManaged(
    transaction: Prisma.TransactionClient,
    id: number,
    user: AuthUser,
  ) {
    const productReturn = await transaction.productReturn.findFirst({
      where: { id, ...ownedByShopWhere(user) },
      include: returnInclude,
    });
    if (!productReturn) throw new NotFoundException('Return not found');
    return productReturn;
  }

  private loadSource(
    transaction: Prisma.TransactionClient,
    dto: CreateReturnDto,
    user: AuthUser,
  ) {
    if (Boolean(dto.orderId) === Boolean(dto.invoiceId)) {
      throw new BadRequestException(
        'Choose exactly one of orderId or invoiceId',
      );
    }
    if (dto.orderId) return loadOrderSource(transaction, dto.orderId, user);
    return loadInvoiceSource(transaction, dto.invoiceId!, user);
  }

  private async describeReturnable(source: ReturnSource) {
    const returned = await findReturnedByLine(this.prisma, source);
    return source.lines.map((line) => {
      const soFar = returned.get(line.id) ?? NOTHING_RETURNED;
      return {
        lineId: line.id,
        productId: line.productId,
        productName: line.productName,
        quantity: line.quantity,
        returnedQuantity: soFar.quantity,
        returnableQuantity: line.quantity - soFar.quantity,
        lineAmount: toMoneyString(line.amount),
        returnedAmount: toMoneyString(soFar.amount),
      };
    });
  }

  private lineIdOf(source: ReturnSource, line: ReturnLineDto) {
    const lineId =
      source.kind === 'CUSTOMER' ? line.orderItemId : line.invoiceItemId;
    const otherId =
      source.kind === 'CUSTOMER' ? line.invoiceItemId : line.orderItemId;
    if (!lineId || otherId !== undefined) {
      throw new BadRequestException(
        'Every return line must belong to the returned document',
      );
    }
    return lineId;
  }

  private priceLines(
    source: ReturnSource,
    lines: ReturnLineDto[],
    returned: Map<number, ReturnedSoFar>,
  ) {
    const seen = new Set<number>();
    return lines.map((line) => {
      const lineId = this.lineIdOf(source, line);
      const sourceLine = source.lines.find(
        (candidate) => candidate.id === lineId,
      );
      if (!sourceLine) {
        throw new BadRequestException(
          'Every return line must belong to the returned document',
        );
      }
      if (seen.has(lineId)) {
        throw new BadRequestException(
          'A line can appear only once in a return',
        );
      }
      seen.add(lineId);
      const soFar = returned.get(lineId) ?? NOTHING_RETURNED;
      if (soFar.quantity + line.quantity > sourceLine.quantity) {
        throw new BadRequestException(
          'Cannot return more than what is left on the line',
        );
      }
      return {
        productId: sourceLine.productId,
        ...(source.kind === 'CUSTOMER'
          ? { orderItemId: lineId }
          : { invoiceItemId: lineId }),
        quantity: line.quantity,
        quantityMl: line.quantity * sourceLine.mlPerUnit,
        amount: returnLineAmount(
          sourceLine.amount,
          sourceLine.quantity,
          soFar,
          line.quantity,
        ),
        restock: source.kind === 'SUPPLIER' || line.restock !== false,
      };
    });
  }

  private async moveReturnStock(
    transaction: Prisma.TransactionClient,
    productReturn: LoadedReturn,
    step: StockStep,
    user: AuthUser,
  ) {
    const { type, direction } = stockMovementFor(productReturn, step);
    const note =
      step === 'post'
        ? `Return ${productReturn.code}`
        : `Return ${productReturn.code} cancelled`;
    const totals = restockedMillilitresByProduct(productReturn);
    for (const [productId, quantityMl] of totals) {
      await changeProductStock(transaction, {
        productId,
        deltaMl: direction * quantityMl,
        type,
        actorId: user.id,
        note,
      });
    }
  }

  // A customer return comes back at what the sale cost us; a supplier return leaves at the average.
  private async returnCostLines(
    transaction: Prisma.TransactionClient,
    productReturn: LoadedReturn,
  ): Promise<CostLine[]> {
    const lines: CostLine[] = [];
    for (const item of productReturn.items) {
      if (!item.restock) continue;
      if (productReturn.kind === 'SUPPLIER') {
        lines.push({
          productId: item.productId,
          sourceItemId: item.id,
          quantityMl: -item.quantityMl,
        });
        continue;
      }
      lines.push({
        productId: item.productId,
        sourceItemId: item.id,
        quantityMl: item.quantityMl,
        value: await this.soldCostOf(
          transaction,
          item.orderItemId!,
          item.quantityMl,
        ),
      });
    }
    return lines;
  }

  private async soldCostOf(
    transaction: Prisma.TransactionClient,
    orderItemId: number,
    quantityMl: number,
  ) {
    const saleMove = await transaction.stockCostMove.findFirst({
      where: { source: 'ORDER', sourceItemId: orderItemId, isVoid: false },
      orderBy: { id: 'desc' },
    });
    // Orders sold before cost tracking have no sale cost; their goods come back at the average.
    if (!saleMove || saleMove.quantityMl === 0) return undefined;
    return roundMoney(
      saleMove.value.abs().div(Math.abs(saleMove.quantityMl)).mul(quantityMl),
    );
  }

  private async refund(
    transaction: Prisma.TransactionClient,
    productReturn: LoadedReturn,
    source: ReturnSource,
    refund: RefundDto,
    user: AuthUser,
  ) {
    const sourceDues = source.orderId
      ? await findOneOrderDues(transaction, {
          id: source.orderId,
          total: source.total,
        })
      : await findOneInvoiceDues(transaction, {
          id: source.invoiceId!,
          total: source.total,
        });
    const room = refundableOnReturn(
      productReturn.total,
      new Prisma.Decimal(0),
      sourceDues.owed,
    );
    const amount = new Prisma.Decimal(refund.amount);
    if (amount.greaterThan(room)) {
      throw new BadRequestException('Refund is more than can be given back');
    }
    await recordPayment(transaction, {
      shopId: source.shopId,
      direction: source.kind === 'CUSTOMER' ? 'OUT' : 'IN',
      cashRegisterId: refund.cashRegisterId,
      amount,
      link: { returnId: productReturn.id },
      supplierId: source.supplierId,
      createdById: user.id,
    });
  }
}
