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
import {
  CreateInvoiceDto,
  InvoiceQueryDto,
  UpdateInvoiceDto,
} from './dto/invoice.dto';
import { InvoiceService } from './invoice.service';

@Controller('invoices')
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class InvoiceController {
  constructor(private readonly invoices: InvoiceService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: InvoiceQueryDto) {
    return this.invoices.findAll(user, query);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.invoices.findOne(id, user);
  }

  @Post()
  create(@Body() dto: CreateInvoiceDto, @CurrentUser() user: AuthUser) {
    return this.invoices.create(dto, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateInvoiceDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.invoices.update(id, dto, user);
  }

  @Post(':id/post')
  post(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.invoices.post(id, user);
  }

  @Post(':id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.invoices.cancel(id, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.invoices.remove(id, user);
  }
}
