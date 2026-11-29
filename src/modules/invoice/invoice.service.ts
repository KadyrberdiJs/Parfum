import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceStatus, Prisma } from '../../../generated/prisma/client';
import { ownedByShopWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { nextDocumentCode } from '../../common/document-number';
import { runSerializable } from '../../common/prisma/serializable-transaction';
import { changeProductStock } from '../order/order-stock';
import { postLedger, voidLedger } from '../ledger/ledger.helper';
import { PrismaService } from '../prisma/prisma.service';
import { postCostMoves, voidCostMoves } from '../stock-cost/stock-cost.helper';
import {
  CreateInvoiceDto,
  InvoiceExpenseDto,
  InvoiceItemDto,
  InvoiceQueryDto,
  UpdateInvoiceDto,
} from './dto/invoice.dto';
import { calculateInvoiceLines } from './invoice-lines';
import { presentInvoice } from './invoice-presenter';
import { invoiceInclude, LoadedInvoice } from './invoice.types';

function totalMillilitresByProduct(invoice: LoadedInvoice) {
  const totals = new Map<number, number>();
  for (const item of invoice.items) {
    totals.set(
      item.productId,
      (totals.get(item.productId) ?? 0) + item.quantityMl,
    );
  }
  return totals;
}

@Injectable()
export class InvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUser, query: InvoiceQueryDto) {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        ...ownedByShopWhere(user),
        ...(query.supplierId ? { supplierId: query.supplierId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      include: invoiceInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: query.skip,
      take: query.limit,
    });
    return invoices.map((invoice) => presentInvoice(invoice));
  }

  async findOne(id: number, user: AuthUser) {
    return presentInvoice(await this.findManaged(this.prisma, id, user));
  }

  create(dto: CreateInvoiceDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const supplier = await this.findActiveSupplier(
        transaction,
        dto.supplierId,
        user,
      );
      await this.ensureProductsInShop(transaction, dto.items, supplier.shopId);
      const calculated = calculateInvoiceLines(dto.items, dto.expenses ?? []);
      const invoice = await transaction.invoice.create({
        data: {
          shopId: supplier.shopId,
          supplierId: supplier.id,
          code: await nextDocumentCode(transaction, supplier.shopId, 'INVOICE'),
          note: dto.note,
          createdById: user.id,
          goodsTotal: calculated.goodsTotal,
          expensesTotal: calculated.expensesTotal,
          total: calculated.total,
          items: { create: calculated.lines },
          expenses: { create: calculated.expenses },
        },
        include: invoiceInclude,
      });
      return presentInvoice(invoice);
    });
  }

  update(id: number, dto: UpdateInvoiceDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const invoice = await this.findDraft(transaction, id, user);
      const supplierId = dto.supplierId ?? invoice.supplierId;
      const supplier = await this.findActiveSupplier(
        transaction,
        supplierId,
        user,
      );
      if (supplier.shopId !== invoice.shopId) {
        throw new BadRequestException(
          'The supplier must belong to the invoice shop',
        );
      }
      const items = dto.items ?? this.toItemInputs(invoice);
      const expenses = dto.expenses ?? this.toExpenseInputs(invoice);
      await this.ensureProductsInShop(transaction, items, invoice.shopId);
      const calculated = calculateInvoiceLines(items, expenses);

      await transaction.invoiceItem.deleteMany({ where: { invoiceId: id } });
      await transaction.invoiceExpense.deleteMany({ where: { invoiceId: id } });
      const updated = await transaction.invoice.update({
        where: { id },
        data: {
          supplierId,
          note: dto.note ?? invoice.note,
          goodsTotal: calculated.goodsTotal,
          expensesTotal: calculated.expensesTotal,
          total: calculated.total,
          items: { create: calculated.lines },
          expenses: { create: calculated.expenses },
        },
        include: invoiceInclude,
      });
      return presentInvoice(updated);
    });
  }

  post(id: number, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const invoice = await this.findDraft(transaction, id, user);
      await this.moveInvoiceStock(transaction, invoice, user, 'PURCHASE');
      await postCostMoves(
        transaction,
        { source: 'INVOICE', sourceId: invoice.id },
        invoice.items.map((item) => ({
          productId: item.productId,
          sourceItemId: item.id,
          quantityMl: item.quantityMl,
          value: item.amount.plus(item.expenseShare),
        })),
      );
      await postLedger(
        transaction,
        {
          shopId: invoice.shopId,
          source: 'INVOICE',
          sourceId: invoice.id,
          createdById: user.id,
        },
        [
          {
            account: 'SUPPLIER',
            ownerId: invoice.supplierId,
            amount: invoice.total.neg(),
          },
        ],
      );
      const posted = await transaction.invoice.update({
        where: { id },
        data: { status: InvoiceStatus.POSTED, postedAt: new Date() },
        include: invoiceInclude,
      });
      return presentInvoice(posted);
    });
  }

  cancel(id: number, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const invoice = await this.findManaged(transaction, id, user);
      if (invoice.status !== InvoiceStatus.POSTED) {
        throw new BadRequestException('Only posted invoices can be cancelled');
      }
      await this.ensureNothingDependsOn(transaction, invoice.id);
      await this.moveInvoiceStock(transaction, invoice, user, 'CORRECTION');
      await voidCostMoves(transaction, {
        source: 'INVOICE',
        sourceId: invoice.id,
      });
      await voidLedger(transaction, 'INVOICE', invoice.id, user.id);
      const cancelled = await transaction.invoice.update({
        where: { id },
        data: { status: InvoiceStatus.CANCELLED, cancelledAt: new Date() },
        include: invoiceInclude,
      });
      return presentInvoice(cancelled);
    });
  }

  remove(id: number, user: AuthUser) {
    return this.transaction(async (transaction) => {
      await this.findDraft(transaction, id, user);
      await transaction.invoice.delete({ where: { id } });
      return { id, deleted: true };
    });
  }

  private transaction<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  ) {
    return runSerializable(
      this.prisma,
      operation,
      'Invoice changed concurrently; reload and try again',
    );
  }

  private async ensureNothingDependsOn(
    transaction: Prisma.TransactionClient,
    invoiceId: number,
  ) {
    const livePayments = await transaction.payment.count({
      where: { invoiceId, voidedAt: null },
    });
    if (livePayments > 0) {
      throw new BadRequestException('Void the payments of this invoice first');
    }
    const liveReturns = await transaction.productReturn.count({
      where: { invoiceId, status: 'POSTED' },
    });
    if (liveReturns > 0) {
      throw new BadRequestException('Cancel the returns of this invoice first');
    }
  }

  // Cancelling takes the millilitres back off the shelf, which fails if they were already sold.
  private async moveInvoiceStock(
    transaction: Prisma.TransactionClient,
    invoice: LoadedInvoice,
    user: AuthUser,
    type: 'PURCHASE' | 'CORRECTION',
  ) {
    const direction = type === 'PURCHASE' ? 1 : -1;
    const note =
      type === 'PURCHASE'
        ? `Invoice ${invoice.code}`
        : `Invoice ${invoice.code} cancelled`;
    for (const [productId, quantityMl] of totalMillilitresByProduct(invoice)) {
      await changeProductStock(transaction, {
        productId,
        deltaMl: direction * quantityMl,
        type,
        actorId: user.id,
        note,
      });
    }
  }

  private async findManaged(
    transaction: Prisma.TransactionClient,
    id: number,
    user: AuthUser,
  ) {
    const invoice = await transaction.invoice.findFirst({
      where: { id, ...ownedByShopWhere(user) },
      include: invoiceInclude,
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    return invoice;
  }

  private async findDraft(
    transaction: Prisma.TransactionClient,
    id: number,
    user: AuthUser,
  ) {
    const invoice = await this.findManaged(transaction, id, user);
    if (invoice.status !== InvoiceStatus.DRAFT) {
      throw new BadRequestException('Only draft invoices can be changed');
    }
    return invoice;
  }

  private async findActiveSupplier(
    transaction: Prisma.TransactionClient,
    supplierId: number,
    user: AuthUser,
  ) {
    const supplier = await transaction.supplier.findFirst({
      where: { id: supplierId, isActive: true, ...ownedByShopWhere(user) },
      select: { id: true, shopId: true },
    });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  private async ensureProductsInShop(
    transaction: Prisma.TransactionClient,
    items: InvoiceItemDto[],
    shopId: number,
  ) {
    const productIds = [...new Set(items.map((item) => item.productId))];
    const found = await transaction.product.count({
      where: { id: { in: productIds }, shopId },
    });
    if (found !== productIds.length) {
      throw new BadRequestException(
        'Every product must belong to the invoice shop',
      );
    }
  }

  private toItemInputs(invoice: LoadedInvoice): InvoiceItemDto[] {
    return invoice.items.map((item) => ({
      productId: item.productId,
      quantityMl: item.quantityMl,
      pricePerMl: item.pricePerMl.toNumber(),
    }));
  }

  private toExpenseInputs(invoice: LoadedInvoice): InvoiceExpenseDto[] {
    return invoice.expenses.map((expense) => ({
      name: expense.name,
      amount: expense.amount.toNumber(),
    }));
  }
}
