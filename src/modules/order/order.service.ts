import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import {
  FulfillmentType,
  OrderStatus,
  Prisma,
} from '../../../generated/prisma/client';
import { ownedOrderWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PaginationDto } from '../../common/pagination.dto';
import {
  cartInclude,
  CartOwner,
  isValidGuestToken,
  LoadedCart,
} from '../cart/cart.types';
import { stockConflicts } from '../cart/cart-stock';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderQueryDto } from './dto/order-query.dto';
import { MIN_DELIVERY_FEE_TMT } from './dto/update-delivery-fee.dto';
import { giftFeeOf, groupItemsByShop, presentOrder } from './helper';
import { buildItemSnapshot } from './order-snapshot';
import { deductCartStock, returnOrderStock } from './order-stock';
import { LoadedOrder, orderInclude } from './order.types';

type GiftChoice = {
  id: number;
  name: string;
  nameTk: string | null;
  nameRu: string | null;
  price: Prisma.Decimal;
};

@Injectable()
export class OrderService {
  constructor(private readonly prisma: PrismaService) {}

  // Places orders from the active cart, deducts stock, and clears the cart.
  placeOrder(owner: CartOwner, dto: CreateOrderDto) {
    return this.transaction(async (transaction) => {
      const cart = await this.requireNonEmptyCart(transaction, owner);
      this.ensureCartAvailable(cart);
      const gift = await this.findGiftPackage(transaction, dto.giftPackageId);
      await deductCartStock(transaction, cart, owner.userId);
      const orders = await this.createShopOrders(
        transaction,
        cart,
        owner.userId,
        dto,
        gift,
      );
      await transaction.cartItem.deleteMany({ where: { cartId: cart.id } });
      return orders.map((order) => presentOrder(order));
    });
  }

