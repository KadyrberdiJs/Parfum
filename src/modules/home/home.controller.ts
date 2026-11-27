import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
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
  CreateAnnouncementDto,
  CreateHomeItemDto,
  CreateHomeSectionDto,
  IMAGE_SLOTS,
  type ImageSlot,
  ReorderDto,
  SLOT_POSITION,
  UpdateAnnouncementDto,
  UpdateHomeItemDto,
  UpdateHomeSectionDto,
} from './dto/home.dto';
import { HomeService } from './home.service';
import 'multer';

const imageUpload = FileInterceptor('image', {
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
});
const slotPipe = new ParseEnumPipe(IMAGE_SLOTS);

// Landing page content. Reading is public; editing is for super admins.
@Controller('home')
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  @Public()
  getPage() {
    return this.home.getPage();
  }

  @Get('manage')
  @Roles(UserRole.SUPER_ADMIN)
  getManage() {
    return this.home.getManage();
  }

  // ---- sections

  @Post('sections')
  @Roles(UserRole.SUPER_ADMIN)
  createSection(@Body() dto: CreateHomeSectionDto) {
    return this.home.createSection(dto);
  }

  @Patch('sections/order')
  @Roles(UserRole.SUPER_ADMIN)
  reorderSections(@Body() dto: ReorderDto) {
    return this.home.reorderSections(dto.ids);
  }

  @Patch('sections/:id')
  @Roles(UserRole.SUPER_ADMIN)
  updateSection(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateHomeSectionDto,
  ) {
    return this.home.updateSection(id, dto);
  }

  @Delete('sections/:id')
  @Roles(UserRole.SUPER_ADMIN)
  removeSection(@Param('id', ParseIntPipe) id: number) {
    return this.home.removeSection(id);
  }

  @Put('sections/:id/image')
  @Roles(UserRole.SUPER_ADMIN)
  @UseInterceptors(imageUpload)
  setSectionImage(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.home.setSectionImage(id, file);
  }

  @Delete('sections/:id/image')
  @Roles(UserRole.SUPER_ADMIN)
  clearSectionImage(@Param('id', ParseIntPipe) id: number) {
    return this.home.clearSectionImage(id);
  }

  // ---- items

  @Post('sections/:id/items')
  @Roles(UserRole.SUPER_ADMIN)
  createItem(
    @Param('id', ParseIntPipe) sectionId: number,
    @Body() dto: CreateHomeItemDto,
  ) {
    return this.home.createItem(sectionId, dto);
  }

  @Patch('sections/:id/items/order')
  @Roles(UserRole.SUPER_ADMIN)
  reorderItems(
    @Param('id', ParseIntPipe) sectionId: number,
    @Body() dto: ReorderDto,
  ) {
    return this.home.reorderItems(sectionId, dto.ids);
  }

  @Patch('items/:id')
  @Roles(UserRole.SUPER_ADMIN)
  updateItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateHomeItemDto,
  ) {
    return this.home.updateItem(id, dto);
  }

  @Delete('items/:id')
  @Roles(UserRole.SUPER_ADMIN)
  removeItem(@Param('id', ParseIntPipe) id: number) {
    return this.home.removeItem(id);
  }

  @Put('items/:id/images/:slot')
  @Roles(UserRole.SUPER_ADMIN)
  @UseInterceptors(imageUpload)
  setItemImage(
    @Param('id', ParseIntPipe) id: number,
    @Param('slot', slotPipe) slot: ImageSlot,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.home.setItemImage(id, SLOT_POSITION[slot], file);
  }

  @Delete('items/:id/images/:slot')
  @Roles(UserRole.SUPER_ADMIN)
  clearItemImage(
    @Param('id', ParseIntPipe) id: number,
    @Param('slot', slotPipe) slot: ImageSlot,
  ) {
    return this.home.clearItemImage(id, SLOT_POSITION[slot]);
  }

  // ---- announcements

  @Post('announcements')
  @Roles(UserRole.SUPER_ADMIN)
  createAnnouncement(@Body() dto: CreateAnnouncementDto) {
    return this.home.createAnnouncement(dto);
  }

  @Patch('announcements/:id')
  @Roles(UserRole.SUPER_ADMIN)
  updateAnnouncement(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAnnouncementDto,
  ) {
    return this.home.updateAnnouncement(id, dto);
  }

  @Delete('announcements/:id')
  @Roles(UserRole.SUPER_ADMIN)
  removeAnnouncement(@Param('id', ParseIntPipe) id: number) {
    return this.home.removeAnnouncement(id);
  }
}
