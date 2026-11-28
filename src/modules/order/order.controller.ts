import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { UserRole } from '../../../generated/prisma/enums';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/decorators/current-user.decorator';
import { OptionalAuth } from '../../common/decorators/optional-auth.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/pagination.dto';
import { CartRequestGuard } from '../cart/cart-request.guard';
import { CartSession } from '../cart/cart-session';
import type { CartRequest } from '../cart/cart.types';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderQueryDto } from './dto/order-query.dto';
import { UpdateDeliveryFeeDto } from './dto/update-delivery-fee.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { OrderSession } from './order-session';
import { OrderService } from './order.service';

@Controller('orders')
export class OrderController {
  constructor(
    private readonly orders: OrderService,
    private readonly cartSession: CartSession,
    private readonly orderSession: OrderSession,
  ) {}

  @Post()
  @OptionalAuth()
  @UseGuards(CartRequestGuard)
  async placeOrder(
    @Req() request: CartRequest,
    @Res({ passthrough: true }) response: Response,
    @Body() dto: CreateOrderDto,
  ) {
    const cartOwner = this.cartSession.getCartOwner(request);
    const guestOrderToken = this.orderSession.readGuestToken(request);
    const result = await this.orders.placeOrder(
      cartOwner,
      dto,
      guestOrderToken,
    );
    if (result.guestOrderToken) {
      this.orderSession.saveGuestToken(response, result.guestOrderToken);
    }
    return result.orders;
  }

  @Get('my')
  @OptionalAuth()
  @UseGuards(CartRequestGuard)
  findMyOrders(@Req() request: CartRequest, @Query() query: PaginationDto) {
    const owner = this.orderSession.getOrderOwner(request);
    return this.orders.findMyOrders(owner, query);
  }

  @Post('claim')
  @HttpCode(200)
  @UseGuards(CartRequestGuard)
  async claimGuestOrders(
    @CurrentUser() user: AuthUser,
    @Req() request: CartRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const guestToken = this.orderSession.readGuestToken(request);
    const result = await this.orders.claimGuestOrders(user.id, guestToken);
    this.orderSession.clearGuestToken(response);
    return result;
  }

  @Get('manage')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  findManaged(@CurrentUser() user: AuthUser, @Query() query: OrderQueryDto) {
    return this.orders.findManaged(user, query);
  }

  @Get(':id')
  @OptionalAuth()
  @UseGuards(CartRequestGuard)
  findOne(@Param('id', ParseIntPipe) id: number, @Req() request: CartRequest) {
    const owner = this.orderSession.getOrderOwner(request);
    return this.orders.findOne(id, owner);
  }

  @Patch(':id')
  @OptionalAuth()
  @UseGuards(CartRequestGuard)
  async updateMyOrder(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: CartRequest,
    @Res({ passthrough: true }) response: Response,
    @Body() dto: UpdateOrderDto,
  ) {
    const owner = this.orderSession.getOrderOwner(request);
    const updated = await this.orders.updateMyOrder(id, owner, dto);
    if (owner.guestToken) {
      this.orderSession.saveGuestToken(response, owner.guestToken);
    }
    return updated;
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @OptionalAuth()
  @UseGuards(CartRequestGuard)
  async cancelMyOrder(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: CartRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = this.orderSession.getOrderOwner(request);
    const cancelled = await this.orders.cancelMyOrder(id, owner);
    if (owner.guestToken) {
      this.orderSession.saveGuestToken(response, owner.guestToken);
    }
    return cancelled;
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.updateStatus(id, dto.status, user);
  }

  @Patch(':id/delivery-fee')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  updateDeliveryFee(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateDeliveryFeeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.updateDeliveryFee(id, dto.deliveryFee, user);
  }
}
