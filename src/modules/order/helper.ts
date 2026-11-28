import { Prisma } from '../../../generated/prisma/client';
import { LoadedCartItem, LoadedOrder } from './order.types';

// Groups cart items by shop to support multi-vendor order splitting.
export function groupItemsByShop(items: LoadedCartItem[]) {
  const byShop = new Map<number, LoadedCartItem[]>();
  for (const item of items) {
    const shopId = item.variant.product.shopId;
    const list = byShop.get(shopId) ?? [];
    list.push(item);
    byShop.set(shopId, list);
  }
  return byShop;
}

// Orders created before gift wrapping existed carry no gift fee.
export function giftFeeOf(order: Pick<LoadedOrder, 'giftFee'>) {
  return (order.giftFee as Prisma.Decimal | undefined) ?? new Prisma.Decimal(0);
}

// Formats decimal currency fields to 2-decimal strings for API responses.
export function presentOrder(order: LoadedOrder) {
  const { guestTokenHash, ...publicOrder } = order;
  void guestTokenHash;
  const discountTotal = order.items.reduce((sum, item) => {
    if (!item.originalUnitPrice) return sum;
    const itemSavings = item.originalUnitPrice
      .minus(item.unitPrice)
      .mul(item.quantity);
    return sum.plus(itemSavings);
  }, new Prisma.Decimal(0));
  return {
    ...publicOrder,
    itemsTotal: order.itemsTotal.toFixed(2),
    discountTotal: discountTotal.toFixed(2),
    deliveryFee: order.deliveryFee.toFixed(2),
    giftFee: giftFeeOf(order).toFixed(2),
    total: order.total.toFixed(2),
    items: order.items.map((item) => ({
      ...item,
      unitPrice: item.unitPrice.toFixed(2),
      originalUnitPrice: item.originalUnitPrice
        ? item.originalUnitPrice.toFixed(2)
        : null,
      discountPercent: item.discountPercent ?? null,
      lineTotal: item.lineTotal.toFixed(2),
    })),
  };
}
