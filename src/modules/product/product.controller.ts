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
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ProductImageService } from './product-image.service';
import { MAX_IMAGES_PER_OWNER } from '../image/image-links';
import { MAX_UPLOAD_SIZE_BYTES } from '../image/image.service';
import { ProductStockService } from './product-stock.service';
import { StockMovementDto } from './dto/stock-movement.dto';
import { StockSaleDto } from './dto/stock-sale.dto';
import { ReorderImagesDto } from './dto/reorder-images.dto';
import { ProductService } from './product.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductQueryDto } from './dto/product-query.dto';
import {
  type AuthUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { PaginationDto } from '../../common/pagination.dto';
import { ManageProductsQueryDto } from './dto/manage-products-query.dto';
import { UserRole } from '../../../generated/prisma/enums';
import 'multer';

@Controller('products')
export class ProductController {
  constructor(
    private readonly productService: ProductService,
    private readonly stockService: ProductStockService,
    private readonly productImageService: ProductImageService,
  ) {}

  @Post(':id/images')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @UseInterceptors(
    FilesInterceptor('images', MAX_IMAGES_PER_OWNER, {
      limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
    }),
  )
  addImages(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFiles() files: Express.Multer.File[] = [],
    @CurrentUser() user: AuthUser,
  ) {
    return this.productImageService.addImages(id, files, user);
  }

  @Patch(':id/images/order')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  reorderImages(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReorderImagesDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productImageService.reorderImages(id, dto.imageIds, user);
  }

  @Delete(':id/images/:imageId')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  removeImage(
    @Param('id', ParseIntPipe) id: number,
    @Param('imageId', ParseIntPipe) imageId: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productImageService.removeImage(id, imageId, user);
  }

  @Post(':id/stock-movements')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  adjustStock(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: StockMovementDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.stockService.adjust(id, dto, user);
  }

  @Get(':id/stock-movements')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  stockHistory(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationDto,
  ) {
    return this.stockService.history(id, user, query);
  }

  @Post(':id/stock-sales')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  recordSale(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: StockSaleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.stockService.sell(id, dto, user);
  }
  @Post()
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  create(@Body() dto: CreateProductDto, @CurrentUser() user: AuthUser) {
    return this.productService.create(dto, user);
  }
  @Get()
  @Public()
  findAll(@Query() query: ProductQueryDto) {
    return this.productService.findAll(query);
  }
  @Get('slug/:slug')
  @Public()
  findBySlug(@Param('slug') slug: string) {
    return this.productService.findBySlug(slug);
  }
  @Get('manage')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  findManaged(
    @CurrentUser() user: AuthUser,
    @Query() query: ManageProductsQueryDto,
  ) {
    return this.productService.findManaged(user, query);
  }
  @Get('manage/:id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  findManagedOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productService.findManagedOne(id, user);
  }
  @Get(':id')
  @Public()
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productService.findOne(id);
  }
  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productService.update(id, dto, user);
  }
  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.productService.remove(id, user);
  }
}
