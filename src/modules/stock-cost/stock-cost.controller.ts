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
import { PaginationDto } from '../../common/pagination.dto';
import {
  RevalueStockDto,
  StockCostQueryDto,
  StockCostSummaryQueryDto,
} from './dto/stock-cost.dto';
import { StockCostService } from './stock-cost.service';

@Controller('stock-cost')
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class StockCostController {
  constructor(private readonly stockCost: StockCostService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: StockCostQueryDto) {
    return this.stockCost.findAll(user, query);
  }

  @Get('summary')
  summary(
    @CurrentUser() user: AuthUser,
    @Query() query: StockCostSummaryQueryDto,
  ) {
    return this.stockCost.summary(user, query);
  }

  @Get(':productId/movements')
  movements(
    @Param('productId', ParseIntPipe) productId: number,
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationDto,
  ) {
    return this.stockCost.movements(productId, user, query);
  }

  @Post(':productId/revalue')
  revalue(
    @Param('productId', ParseIntPipe) productId: number,
    @Body() dto: RevalueStockDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.stockCost.revalue(productId, dto, user);
  }
}
