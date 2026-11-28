import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ImageService } from '../image/image.service';
import { ProductQueryDto } from './dto/product-query.dto';
import { ProductService } from './product.service';

function product(
  id: number,
  price: string,
  overrides: { stockMl?: number; discountPercent?: number | null } = {},
) {
  return {
    id,
    name: `Perfume ${id}`,
    stockMl: overrides.stockMl ?? 100,
    discountPercent: overrides.discountPercent ?? null,
    discountStartsAt: null,
    discountEndsAt: null,
    images: [{ image: { id: id * 10, url: `/uploads/${id}.avif` } }],
    variants: [{ id: id * 100, ml: 10, price: new Prisma.Decimal(price) }],
  };
}

describe('ProductService storefront listing', () => {
  const db = {
    category: { findMany: jest.fn() },
    product: { findMany: jest.fn(), findUnique: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  let service: ProductService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.product.findMany.mockResolvedValue([]);
    db.$queryRaw.mockResolvedValue([]);
    db.$transaction.mockImplementation(
      (fn: (tx: unknown) => Promise<unknown>) => fn(db),
    );
    service = new ProductService(
      db as unknown as PrismaService,
      {} as ImageService,
    );
  });

  function query(values: Partial<ProductQueryDto>) {
    return Object.assign(new ProductQueryDto(), values);
  }

  it('filters by category slug including its children, collection, and onSale while pushing out-of-stock last', async () => {
    db.category.findMany
      .mockResolvedValueOnce([{ id: 3 }])
      .mockResolvedValueOnce([{ id: 7 }, { id: 8 }]);
    db.$queryRaw.mockResolvedValueOnce([{ id: 2 }, { id: 1 }]);
    db.product.findMany.mockResolvedValue([
      product(1, '90', { stockMl: 0, discountPercent: 20 }),
      product(2, '50', { stockMl: 100, discountPercent: 10 }),
    ]);

    const result = await service.findAll(
      query({ category: 'unisex', collection: 'winter', onSale: true }),
    );

    expect(db.category.findMany).toHaveBeenNthCalledWith(1, {
      where: { slug: 'unisex' },
      select: { id: true },
    });
    const catalogCall = db.$queryRaw.mock.calls[0] as [Prisma.Sql];
    const catalogSql = catalogCall[0];
    expect(catalogSql.sql).toContain('p.stock_ml >= pv.ml');
    expect(catalogSql.sql).toContain('p.discount_percent IS NOT NULL');
    expect(catalogSql.values).toEqual(
      expect.arrayContaining([3, 7, 8, 'winter']),
    );
    expect(result.map((item) => item.id)).toEqual([2, 1]);
    expect(result[0]).toMatchObject({
      inStock: true,
      activeDiscountPercent: 10,
      variants: [expect.objectContaining({ finalPrice: '45.00' })],
    });
    expect(result[1]).toMatchObject({
      inStock: false,
      activeDiscountPercent: 20,
      variants: [expect.objectContaining({ finalPrice: '72.00' })],
    });
  });

  it('uses trigram search in a transaction, keeps relevance order and combines filters', async () => {
    db.category.findMany
      .mockResolvedValueOnce([{ id: 3 }])
      .mockResolvedValueOnce([{ id: 7 }]);
    db.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 9 }, { id: 4 }]);
    db.product.findMany.mockResolvedValue([product(4, '90'), product(9, '50')]);

    const result = await service.findAll(
      query({ category: 'unisex', collection: 'winter', q: '  bakarat  ' }),
    );

    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
    const searchCall = db.$queryRaw.mock.calls[1] as [Prisma.Sql];
    const searchSql = searchCall[0];
    expect(searchSql.sql).toContain('<%');
    expect(searchSql.values).toContain('bakarat');
    expect(searchSql.values).toContain('winter');
    expect(searchSql.values).toEqual(expect.arrayContaining([3, 7]));
    expect(db.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: [9, 4] } } }),
    );
    expect(result.map((item) => item.id)).toEqual([9, 4]);
  });

  it('skips the trigram threshold transaction for short queries under 3 characters', async () => {
    db.$queryRaw.mockResolvedValueOnce([{ id: 2 }]);
    db.product.findMany.mockResolvedValue([product(2, '50')]);

    const result = await service.findAll(query({ q: 'ou' }));

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(result.map((item) => item.id)).toEqual([2]);
  });

  it('returns an empty list early when filtering by a missing category', async () => {
    db.category.findMany.mockResolvedValueOnce([]);

    const result = await service.findAll(query({ category: 'missing' }));

    expect(result).toEqual([]);
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(db.product.findMany).not.toHaveBeenCalled();
  });

  it('returns an empty list without loading products when search finds no ids', async () => {
    db.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await service.findAll(query({ q: 'unknown' }));

    expect(result).toEqual([]);
    expect(db.product.findMany).not.toHaveBeenCalled();
  });

  it('sorts by cheapest effective price and preserves the returned order', async () => {
    db.$queryRaw.mockResolvedValueOnce([{ id: 2 }, { id: 1 }]);
    db.product.findMany.mockResolvedValue([
      product(1, '90'),
      product(2, '100', { discountPercent: 50 }),
    ]);

    const result = await service.findAll(
      query({ sort: 'price_asc', page: 2, limit: 2 }),
    );

    const priceCall = db.$queryRaw.mock.calls[0] as [Prisma.Sql];
    expect(priceCall[0].sql).toContain(
      '(100 - p.discount_percent)::numeric / 100',
    );
    expect(priceCall[0].values).toEqual(expect.arrayContaining([2, 2]));
    expect(result.map((item) => item.id)).toEqual([2, 1]);
    expect(result[0].images).toEqual([{ id: 20, url: '/uploads/2.avif' }]);
    expect(result[0].variants[0]).toMatchObject({
      finalPrice: '50.00',
      available: true,
      maxQuantity: 10,
    });
  });

  it('shows a collection in-stock first in its own order and falls back to an empty list without a source', async () => {
    db.$queryRaw.mockResolvedValueOnce([{ id: 5 }]);
    db.product.findMany.mockResolvedValueOnce([product(5, '40')]);

    const fromCollection = await service.findShowcase({ collectionId: 4 }, 12);

    expect(fromCollection.map((item) => item.id)).toEqual([5]);
    const showcaseCall = db.$queryRaw.mock.calls[0] as [Prisma.Sql];
    expect(showcaseCall[0].sql).toContain('p.stock_ml >= pv.ml');
    expect(showcaseCall[0].values).toEqual([4, 12]);
    await expect(service.findShowcase({}, 12)).resolves.toEqual([]);
  });

  it('parses ?ids= and ?onSale=, rejects unknown sorts, bad booleans and bad slugs', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const meta = { type: 'query' as const, metatype: ProductQueryDto };
    await expect(
      pipe.transform({ ids: '3, 7,12', onSale: 'true' }, meta),
    ).resolves.toMatchObject({ ids: [3, 7, 12], onSale: true });
    await expect(
      pipe.transform({ onSale: 'maybe' }, meta),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ sort: 'cheapest' }, meta),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ collection: 'Winter Sale' }, meta),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