  // Returns all orders belonging to the authenticated customer.
  async findMyOrders(
    user: AuthUser,
    query: PaginationDto = new PaginationDto(),
  ) {
    const orders = await this.prisma.order.findMany({
      where: { userId: user.id },
      include: orderInclude,
      skip: query.skip,
      take: query.limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return orders.map((order) => presentOrder(order));
  }

  // Returns orders belonging to the seller's shops for store management.
  async findManaged(
    user: AuthUser,
    query: OrderQueryDto = new OrderQueryDto(),
  ) {
    const orders = await this.prisma.order.findMany({
      where: {
        AND: [
          ownedOrderWhere(user),
          query.status ? { status: query.status } : {},
        ],
      },
      include: orderInclude,
      skip: query.skip,
      take: query.limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return orders.map((order) => presentOrder(order));
  }

  // Returns a single order if the user owns it or manages its shop.
  async findOne(id: number, user: AuthUser) {
    const order = await this.prisma.order.findFirst({
      where: { id, AND: [this.accessibleOrderWhere(user)] },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException(`Order with id:${id} not found!`);
    return presentOrder(order);
  }

  // Updates order status and restores perfume stock when cancelled.
  updateStatus(id: number, status: OrderStatus, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const order = await this.findManagedOrder(transaction, id, user);
      this.ensureValidTransition(order.status, status);
      if (
        status === OrderStatus.CANCELLED &&
        order.status !== OrderStatus.CANCELLED
      ) {
        await returnOrderStock(transaction, order, user.id);
      }
      const updated = await transaction.order.update({
        where: { id: order.id },
        data: { status },
        include: orderInclude,
      });
      return presentOrder(updated);
    });
  }

  // Updates delivery fee for an active delivery order and recalculates total.
  updateDeliveryFee(id: number, deliveryFee: number, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const order = await this.findManagedOrder(transaction, id, user);
      if (order.fulfillmentType !== FulfillmentType.DELIVERY) {
        throw new BadRequestException(
          'Delivery fee can only be changed on delivery orders',
        );
      }
      if (
        order.status === OrderStatus.COMPLETED ||
        order.status === OrderStatus.CANCELLED
      ) {
        throw new BadRequestException(
          'Cannot change delivery fee on a finished order',
        );
      }
      const nextFee = new Prisma.Decimal(deliveryFee);
      const updated = await transaction.order.update({
        where: { id: order.id },
        data: {
          deliveryFee: nextFee,
          total: order.itemsTotal.plus(giftFeeOf(order)).plus(nextFee),
        },
        include: orderInclude,
      });
      return presentOrder(updated);
    });
  }

  // Loads the user or guest cart, throwing 400 if missing or empty.
  private async requireNonEmptyCart(
    transaction: Prisma.TransactionClient,
    owner: CartOwner,
  ) {
    const cart = await this.findCart(transaction, owner);
    if (!cart || cart.items.length === 0) {
      throw new BadRequestException('Cart is empty');
    }
    return cart;
  }

  // Finds a customer or guest cart from the database by identity.
  private findCart(
    transaction: Prisma.TransactionClient,
    owner: CartOwner,
  ): Promise<LoadedCart | null> {
    if (owner.userId) {
      return transaction.cart.findUnique({
        where: { userId: owner.userId },
        include: cartInclude,
      });
    }
    if (!owner.guestToken || !isValidGuestToken(owner.guestToken)) {
      return Promise.resolve(null);
    }
    return transaction.cart.findUnique({
      where: {
        guestTokenHash: this.hashToken(owner.guestToken),
        AND: { userId: null },
        expiresAt: { gt: new Date() },
      },
      include: cartInclude,
    });
  }

  // Validates that all cart items are active and have sufficient millilitres in stock.
  private ensureCartAvailable(cart: LoadedCart) {
    const selection = cart.items.map(({ variantId, quantity }) => ({
      variantId,
      quantity,
    }));
    const variants = cart.items.map((item) => item.variant);
    const conflicts = stockConflicts(selection, variants, selection);
    if (conflicts.length > 0) {
      throw new ConflictException({
        code: 'CART_AVAILABILITY_CONFLICT',
        message: 'Not enough perfume available or product no longer for sale',
        ...conflicts[0],
        conflicts,
      });
    }
  }

  // Loads the chosen gift wrapping; an unknown or retired package is rejected before any stock moves.
  private async findGiftPackage(
    transaction: Prisma.TransactionClient,
    giftPackageId: number | undefined,
  ): Promise<GiftChoice | null> {
    if (!giftPackageId) return null;
    const giftPackage = await transaction.giftPackage.findFirst({
      where: { id: giftPackageId, isActive: true },
      select: { id: true, name: true, nameTk: true, nameRu: true, price: true },
    });
    if (!giftPackage)
      throw new BadRequestException(
        'This gift wrapping is no longer available',
      );
    return giftPackage;
  }

  // Generates an Order record for each shop represented in the cart.
  private async createShopOrders(
    transaction: Prisma.TransactionClient,
    cart: LoadedCart,
    userId: number | undefined,
    dto: CreateOrderDto,
    gift: GiftChoice | null,
  ): Promise<LoadedOrder[]> {
    const giftFee = gift ? gift.price : new Prisma.Decimal(0);
    const giftData = gift
      ? {
          giftPackageId: gift.id,
          giftPackageName: gift.name,
          giftPackageNameTk: gift.nameTk,
          giftPackageNameRu: gift.nameRu,
          giftFee,
          giftRecipient: dto.giftRecipient || null,
          giftMessage: dto.giftMessage || null,
        }
      : {};
    const itemsByShop = groupItemsByShop(cart.items);
    const defaultDeliveryFee =
      dto.fulfillmentType === FulfillmentType.DELIVERY
        ? new Prisma.Decimal(MIN_DELIVERY_FEE_TMT)
        : new Prisma.Decimal(0);
    const address =
      dto.fulfillmentType === FulfillmentType.DELIVERY
        ? dto.address!
        : (dto.address ?? null);

    const createdOrders: LoadedOrder[] = [];
    for (const [shopId, items] of itemsByShop) {
      const shopName = items[0].variant.product.shop.name;
      const snapshotItems = items.map((item) => buildItemSnapshot(item));
      const itemsTotal = snapshotItems.reduce(
        (sum, item) => sum.plus(item.lineTotal),
        new Prisma.Decimal(0),
      );

      const order = await transaction.order.create({
        data: {
          shopId,
          shopName,
          userId: userId ?? null,
          fullName: dto.fullName,
          phone: dto.phone,
          address,
          note: dto.note ?? null,
          fulfillmentType: dto.fulfillmentType,
          itemsTotal,
          deliveryFee: defaultDeliveryFee,
          ...giftData,
          total: itemsTotal.plus(giftFee).plus(defaultDeliveryFee),
          items: { create: snapshotItems },
        },
        include: orderInclude,
      });
      createdOrders.push(order);
    }
    return createdOrders;
  }

  // Loads an order for management, throwing 404 if the seller does not own its shop.
  private async findManagedOrder(
    transaction: Prisma.TransactionClient,
    id: number,
    user: AuthUser,
  ): Promise<LoadedOrder> {
    const order = await transaction.order.findFirst({
      where: { id, AND: [ownedOrderWhere(user)] },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException(`Order with id:${id} not found!`);
    return order;
  }

  // Builds Prisma access filter ensuring users can only read their own or managed orders.
  private accessibleOrderWhere(user: AuthUser): Prisma.OrderWhereInput {
    if (user.role === 'SUPER_ADMIN') return {};
    if (user.role === 'ADMIN') {
      return { OR: [{ userId: user.id }, { shop: { ownerId: user.id } }] };
    }
    return { userId: user.id };
  }

  // Validates status transition rules (finished orders cannot transition backwards).
  private ensureValidTransition(current: OrderStatus, next: OrderStatus) {
    if (current === next) return;
    if (
      current === OrderStatus.COMPLETED ||
      current === OrderStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `Cannot change status of a ${current.toLowerCase()} order`,
      );
    }
    if (current === OrderStatus.CONFIRMED && next === OrderStatus.PENDING) {
      throw new BadRequestException(
        'Cannot move a confirmed order back to pending',
      );
    }
  }

  // SHA-256 hash helper for guest tokens.
  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  // Executes an operation within a Serializable transaction with retry on conflict.
  private async transaction<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2034'
        )
          throw error;
        if (attempt === 2)
          throw new ConflictException(
            'Order changed concurrently; reload and try again',
          );
      }
    }
    throw new ConflictException('Could not process order');
  }
}
