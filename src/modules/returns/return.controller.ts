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
import { CreateReturnDto, ReturnQueryDto } from './dto/return.dto';
import { ReturnService } from './return.service';

@Controller()
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class ReturnController {
  constructor(private readonly returns: ReturnService) {}

  @Get('returns')
  findAll(@CurrentUser() user: AuthUser, @Query() query: ReturnQueryDto) {
    return this.returns.findAll(user, query);
  }

  @Get('returns/:id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.returns.findOne(id, user);
  }

  @Get('orders/:id/returnable')
  returnableForOrder(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.returns.returnableForOrder(id, user);
  }

  @Get('invoices/:id/returnable')
  returnableForInvoice(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.returns.returnableForInvoice(id, user);
  }

  @Post('returns')
  create(@Body() dto: CreateReturnDto, @CurrentUser() user: AuthUser) {
    return this.returns.create(dto, user);
  }

  @Post('returns/:id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.returns.cancel(id, user);
  }
}
