import {
  Body,
  Controller,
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
import { CashRegisterService } from './cash-register.service';
import {
  CashRegisterQueryDto,
  CreateCashRegisterDto,
  JournalQueryDto,
  UpdateCashRegisterDto,
} from './dto/cash-register.dto';

@Controller('cash-registers')
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class CashRegisterController {
  constructor(private readonly cashRegisters: CashRegisterService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: CashRegisterQueryDto) {
    return this.cashRegisters.findAll(user, query);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.cashRegisters.findOne(id, user);
  }

  @Get(':id/journal')
  journal(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Query() query: JournalQueryDto,
  ) {
    return this.cashRegisters.journal(id, user, query);
  }

  @Post()
  create(@Body() dto: CreateCashRegisterDto, @CurrentUser() user: AuthUser) {
    return this.cashRegisters.create(dto, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCashRegisterDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.cashRegisters.update(id, dto, user);
  }
}
