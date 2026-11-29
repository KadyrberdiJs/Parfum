import { Prisma } from '../../../generated/prisma/client';
import { toMoneyString } from '../../common/money';

export const returnInclude = {
  items: {
    orderBy: { id: 'asc' },
    include: { product: { select: { id: true, name: true } } },
  },
  payments: { where: { voidedAt: null }, orderBy: { id: 'asc' } },
} satisfies Prisma.ProductReturnInclude;

export type LoadedReturn = Prisma.ProductReturnGetPayload<{
  include: typeof returnInclude;
}>;

export function presentReturn(productReturn: LoadedReturn) {
  return {
    id: productReturn.id,
    shopId: productReturn.shopId,
    code: productReturn.code,
    kind: productReturn.kind,
    orderId: productReturn.orderId,
    invoiceId: productReturn.invoiceId,
    reason: productReturn.reason,
    status: productReturn.status,
    total: toMoneyString(productReturn.total),
    note: productReturn.note,
    createdById: productReturn.createdById,
    createdAt: productReturn.createdAt,
    cancelledAt: productReturn.cancelledAt,
    items: productReturn.items.map((item) => ({
      id: item.id,
      product: item.product,
      orderItemId: item.orderItemId,
      invoiceItemId: item.invoiceItemId,
      quantity: item.quantity,
      quantityMl: item.quantityMl,
      amount: toMoneyString(item.amount),
      restock: item.restock,
    })),
    refunds: productReturn.payments.map((payment) => ({
      id: payment.id,
      cashRegisterId: payment.cashRegisterId,
      direction: payment.direction,
      amount: toMoneyString(payment.amount),
      createdAt: payment.createdAt,
    })),
  };
}
