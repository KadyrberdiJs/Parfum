import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ReturnController } from './return.controller';
import { ReturnService } from './return.service';

@Module({
  imports: [PrismaModule],
  controllers: [ReturnController],
  providers: [ReturnService],
})
export class ReturnModule {}
