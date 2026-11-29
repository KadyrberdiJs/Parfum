import { BullModule } from '@nestjs/bullmq';
import { CartModule } from './modules/cart/cart.module';
import { OrderModule } from './modules/order/order.module';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from './modules/auth/guards/roles.guard';
import { buildRedisConnection, validateEnvironment } from './common/config';
import { ExpiredDataCleanup } from './common/expired-data.cleanup';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './modules/prisma/prisma.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerMiddleware } from './common/middleware/logger.middleware';
import { ShopModule } from './modules/shop/shop.module';
import { CategoryModule } from './modules/category/category.module';
import { ProductModule } from './modules/product/product.module';
import { AuthModule } from './modules/auth/auth.module';
import { CollectionModule } from './modules/collection/collection.module';
import { GiftPackageModule } from './modules/gift-package/gift-package.module';
import { HomeModule } from './modules/home/home.module';
import { SitemapModule } from './modules/sitemap/sitemap.module';
import { SupplierModule } from './modules/supplier/supplier.module';
import { InvoiceModule } from './modules/invoice/invoice.module';
import { StockCostModule } from './modules/stock-cost/stock-cost.module';
import { CashRegisterModule } from './modules/cash-register/cash-register.module';
import { PaymentModule } from './modules/payment/payment.module';
import { ExpenseModule } from './modules/expense/expense.module';
import { ReturnModule } from './modules/returns/return.module';
import { BalanceModule } from './modules/balance/balance.module';
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: buildRedisConnection(config.get<string>('REDIS_URL')),
      }),
    }),
    UsersModule,
    PrismaModule,
    ShopModule,
    CategoryModule,
    ProductModule,
    AuthModule,
    CartModule,
    OrderModule,
    CollectionModule,
    GiftPackageModule,
    HomeModule,
    SitemapModule,
    SupplierModule,
    InvoiceModule,
    StockCostModule,
    CashRegisterModule,
    PaymentModule,
    ExpenseModule,
    ReturnModule,
    BalanceModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    ExpiredDataCleanup,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('{*splat}');
  }
}
