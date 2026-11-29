import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StockCostController } from './stock-cost.controller';
import { StockCostService } from './stock-cost.service';

@Module({
  imports: [PrismaModule],
  controllers: [StockCostController],
  providers: [StockCostService],
})
export class StockCostModule {}
