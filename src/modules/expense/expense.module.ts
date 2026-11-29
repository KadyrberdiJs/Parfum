import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import {
  ExpenseCategoryController,
  ExpenseController,
} from './expense.controller';
import { ExpenseCategoryService } from './expense-category.service';
import { ExpenseService } from './expense.service';

@Module({
  imports: [PrismaModule],
  controllers: [ExpenseCategoryController, ExpenseController],
  providers: [ExpenseCategoryService, ExpenseService],
})
export class ExpenseModule {}
