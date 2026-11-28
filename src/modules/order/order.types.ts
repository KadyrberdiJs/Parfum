import { Prisma } from '../../../generated/prisma/client';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { LoadedCart } from '../cart/cart.types';

// Browsers cap cookie Max-Age at 400 days; refreshed on every guest order action.
export const GUEST_ORDER_LIFETIME_MS = 400 * 24 * 60 * 60 * 1000;

export type OrderOwner = {
  user?: AuthUser;
  guestToken?: string;
};

export const orderInclude = {
  items: { orderBy: { id: 'asc' } },
} satisfies Prisma.OrderInclude;

export type LoadedOrder = Prisma.OrderGetPayload<{
  include: typeof orderInclude;
}>;
export type LoadedCartItem = LoadedCart['items'][number];
