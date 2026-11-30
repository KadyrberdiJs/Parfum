import { Prisma } from '../../../generated/prisma/client';

export const MAX_IMAGES_PER_OWNER = 20;

export const publicImageFields = {
  id: true,
  url: true,
  detailUrl: true,
  cardUrl: true,
} satisfies Prisma.ImageSelect;

export type ImageLink = {
  image: Prisma.ImageGetPayload<{ select: typeof publicImageFields }>;
};

// Replaces an owner's join-table rows with a plain list of images for API responses.
export function withImageList<T extends { images: ImageLink[] }>(owner: T) {
  return { ...owner, images: owner.images.map((link) => link.image) };
}

// For owners with fixed image slots (position 0 = primary, 1 = secondary).
export const slotImages = {
  orderBy: { position: 'asc' },
  select: { position: true, image: { select: publicImageFields } },
} as const;

export type SlotImageLink = ImageLink & { position: number };

export function imageAt(links: SlotImageLink[], position: number) {
  return links.find((link) => link.position === position)?.image ?? null;
}
