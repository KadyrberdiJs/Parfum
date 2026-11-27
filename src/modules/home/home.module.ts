import { Module } from '@nestjs/common';
import { GiftPackageModule } from '../gift-package/gift-package.module';
import { ImageModule } from '../image/image.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductModule } from '../product/product.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

@Module({
  imports: [PrismaModule, ImageModule, ProductModule, GiftPackageModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
