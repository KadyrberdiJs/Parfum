import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { minMoney, sumMoney } from '../../common/money';

export type OpenInvoice = { invoiceId: number; owed: Prisma.Decimal };

export type SettlementSlice = { invoiceId: number; amount: Prisma.Decimal };

// Pays the oldest invoices first; there is no advance without an invoice to pay.
export function allocateOldestFirst(
  amount: Prisma.Decimal,
  openInvoices: OpenInvoice[],
): SettlementSlice[] {
  const totalOwed = sumMoney(openInvoices.map((invoice) => invoice.owed));
  if (amount.greaterThan(totalOwed)) {
    throw new BadRequestException('Payment is more than the supplier is owed');
  }
  const slices: SettlementSlice[] = [];
  let remaining = amount;
  for (const invoice of openInvoices) {
    if (remaining.isZero()) break;
    const slice = minMoney(remaining, invoice.owed);
    slices.push({ invoiceId: invoice.invoiceId, amount: slice });
    remaining = remaining.minus(slice);
  }
  return slices;
}
