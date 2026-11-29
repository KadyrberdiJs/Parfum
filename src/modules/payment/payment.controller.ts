import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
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
  CreatePaymentDto,
  DuesQueryDto,
  PaymentQueryDto,
  SettleSupplierDto,
} from './dto/payment.dto';
import { PaymentService } from './payment.service';

@Controller('payments')
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class PaymentController {
  constructor(private readonly payments: PaymentService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: PaymentQueryDto) {
    return this.payments.findAll(user, query);
  }

  @Get('dues')
  dues(@CurrentUser() user: AuthUser, @Query() query: DuesQueryDto) {
    return this.payments.dues(query, user);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.payments.findOne(id, user);
  }

  @Post()
  create(@Body() dto: CreatePaymentDto, @CurrentUser() user: AuthUser) {
    return this.payments.create(dto, user);
  }

  @Post('settle-supplier')
  settleSupplier(
    @Body() dto: SettleSupplierDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.payments.settleSupplier(dto, user);
  }

  @Post(':id/void')
  void(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: VoidDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.payments.void(id, dto, user);
  }
}
