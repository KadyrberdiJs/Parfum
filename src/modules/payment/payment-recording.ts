import { NotFoundException } from '@nestjs/common';
import { PaymentDirection, Prisma } from '../../../generated/prisma/client';
import {
  ensureRegisterCovers,
  LedgerLine,
  postLedger,
} from '../ledger/ledger.helper';

export type PaymentLink =
  { orderId: number } | { invoiceId: number } | { returnId: number };

export type NewPayment = {
  shopId: number;
  direction: PaymentDirection;
  cashRegisterId: number;
  amount: Prisma.Decimal;
  link: PaymentLink;
  // Set when the money goes to or comes from a supplier, so their balance moves too.
  supplierId: number | null;
  note?: string;
  createdById: number;
};

export function paymentLedgerLines(
  direction: PaymentDirection,
  cashRegisterId: number,
  supplierId: number | null,
  amount: Prisma.Decimal,
): LedgerLine[] {
  const registerAmount = direction === 'IN' ? amount : amount.neg();
  const lines: LedgerLine[] = [
    { account: 'REGISTER', ownerId: cashRegisterId, amount: registerAmount },
  ];
  if (supplierId) {
    lines.push({
      account: 'SUPPLIER',
      ownerId: supplierId,
      amount: registerAmount.neg(),
    });
  }
  return lines;
}

export async function findActiveRegister(
  transaction: Prisma.TransactionClient,
  cashRegisterId: number,
  shopId: number,
) {
  const register = await transaction.cashRegister.findFirst({
    where: { id: cashRegisterId, shopId, isActive: true },
    select: { id: true },
  });
  if (!register) throw new NotFoundException('Cash register not found');
  return register;
}

export async function recordPayment(
  transaction: Prisma.TransactionClient,
  payment: NewPayment,
) {
  await findActiveRegister(transaction, payment.cashRegisterId, payment.shopId);
  if (payment.direction === 'OUT') {
    await ensureRegisterCovers(
      transaction,
      payment.cashRegisterId,
      payment.amount,
    );
  }
  const created = await transaction.payment.create({
    data: {
      shopId: payment.shopId,
      direction: payment.direction,
      cashRegisterId: payment.cashRegisterId,
      amount: payment.amount,
      note: payment.note,
      createdById: payment.createdById,
      ...payment.link,
    },
  });
  await postLedger(
    transaction,
    {
      shopId: payment.shopId,
      source: 'PAYMENT',
      sourceId: created.id,
      createdById: payment.createdById,
    },
    paymentLedgerLines(
      payment.direction,
      payment.cashRegisterId,
      payment.supplierId,
      payment.amount,
    ),
  );
  return created;
}
