import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { OrderNotificationProcessor } from './order-notification.processor';
import {
  ORDER_NOTIFICATION_QUEUE,
  OrderNotificationService,
} from './order-notification.service';
import { TelegramClient } from './telegram.client';

@Module({
  imports: [
    PrismaModule,
    BullModule.registerQueue({ name: ORDER_NOTIFICATION_QUEUE }),
  ],
  providers: [
    TelegramClient,
    OrderNotificationService,
    OrderNotificationProcessor,
  ],
  exports: [OrderNotificationService],
})
export class NotificationModule {}
