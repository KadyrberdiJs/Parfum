import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { NotificationModule } from '../notification/notification.module';
import { PrismaModule } from '../prisma/prisma.module';
import { OrderController } from './order.controller';
import { OrderSession } from './order-session';
import { OrderService } from './order.service';

@Module({
  imports: [PrismaModule, CartModule, NotificationModule],
  controllers: [OrderController],
  providers: [OrderService, OrderSession],
})
export class OrderModule {}
