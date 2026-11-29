import { ConflictException } from '@nestjs/common';
import {
  LedgerAccount,
  LedgerSource,
  Prisma,
} from '../../../generated/prisma/client';

export type LedgerLine = {
  account: LedgerAccount;
  ownerId: number;
  amount: Prisma.Decimal;
};

type LedgerSourceRef = {
  shopId: number;
  source: LedgerSource;
  sourceId: number;
  createdById: number | null;
};

// Not upsert: Postgres checks the non-negative register CHECK on the would-be insert row first.
async function addToBalances(
  transaction: Prisma.TransactionClient,
  lines: LedgerLine[],
) {
  for (const line of lines) {
    const updated = await transaction.balance.updateMany({
      where: { account: line.account, ownerId: line.ownerId },
      data: { balance: { increment: line.amount } },
    });
    if (updated.count === 0) {
      await transaction.balance.create({
        data: {
          account: line.account,
          ownerId: line.ownerId,
          balance: line.amount,
        },
      });
    }
  }
}

export async function postLedger(
  transaction: Prisma.TransactionClient,
  reference: LedgerSourceRef,
  lines: LedgerLine[],
) {
  const movingLines = lines.filter((line) => !line.amount.isZero());
  if (movingLines.length === 0) return;
  await transaction.ledgerEntry.createMany({
    data: movingLines.map((line) => ({ ...reference, ...line })),
  });
  await addToBalances(transaction, movingLines);
}

// Marks the original rows void and writes mirror rows, so live history is "rows where isVoid = false".
export async function voidLedger(
  transaction: Prisma.TransactionClient,
  source: LedgerSource,
  sourceId: number,
  createdById: number | null,
) {
  const posted = await transaction.ledgerEntry.findMany({
    where: { source, sourceId, isVoid: false },
  });
  if (posted.length === 0) return;
  const reversals = posted.map((entry) => ({
    account: entry.account,
    ownerId: entry.ownerId,
    amount: entry.amount.neg(),
  }));
  await transaction.ledgerEntry.updateMany({
    where: { id: { in: posted.map((entry) => entry.id) } },
    data: { isVoid: true },
  });
  await transaction.ledgerEntry.createMany({
    data: reversals.map((line) => ({
      ...line,
      shopId: posted[0].shopId,
      source,
      sourceId,
      createdById,
      isVoid: true,
    })),
  });
  await addToBalances(transaction, reversals);
}

export async function readBalance(
  transaction: Prisma.TransactionClient,
  account: LedgerAccount,
  ownerId: number,
) {
  const row = await transaction.balance.findUnique({
    where: { account_ownerId: { account, ownerId } },
  });
  return row?.balance ?? new Prisma.Decimal(0);
}

export async function readBalances(
  transaction: Prisma.TransactionClient,
  account: LedgerAccount,
  ownerIds: number[],
) {
  const rows = await transaction.balance.findMany({
    where: { account, ownerId: { in: ownerIds } },
  });
  return new Map(rows.map((row) => [row.ownerId, row.balance]));
}

export async function ensureRegisterCovers(
  transaction: Prisma.TransactionClient,
  cashRegisterId: number,
  amount: Prisma.Decimal,
) {
  const balance = await readBalance(transaction, 'REGISTER', cashRegisterId);
  if (balance.lessThan(amount)) {
    throw new ConflictException('Not enough money in the cash register');
  }
}
