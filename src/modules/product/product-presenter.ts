import { Prisma } from '../../../generated/prisma/client';
import { ImageLink, withImageList } from '../image/image-links';
import {
  calculateDiscountedPrice,
  DiscountSchedule,
  getActiveDiscountPercent,
} from './product-discount';
import { orderedImages } from './product-image.service';

// What the storefront needs to draw a product card or page.
export const publicProductInclude = {
  variants: { orderBy: { ml: 'asc' } },
  category: true,
  images: orderedImages,
} satisfies Prisma.ProductInclude;

// Only active products of approved shops are visible to customers.
export const publicProductWhere = {
  isActive: true,
  shop: { status: 'APPROVED' },
} satisfies Prisma.ProductWhereInput;

// Shapes a loaded product for API responses: flat image list, stock availability, and active discount pricing.
export function presentProduct<
  T extends DiscountSchedule & {
    images: ImageLink[];
    stockMl: number;
    variants: { ml: number; price?: Prisma.Decimal }[];
  },
>(product: T, now = new Date()) {
  const withImages = withImageList(product);
  const activeDiscountPercent = getActiveDiscountPercent(product, now);
  const variants = withImages.variants.map((variant) => {
    const finalPrice =
      variant.price !== undefined
        ? calculateDiscountedPrice(
            variant.price,
            activeDiscountPercent,
          ).toFixed(2)
        : undefined;
    return {
      ...variant,
      ...(finalPrice !== undefined ? { finalPrice } : {}),
      available: product.stockMl >= variant.ml,
      maxQuantity: Math.floor(product.stockMl / variant.ml),
    };
  });
  return {
    ...withImages,
    activeDiscountPercent,
    inStock: variants.some((variant) => variant.available),
    variants,
  };
}
