import { DocumentKind, Prisma } from '../../generated/prisma/client';

const CODE_PREFIXES: Record<DocumentKind, string> = {
  INVOICE: 'INV',
  RETURN: 'RET',
};

// A counter row instead of MAX(code)+1, so a cancelled document's number is never handed out again.
export async function nextDocumentCode(
  transaction: Prisma.TransactionClient,
  shopId: number,
  kind: DocumentKind,
) {
  const counter = await transaction.documentCounter.upsert({
    where: { shopId_kind: { shopId, kind } },
    create: { shopId, kind, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
  });
  return `${CODE_PREFIXES[kind]}${String(counter.lastNumber).padStart(4, '0')}`;
}
