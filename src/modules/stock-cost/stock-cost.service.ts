import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { ownedProductWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { roundMoney, toMoneyString } from '../../common/money';
import { PaginationDto } from '../../common/pagination.dto';
import { runSerializable } from '../../common/prisma/serializable-transaction';
import { PrismaService } from '../prisma/prisma.service';
import {
  RevalueStockDto,
  StockCostQueryDto,
  StockCostSummaryQueryDto,
} from './dto/stock-cost.dto';
import { averageCostPerMl } from './stock-cost.rules';

type CostMoveRow = {
  id: number;
  source: string;
  source_id: number;
  source_item_id: number | null;
  quantity_ml: number;
  value: Prisma.Decimal;
  is_void: boolean;
  created_at: Date;
  quantity_after: bigint;
  value_after: Prisma.Decimal;
};

function presentCost(cost: { quantityMl: number; value: Prisma.Decimal }) {
  return {
    quantityMl: cost.quantityMl,
    value: toMoneyString(cost.value),
    averageCostPerMl: averageCostPerMl(cost).toFixed(4),
  };
}

@Injectable()
export class StockCostService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUser, query: StockCostQueryDto) {
    const products = await this.prisma.product.findMany({
      where: this.productWhere(user, query.shopId, query.search),
      select: {
        id: true,
        name: true,
        brand: true,
        shopId: true,
        stockMl: true,
        stockCost: true,
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: query.skip,
      take: query.limit,
    });
    return products.map(({ stockCost, ...product }) => ({
      ...product,
      ...presentCost(
        stockCost ?? { quantityMl: 0, value: new Prisma.Decimal(0) },
      ),
    }));
  }

  async summary(user: AuthUser, query: StockCostSummaryQueryDto) {
    const totals = await this.prisma.stockCost.aggregate({
      where: { product: this.productWhere(user, query.shopId) },
      _sum: { quantityMl: true, value: true },
    });
    return {
      totalQuantityMl: totals._sum.quantityMl ?? 0,
      totalValue: toMoneyString(totals._sum.value ?? 0),
    };
  }

  async movements(productId: number, user: AuthUser, query: PaginationDto) {
    await this.findProduct(this.prisma, productId, user);
    const rows = await this.prisma.$queryRaw<CostMoveRow[]>`
      SELECT * FROM (
        SELECT "id", "source"::text AS "source", "source_id", "source_item_id",
               "quantity_ml", "value", "is_void", "created_at",
               SUM("quantity_ml") OVER (ORDER BY "id") AS "quantity_after",
               SUM("value") OVER (ORDER BY "id") AS "value_after"
        FROM "stock_cost_moves"
        WHERE "product_id" = ${productId}
      ) AS "moves"
      ORDER BY "id" DESC
      LIMIT ${query.limit} OFFSET ${query.skip}`;
    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      sourceId: row.source_id,
      sourceItemId: row.source_item_id,
      quantityMl: row.quantity_ml,
      value: toMoneyString(row.value),
      isVoid: row.is_void,
      createdAt: row.created_at,
      quantityAfterMl: Number(row.quantity_after),
      valueAfter: toMoneyString(row.value_after),
    }));
  }

  // For stock that was on the shelf before cost tracking started: it entered at zero value.
  revalue(productId: number, dto: RevalueStockDto, user: AuthUser) {
    return runSerializable(
      this.prisma,
      async (transaction) => {
        await this.findProduct(transaction, productId, user);
        const cost = await transaction.stockCost.findUnique({
          where: { productId },
        });
        if (!cost || cost.quantityMl <= 0 || !cost.value.isZero()) {
          throw new BadRequestException(
            'Only stock with no recorded cost can be revalued',
          );
        }
        const value = roundMoney(
          new Prisma.Decimal(dto.pricePerMl).mul(cost.quantityMl),
        );
        await transaction.stockCostMove.create({
          data: {
            productId,
            source: 'REVALUE',
            sourceId: productId,
            quantityMl: 0,
            value,
          },
        });
        const updated = await transaction.stockCost.update({
          where: { productId },
          data: { value },
        });
        return { productId, ...presentCost(updated) };
      },
      'Stock changed concurrently; reload and try again',
    );
  }

  private productWhere(
    user: AuthUser,
    shopId?: number,
    search?: string,
  ): Prisma.ProductWhereInput {
    return {
      ...ownedProductWhere(user),
      ...(shopId ? { shopId } : {}),
      ...(search
        ? { name: { contains: search, mode: 'insensitive' as const } }
        : {}),
    };
  }

  private async findProduct(
    transaction: Prisma.TransactionClient,
    productId: number,
    user: AuthUser,
  ) {
    const product = await transaction.product.findFirst({
      where: { id: productId, ...ownedProductWhere(user) },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }
}
