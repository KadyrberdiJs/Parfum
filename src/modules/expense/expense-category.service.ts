import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ownedByShopWhere,
  resolveManagedShopId,
} from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateExpenseCategoryDto,
  ExpenseCategoryQueryDto,
  UpdateExpenseCategoryDto,
} from './dto/expense.dto';

@Injectable()
export class ExpenseCategoryService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(user: AuthUser, query: ExpenseCategoryQueryDto) {
    return this.prisma.expenseCategory.findMany({
      where: {
        ...ownedByShopWhere(user),
        ...(query.shopId ? { shopId: query.shopId } : {}),
        ...(query.includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  // Adding a name that already exists brings the old category back instead of duplicating it.
  async create(dto: CreateExpenseCategoryDto, user: AuthUser) {
    const { shopId: requestedShopId, ...data } = dto;
    const shopId = await resolveManagedShopId(
      this.prisma,
      user,
      requestedShopId,
    );
    return this.prisma.expenseCategory.upsert({
      where: { shopId_name: { shopId, name: data.name } },
      create: { ...data, shopId },
      update: { ...data, isActive: true },
    });
  }

  async update(id: number, dto: UpdateExpenseCategoryDto, user: AuthUser) {
    await this.findManaged(id, user);
    return this.prisma.expenseCategory.update({ where: { id }, data: dto });
  }

  // A category that was ever used stays for the old expenses and is only hidden.
  async remove(id: number, user: AuthUser) {
    await this.findManaged(id, user);
    const usage = await this.prisma.expense.count({
      where: { categoryId: id },
    });
    if (usage > 0) {
      return this.prisma.expenseCategory.update({
        where: { id },
        data: { isActive: false },
      });
    }
    await this.prisma.expenseCategory.delete({ where: { id } });
    return { id, deleted: true };
  }

  private async findManaged(id: number, user: AuthUser) {
    const category = await this.prisma.expenseCategory.findFirst({
      where: { id, ...ownedByShopWhere(user) },
    });
    if (!category) throw new NotFoundException('Expense category not found');
    return category;
  }
}
