import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '../../../generated/prisma/client';
import { AuthUser } from '../decorators/current-user.decorator';

export function ownedProductWhere(user: AuthUser): Prisma.ProductWhereInput {
  if (user.role === UserRole.SUPER_ADMIN) {
    return {};
  }
  return { shop: { ownerId: user.id } };
}

export function ownedShopWhere(user: AuthUser): Prisma.ShopWhereInput {
  if (user.role === UserRole.SUPER_ADMIN) return {};
  return { ownerId: user.id };
}

export function ownedOrderWhere(user: AuthUser): Prisma.OrderWhereInput {
  if (user.role === UserRole.SUPER_ADMIN) return {};
  return { shop: { ownerId: user.id } };
}

export function ownedByShopWhere(user: AuthUser): {
  shop?: Prisma.ShopWhereInput;
} {
  if (user.role === UserRole.SUPER_ADMIN) return {};
  return { shop: { ownerId: user.id } };
}

export async function resolveManagedShopId(
  transaction: Prisma.TransactionClient,
  user: AuthUser,
  shopId?: number,
) {
  if (user.role === UserRole.SUPER_ADMIN) {
    if (!shopId) throw new BadRequestException('shopId is required');
    const shop = await transaction.shop.findUnique({
      where: { id: shopId },
      select: { id: true },
    });
    if (!shop) throw new NotFoundException('Shop not found');
    return shop.id;
  }
  const shop = await transaction.shop.findFirst({
    where: { ownerId: user.id, ...(shopId ? { id: shopId } : {}) },
    select: { id: true },
  });
  if (!shop) throw new ForbiddenException('You do not own this shop');
  return shop.id;
}
