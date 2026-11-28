import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import {
  ORDER_NOTIFICATION_QUEUE,
  OrderNotificationJobData,
  OrderNotificationService,
} from './order-notification.service';

@Processor(ORDER_NOTIFICATION_QUEUE)
export class OrderNotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(OrderNotificationProcessor.name);

  constructor(private readonly notifications: OrderNotificationService) {
    super();
  }

  process(job: Job<OrderNotificationJobData>) {
    return this.notifications.sendOrderMessage(job.data);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<OrderNotificationJobData> | undefined, error: Error) {
    const event = job?.data.event ?? 'unknown';
    const orderId = job?.data.orderId ?? 'unknown';
    this.logger.warn(
      `Telegram ${event} notification failed for order ${orderId} (attempt ${job?.attemptsMade ?? '?'}): ${error.message}`,
    );
  }
}
