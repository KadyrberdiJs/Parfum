import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import {
  FulfillmentType,
  OrderStatus,
  Prisma,
} from '../../../generated/prisma/client';
import { ownedOrderWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PaginationDto } from '../../common/pagination.dto';
import { runSerializable } from '../../common/prisma/serializable-transaction';
import {
  cartInclude,
  CartOwner,
  isValidGuestToken,
  LoadedCart,
} from '../cart/cart.types';
import { stockConflicts } from '../cart/cart-stock';
import { OrderNotificationService } from '../notification/order-notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderQueryDto } from './dto/order-query.dto';
import { MIN_DELIVERY_FEE_TMT } from './dto/update-delivery-fee.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { giftFeeOf, groupItemsByShop, presentOrder } from './helper';
import { buildItemSnapshot } from './order-snapshot';
import {
  deductCartStock,
  postOrderCost,
  restoreOrderCost,
  returnOrderStock,
} from './order-stock';
import { LoadedOrder, orderInclude, OrderOwner } from './order.types';

type GiftChoice = {
  id: number;
  name: string;
  nameTk: string | null;
  nameRu: string | null;
  price: Prisma.Decimal;
};

@Injectable()
export class OrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orderNotifications: OrderNotificationService,
  ) {}

  async placeOrder(
    owner: CartOwner,
    dto: CreateOrderDto,
    existingGuestOrderToken?: string,
  ) {
    const placed = await this.transaction(async (transaction) => {
      const cart = await this.requireNonEmptyCart(transaction, owner);
      this.ensureCartAvailable(cart);
      const gift = await this.findGiftPackage(transaction, dto.giftPackageId);
      await deductCartStock(transaction, cart, owner.userId);

      const guestOrderToken = owner.userId
        ? undefined
        : this.resolveGuestOrderToken(existingGuestOrderToken);
      const guestTokenHash = guestOrderToken
        ? this.hashToken(guestOrderToken)
        : null;

      const orders = await this.createShopOrders(
        transaction,
        cart,
        owner.userId,
        guestTokenHash,
        dto,
        gift,
      );
      for (const order of orders) await postOrderCost(transaction, order);
      await transaction.cartItem.deleteMany({ where: { cartId: cart.id } });
      return {
        orders: orders.map((order) => presentOrder(order)),
        guestOrderToken,
      };
    });
    this.orderNotifications.notifyPlaced(
      placed.orders.map((order) => order.id),
    );
    return placed;
  }

  async findMyOrders(
    owner: OrderOwner,
    query: PaginationDto = new PaginationDto(),
  ) {
    const where = this.customerOrderWhere(owner);
    if (!where) return [];
    const orders = await this.prisma.order.findMany({
      where,
      include: orderInclude,
      skip: query.skip,
      take: query.limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return orders.map((order) => presentOrder(order));
  }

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

  async findOne(id: number, owner: OrderOwner) {
    const access = owner.user
      ? this.accessibleOrderWhere(owner.user)
      : this.customerOrderWhere(owner);
    if (!access) throw new NotFoundException(`Order with id:${id} not found!`);
    const order = await this.prisma.order.findFirst({
      where: { id, AND: [access] },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException(`Order with id:${id} not found!`);
    return presentOrder(order);
  }

  updateMyOrder(id: number, owner: OrderOwner, dto: UpdateOrderDto) {
    return this.transaction(async (transaction) => {
      const order = await this.findCustomerOrder(transaction, id, owner);
      if (order.status !== OrderStatus.PENDING) {
        throw new BadRequestException('Only pending orders can be modified');
      }

      const fulfillment = this.resolveFulfillmentUpdate(order, dto);
      const gift = await this.resolveGiftUpdate(transaction, order, dto);
      const total = order.itemsTotal
        .plus(gift.giftFee)
        .plus(fulfillment.deliveryFee);

      const updated = await transaction.order.update({
        where: { id: order.id },
        data: {
          fulfillmentType: fulfillment.fulfillmentType,
          address: fulfillment.address,
          deliveryFee: fulfillment.deliveryFee,
          ...gift.data,
          total,
        },
        include: orderInclude,
      });
      return presentOrder(updated);
    });
  }

  async cancelMyOrder(id: number, owner: OrderOwner) {
    const cancelledOrder = await this.transaction(async (transaction) => {
      const order = await this.findCustomerOrder(transaction, id, owner);
      if (order.status !== OrderStatus.PENDING) {
        throw new BadRequestException('Only pending orders can be cancelled');
      }
      await returnOrderStock(transaction, order, owner.user?.id ?? null);
      await restoreOrderCost(transaction, order);
      const updated = await transaction.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.CANCELLED },
        include: orderInclude,
      });
      return presentOrder(updated);
    });
    this.orderNotifications.notifyCancelled(cancelledOrder.id);
    return cancelledOrder;
  }

  async claimGuestOrders(userId: number, guestToken?: string) {
    if (!guestToken || !isValidGuestToken(guestToken)) {
      return { claimed: 0 };
    }
    const result = await this.prisma.order.updateMany({
      where: {
        userId: null,
        guestTokenHash: this.hashToken(guestToken),
      },
      data: {
        userId,
        guestTokenHash: null,
      },
    });
    return { claimed: result.count };
  }

  async updateStatus(id: number, status: OrderStatus, user: AuthUser) {
    const { updatedOrder, isNewlyCancelled } = await this.transaction(
      async (transaction) => {
        const order = await this.findManagedOrder(transaction, id, user);
        this.ensureValidTransition(order.status, status);
        const isNewlyCancelled =
          status === OrderStatus.CANCELLED &&
          order.status !== OrderStatus.CANCELLED;
        if (isNewlyCancelled) {
          await this.ensureNoLivePayments(transaction, order.id);
          await returnOrderStock(transaction, order, user.id);
          await restoreOrderCost(transaction, order);
        }
        const updated = await transaction.order.update({
          where: { id: order.id },
          data: { status },
          include: orderInclude,
        });
        return { updatedOrder: presentOrder(updated), isNewlyCancelled };
      },
    );
    if (isNewlyCancelled) {
      this.orderNotifications.notifyCancelled(updatedOrder.id);
    }
    return updatedOrder;
  }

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
      const nextTotal = order.itemsTotal.plus(giftFeeOf(order)).plus(nextFee);
      await this.ensureTotalCoversPayments(transaction, order.id, nextTotal);
      const updated = await transaction.order.update({
        where: { id: order.id },
        data: {
          deliveryFee: nextFee,
          total: nextTotal,
        },
        include: orderInclude,
      });
      return presentOrder(updated);
    });
  }

  private resolveGuestOrderToken(existing?: string) {
    if (existing && isValidGuestToken(existing)) return existing;
    return randomBytes(32).toString('hex');
  }

  private customerOrderWhere(owner: OrderOwner): Prisma.OrderWhereInput | null {
    if (owner.user) return { userId: owner.user.id };
    if (!owner.guestToken || !isValidGuestToken(owner.guestToken)) return null;
    return { userId: null, guestTokenHash: this.hashToken(owner.guestToken) };
  }

  private async findCustomerOrder(
    transaction: Prisma.TransactionClient,
    id: number,
    owner: OrderOwner,
  ): Promise<LoadedOrder> {
    const where = this.customerOrderWhere(owner);
    if (!where) throw new NotFoundException(`Order with id:${id} not found!`);
    const order = await transaction.order.findFirst({
      where: { id, AND: [where] },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException(`Order with id:${id} not found!`);
    return order;
  }

  private resolveFulfillmentUpdate(order: LoadedOrder, dto: UpdateOrderDto) {
    const fulfillmentType = dto.fulfillmentType ?? order.fulfillmentType;
    if (fulfillmentType === FulfillmentType.PICKUP) {
      return {
        fulfillmentType,
        address: dto.address !== undefined ? dto.address : null,
        deliveryFee: new Prisma.Decimal(0),
      };
    }

    const address = dto.address !== undefined ? dto.address : order.address;
    if (!address) {
      throw new BadRequestException('Delivery address is required');
    }
    const deliveryFee =
      order.fulfillmentType === FulfillmentType.DELIVERY
        ? order.deliveryFee
        : new Prisma.Decimal(MIN_DELIVERY_FEE_TMT);

    return { fulfillmentType, address, deliveryFee };
  }

  private async resolveGiftUpdate(
    transaction: Prisma.TransactionClient,
    order: LoadedOrder,
    dto: UpdateOrderDto,
  ) {
    if (dto.giftPackageId === null) {
      const zeroFee = new Prisma.Decimal(0);
      return {
        giftFee: zeroFee,
        data: {
          giftPackageId: null,
          giftPackageName: null,
          giftPackageNameTk: null,
          giftPackageNameRu: null,
          giftFee: zeroFee,
          giftRecipient: null,
          giftMessage: null,
        },
      };
    }

    if (dto.giftPackageId !== undefined) {
      const gift = await this.findGiftPackage(transaction, dto.giftPackageId);
      const nextGift = gift!;
      return {
        giftFee: nextGift.price,
        data: {
          giftPackageId: nextGift.id,
          giftPackageName: nextGift.name,
          giftPackageNameTk: nextGift.nameTk,
          giftPackageNameRu: nextGift.nameRu,
          giftFee: nextGift.price,
          giftRecipient:
            dto.giftRecipient !== undefined
              ? dto.giftRecipient || null
              : order.giftRecipient,
          giftMessage:
            dto.giftMessage !== undefined
              ? dto.giftMessage || null
              : order.giftMessage,
        },
      };
    }

    const data: Prisma.OrderUncheckedUpdateInput = {};
    if (order.giftPackageId !== null) {
      if (dto.giftRecipient !== undefined) {
        data.giftRecipient = dto.giftRecipient || null;
      }
      if (dto.giftMessage !== undefined) {
        data.giftMessage = dto.giftMessage || null;
      }
    }
    return { giftFee: giftFeeOf(order), data };
  }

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

  private async createShopOrders(
    transaction: Prisma.TransactionClient,
    cart: LoadedCart,
    userId: number | undefined,
    guestTokenHash: string | null,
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
          guestTokenHash,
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

  private accessibleOrderWhere(user: AuthUser): Prisma.OrderWhereInput {
    if (user.role === 'SUPER_ADMIN') return {};
    if (user.role === 'ADMIN') {
      return { OR: [{ userId: user.id }, { shop: { ownerId: user.id } }] };
    }
    return { userId: user.id };
  }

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

  private async ensureNoLivePayments(
    transaction: Prisma.TransactionClient,
    orderId: number,
  ) {
    const livePayments = await transaction.payment.count({
      where: { orderId, voidedAt: null },
    });
    if (livePayments > 0) {
      throw new BadRequestException('Void the payments of this order first');
    }
  }

  private async ensureTotalCoversPayments(
    transaction: Prisma.TransactionClient,
    orderId: number,
    nextTotal: Prisma.Decimal,
  ) {
    const payments = await transaction.payment.aggregate({
      where: { orderId, voidedAt: null },
      _sum: { amount: true },
    });
    if (nextTotal.lessThan(payments._sum.amount ?? 0)) {
      throw new BadRequestException(
        'The new total is less than what was already paid',
      );
    }
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private transaction<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return runSerializable(
      this.prisma,
      operation,
      'Order changed concurrently; reload and try again',
    );
  }
}
