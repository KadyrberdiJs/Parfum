import { Prisma } from '../../../generated/prisma/client';

export const invoiceInclude = {
  supplier: { select: { id: true, name: true } },
  items: {
    orderBy: { id: 'asc' },
    include: { product: { select: { id: true, name: true, brand: true } } },
  },
  expenses: { orderBy: { id: 'asc' } },
} satisfies Prisma.InvoiceInclude;

export type LoadedInvoice = Prisma.InvoiceGetPayload<{
  include: typeof invoiceInclude;
}>;
