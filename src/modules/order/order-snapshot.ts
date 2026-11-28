import {
  calculateDiscountedPrice,
  getActiveDiscountPercent,
} from '../product/product-discount';
import { LoadedCartItem } from './order.types';

// Creates a frozen snapshot of a cart item at checkout time.
export function buildItemSnapshot(item: LoadedCartItem, now = new Date()) {
  const { variant } = item;
  const discountPercent = getActiveDiscountPercent(variant.product, now);
  const unitPrice = calculateDiscountedPrice(variant.price, discountPercent);
  const lineTotal = unitPrice.mul(item.quantity);
  return {
    productId: variant.productId,
    variantId: variant.id,
    productName: variant.product.name,
    brand: variant.product.brand,
    imageUrl: variant.product.images[0]?.image.url ?? null,
    sku: variant.sku,
    ml: variant.ml,
    quantity: item.quantity,
    unitPrice,
    originalUnitPrice: discountPercent ? variant.price : null,
    discountPercent,
    lineTotal,
  };
}
