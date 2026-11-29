import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import type { Request, Response } from 'express';
import {
  FulfillmentType,
  OrderStatus,
  Prisma,
} from '../../../generated/prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { LoadedCart, LoadedVariant } from '../cart/cart.types';
import { OrderNotificationService } from '../notification/order-notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderQueryDto } from './dto/order-query.dto';
import { UpdateDeliveryFeeDto } from './dto/update-delivery-fee.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { OrderSession } from './order-session';
import { OrderService } from './order.service';
import { GUEST_ORDER_LIFETIME_MS } from './order.types';

const customer: AuthUser = { id: 5, username: 'buyer', role: 'CUSTOMER' };
const seller: AuthUser = { id: 1, username: 'seller', role: 'ADMIN' };
const guestToken = 'b'.repeat(64);
const guestTokenHash = createHash('sha256').update(guestToken).digest('hex');

function makeVariant(
  id: number,
  ml: number,
  price: string,
  shopId = 10,
  productId = 100,
  stockMl = 200,
): LoadedVariant {
  return {
    id,
    ml,
    price: new Prisma.Decimal(price),
    sku: `SKU-${id}`,
    productId,
    createdAt: new Date(),
    updatedAt: new Date(),
    product: {
      id: productId,
      name: `Perfume ${productId}`,
      slug: `perfume-${productId}`,
      brand: 'Dior',
      images: [{ image: { url: `/uploads/images/${productId}.avif` } }],
      shopId,
      isActive: true,
      stockMl,
      discountPercent: null,
      discountStartsAt: null,
      discountEndsAt: null,
      shop: { name: `Shop ${shopId}`, status: 'APPROVED' },
    },
  };
}

function makeCart(
  items: Array<{ variant: LoadedVariant; quantity: number }>,
  userId: number | null = customer.id,
): LoadedCart {
  return {
    id: 1,
    userId,
    guestTokenHash: userId ? null : guestTokenHash,
    expiresAt: userId ? null : new Date(Date.now() + 60_000),
    createdAt: new Date(),
    updatedAt: new Date(),
    items: items.map((entry, index) => ({
      id: index + 1,
      cartId: 1,
      variantId: entry.variant.id,
      quantity: entry.quantity,
      variant: entry.variant,
    })),
  };
}

