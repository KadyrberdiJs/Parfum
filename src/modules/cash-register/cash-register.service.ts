import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CashRegister, Prisma } from '../../../generated/prisma/client';
import {
  ownedByShopWhere,
  resolveManagedShopId,
} from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { toMoneyString } from '../../common/money';
import { runSerializable } from '../../common/prisma/serializable-transaction';
import { postLedger, readBalance, readBalances } from '../ledger/ledger.helper';
import { PrismaService } from '../prisma/prisma.service';
import {
  CashRegisterQueryDto,
  CreateCashRegisterDto,
  JournalQueryDto,
  UpdateCashRegisterDto,
} from './dto/cash-register.dto';

type JournalRow = {
  id: number;
  source: string;
  source_id: number;
  amount: Prisma.Decimal;
  created_at: Date;
  balance_after: Prisma.Decimal;
  note: string | null;
};

function presentRegister(register: CashRegister, balance: Prisma.Decimal) {
  return { ...register, balance: toMoneyString(balance) };
}

@Injectable()
export class CashRegisterService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUser, query: CashRegisterQueryDto) {
    const registers = await this.prisma.cashRegister.findMany({
      where: {
        ...ownedByShopWhere(user),
        ...(query.shopId ? { shopId: query.shopId } : {}),
        ...(query.includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    const balances = await readBalances(
      this.prisma,
      'REGISTER',
      registers.map((register) => register.id),
    );
    return registers.map((register) =>
      presentRegister(
        register,
        balances.get(register.id) ?? new Prisma.Decimal(0),
      ),
    );
  }

  async findOne(id: number, user: AuthUser) {
    const register = await this.findManaged(this.prisma, id, user);
    return presentRegister(
      register,
      await readBalance(this.prisma, 'REGISTER', id),
    );
  }

  create(dto: CreateCashRegisterDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const shopId = await resolveManagedShopId(transaction, user, dto.shopId);
      const register = await transaction.cashRegister.create({
        data: { shopId, name: dto.name, type: dto.type },
      });
      const openingBalance = new Prisma.Decimal(dto.openingBalance ?? 0);
      await postLedger(
        transaction,
        {
          shopId,
          source: 'REGISTER_OPENING',
          sourceId: register.id,
          createdById: user.id,
        },
        [{ account: 'REGISTER', ownerId: register.id, amount: openingBalance }],
      );
      return presentRegister(register, openingBalance);
    });
  }

  update(id: number, dto: UpdateCashRegisterDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      await this.findManaged(transaction, id, user);
      const balance = await readBalance(transaction, 'REGISTER', id);
      if (dto.isActive === false && !balance.isZero()) {
        throw new BadRequestException(
          'Empty the cash register before deactivating it',
        );
      }
      const register = await transaction.cashRegister.update({
        where: { id },
        data: dto,
      });
      return presentRegister(register, balance);
    });
  }

  async journal(id: number, user: AuthUser, query: JournalQueryDto) {
    await this.findManaged(this.prisma, id, user);
    const dateFrom = query.dateFrom ? new Date(query.dateFrom) : null;
    const dateTo = query.dateTo ? new Date(query.dateTo) : null;
    const rows = await this.prisma.$queryRaw<JournalRow[]>`
      SELECT * FROM (
        SELECT "entry"."id", "entry"."source"::text AS "source", "entry"."source_id",
               "entry"."amount", "entry"."created_at",
               SUM("entry"."amount") OVER (ORDER BY "entry"."id") AS "balance_after",
               COALESCE("payment"."note", "expense"."note") AS "note"
        FROM "ledger_entries" AS "entry"
        LEFT JOIN "payments" AS "payment"
          ON "entry"."source" = 'PAYMENT' AND "payment"."id" = "entry"."source_id"
        LEFT JOIN "expenses" AS "expense"
          ON "entry"."source" = 'EXPENSE' AND "expense"."id" = "entry"."source_id"
        WHERE "entry"."account" = 'REGISTER' AND "entry"."owner_id" = ${id}
          AND "entry"."is_void" = false
      ) AS "journal"
      WHERE (${dateFrom}::timestamp IS NULL OR "created_at" >= ${dateFrom}::timestamp)
        AND (${dateTo}::timestamp IS NULL OR "created_at" < ${dateTo}::timestamp)
      ORDER BY "id" DESC
      LIMIT ${query.limit} OFFSET ${query.skip}`;
    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      sourceId: row.source_id,
      amount: toMoneyString(row.amount),
      balanceAfter: toMoneyString(row.balance_after),
      note: row.note,
      createdAt: row.created_at,
    }));
  }

  private transaction<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  ) {
    return runSerializable(
      this.prisma,
      operation,
      'Cash register changed concurrently; reload and try again',
    );
  }

  private async findManaged(
    transaction: Prisma.TransactionClient,
    id: number,
    user: AuthUser,
  ) {
    const register = await transaction.cashRegister.findFirst({
      where: { id, ...ownedByShopWhere(user) },
    });
    if (!register) throw new NotFoundException('Cash register not found');
    return register;
  }
}
