import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { ProductService } from './product.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ImageService } from '../image/image.service';
const user: AuthUser = { id: 1, username: 'seller', role: 'ADMIN' };
const dto = {
  name: 'Perfume',
  slug: 'perfume',
  shopId: 2,
  categoryId: 3,
  variants: [{ ml: 50, price: 20 }],
};
describe('ProductService permissions and invariants', () => {
  const db = {
    shop: { findFirst: jest.fn() },
    product: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    stockCostMove: { create: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  const imageService = { deleteQueuedFiles: jest.fn() };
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
      imageService as unknown as ImageService,
    );
  });
  it('waits for ownership lookup and rejects a different shop', async () => {
    db.shop.findFirst.mockResolvedValue(null);
    await expect(service.create(dto, user)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.product.create).not.toHaveBeenCalled();
  });
  it('creates nested variants after checking the owner and presents availability', async () => {
    db.shop.findFirst.mockResolvedValue({ id: 2 });
    db.product.create.mockResolvedValue({
      stockMl: 100,
      variants: [{ id: 1, ml: 50 }],
      images: [],
    });
    const created = await service.create(dto, user);
    expect(created.variants).toEqual([
      { id: 1, ml: 50, available: true, maxQuantity: 2 },
    ]);
    expect(db.shop.findFirst).toHaveBeenCalledWith({
      where: { id: 2, ownerId: 1 },
    });
    expect(db.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          ...dto,
          stockMl: 0,
          stockMovements: undefined,
          stockCost: { create: { quantityMl: 0, value: 0 } },
          variants: { create: dto.variants },
        },
      }),
    );
  });
  it('generates a free slug from the name when none is given', async () => {
    db.shop.findFirst.mockResolvedValue({ id: 2 });
    db.product.findMany.mockResolvedValue([
      { slug: 'oud-wood' },
      { slug: 'oud-wood-2' },
    ]);
    db.product.create.mockResolvedValue({
      stockMl: 0,
      variants: [],
      images: [],
    });
    await service.create({ ...dto, name: 'Oud Wood', slug: undefined }, user);
    expect(db.product.findMany).toHaveBeenCalledWith({
      where: { slug: { startsWith: 'oud-wood' } },
      select: { slug: true },
    });
    expect(db.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ slug: 'oud-wood-3' }) as unknown,
      }),
    );
  });
  it('records initial stock in the same nested creation', async () => {
    db.shop.findFirst.mockResolvedValue({ id: 2 });
    db.product.create.mockResolvedValue({
      id: 42,
      stockMl: 500,
      variants: [],
      images: [],
    });
    await service.create({ ...dto, stockMl: 500 }, user);
    expect(db.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          ...dto,
          stockMl: 500,
          variants: { create: dto.variants },
          stockCost: { create: { quantityMl: 500, value: 0 } },
          stockMovements: {
            create: {
              type: 'REFILL',
              deltaMl: 500,
              balanceMl: 500,
              actorId: 1,
              note: 'Initial stock',
            },
          },
        },
      }),
    );
    expect(db.stockCostMove.create).toHaveBeenCalledWith({
      data: {
        productId: 42,
        source: 'OPENING',
        sourceId: 42,
        quantityMl: 500,
        value: 0,
      },
    });
  });
  it('scopes update and deletion to the current owner', async () => {
    db.product.update.mockResolvedValue({
      stockMl: 50,
      variants: [{ id: 9, ml: 25 }],
      images: [],
    });
    db.product.findFirst.mockResolvedValue({
      _count: { stockMovements: 0 },
    });
    const updated = await service.update(5, { name: 'New name' }, user);
    expect(updated.variants).toEqual([
      { id: 9, ml: 25, available: true, maxQuantity: 2 },
    ]);
    await service.remove(5, user);
    const where = { id: 5, AND: [{ shop: { ownerId: 1 } }] };
    expect(db.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(db.product.delete).toHaveBeenCalledWith({ where });
    expect(imageService.deleteQueuedFiles).toHaveBeenCalled();
  });
  it('archives a product instead of deleting when stock history exists', async () => {
    db.product.findFirst.mockResolvedValue({
      _count: { stockMovements: 2 },
    });
    db.product.update.mockResolvedValue({
      id: 5,
      isActive: false,
      stockMl: 100,
      variants: [{ id: 9, ml: 50 }],
      images: [],
    });
    const result = await service.remove(5, user);
    expect(db.product.delete).not.toHaveBeenCalled();
    expect(db.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 5, AND: [{ shop: { ownerId: 1 } }] },
        data: { isActive: false },
      }),
    );
    expect(result).toMatchObject({
      id: 5,
      isActive: false,
      variants: [{ id: 9, ml: 50, available: true, maxQuantity: 2 }],
    });
  });
  it('rejects removing the last variant inside a serializable transaction', async () => {
    db.product.update.mockResolvedValue({ stockMl: 0, variants: [] });
    await expect(
      service.update(5, { variants: { delete: [9] } }, user),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  });
  it('keeps variant selectors scoped by the nested relation', async () => {
    db.product.update.mockResolvedValue({
      stockMl: 0,
      variants: [{ id: 9, ml: 10 }],
      images: [],
    });
    await service.update(
      5,
      { variants: { update: [{ id: 9, price: 22 }] } },
      user,
    );
    expect(db.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          variants: {
            create: undefined,
            delete: undefined,
            update: [{ where: { id: 9 }, data: { price: 22 } }],
          },
        },
      }),
    );
  });
  it('uses the same visibility rule for list and detail', async () => {
    db.$queryRaw.mockResolvedValue([{ id: 5 }]);
    db.product.findUnique.mockResolvedValue({
      id: 5,
      stockMl: 40,
      images: [],
      variants: [
        { id: 1, ml: 10 },
        { id: 2, ml: 50 },
      ],
    });
    await service.findAll();
    const product = await service.findOne(5);
    expect(product.inStock).toBe(true);
    expect(product.variants).toEqual([
      { id: 1, ml: 10, available: true, maxQuantity: 4 },
      { id: 2, ml: 50, available: false, maxQuantity: 0 },
    ]);
    expect(db.product.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 5, isActive: true, shop: { status: 'APPROVED' } },
      }),
    );
    const catalogCall = db.$queryRaw.mock.calls[0] as [Prisma.Sql];
    expect(catalogCall[0].sql).toContain(
      "p.is_active = true AND s.status = 'APPROVED'",
    );
  });
  it('validates and merges discount schedule updates and clears dates when discountPercent is null', async () => {
    db.product.findFirst.mockResolvedValue({
      discountPercent: 20,
      discountStartsAt: new Date('2026-12-01T00:00:00.000Z'),
      discountEndsAt: new Date('2026-12-10T00:00:00.000Z'),
    });
    db.product.update.mockResolvedValue({
      id: 5,
      stockMl: 100,
      discountPercent: null,
      discountStartsAt: null,
      discountEndsAt: null,
      variants: [{ id: 9, ml: 10, price: new Prisma.Decimal('50.00') }],
      images: [],
    });

    await expect(
      service.update(5, { discountEndsAt: '2026-11-30T00:00:00.000Z' }, user),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.product.update).not.toHaveBeenCalled();

    const cleared = await service.update(5, { discountPercent: null }, user);
    expect(cleared.activeDiscountPercent).toBeNull();
    expect(db.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          discountPercent: null,
          discountStartsAt: null,
          discountEndsAt: null,
        },
      }),
    );
  });
});
