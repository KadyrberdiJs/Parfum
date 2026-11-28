import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { orderInclude } from '../order/order.types';
import { PrismaService } from '../prisma/prisma.service';
import { formatCancelledOrder, formatPlacedOrder } from './order-message';
import { TelegramClient } from './telegram.client';

export const ORDER_NOTIFICATION_QUEUE = 'order-notification';

export type OrderEvent = 'placed' | 'cancelled';

export type OrderNotificationJobData = {
  orderId: number;
  event: OrderEvent;
};

const NOTIFICATION_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: true,
  removeOnFail: { count: 100 },
} as const;

@Injectable()
export class OrderNotificationService {
  private readonly logger = new Logger(OrderNotificationService.name);

  constructor(
    private prisma: PrismaService,
    private telegram: TelegramClient,
    @InjectQueue(ORDER_NOTIFICATION_QUEUE)
    private notificationQueue: Queue<OrderNotificationJobData>,
  ) {}

  // Not awaited, so a slow or unreachable Redis never delays the customer's response.
  notifyPlaced(orderIds: number[]) {
    void this.enqueue('placed', orderIds);
  }

  notifyCancelled(orderId: number) {
    void this.enqueue('cancelled', [orderId]);
  }

  async sendOrderMessage({ orderId, event }: OrderNotificationJobData) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });
    if (!order) return;

    const message =
      event === 'placed'
        ? formatPlacedOrder(order)
        : formatCancelledOrder(order);
    await this.telegram.sendMessage(message);
  }

  // The order is already saved, so a queue failure is only logged and never reaches the customer.
  private async enqueue(event: OrderEvent, orderIds: number[]) {
    if (!this.telegram.isEnabled() || orderIds.length === 0) return;
    try {
      await this.notificationQueue.addBulk(
        orderIds.map((orderId) => ({
          name: event,
          data: { orderId, event },
          opts: {
            ...NOTIFICATION_JOB_OPTIONS,
            jobId: `order-${event}-${orderId}`,
          },
        })),
      );
    } catch (error) {
      this.logger.warn(
        `Could not enqueue ${event} notifications for orders ${orderIds.join(', ')}: ${String(error)}`,
      );
    }
  }
}
