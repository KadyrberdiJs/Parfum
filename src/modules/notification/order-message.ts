import { FulfillmentType, Prisma } from '../../../generated/prisma/client';
import { LoadedOrder } from '../order/order.types';

type OrderItem = LoadedOrder['items'][number];

export function formatPlacedOrder(order: LoadedOrder) {
  const lines = [
    `<b>Новый заказ #${order.id}</b>`,
    `Клиент: ${escapeHtml(order.fullName)}`,
    `Телефон: ${escapeHtml(order.phone)}`,
    describeFulfillment(order),
    '',
    '<b>Товары</b>',
    ...order.items.map((item) => describeItem(item)),
    ...describeGift(order),
  ];
  if (order.note) lines.push('', `Комментарий: ${escapeHtml(order.note)}`);
  lines.push('', ...describeTotals(order));
  return lines.join('\n');
}

export function formatCancelledOrder(order: LoadedOrder) {
  return [
    `<b>Заказ #${order.id} отменён</b>`,
    `Клиент: ${escapeHtml(order.fullName)}`,
    `Телефон: ${escapeHtml(order.phone)}`,
    `Итого: ${formatMoney(order.total)}`,
  ].join('\n');
}

// Telegram's HTML mode rejects the whole message on a stray <, > or &.
export function escapeHtml(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function describeFulfillment(order: LoadedOrder) {
  if (order.fulfillmentType === FulfillmentType.PICKUP) return 'Самовывоз';
  return `Доставка: ${escapeHtml(order.address ?? '')}`;
}

function describeItem(item: OrderItem) {
  const brand = item.brand ? ` (${escapeHtml(item.brand)})` : '';
  return `• ${escapeHtml(item.productName)}${brand}, ${item.ml} мл × ${item.quantity} = ${formatMoney(item.lineTotal)}`;
}

function describeGift(order: LoadedOrder) {
  const giftName = order.giftPackageNameRu || order.giftPackageName;
  if (!giftName) return [];
  const lines = [
    '',
    `Подарочная упаковка: ${escapeHtml(giftName)}, ${formatMoney(order.giftFee)}`,
  ];
  if (order.giftRecipient) {
    lines.push(`Получатель: ${escapeHtml(order.giftRecipient)}`);
  }
  if (order.giftMessage) {
    lines.push(`Пожелание: ${escapeHtml(order.giftMessage)}`);
  }
  return lines;
}

function describeTotals(order: LoadedOrder) {
  const lines = [`Сумма товаров: ${formatMoney(order.itemsTotal)}`];
  if (order.fulfillmentType === FulfillmentType.DELIVERY) {
    lines.push(`Стоимость доставки: ${formatMoney(order.deliveryFee)}`);
  }
  lines.push(`<b>Итого: ${formatMoney(order.total)}</b>`);
  return lines;
}

function formatMoney(amount: Prisma.Decimal) {
  return `${amount.toFixed(2)} TMT`;
}
