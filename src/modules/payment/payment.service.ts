import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrderStatus,
  PaymentDirection,
  Prisma,
} from '../../../generated/prisma/client';
import { ownedByShopWhere, ownedOrderWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { maxMoney, sumMoney, toMoneyString } from '../../common/money';
import { runSerializable } from '../../common/prisma/serializable-transaction';
import { VoidDto } from '../../common/void.dto';
import { ensureRegisterCovers, voidLedger } from '../ledger/ledger.helper';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePaymentDto,
  DuesQueryDto,
  PaymentQueryDto,
  PaymentTargetDto,
  SettleSupplierDto,
} from './dto/payment.dto';
import {
  findInvoiceDues,
  findOneInvoiceDues,
  findOneOrderDues,
  presentDues,
  refundableOnReturn,
} from './dues';
import { presentPayment } from './payment-presenter';
import { PaymentLink, recordPayment } from './payment-recording';
import { allocateOldestFirst } from './supplier-settlement';

type PaymentTarget = {
  shopId: number;
  direction: PaymentDirection;
  link: PaymentLink;
  supplierId: number | null;
  room: Prisma.Decimal;
};

const PAYABLE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.COMPLETED,
];

const ZERO = new Prisma.Decimal(0);

@Injectable()
export class PaymentService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUser, query: PaymentQueryDto) {
    const payments = await this.prisma.payment.findMany({
      where: {
        ...ownedByShopWhere(user),
        ...(query.orderId ? { orderId: query.orderId } : {}),
        ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
        ...(query.returnId ? { returnId: query.returnId } : {}),
        ...(query.cashRegisterId
          ? { cashRegisterId: query.cashRegisterId }
          : {}),
        ...(query.includeVoided ? {} : { voidedAt: null }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: query.skip,
      take: query.limit,
    });
    return payments.map((payment) => presentPayment(payment));
  }

  // What a document still owes, and for a return how much can still be given back.
  async dues(query: DuesQueryDto, user: AuthUser) {
    const target = await this.resolveTarget(this.prisma, query, user);
    const sourceDues =
      'returnId' in target.link
        ? null
        : 'orderId' in target.link
          ? await findOneOrderDues(this.prisma, {
              id: target.link.orderId,
              total: await this.orderTotal(target.link.orderId),
            })
          : await findOneInvoiceDues(this.prisma, {
              id: target.link.invoiceId,
              total: await this.invoiceTotal(target.link.invoiceId),
            });
    return {
      ...(sourceDues ? presentDues(sourceDues) : {}),
      direction: target.direction,
      payable: toMoneyString(target.room),
    };
  }

  async findOne(id: number, user: AuthUser) {
    return presentPayment(await this.findManaged(this.prisma, id, user));
  }

  create(dto: CreatePaymentDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const target = await this.resolveTarget(transaction, dto, user);
      const amount = new Prisma.Decimal(dto.amount);
      if (amount.greaterThan(target.room)) {
        throw new BadRequestException('Payment is more than what is owed');
      }
      const payment = await recordPayment(transaction, {
        ...target,
        cashRegisterId: dto.cashRegisterId,
        amount,
        note: dto.note,
        createdById: user.id,
      });
      return presentPayment(payment);
    });
  }

  settleSupplier(dto: SettleSupplierDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const supplier = await transaction.supplier.findFirst({
        where: { id: dto.supplierId, ...ownedByShopWhere(user) },
        select: { id: true, shopId: true },
      });
      if (!supplier) throw new NotFoundException('Supplier not found');
      const invoices = await transaction.invoice.findMany({
        where: {
          supplierId: supplier.id,
          status: 'POSTED',
          ...(dto.invoiceIds ? { id: { in: dto.invoiceIds } } : {}),
        },
        select: { id: true, total: true },
        orderBy: [{ postedAt: 'asc' }, { id: 'asc' }],
      });
      if (dto.invoiceIds && invoices.length !== new Set(dto.invoiceIds).size) {
        throw new BadRequestException(
          'Choose posted invoices of this supplier',
        );
      }
      const dues = await findInvoiceDues(transaction, invoices);
      const openInvoices = invoices
        .map((invoice) => ({
          invoiceId: invoice.id,
          owed: dues.get(invoice.id)!.owed,
        }))
        .filter((invoice) => invoice.owed.greaterThan(0));
      const slices = allocateOldestFirst(
        new Prisma.Decimal(dto.amount),
        openInvoices,
      );
      const payments: ReturnType<typeof presentPayment>[] = [];
      for (const slice of slices) {
        const payment = await recordPayment(transaction, {
          shopId: supplier.shopId,
          direction: 'OUT',
          cashRegisterId: dto.cashRegisterId,
          amount: slice.amount,
          link: { invoiceId: slice.invoiceId },
          supplierId: supplier.id,
          note: dto.note,
          createdById: user.id,
        });
        payments.push(presentPayment(payment));
      }
      return payments;
    });
  }

  void(id: number, dto: VoidDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const payment = await this.findManaged(transaction, id, user);
      if (payment.voidedAt) {
        throw new BadRequestException('Payment is already voided');
      }
      // Money that came in must still be in the register to be given back.
      if (payment.direction === 'IN') {
        await ensureRegisterCovers(
          transaction,
          payment.cashRegisterId,
          payment.amount,
        );
      }
      const voided = await transaction.payment.update({
        where: { id },
        data: {
          voidedAt: new Date(),
          voidedById: user.id,
          voidReason: dto.reason,
        },
      });
      await voidLedger(transaction, 'PAYMENT', id, user.id);
      return presentPayment(voided);
    });
  }

  private transaction<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  ) {
    return runSerializable(
      this.prisma,
      operation,
      'Payment changed concurrently; reload and try again',
    );
  }

  private async findManaged(
    transaction: Prisma.TransactionClient,
    id: number,
    user: AuthUser,
  ) {
    const payment = await transaction.payment.findFirst({
      where: { id, ...ownedByShopWhere(user) },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  private async orderTotal(orderId: number) {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { total: true },
    });
    return order.total;
  }

  private async invoiceTotal(invoiceId: number) {
    const invoice = await this.prisma.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      select: { total: true },
    });
    return invoice.total;
  }

  private resolveTarget(
    transaction: Prisma.TransactionClient,
    dto: PaymentTargetDto,
    user: AuthUser,
  ): Promise<PaymentTarget> {
    const targets = [dto.orderId, dto.invoiceId, dto.returnId].filter(
      (targetId) => targetId !== undefined && targetId !== null,
    );
    if (targets.length !== 1) {
      throw new BadRequestException(
        'Choose exactly one of orderId, invoiceId or returnId',
      );
    }
    if (dto.orderId) return this.orderTarget(transaction, dto.orderId, user);
    if (dto.invoiceId)
      return this.invoiceTarget(transaction, dto.invoiceId, user);
    return this.returnTarget(transaction, dto.returnId!, user);
  }

  private async orderTarget(
    transaction: Prisma.TransactionClient,
    orderId: number,
    user: AuthUser,
  ): Promise<PaymentTarget> {
    const order = await transaction.order.findFirst({
      where: { id: orderId, ...ownedOrderWhere(user) },
      select: { id: true, shopId: true, status: true, total: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (!PAYABLE_ORDER_STATUSES.includes(order.status)) {
      throw new BadRequestException(
        'Payments are accepted only on confirmed or completed orders',
      );
    }
    const dues = await findOneOrderDues(transaction, order);
    return {
      shopId: order.shopId,
      direction: 'IN',
      link: { orderId: order.id },
      supplierId: null,
      room: maxMoney(ZERO, dues.owed),
    };
  }

  private async invoiceTarget(
    transaction: Prisma.TransactionClient,
    invoiceId: number,
    user: AuthUser,
  ): Promise<PaymentTarget> {
    const invoice = await transaction.invoice.findFirst({
      where: { id: invoiceId, ...ownedByShopWhere(user) },
      select: {
        id: true,
        shopId: true,
        supplierId: true,
        status: true,
        total: true,
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status !== 'POSTED') {
      throw new BadRequestException('Only posted invoices can be paid');
    }
    const dues = await findOneInvoiceDues(transaction, invoice);
    return {
      shopId: invoice.shopId,
      direction: 'OUT',
      link: { invoiceId: invoice.id },
      supplierId: invoice.supplierId,
      room: maxMoney(ZERO, dues.owed),
    };
  }

  // A refund: we pay a customer back, or a supplier pays us back.
  private async returnTarget(
    transaction: Prisma.TransactionClient,
    returnId: number,
    user: AuthUser,
  ): Promise<PaymentTarget> {
    const productReturn = await transaction.productReturn.findFirst({
      where: { id: returnId, ...ownedByShopWhere(user) },
      include: {
        order: { select: { id: true, total: true } },
        invoice: { select: { id: true, total: true, supplierId: true } },
        payments: { where: { voidedAt: null }, select: { amount: true } },
      },
    });
    if (!productReturn) throw new NotFoundException('Return not found');
    if (productReturn.status !== 'POSTED') {
      throw new BadRequestException('Cancelled returns cannot be refunded');
    }
    const sourceDues = productReturn.order
      ? await findOneOrderDues(transaction, productReturn.order)
      : await findOneInvoiceDues(transaction, productReturn.invoice!);
    const refunded = sumMoney(
      productReturn.payments.map((payment) => payment.amount),
    );
    return {
      shopId: productReturn.shopId,
      direction: productReturn.kind === 'CUSTOMER' ? 'OUT' : 'IN',
      link: { returnId: productReturn.id },
      supplierId: productReturn.invoice?.supplierId ?? null,
      room: refundableOnReturn(productReturn.total, refunded, sourceDues.owed),
    };
  }
}
