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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '../../../generated/prisma/enums';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { MAX_UPLOAD_SIZE_BYTES } from '../image/image.service';
import {
  CreateGiftPackageDto,
  UpdateGiftPackageDto,
} from './dto/gift-package.dto';
import { GiftPackageService } from './gift-package.service';
import 'multer';

@Controller('gift-packages')
export class GiftPackageController {
  constructor(private readonly giftPackages: GiftPackageService) {}

  @Get()
  @Public()
  findActive() {
    return this.giftPackages.findActive();
  }

  @Get('manage')
  @Roles(UserRole.SUPER_ADMIN)
  findAll() {
    return this.giftPackages.findAll();
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  create(@Body() dto: CreateGiftPackageDto) {
    return this.giftPackages.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGiftPackageDto,
  ) {
    return this.giftPackages.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.giftPackages.remove(id);
  }

  @Put(':id/image')
  @Roles(UserRole.SUPER_ADMIN)
  @UseInterceptors(
    FileInterceptor('image', { limits: { fileSize: MAX_UPLOAD_SIZE_BYTES } }),
  )
  setImage(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.giftPackages.setImage(id, file);
  }

  @Delete(':id/image')
  @Roles(UserRole.SUPER_ADMIN)
  clearImage(@Param('id', ParseIntPipe) id: number) {
    return this.giftPackages.clearImage(id);
  }
}
