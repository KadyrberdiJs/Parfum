import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import {
  calculateDiscountedPrice,
  getActiveDiscountPercent,
  mergeDiscountUpdate,
  parseDiscountFields,
} from './product-discount';
import { presentProduct } from './product-presenter';

describe('Product discounts and presentation', () => {
  const now = new Date('2026-11-28T12:00:00.000Z');

  it('activates discounts only within the optional start/end window', () => {
    expect(getActiveDiscountPercent({ discountPercent: null }, now)).toBeNull();
    expect(getActiveDiscountPercent({ discountPercent: 20 }, now)).toBe(20);
    expect(
      getActiveDiscountPercent(
        {
          discountPercent: 20,
          discountStartsAt: new Date('2026-11-28T12:00:00.000Z'),
          discountEndsAt: new Date('2026-11-29T00:00:00.000Z'),
        },
        now,
      ),
    ).toBe(20);
    expect(
      getActiveDiscountPercent(
        {
          discountPercent: 20,
          discountStartsAt: new Date('2026-11-28T12:00:01.000Z'),
        },
        now,
      ),
    ).toBeNull();
    expect(
      getActiveDiscountPercent(
        {
          discountPercent: 20,
          discountEndsAt: new Date('2026-11-28T12:00:00.000Z'),
        },
        now,
      ),
    ).toBeNull();
  });

  it('rounds discounted Decimal prices half-up to 2 decimal places', () => {
    expect(
      calculateDiscountedPrice(new Prisma.Decimal('100.00'), 20).toFixed(2),
    ).toBe('80.00');
    expect(
      calculateDiscountedPrice(new Prisma.Decimal('19.99'), 15).toFixed(2),
    ).toBe('16.99');
    expect(
      calculateDiscountedPrice(new Prisma.Decimal('19.99'), null).toFixed(2),
    ).toBe('19.99');
  });

  it('validates discount windows and clears dates when removing a discount', () => {
    expect(() =>
      parseDiscountFields({
        discountStartsAt: '2026-12-01T00:00:00.000Z',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      parseDiscountFields({
        discountPercent: 15,
        discountStartsAt: '2026-12-10T00:00:00.000Z',
        discountEndsAt: '2026-12-10T00:00:00.000Z',
      }),
    ).toThrow(BadRequestException);

    expect(
      mergeDiscountUpdate(
        {
          discountPercent: 20,
          discountStartsAt: new Date('2026-12-01T00:00:00.000Z'),
          discountEndsAt: new Date('2026-12-10T00:00:00.000Z'),
        },
        { discountPercent: null },
      ),
    ).toEqual({
      discountPercent: null,
      discountStartsAt: null,
      discountEndsAt: null,
    });

    expect(() =>
      mergeDiscountUpdate(
        {
          discountPercent: 20,
          discountStartsAt: new Date('2026-12-05T00:00:00.000Z'),
          discountEndsAt: new Date('2026-12-10T00:00:00.000Z'),
        },
        { discountEndsAt: '2026-12-01T00:00:00.000Z' },
      ),
    ).toThrow(BadRequestException);
  });

  it('presents activeDiscountPercent, finalPrice, and inStock status', () => {
    const inStockProduct = presentProduct(
      {
        id: 1,
        stockMl: 25,
        discountPercent: 25,
        discountStartsAt: new Date('2026-11-01T00:00:00.000Z'),
        discountEndsAt: new Date('2026-12-01T00:00:00.000Z'),
        images: [],
        variants: [
          { id: 1, ml: 10, price: new Prisma.Decimal('100.00') },
          { id: 2, ml: 30, price: new Prisma.Decimal('240.00') },
        ],
      },
      now,
    );

    expect(inStockProduct.activeDiscountPercent).toBe(25);
    expect(inStockProduct.inStock).toBe(true);
    expect(inStockProduct.variants).toEqual([
      expect.objectContaining({
        id: 1,
        finalPrice: '75.00',
        available: true,
        maxQuantity: 2,
      }),
      expect.objectContaining({
        id: 2,
        finalPrice: '180.00',
        available: false,
        maxQuantity: 0,
      }),
    ]);

    const outOfStockProduct = presentProduct(
      {
        id: 2,
        stockMl: 5,
        discountPercent: 25,
        discountStartsAt: new Date('2026-12-01T00:00:00.000Z'),
        discountEndsAt: null,
        images: [],
        variants: [{ id: 3, ml: 10, price: new Prisma.Decimal('100.00') }],
      },
      now,
    );

    expect(outOfStockProduct.activeDiscountPercent).toBeNull();
    expect(outOfStockProduct.inStock).toBe(false);
    expect(outOfStockProduct.variants[0]).toMatchObject({
      finalPrice: '100.00',
      available: false,
      maxQuantity: 0,
    });
  });

  it('validates discount fields in CreateProductDto and UpdateProductDto', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const base = {
      name: 'Oud Wood',
      categoryId: 1,
      shopId: 2,
      variants: [{ ml: 10, price: 100 }],
    };

    await expect(
      pipe.transform(
        {
          ...base,
          discountPercent: 20,
          discountStartsAt: '2026-11-28T00:00:00.000Z',
          discountEndsAt: '2026-12-05T00:00:00.000Z',
        },
        { type: 'body', metatype: CreateProductDto },
      ),
    ).resolves.toMatchObject({ discountPercent: 20 });

    await expect(
      pipe.transform(
        { ...base, discountPercent: 0 },
        { type: 'body', metatype: CreateProductDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        { ...base, discountPercent: 100 },
        { type: 'body', metatype: CreateProductDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        { discountPercent: null, discountEndsAt: null },
        { type: 'body', metatype: UpdateProductDto },
      ),
    ).resolves.toMatchObject({ discountPercent: null, discountEndsAt: null });

    await expect(
      pipe.transform(
        { discountStartsAt: 'not-a-date' },
        { type: 'body', metatype: UpdateProductDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
