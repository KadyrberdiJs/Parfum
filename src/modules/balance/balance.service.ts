import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '../../../generated/prisma/client';
import { ownedByShopWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { toMoneyString } from '../../common/money';
import { findInvoiceDues, presentDues } from '../payment/dues';
import { PrismaService } from '../prisma/prisma.service';
import {
  CustomerDebtQueryDto,
  StatementQueryDto,
  SupplierBalanceQueryDto,
} from './dto/balance.dto';

type SupplierBalanceRow = {
  id: number;
  name: string;
  phone: string | null;
  balance: Prisma.Decimal;
};

type CustomerDebtRow = {
  phone: string;
  full_name: string;
  owed: Prisma.Decimal;
  order_ids: number[];
};

type StatementRow = {
  id: number;
  source: string;
  source_id: number;
  amount: Prisma.Decimal;
  created_at: Date;
  balance_after: Prisma.Decimal;
  document_code: string | null;
};

// Positive means the supplier owes us, so both lists read "positive = debtor".
const SUPPLIER_OWES_US = Prisma.sql`"balance" > 0`;
const WE_OWE_SUPPLIER = Prisma.sql`"balance" < 0`;

function shopScopeSql(user: AuthUser, shopId?: number) {
  const ownerScope =
    user.role === UserRole.SUPER_ADMIN
      ? Prisma.sql`TRUE`
      : Prisma.sql`"shop_id" IN (SELECT "id" FROM "shops" WHERE "owner_id" = ${user.id})`;
  if (!shopId) return ownerScope;
  return Prisma.sql`${ownerScope} AND "shop_id" = ${shopId}`;
}

function sideSql(side?: 'debtors' | 'creditors') {
  if (side === 'debtors') return SUPPLIER_OWES_US;
  if (side === 'creditors') return WE_OWE_SUPPLIER;
  return Prisma.sql`TRUE`;
}

function dateRange(query: StatementQueryDto) {
  return {
    dateFrom: query.dateFrom ? new Date(query.dateFrom) : null,
    dateTo: query.dateTo ? new Date(query.dateTo) : null,
  };
}

@Injectable()
export class BalanceService {
  constructor(private readonly prisma: PrismaService) {}

  async supplierBalances(user: AuthUser, query: SupplierBalanceQueryDto) {
    const search = query.search ? `%${query.search}%` : null;
    const rows = await this.prisma.$queryRaw<SupplierBalanceRow[]>`
      SELECT * FROM (
        SELECT "supplier"."id", "supplier"."name", "supplier"."phone", "supplier"."shop_id",
               COALESCE("balance"."balance", 0) AS "balance"
        FROM "suppliers" AS "supplier"
        LEFT JOIN "balances" AS "balance"
          ON "balance"."account" = 'SUPPLIER' AND "balance"."owner_id" = "supplier"."id"
        WHERE (${search}::text IS NULL OR "supplier"."name" ILIKE ${search})
      ) AS "supplier_balance"
      WHERE ${shopScopeSql(user, query.shopId)} AND ${sideSql(query.side)}
      ORDER BY ABS("balance") DESC, "id" ASC
      LIMIT ${query.limit} OFFSET ${query.skip}`;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      balance: toMoneyString(row.balance),
    }));
  }

  // Customers have no account of their own (guests included), so debt is read from order dues.
  async customerDebts(user: AuthUser, query: CustomerDebtQueryDto) {
    const rows = await this.prisma.$queryRaw<CustomerDebtRow[]>`
      WITH "order_dues" AS (
        SELECT "order"."id", "order"."phone", "order"."full_name", "order"."created_at",
          "order"."total"
          - COALESCE((SELECT SUM("ret"."total") FROM "returns" AS "ret"
                      WHERE "ret"."order_id" = "order"."id" AND "ret"."status" = 'POSTED'), 0)
          - COALESCE((SELECT SUM("payment"."amount") FROM "payments" AS "payment"
                      WHERE "payment"."order_id" = "order"."id" AND "payment"."voided_at" IS NULL), 0)
          + COALESCE((SELECT SUM("refund"."amount") FROM "payments" AS "refund"
                      JOIN "returns" AS "ret" ON "ret"."id" = "refund"."return_id"
                      WHERE "ret"."order_id" = "order"."id" AND "ret"."status" = 'POSTED'
                        AND "refund"."voided_at" IS NULL), 0) AS "owed"
        FROM "orders" AS "order"
        WHERE "order"."status" IN ('CONFIRMED', 'COMPLETED')
          AND ${shopScopeSql(user, query.shopId)}
      )
      SELECT "phone",
             (ARRAY_AGG("full_name" ORDER BY "created_at" DESC))[1] AS "full_name",
             SUM("owed") AS "owed",
             ARRAY_AGG("id" ORDER BY "id") AS "order_ids"
      FROM "order_dues"
      WHERE "owed" > 0
      GROUP BY "phone"
      ORDER BY SUM("owed") DESC, "phone" ASC
      LIMIT ${query.limit} OFFSET ${query.skip}`;
    return rows.map((row) => ({
      phone: row.phone,
      fullName: row.full_name,
      owed: toMoneyString(row.owed),
      orderIds: row.order_ids,
    }));
  }

  async supplierStatement(
    supplierId: number,
    user: AuthUser,
    query: StatementQueryDto,
  ) {
    await this.findSupplier(supplierId, user);
    const { dateFrom, dateTo } = dateRange(query);
    const liveEntries: Prisma.LedgerEntryWhereInput = {
      account: 'SUPPLIER',
      ownerId: supplierId,
      isVoid: false,
    };
    const opening = dateFrom
      ? await this.sumEntries({ ...liveEntries, createdAt: { lt: dateFrom } })
      : new Prisma.Decimal(0);
    const closing = await this.sumEntries(
      dateTo ? { ...liveEntries, createdAt: { lt: dateTo } } : liveEntries,
    );
    const rows = await this.statementRows(supplierId, dateFrom, dateTo, query);
    return {
      openingBalance: toMoneyString(opening),
      closingBalance: toMoneyString(closing),
      rows: rows.map((row) => ({
        id: row.id,
        source: row.source,
        sourceId: row.source_id,
        documentCode: row.document_code,
        amount: toMoneyString(row.amount),
        balanceAfter: toMoneyString(row.balance_after),
        createdAt: row.created_at,
      })),
    };
  }

  async unpaidSupplierInvoices(supplierId: number, user: AuthUser) {
    await this.findSupplier(supplierId, user);
    const invoices = await this.prisma.invoice.findMany({
      where: { supplierId, status: 'POSTED' },
      select: { id: true, code: true, total: true, postedAt: true },
      orderBy: [{ postedAt: 'asc' }, { id: 'asc' }],
    });
    const dues = await findInvoiceDues(this.prisma, invoices);
    return invoices
      .filter((invoice) => dues.get(invoice.id)!.owed.greaterThan(0))
      .map((invoice) => ({
        id: invoice.id,
        code: invoice.code,
        postedAt: invoice.postedAt,
        ...presentDues(dues.get(invoice.id)!),
      }));
  }

  private async findSupplier(id: number, user: AuthUser) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, ...ownedByShopWhere(user) },
      select: { id: true },
    });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  private async sumEntries(where: Prisma.LedgerEntryWhereInput) {
    const totals = await this.prisma.ledgerEntry.aggregate({
      where,
      _sum: { amount: true },
    });
    return totals._sum.amount ?? new Prisma.Decimal(0);
  }

  private statementRows(
    supplierId: number,
    dateFrom: Date | null,
    dateTo: Date | null,
    query: StatementQueryDto,
  ) {
    return this.prisma.$queryRaw<StatementRow[]>`
      SELECT * FROM (
        SELECT "entry"."id", "entry"."source"::text AS "source", "entry"."source_id",
               "entry"."amount", "entry"."created_at",
               SUM("entry"."amount") OVER (ORDER BY "entry"."id") AS "balance_after",
               COALESCE("invoice"."code", "ret"."code", "paid_invoice"."code", "refunded_return"."code")
                 AS "document_code"
        FROM "ledger_entries" AS "entry"
        LEFT JOIN "invoices" AS "invoice"
          ON "entry"."source" = 'INVOICE' AND "invoice"."id" = "entry"."source_id"
        LEFT JOIN "returns" AS "ret"
          ON "entry"."source" = 'RETURN' AND "ret"."id" = "entry"."source_id"
        LEFT JOIN "payments" AS "payment"
          ON "entry"."source" = 'PAYMENT' AND "payment"."id" = "entry"."source_id"
        LEFT JOIN "invoices" AS "paid_invoice" ON "paid_invoice"."id" = "payment"."invoice_id"
        LEFT JOIN "returns" AS "refunded_return" ON "refunded_return"."id" = "payment"."return_id"
        WHERE "entry"."account" = 'SUPPLIER' AND "entry"."owner_id" = ${supplierId}
          AND "entry"."is_void" = false
      ) AS "statement"
      WHERE (${dateFrom}::timestamp IS NULL OR "created_at" >= ${dateFrom}::timestamp)
        AND (${dateTo}::timestamp IS NULL OR "created_at" < ${dateTo}::timestamp)
      ORDER BY "id" ASC
      LIMIT ${query.limit} OFFSET ${query.skip}`;
  }
}
