import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '../../../generated/prisma/enums';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { VoidDto } from '../../common/void.dto';
import {
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  ExpenseCategoryQueryDto,
  ExpenseQueryDto,
  UpdateExpenseCategoryDto,
} from './dto/expense.dto';
import { ExpenseCategoryService } from './expense-category.service';
import { ExpenseService } from './expense.service';

@Controller('expense-categories')
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class ExpenseCategoryController {
  constructor(private readonly categories: ExpenseCategoryService) {}

  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ExpenseCategoryQueryDto,
  ) {
    return this.categories.findAll(user, query);
  }

  @Post()
  create(@Body() dto: CreateExpenseCategoryDto, @CurrentUser() user: AuthUser) {
    return this.categories.create(dto, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateExpenseCategoryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.categories.update(id, dto, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.categories.remove(id, user);
  }
}

@Controller('expenses')
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class ExpenseController {
  constructor(private readonly expenses: ExpenseService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: ExpenseQueryDto) {
    return this.expenses.findAll(user, query);
  }

  @Post()
  create(@Body() dto: CreateExpenseDto, @CurrentUser() user: AuthUser) {
    return this.expenses.create(dto, user);
  }

  @Post(':id/void')
  void(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: VoidDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.expenses.void(id, dto, user);
  }
}