describe('OrderService checkout, guest cookies, edits, delivery fees, and cancellations', () => {
  const db = {
    cart: { findUnique: jest.fn() },
    cartItem: { deleteMany: jest.fn() },
    product: { updateMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    stockMovement: { create: jest.fn() },
    stockCost: { findMany: jest.fn(), upsert: jest.fn() },
    stockCostMove: {
      create: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    payment: { count: jest.fn(), aggregate: jest.fn() },
    giftPackage: { findFirst: jest.fn() },
    order: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const orderNotifications = {
    notifyPlaced: jest.fn(),
    notifyCancelled: jest.fn(),
  };
  let service: OrderService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.$transaction.mockImplementation(
      (fn: (tx: unknown) => Promise<unknown>) => fn(db),
    );
    db.stockCost.findMany.mockResolvedValue([]);
    db.stockCostMove.findMany.mockResolvedValue([]);
    db.payment.count.mockResolvedValue(0);
    db.payment.aggregate.mockResolvedValue({ _sum: { amount: null } });
    db.product.updateMany.mockResolvedValue({ count: 1 });
    db.product.findUniqueOrThrow.mockResolvedValue({ stockMl: 120 });
    db.order.create.mockImplementation(
      ({
        data,
      }: {
        data: Record<string, unknown> & { items: { create: unknown[] } };
      }) =>
        Promise.resolve({
          id: 77,
          status: OrderStatus.PENDING,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
          items: (data.items.create as Array<Record<string, unknown>>).map(
            (item, idx) => ({
              id: idx + 1,
              orderId: 77,
              ...item,
            }),
          ),
        }),
    );
    service = new OrderService(
      db as unknown as PrismaService,
      orderNotifications as unknown as OrderNotificationService,
    );
  });

  it('splits multi-shop carts into separate shop orders with full item snapshots and 20 TMT delivery fee', async () => {
    const v1 = makeVariant(11, 10, '15.00', 10, 100, 100);
    const v2 = makeVariant(12, 30, '40.00', 10, 100, 100);
    const v3 = makeVariant(21, 50, '80.00', 20, 200, 150);
    db.cart.findUnique.mockResolvedValue(
      makeCart([
        { variant: v1, quantity: 2 },
        { variant: v2, quantity: 1 },
        { variant: v3, quantity: 1 },
      ]),
    );

    const { orders, guestOrderToken } = await service.placeOrder(
      { userId: customer.id },
      {
        fullName: 'Kemal',
        phone: '+99365123456',
        fulfillmentType: FulfillmentType.DELIVERY,
        address: 'Magtymguly avenue 12',
        note: 'Call before arrival',
      },
    );

    expect(guestOrderToken).toBeUndefined();
    expect(orders).toHaveLength(2);
    expect(orderNotifications.notifyPlaced).toHaveBeenCalledWith([77, 77]);
    expect(orders[0]).toMatchObject({
      shopId: 10,
      shopName: 'Shop 10',
      fullName: 'Kemal',
      phone: '+99365123456',
      address: 'Magtymguly avenue 12',
      note: 'Call before arrival',
      fulfillmentType: 'DELIVERY',
      itemsTotal: '70.00',
      deliveryFee: '20.00',
      total: '90.00',
      items: [
        {
          productId: 100,
          variantId: 11,
          productName: 'Perfume 100',
          brand: 'Dior',
          imageUrl: '/uploads/images/100.avif',
          sku: 'SKU-11',
          ml: 10,
          quantity: 2,
          unitPrice: '15.00',
          lineTotal: '30.00',
        },
        {
          productId: 100,
          variantId: 12,
          productName: 'Perfume 100',
          brand: 'Dior',
          imageUrl: '/uploads/images/100.avif',
          sku: 'SKU-12',
          ml: 30,
          quantity: 1,
          unitPrice: '40.00',
          lineTotal: '40.00',
        },
      ],
    });
    expect(orders[1]).toMatchObject({
      shopId: 20,
      shopName: 'Shop 20',
      itemsTotal: '80.00',
      deliveryFee: '20.00',
      total: '100.00',
    });

    expect(db.product.updateMany).toHaveBeenCalledWith({
      where: { id: 100, stockMl: { gte: 50 } },
      data: { stockMl: { increment: -50 } },
    });
    expect(db.product.updateMany).toHaveBeenCalledWith({
      where: { id: 200, stockMl: { gte: 50 } },
      data: { stockMl: { increment: -50 } },
    });
    expect(db.stockMovement.create).toHaveBeenCalledTimes(2);
    expect(db.cartItem.deleteMany).toHaveBeenCalledWith({
      where: { cartId: 1 },
    });
  });

  it('creates a guest order token, stores only its SHA-256 hash, and hides the hash from responses', async () => {
    const v1 = makeVariant(11, 10, '25.00');
    db.cart.findUnique.mockResolvedValue(
      makeCart([{ variant: v1, quantity: 1 }], null),
    );

    const result = await service.placeOrder(
      { guestToken },
      {
        fullName: 'Aylar',
        phone: '+99361112233',
        fulfillmentType: FulfillmentType.PICKUP,
      },
    );

    expect(result.guestOrderToken).toMatch(/^[a-f0-9]{64}$/);
    const expectedHash = createHash('sha256')
      .update(result.guestOrderToken!)
      .digest('hex');
    const [createCall] = db.order.create.mock.calls as Array<
      [{ data: { userId: number | null; guestTokenHash: string | null } }]
    >;
    expect(createCall[0].data).toMatchObject({
      userId: null,
      guestTokenHash: expectedHash,
    });
    expect('guestTokenHash' in result.orders[0]).toBe(false);
    expect(JSON.stringify(result.orders[0])).not.toContain(
      result.guestOrderToken!,
    );
  });

  it('reuses an existing valid guest order token so repeat orders stay grouped', async () => {
    const v1 = makeVariant(11, 10, '25.00');
    db.cart.findUnique.mockResolvedValue(
      makeCart([{ variant: v1, quantity: 1 }], null),
    );

    const result = await service.placeOrder(
      { guestToken },
      {
        fullName: 'Aylar',
        phone: '+99361112233',
        fulfillmentType: FulfillmentType.PICKUP,
      },
      guestToken,
    );

    expect(result.guestOrderToken).toBe(guestToken);
    const [createCall] = db.order.create.mock.calls as Array<
      [{ data: { guestTokenHash: string | null } }]
    >;
    expect(createCall[0].data.guestTokenHash).toBe(guestTokenHash);
  });

  it('sets deliveryFee to 0.00 on PICKUP orders', async () => {
    const v1 = makeVariant(11, 10, '25.00');
    db.cart.findUnique.mockResolvedValue(
      makeCart([{ variant: v1, quantity: 2 }]),
    );

    const {
      orders: [order],
    } = await service.placeOrder(
      { userId: customer.id },
      {
        fullName: 'Kemal',
        phone: '+99365123456',
        fulfillmentType: FulfillmentType.PICKUP,
      },
    );

    expect(order).toMatchObject({
      fulfillmentType: 'PICKUP',
      address: null,
      itemsTotal: '50.00',
      discountTotal: '0.00',
      deliveryFee: '0.00',
      total: '50.00',
    });
  });

  it('freezes active product discounts on order item snapshots and computes discountTotal', async () => {
    const v1 = makeVariant(11, 10, '100.00', 10, 100, 100);
    v1.product.discountPercent = 20;
    db.cart.findUnique.mockResolvedValue(
      makeCart([{ variant: v1, quantity: 2 }]),
    );

    const {
      orders: [order],
    } = await service.placeOrder(
      { userId: customer.id },
      {
        fullName: 'Kemal',
        phone: '+99365123456',
        fulfillmentType: FulfillmentType.PICKUP,
      },
    );

    expect(order).toMatchObject({
      itemsTotal: '160.00',
      discountTotal: '40.00',
      deliveryFee: '0.00',
      total: '160.00',
      items: [
        expect.objectContaining({
          unitPrice: '80.00',
          originalUnitPrice: '100.00',
          discountPercent: 20,
          lineTotal: '160.00',
        }),
      ],
    });
  });

  it('returns guest orders by cookie token hash and returns empty list when no identity exists', async () => {
    expect(await service.findMyOrders({})).toEqual([]);
    expect(db.order.findMany).not.toHaveBeenCalled();

    db.order.findMany.mockResolvedValue([]);
    await service.findMyOrders({ guestToken });
    expect(db.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: null, guestTokenHash },
      }),
    );
  });

  it('lets a guest change delivery type and gift package on a PENDING order and recalculates total', async () => {
    const pendingOrder = {
      id: 77,
      shopId: 10,
      userId: null,
      guestTokenHash,
      status: OrderStatus.PENDING,
      fulfillmentType: FulfillmentType.DELIVERY,
      address: 'Magtymguly 12',
      itemsTotal: new Prisma.Decimal('60.00'),
      deliveryFee: new Prisma.Decimal('20.00'),
      giftPackageId: null,
      giftPackageName: null,
      giftPackageNameTk: null,
      giftPackageNameRu: null,
      giftFee: new Prisma.Decimal('0.00'),
      giftRecipient: null,
      giftMessage: null,
      total: new Prisma.Decimal('80.00'),
      items: [],
    };
    db.order.findFirst.mockResolvedValue(pendingOrder);
    db.giftPackage.findFirst.mockResolvedValue({
      id: 4,
      name: 'Velvet Box',
      nameTk: 'Mahmal guty',
      nameRu: 'Бархатная коробка',
      price: new Prisma.Decimal('50.00'),
    });
    db.order.update.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ ...pendingOrder, ...data }),
    );

    const updated = await service.updateMyOrder(
      77,
      { guestToken },
      {
        fulfillmentType: FulfillmentType.PICKUP,
        giftPackageId: 4,
        giftRecipient: 'Aylar',
        giftMessage: 'Happy birthday',
      },
    );

    expect(updated).toMatchObject({
      fulfillmentType: 'PICKUP',
      address: null,
      deliveryFee: '0.00',
      giftPackageId: 4,
      giftPackageName: 'Velvet Box',
      giftFee: '50.00',
      giftRecipient: 'Aylar',
      giftMessage: 'Happy birthday',
      total: '110.00',
    });
  });

  it('lets a customer remove gift wrapping and switch from PICKUP to DELIVERY with an address', async () => {
    const pendingOrder = {
      id: 77,
      shopId: 10,
      userId: customer.id,
      guestTokenHash: null,
      status: OrderStatus.PENDING,
      fulfillmentType: FulfillmentType.PICKUP,
      address: null,
      itemsTotal: new Prisma.Decimal('60.00'),
      deliveryFee: new Prisma.Decimal('0.00'),
      giftPackageId: 4,
      giftPackageName: 'Velvet Box',
      giftPackageNameTk: 'Mahmal guty',
      giftPackageNameRu: 'Бархатная коробка',
      giftFee: new Prisma.Decimal('50.00'),
      giftRecipient: 'Aylar',
      giftMessage: 'Hi',
      total: new Prisma.Decimal('110.00'),
      items: [],
    };
    db.order.findFirst.mockResolvedValue(pendingOrder);
    db.order.update.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ ...pendingOrder, ...data }),
    );

    await expect(
      service.updateMyOrder(
        77,
        { user: customer },
        { fulfillmentType: FulfillmentType.DELIVERY },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const updated = await service.updateMyOrder(
      77,
      { user: customer },
      {
        fulfillmentType: FulfillmentType.DELIVERY,
        address: 'Bitarap Turkmenistan 5',
        giftPackageId: null,
      },
    );

    expect(updated).toMatchObject({
      fulfillmentType: 'DELIVERY',
      address: 'Bitarap Turkmenistan 5',
      deliveryFee: '20.00',
      giftPackageId: null,
      giftPackageName: null,
      giftFee: '0.00',
      giftRecipient: null,
      giftMessage: null,
      total: '80.00',
    });
  });

  it('blocks customer edits and cancellations once the order is confirmed', async () => {
    db.order.findFirst.mockResolvedValue({
      id: 77,
      status: OrderStatus.CONFIRMED,
      items: [],
    });

    await expect(
      service.updateMyOrder(
        77,
        { guestToken },
        { fulfillmentType: FulfillmentType.PICKUP },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.cancelMyOrder(77, { guestToken }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.product.updateMany).not.toHaveBeenCalled();
    expect(orderNotifications.notifyCancelled).not.toHaveBeenCalled();
  });

  it('lets a guest cancel a PENDING order and restores stock with null actorId', async () => {
    const pendingOrder = {
      id: 77,
      shopId: 10,
      userId: null,
      guestTokenHash,
      status: OrderStatus.PENDING,
      fulfillmentType: FulfillmentType.DELIVERY,
      itemsTotal: new Prisma.Decimal('70.00'),
      deliveryFee: new Prisma.Decimal('20.00'),
      total: new Prisma.Decimal('90.00'),
      items: [
        {
          id: 1,
          orderId: 77,
          productId: 100,
          variantId: 11,
          productName: 'Perfume 100',
          brand: 'Dior',
          imageUrl: null,
          sku: 'SKU-11',
          ml: 20,
          quantity: 2,
          unitPrice: new Prisma.Decimal('35.00'),
          lineTotal: new Prisma.Decimal('70.00'),
        },
      ],
    };
    db.order.findFirst.mockResolvedValue(pendingOrder);
    db.order.update.mockResolvedValue({
      ...pendingOrder,
      status: OrderStatus.CANCELLED,
    });

    const cancelled = await service.cancelMyOrder(77, { guestToken });
    expect(cancelled.status).toBe('CANCELLED');
    expect(orderNotifications.notifyCancelled).toHaveBeenCalledWith(77);
    expect(db.product.updateMany).toHaveBeenCalledWith({
      where: { id: 100, stockMl: { lte: 2147483647 - 40 } },
      data: { stockMl: { increment: 40 } },
    });
    expect(db.stockMovement.create).toHaveBeenCalledWith({
      data: {
        productId: 100,
        type: 'RETURN',
        deltaMl: 40,
        balanceMl: 120,
        actorId: null,
        note: 'Order #77 cancelled',
      },
    });
  });

  it('claims guest orders onto a customer account when signing in', async () => {
    db.order.updateMany.mockResolvedValue({ count: 2 });
    const result = await service.claimGuestOrders(customer.id, guestToken);
    expect(result).toEqual({ claimed: 2 });
    expect(db.order.updateMany).toHaveBeenCalledWith({
      where: { userId: null, guestTokenHash },
      data: { userId: customer.id, guestTokenHash: null },
    });
  });

  it('rejects empty carts and stock conflicts before deducting stock', async () => {
    db.cart.findUnique.mockResolvedValue(null);
    await expect(
      service.placeOrder(
        { userId: customer.id },
        {
          fullName: 'Kemal',
          phone: '+99365123456',
          fulfillmentType: FulfillmentType.PICKUP,
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const lowStockVariant = makeVariant(11, 50, '25.00', 10, 100, 30);
    db.cart.findUnique.mockResolvedValue(
      makeCart([{ variant: lowStockVariant, quantity: 1 }]),
    );
    await expect(
      service.placeOrder(
        { userId: customer.id },
        {
          fullName: 'Kemal',
          phone: '+99365123456',
          fulfillmentType: FulfillmentType.PICKUP,
        },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.product.updateMany).not.toHaveBeenCalled();
    expect(orderNotifications.notifyPlaced).not.toHaveBeenCalled();
  });

  it('allows shop owner to adjust delivery fee (20+ TMT) and recalculates total', async () => {
    db.order.findFirst.mockResolvedValue({
      id: 77,
      shopId: 10,
      status: OrderStatus.PENDING,
      fulfillmentType: FulfillmentType.DELIVERY,
      itemsTotal: new Prisma.Decimal('70.00'),
      deliveryFee: new Prisma.Decimal('20.00'),
      total: new Prisma.Decimal('90.00'),
      items: [],
    });
    db.order.update.mockImplementation(
      ({
        data,
      }: {
        data: { deliveryFee: Prisma.Decimal; total: Prisma.Decimal };
      }) =>
        Promise.resolve({
          id: 77,
          shopId: 10,
          status: OrderStatus.PENDING,
          fulfillmentType: FulfillmentType.DELIVERY,
          itemsTotal: new Prisma.Decimal('70.00'),
          deliveryFee: data.deliveryFee,
          total: data.total,
          items: [],
        }),
    );

    const updated = await service.updateDeliveryFee(77, 35, seller);
    expect(updated.deliveryFee).toBe('35.00');
    expect(updated.total).toBe('105.00');
  });

  it('restores product stockMl and records RETURN movement when order is cancelled by admin', async () => {
    const existingOrder = {
      id: 77,
      shopId: 10,
      status: OrderStatus.PENDING,
      fulfillmentType: FulfillmentType.DELIVERY,
      itemsTotal: new Prisma.Decimal('70.00'),
      deliveryFee: new Prisma.Decimal('20.00'),
      total: new Prisma.Decimal('90.00'),
      items: [
        {
          id: 1,
          orderId: 77,
          productId: 100,
          variantId: 11,
          productName: 'Perfume 100',
          brand: 'Dior',
          imageUrl: null,
          sku: 'SKU-11',
          ml: 10,
          quantity: 2,
          unitPrice: new Prisma.Decimal('15.00'),
          lineTotal: new Prisma.Decimal('30.00'),
        },
        {
          id: 2,
          orderId: 77,
          productId: 100,
          variantId: 12,
          productName: 'Perfume 100',
          brand: 'Dior',
          imageUrl: null,
          sku: 'SKU-12',
          ml: 30,
          quantity: 1,
          unitPrice: new Prisma.Decimal('40.00'),
          lineTotal: new Prisma.Decimal('40.00'),
        },
      ],
    };
    db.order.findFirst.mockResolvedValue(existingOrder);
    db.order.update.mockResolvedValue({
      ...existingOrder,
      status: OrderStatus.CANCELLED,
    });

    const cancelled = await service.updateStatus(
      77,
      OrderStatus.CANCELLED,
      seller,
    );
    expect(cancelled.status).toBe('CANCELLED');
    expect(orderNotifications.notifyCancelled).toHaveBeenCalledWith(77);
    expect(db.product.updateMany).toHaveBeenCalledWith({
      where: { id: 100, stockMl: { lte: 2147483647 - 50 } },
      data: { stockMl: { increment: 50 } },
    });
    expect(db.stockMovement.create).toHaveBeenCalledWith({
      data: {
        productId: 100,
        type: 'RETURN',
        deltaMl: 50,
        balanceMl: 120,
        actorId: seller.id,
        note: 'Order #77 cancelled',
      },
    });
  });

  it('records the cost of goods sold for every placed order line', async () => {
    const variant = makeVariant(11, 10, '15.00');
    db.cart.findUnique.mockResolvedValue(makeCart([{ variant, quantity: 2 }]));
    db.stockCost.findMany.mockResolvedValue([
      { productId: 100, quantityMl: 200, value: new Prisma.Decimal('100.00') },
    ]);

    await service.placeOrder(
      { userId: customer.id },
      {
        fullName: 'Aman Amanov',
        phone: '+99365000000',
        fulfillmentType: FulfillmentType.PICKUP,
      },
    );

    expect(db.stockCostMove.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          productId: 100,
          source: 'ORDER',
          quantityMl: -20,
          value: new Prisma.Decimal('-10.00'),
        }),
      ],
    });
  });

  it('refuses to cancel an order that still has live payments', async () => {
    db.order.findFirst.mockResolvedValue({
      id: 77,
      shopId: 10,
      status: OrderStatus.CONFIRMED,
      items: [],
    });
    db.payment.count.mockResolvedValue(1);

    await expect(
      service.updateStatus(77, OrderStatus.CANCELLED, seller),
    ).rejects.toThrow('Void the payments of this order first');
    expect(db.product.updateMany).not.toHaveBeenCalled();
  });

  it('refuses a delivery fee that would push the total below what was paid', async () => {
    db.order.findFirst.mockResolvedValue({
      id: 77,
      shopId: 10,
      status: OrderStatus.CONFIRMED,
      fulfillmentType: FulfillmentType.DELIVERY,
      itemsTotal: new Prisma.Decimal('70.00'),
      deliveryFee: new Prisma.Decimal('40.00'),
      giftFee: new Prisma.Decimal('0'),
      total: new Prisma.Decimal('110.00'),
      items: [],
    });
    db.payment.aggregate.mockResolvedValue({
      _sum: { amount: new Prisma.Decimal('110.00') },
    });

    await expect(service.updateDeliveryFee(77, 20, seller)).rejects.toThrow(
      'The new total is less than what was already paid',
    );
    expect(db.order.update).not.toHaveBeenCalled();
  });

  it('rejects changing status of a completed or already cancelled order', async () => {
    db.order.findFirst.mockResolvedValue({
      id: 77,
      status: OrderStatus.CANCELLED,
      items: [],
    });
    await expect(
      service.updateStatus(77, OrderStatus.CONFIRMED, seller),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.product.updateMany).not.toHaveBeenCalled();
  });

  it('does not notify again when an already cancelled order is set to CANCELLED', async () => {
    const cancelledOrder = {
      id: 77,
      status: OrderStatus.CANCELLED,
      itemsTotal: new Prisma.Decimal('30.00'),
      deliveryFee: new Prisma.Decimal('0'),
      total: new Prisma.Decimal('30.00'),
      items: [],
    };
    db.order.findFirst.mockResolvedValue(cancelledOrder);
    db.order.update.mockResolvedValue(cancelledOrder);

    await service.updateStatus(77, OrderStatus.CANCELLED, seller);

    expect(orderNotifications.notifyCancelled).not.toHaveBeenCalled();
  });

  it('validates CreateOrderDto, UpdateOrderDto, and UpdateDeliveryFeeDto via ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    await expect(
      pipe.transform(
        {
          fullName: 'Kemal',
          phone: '+99365123456',
          fulfillmentType: 'DELIVERY',
        },
        { type: 'body', metatype: CreateOrderDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        {
          fullName: 'Kemal',
          phone: '+99365123456',
          fulfillmentType: 'PICKUP',
        },
        { type: 'body', metatype: CreateOrderDto },
      ),
    ).resolves.toMatchObject({
      fullName: 'Kemal',
      fulfillmentType: 'PICKUP',
    });

    await expect(
      pipe.transform(
        { fulfillmentType: 'PICKUP', giftPackageId: null, address: null },
        { type: 'body', metatype: UpdateOrderDto },
      ),
    ).resolves.toMatchObject({
      fulfillmentType: 'PICKUP',
      giftPackageId: null,
      address: null,
    });

    await expect(
      pipe.transform(
        { deliveryFee: 19.99 },
        { type: 'body', metatype: UpdateDeliveryFeeDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        { deliveryFee: 20 },
        { type: 'body', metatype: UpdateDeliveryFeeDto },
      ),
    ).resolves.toEqual({ deliveryFee: 20 });
  });

  it('adds the chosen gift wrapping to the total and keeps a snapshot of it', async () => {
    db.cart.findUnique.mockResolvedValue(
      makeCart([{ variant: makeVariant(11, 10, '25.00'), quantity: 2 }]),
    );
    db.giftPackage.findFirst.mockResolvedValue({
      id: 3,
      name: 'Signature gift',
      nameTk: 'Aýratyn sowgat',
      nameRu: null,
      price: new Prisma.Decimal('70.00'),
    });

    const {
      orders: [order],
    } = await service.placeOrder(
      { userId: customer.id },
      {
        fullName: 'Kemal',
        phone: '+99365123456',
        fulfillmentType: FulfillmentType.DELIVERY,
        address: 'Magtymguly avenue 12',
        giftPackageId: 3,
        giftRecipient: 'Aylar',
        giftMessage: 'Happy birthday',
      },
    );

    expect(db.giftPackage.findFirst).toHaveBeenCalledWith({
      where: { id: 3, isActive: true },
      select: {
        id: true,
        name: true,
        nameTk: true,
        nameRu: true,
        price: true,
      },
    });
    expect(order).toMatchObject({
      giftPackageId: 3,
      giftPackageName: 'Signature gift',
      giftPackageNameTk: 'Aýratyn sowgat',
      giftPackageNameRu: null,
      giftRecipient: 'Aylar',
      giftMessage: 'Happy birthday',
      itemsTotal: '50.00',
      giftFee: '70.00',
      deliveryFee: '20.00',
      total: '140.00',
    });
  });

  it('rejects a retired gift package before any stock is deducted', async () => {
    db.cart.findUnique.mockResolvedValue(
      makeCart([{ variant: makeVariant(11, 10, '25.00'), quantity: 1 }]),
    );
    db.giftPackage.findFirst.mockResolvedValue(null);

    await expect(
      service.placeOrder(
        { userId: customer.id },
        {
          fullName: 'Kemal',
          phone: '+99365123456',
          fulfillmentType: FulfillmentType.PICKUP,
          giftPackageId: 9,
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.product.updateMany).not.toHaveBeenCalled();
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it('keeps the gift fee when the delivery fee changes', async () => {
    const order = {
      id: 77,
      shopId: 10,
      status: OrderStatus.CONFIRMED,
      fulfillmentType: FulfillmentType.DELIVERY,
      itemsTotal: new Prisma.Decimal('50.00'),
      giftFee: new Prisma.Decimal('70.00'),
      deliveryFee: new Prisma.Decimal('20.00'),
      total: new Prisma.Decimal('140.00'),
      items: [],
    };
    db.order.findFirst.mockResolvedValue(order);
    db.order.update.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ ...order, ...data }),
    );

    const updated = await service.updateDeliveryFee(77, 40, seller);
    expect(updated).toMatchObject({
      giftFee: '70.00',
      deliveryFee: '40.00',
      total: '160.00',
    });
  });

  it('lets shop managers filter their orders by status', async () => {
    db.order.findMany.mockResolvedValue([]);
    await service.findManaged(
      seller,
      Object.assign(new OrderQueryDto(), { status: OrderStatus.PENDING }),
    );
    expect(db.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [{ shop: { ownerId: seller.id } }, { status: 'PENDING' }],
        },
      }),
    );
  });

  it('throws NotFoundException when a user or guest requests an inaccessible order', async () => {
    db.order.findFirst.mockResolvedValue(null);
    await expect(
      service.findOne(77, { user: customer }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.findOne(77, {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('sets long-lived HttpOnly guest order cookie and rejects malformed tokens', () => {
    const session = new OrderSession(
      new ConfigService({ NODE_ENV: 'production' }),
    );
    const response = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };
    session.saveGuestToken(response as unknown as Response, guestToken);
    expect(response.cookie).toHaveBeenCalledWith(
      '__Host-guest_orders',
      guestToken,
      {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: GUEST_ORDER_LIFETIME_MS,
      },
    );
    expect(
      session.readGuestToken({
        cookies: { '__Host-guest_orders': 'invalid' },
      } as unknown as Request),
    ).toBeUndefined();
  });
});
