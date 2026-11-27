import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ImageService } from '../image/image.service';
import { ProductQueryDto } from './dto/product-query.dto';
import { ProductService } from './product.service';

function product(id: number, price: string) {
  return {
    id,
    name: `Perfume ${id}`,
    stockMl: 100,
    images: [{ image: { id: id * 10, url: `/uploads/${id}.avif` } }],
    variants: [{ id: id * 100, ml: 10, price: new Prisma.Decimal(price) }],
  };
}

describe('ProductService storefront listing', () => {
  const db = {
    category: { findMany: jest.fn() },
    product: { findMany: jest.fn(), findUnique: jest.fn() },
    productVariant: { groupBy: jest.fn() },
    productCollection: { findMany: jest.fn() },
  };
  let service: ProductService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.product.findMany.mockResolvedValue([]);
    service = new ProductService(
      db as unknown as PrismaService,
      {} as ImageService,
    );
  });

  function query(values: Partial<ProductQueryDto>) {
    return Object.assign(new ProductQueryDto(), values);
  }

  it('filters by category slug including its children, by collection and by search text', async () => {
    db.category.findMany
      .mockResolvedValueOnce([{ id: 3 }])
      .mockResolvedValueOnce([{ id: 7 }, { id: 8 }]);

    await service.findAll(
      query({ category: 'unisex', collection: 'winter', q: 'oud' }),
    );

    expect(db.category.findMany).toHaveBeenNthCalledWith(1, {
      where: { slug: 'unisex' },
      select: { id: true },
    });
    expect(db.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          shop: { status: 'APPROVED' },
          categoryId: { in: [3, 7, 8] },
          collections: {
            some: { collection: { slug: 'winter', isActive: true } },
          },
          OR: [
            { name: { contains: 'oud', mode: 'insensitive' } },
            { brand: { contains: 'oud', mode: 'insensitive' } },
          ],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('matches nothing when the category slug does not exist', async () => {
    db.category.findMany.mockResolvedValueOnce([]);
    await service.findAll(query({ category: 'missing' }));
    expect(db.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ categoryId: { in: [] } }) as unknown,
      }),
    );
  });

  it('sorts by cheapest size and keeps that order', async () => {
    db.productVariant.groupBy.mockResolvedValue([
      { productId: 2, _min: { price: new Prisma.Decimal('50') } },
      { productId: 1, _min: { price: new Prisma.Decimal('90') } },
    ]);
    db.product.findMany.mockResolvedValue([product(1, '90'), product(2, '50')]);

    const result = await service.findAll(
      query({ sort: 'price_asc', page: 2, limit: 2 }),
    );

    expect(db.productVariant.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ _min: { price: 'asc' } }, { productId: 'desc' }],
        skip: 2,
        take: 2,
      }),
    );
    expect(result.map((item) => item.id)).toEqual([2, 1]);
    expect(result[0].images).toEqual([{ id: 20, url: '/uploads/2.avif' }]);
    expect(result[0].variants[0]).toMatchObject({
      available: true,
      maxQuantity: 10,
    });
  });

  it('shows a collection in its own order and falls back to an empty list without a source', async () => {
    db.productCollection.findMany.mockResolvedValue([
      { product: product(5, '40') },
    ]);
    const fromCollection = await service.findShowcase({ collectionId: 4 }, 12);
    expect(fromCollection.map((item) => item.id)).toEqual([5]);
    expect(db.productCollection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          collectionId: 4,
          product: { isActive: true, shop: { status: 'APPROVED' } },
        },
        take: 12,
      }),
    );
    await expect(service.findShowcase({}, 12)).resolves.toEqual([]);
  });

  it('parses ?ids=, rejects unknown sorts and bad slugs', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const meta = { type: 'query' as const, metatype: ProductQueryDto };
    await expect(
      pipe.transform({ ids: '3, 7,12' }, meta),
    ).resolves.toMatchObject({ ids: [3, 7, 12] });
    await expect(
      pipe.transform({ sort: 'cheapest' }, meta),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ collection: 'Winter Sale' }, meta),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
