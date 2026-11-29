import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Supplier } from '../../../generated/prisma/client';
import {
  ownedByShopWhere,
  resolveManagedShopId,
} from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { toMoneyString } from '../../common/money';
import { readBalance, readBalances } from '../ledger/ledger.helper';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateSupplierDto,
  SupplierQueryDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';

// A negative balance means we owe the supplier; a positive one means they owe us.
function presentSupplier(
  supplier: Supplier,
  balance: Prisma.Decimal = new Prisma.Decimal(0),
) {
  return { ...supplier, balance: toMoneyString(balance) };
}

@Injectable()
export class SupplierService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUser, query: SupplierQueryDto) {
    const where: Prisma.SupplierWhereInput = {
      ...ownedByShopWhere(user),
      ...(query.shopId ? { shopId: query.shopId } : {}),
      ...(query.includeInactive ? {} : { isActive: true }),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
            ],
          }
        : {}),
    };
    const suppliers = await this.prisma.supplier.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: query.skip,
      take: query.limit,
    });
    const balances = await readBalances(
      this.prisma,
      'SUPPLIER',
      suppliers.map((supplier) => supplier.id),
    );
    return suppliers.map((supplier) =>
      presentSupplier(supplier, balances.get(supplier.id)),
    );
  }

  async findOne(id: number, user: AuthUser) {
    const supplier = await this.findManaged(id, user);
    return presentSupplier(
      supplier,
      await readBalance(this.prisma, 'SUPPLIER', id),
    );
  }

  async create(dto: CreateSupplierDto, user: AuthUser) {
    const { shopId: requestedShopId, ...data } = dto;
    const shopId = await resolveManagedShopId(
      this.prisma,
      user,
      requestedShopId,
    );
    const supplier = await this.prisma.supplier.create({
      data: { ...data, shopId },
    });
    return presentSupplier(supplier);
  }

  async update(id: number, dto: UpdateSupplierDto, user: AuthUser) {
    await this.findManaged(id, user);
    const supplier = await this.prisma.supplier.update({
      where: { id },
      data: dto,
    });
    return presentSupplier(
      supplier,
      await readBalance(this.prisma, 'SUPPLIER', id),
    );
  }

  // Suppliers stay in the books for their old invoices, so removing one only hides it.
  async deactivate(id: number, user: AuthUser) {
    await this.findManaged(id, user);
    const supplier = await this.prisma.supplier.update({
      where: { id },
      data: { isActive: false },
    });
    return presentSupplier(
      supplier,
      await readBalance(this.prisma, 'SUPPLIER', id),
    );
  }

  private async findManaged(id: number, user: AuthUser) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, ...ownedByShopWhere(user) },
    });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }
}
