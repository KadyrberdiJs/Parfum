import { Prisma } from '../../../generated/prisma/client';
import {
  maxMoney,
  minMoney,
  sumMoney,
  toMoneyString,
} from '../../common/money';

export type Dues = {
  total: Prisma.Decimal;
  returned: Prisma.Decimal;
  paid: Prisma.Decimal;
  refunded: Prisma.Decimal;
  owed: Prisma.Decimal;
};

type PayableDocument = { id: number; total: Prisma.Decimal };

const ZERO = new Prisma.Decimal(0);

// Negative `owed` means the other side paid more than the document is now worth.
export function calculateDues(
  total: Prisma.Decimal,
  returned: Prisma.Decimal,
  paid: Prisma.Decimal,
  refunded: Prisma.Decimal,
): Dues {
  return {
    total,
    returned,
    paid,
    refunded,
    owed: total.minus(returned).minus(paid).plus(refunded),
  };
}

// A return first cancels unpaid debt; only money paid beyond the reduced total can be refunded.
export function refundableOnReturn(
  returnTotal: Prisma.Decimal,
  refundedOnReturn: Prisma.Decimal,
  sourceOwed: Prisma.Decimal,
) {
  return maxMoney(
    ZERO,
    minMoney(returnTotal.minus(refundedOnReturn), sourceOwed.neg()),
  );
}

export function presentDues(dues: Dues) {
  return {
    total: toMoneyString(dues.total),
    returned: toMoneyString(dues.returned),
    paid: toMoneyString(dues.paid),
    refunded: toMoneyString(dues.refunded),
    owed: toMoneyString(dues.owed),
  };
}

function addTo(
  totals: Map<number, Prisma.Decimal>,
  id: number | null,
  amount: Prisma.Decimal,
) {
  if (id === null) return;
  totals.set(id, (totals.get(id) ?? ZERO).plus(amount));
}

async function findDues(
  transaction: Prisma.TransactionClient,
  documents: PayableDocument[],
  sourceWhere: (
    ids: number[],
  ) => Prisma.PaymentWhereInput & Prisma.ProductReturnWhereInput,
  sourceIdOf: (row: {
    orderId: number | null;
    invoiceId: number | null;
  }) => number | null,
) {
  const ids = documents.map((document) => document.id);
  const payments = await transaction.payment.findMany({
    where: { ...sourceWhere(ids), voidedAt: null },
    select: { orderId: true, invoiceId: true, amount: true },
  });
  const returns = await transaction.productReturn.findMany({
    where: { ...sourceWhere(ids), status: 'POSTED' },
    select: {
      orderId: true,
      invoiceId: true,
      total: true,
      payments: { where: { voidedAt: null }, select: { amount: true } },
    },
  });

  const paid = new Map<number, Prisma.Decimal>();
  const returned = new Map<number, Prisma.Decimal>();
  const refunded = new Map<number, Prisma.Decimal>();
  for (const payment of payments) {
    addTo(paid, sourceIdOf(payment), payment.amount);
  }
  for (const productReturn of returns) {
    const sourceId = sourceIdOf(productReturn);
    addTo(returned, sourceId, productReturn.total);
    addTo(
      refunded,
      sourceId,
      sumMoney(productReturn.payments.map((payment) => payment.amount)),
    );
  }
  return new Map(
    documents.map((document) => [
      document.id,
      calculateDues(
        document.total,
        returned.get(document.id) ?? ZERO,
        paid.get(document.id) ?? ZERO,
        refunded.get(document.id) ?? ZERO,
      ),
    ]),
  );
}

export function findOrderDues(
  transaction: Prisma.TransactionClient,
  orders: PayableDocument[],
) {
  return findDues(
    transaction,
    orders,
    (ids) => ({ orderId: { in: ids } }),
    (row) => row.orderId,
  );
}

export function findInvoiceDues(
  transaction: Prisma.TransactionClient,
  invoices: PayableDocument[],
) {
  return findDues(
    transaction,
    invoices,
    (ids) => ({ invoiceId: { in: ids } }),
    (row) => row.invoiceId,
  );
}

export async function findOneOrderDues(
  transaction: Prisma.TransactionClient,
  order: PayableDocument,
) {
  return (await findOrderDues(transaction, [order])).get(order.id)!;
}

export async function findOneInvoiceDues(
  transaction: Prisma.TransactionClient,
  invoice: PayableDocument,
) {
  return (await findInvoiceDues(transaction, [invoice])).get(invoice.id)!;
}
