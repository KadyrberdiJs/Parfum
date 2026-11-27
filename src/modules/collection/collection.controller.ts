import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { UserRole } from '../../../generated/prisma/enums';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CollectionService } from './collection.service';
import {
  CreateCollectionDto,
  SetCollectionProductsDto,
  UpdateCollectionDto,
} from './dto/collection.dto';

@Controller('collections')
export class CollectionController {
  constructor(private readonly collections: CollectionService) {}

  @Get()
  @Public()
  findActive() {
    return this.collections.findActive();
  }

  @Get('manage')
  @Roles(UserRole.SUPER_ADMIN)
  findAll() {
    return this.collections.findAll();
  }

  @Get(':slug')
  @Public()
  findBySlug(@Param('slug') slug: string) {
    return this.collections.findBySlug(slug);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  create(@Body() dto: CreateCollectionDto) {
    return this.collections.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCollectionDto,
  ) {
    return this.collections.update(id, dto);
  }

  @Put(':id/products')
  @Roles(UserRole.SUPER_ADMIN)
  setProducts(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetCollectionProductsDto,
  ) {
    return this.collections.setProducts(id, dto.productIds);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.collections.remove(id);
  }
}
