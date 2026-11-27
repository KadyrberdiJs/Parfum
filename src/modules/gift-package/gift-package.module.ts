import { Module } from '@nestjs/common';
import { ImageModule } from '../image/image.module';
import { PrismaModule } from '../prisma/prisma.module';
import { GiftPackageController } from './gift-package.controller';
import { GiftPackageService } from './gift-package.service';

@Module({
  imports: [PrismaModule, ImageModule],
  controllers: [GiftPackageController],
  providers: [GiftPackageService],
  exports: [GiftPackageService],
})
export class GiftPackageModule {}
