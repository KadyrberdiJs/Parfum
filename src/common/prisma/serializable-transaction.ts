import { ConflictException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';

type TransactionRunner = {
  $transaction<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
    options: { isolationLevel: Prisma.TransactionIsolationLevel },
  ): Promise<T>;
};

const MAX_ATTEMPTS = 3;

function isSerializationFailure(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2034'
  );
}

export async function runSerializable<T>(
  prisma: TransactionRunner,
  operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  conflictMessage: string,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (!isSerializationFailure(error)) throw error;
      if (attempt === MAX_ATTEMPTS)
        throw new ConflictException(conflictMessage);
    }
  }
}
