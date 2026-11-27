import { Prisma } from '../../../generated/prisma/client';
import { ImageLink, withImageList } from '../image/image-links';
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

// Shapes a loaded product for API responses: flat image list plus stock availability per variant.
export function presentProduct<
  T extends {
    images: ImageLink[];
    stockMl: number;
    variants: { ml: number }[];
  },
>(product: T) {
  const withImages = withImageList(product);
  return {
    ...withImages,
    variants: withImages.variants.map((variant) => ({
      ...variant,
      available: product.stockMl >= variant.ml,
      maxQuantity: Math.floor(product.stockMl / variant.ml),
    })),
  };
}
