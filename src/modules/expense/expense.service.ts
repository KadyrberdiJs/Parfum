import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Expense, Prisma } from '../../../generated/prisma/client';
import { ownedByShopWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { toMoneyString } from '../../common/money';
import { runSerializable } from '../../common/prisma/serializable-transaction';
import { VoidDto } from '../../common/void.dto';
import {
  ensureRegisterCovers,
  postLedger,
  voidLedger,
} from '../ledger/ledger.helper';
import { PrismaService } from '../prisma/prisma.service';
import { CreateExpenseDto, ExpenseQueryDto } from './dto/expense.dto';

function presentExpense(expense: Expense) {
  return { ...expense, amount: toMoneyString(expense.amount) };
}

function createdAtRange(query: ExpenseQueryDto): Prisma.DateTimeFilter {
  return {
    ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
    ...(query.dateTo ? { lt: new Date(query.dateTo) } : {}),
  };
}

@Injectable()
export class ExpenseService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUser, query: ExpenseQueryDto) {
    const expenses = await this.prisma.expense.findMany({
      where: {
        ...ownedByShopWhere(user),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.cashRegisterId
          ? { cashRegisterId: query.cashRegisterId }
          : {}),
        ...(query.includeVoided ? {} : { voidedAt: null }),
        createdAt: createdAtRange(query),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: query.skip,
      take: query.limit,
    });
    return expenses.map((expense) => presentExpense(expense));
  }

  create(dto: CreateExpenseDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const register = await transaction.cashRegister.findFirst({
        where: {
          id: dto.cashRegisterId,
          isActive: true,
          ...ownedByShopWhere(user),
        },
        select: { id: true, shopId: true },
      });
      if (!register) throw new NotFoundException('Cash register not found');
      const category = await transaction.expenseCategory.findFirst({
        where: { id: dto.categoryId, shopId: register.shopId, isActive: true },
        select: { id: true },
      });
      if (!category) throw new NotFoundException('Expense category not found');

      const amount = new Prisma.Decimal(dto.amount);
      await ensureRegisterCovers(transaction, register.id, amount);
      const expense = await transaction.expense.create({
        data: {
          shopId: register.shopId,
          cashRegisterId: register.id,
          categoryId: category.id,
          amount,
          note: dto.note,
          createdById: user.id,
        },
      });
      await postLedger(
        transaction,
        {
          shopId: register.shopId,
          source: 'EXPENSE',
          sourceId: expense.id,
          createdById: user.id,
        },
        [{ account: 'REGISTER', ownerId: register.id, amount: amount.neg() }],
      );
      return presentExpense(expense);
    });
  }

  void(id: number, dto: VoidDto, user: AuthUser) {
    return this.transaction(async (transaction) => {
      const expense = await transaction.expense.findFirst({
        where: { id, ...ownedByShopWhere(user) },
      });
      if (!expense) throw new NotFoundException('Expense not found');
      if (expense.voidedAt) {
        throw new BadRequestException('Expense is already voided');
      }
      const voided = await transaction.expense.update({
        where: { id },
        data: {
          voidedAt: new Date(),
          voidedById: user.id,
          voidReason: dto.reason,
        },
      });
      await voidLedger(transaction, 'EXPENSE', id, user.id);
      return presentExpense(voided);
    });
  }

  private transaction<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  ) {
    return runSerializable(
      this.prisma,
      operation,
      'Expense changed concurrently; reload and try again',
    );
  }
}
