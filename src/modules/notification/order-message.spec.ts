import {
  FulfillmentType,
  OrderStatus,
  Prisma,
} from '../../../generated/prisma/client';
import { LoadedOrder } from '../order/order.types';
import {
  escapeHtml,
  formatCancelledOrder,
  formatPlacedOrder,
} from './order-message';

function makeOrder(overrides: Partial<LoadedOrder> = {}): LoadedOrder {
  return {
    id: 77,
    shopId: 10,
    shopName: 'Shop 10',
    userId: null,
    guestTokenHash: null,
    fullName: 'Kemal',
    phone: '+99365123456',
    address: 'Magtymguly avenue 12',
    note: null,
    fulfillmentType: FulfillmentType.DELIVERY,
    status: OrderStatus.PENDING,
    itemsTotal: new Prisma.Decimal('70.00'),
    deliveryFee: new Prisma.Decimal('20.00'),
    giftPackageId: null,
    giftPackageName: null,
    giftPackageNameTk: null,
    giftPackageNameRu: null,
    giftFee: new Prisma.Decimal('0'),
    giftRecipient: null,
    giftMessage: null,
    total: new Prisma.Decimal('90.00'),
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [
      {
        id: 1,
        orderId: 77,
        productId: 100,
        variantId: 11,
        productName: 'Sauvage',
        brand: 'Dior',
        imageUrl: null,
        sku: 'SKU-11',
        ml: 10,
        quantity: 2,
        unitPrice: new Prisma.Decimal('35.00'),
        originalUnitPrice: null,
        discountPercent: null,
        lineTotal: new Prisma.Decimal('70.00'),
      },
    ],
    ...overrides,
  };
}

describe('order Telegram messages', () => {
  it('lists the customer, delivery address, items and totals of a new order', () => {
    const message = formatPlacedOrder(makeOrder());

    expect(message).toContain('<b>Новый заказ #77</b>');
    expect(message).toContain('Клиент: Kemal');
    expect(message).toContain('Телефон: +99365123456');
    expect(message).toContain('Доставка: Magtymguly avenue 12');
    expect(message).toContain('• Sauvage (Dior), 10 мл × 2 = 70.00 TMT');
    expect(message).toContain('Стоимость доставки: 20.00 TMT');
    expect(message).toContain('<b>Итого: 90.00 TMT</b>');
  });

  it('shows pickup, gift wrapping and the customer note when present', () => {
    const message = formatPlacedOrder(
      makeOrder({
        fulfillmentType: FulfillmentType.PICKUP,
        address: null,
        deliveryFee: new Prisma.Decimal('0'),
        giftPackageName: 'Velvet box',
        giftFee: new Prisma.Decimal('15.00'),
        giftRecipient: 'Ayna',
        giftMessage: 'Happy birthday',
        note: 'Call before arrival',
      }),
    );

    expect(message).toContain('Самовывоз');
    expect(message).not.toContain('Стоимость доставки');
    expect(message).toContain('Подарочная упаковка: Velvet box, 15.00 TMT');
    expect(message).toContain('Получатель: Ayna');
    expect(message).toContain('Пожелание: Happy birthday');
    expect(message).toContain('Комментарий: Call before arrival');
  });

  it('escapes customer input so Telegram HTML mode accepts the message', () => {
    const message = formatPlacedOrder(
      makeOrder({ fullName: '<b>Ann</b> & Co', note: 'a < b' }),
    );

    expect(message).toContain('Клиент: &lt;b&gt;Ann&lt;/b&gt; &amp; Co');
    expect(message).toContain('Комментарий: a &lt; b');
    expect(escapeHtml('&<>')).toBe('&amp;&lt;&gt;');
  });

  it('prefers the Russian gift package name when it exists', () => {
    const message = formatPlacedOrder(
      makeOrder({
        giftPackageName: 'Velvet box',
        giftPackageNameRu: 'Бархатная коробка',
      }),
    );

    expect(message).toContain('Подарочная упаковка: Бархатная коробка');
  });

  it('summarises a cancelled order', () => {
    expect(formatCancelledOrder(makeOrder())).toBe(
      [
        '<b>Заказ #77 отменён</b>',
        'Клиент: Kemal',
        'Телефон: +99365123456',
        'Итого: 90.00 TMT',
      ].join('\n'),
    );
  });
});
