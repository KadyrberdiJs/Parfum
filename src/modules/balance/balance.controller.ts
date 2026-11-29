import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { UserRole } from '../../../generated/prisma/enums';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { BalanceService } from './balance.service';
import {
  CustomerDebtQueryDto,
  StatementQueryDto,
  SupplierBalanceQueryDto,
} from './dto/balance.dto';

@Controller()
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class BalanceController {
  constructor(private readonly balances: BalanceService) {}

  @Get('balances/suppliers')
  supplierBalances(
    @CurrentUser() user: AuthUser,
    @Query() query: SupplierBalanceQueryDto,
  ) {
    return this.balances.supplierBalances(user, query);
  }

  @Get('balances/customers')
  customerDebts(
    @CurrentUser() user: AuthUser,
    @Query() query: CustomerDebtQueryDto,
  ) {
    return this.balances.customerDebts(user, query);
  }

  @Get('suppliers/:id/statement')
  supplierStatement(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Query() query: StatementQueryDto,
  ) {
    return this.balances.supplierStatement(id, user, query);
  }

  @Get('suppliers/:id/unpaid-invoices')
  unpaidSupplierInvoices(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.balances.unpaidSupplierInvoices(id, user);
  }
}
