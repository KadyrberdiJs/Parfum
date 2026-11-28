import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { HomeSectionType, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { imageAt, slotImages } from '../image/image-links';
import { ImageSlotOwner, ImageSlots } from '../image/image-slots';
import { ProductService } from '../product/product.service';
import { GiftPackageService } from '../gift-package/gift-package.service';
import {
  CreateAnnouncementDto,
  CreateHomeItemDto,
  CreateHomeSectionDto,
  UpdateAnnouncementDto,
  UpdateHomeItemDto,
  UpdateHomeSectionDto,
} from './dto/home.dto';

// How many products a block shows: the featured carousel and each product tab.
export const FEATURED_PRODUCT_LIMIT = 12;
export const TAB_PRODUCT_LIMIT = 4;

const linkTarget = {
  select: {
    id: true,
    name: true,
    nameTk: true,
    nameRu: true,
    slug: true,
    isActive: true,
  },
};
const categoryTarget = {
  select: { id: true, name: true, nameTk: true, nameRu: true, slug: true },
};

function sectionInclude(onlyActive: boolean) {
  return {
    category: categoryTarget,
    collection: linkTarget,
    images: slotImages,
    items: {
      where: onlyActive ? { isActive: true } : undefined,
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      include: {
        category: categoryTarget,
        collection: linkTarget,
        images: slotImages,
      },
    },
  } satisfies Prisma.HomeSectionInclude;
}

type LoadedSection = Prisma.HomeSectionGetPayload<{
  include: ReturnType<typeof sectionInclude>;
}>;
type LoadedItem = LoadedSection['items'][number];
type ShowcaseProducts = Awaited<ReturnType<ProductService['findShowcase']>>;

const orderedByPosition = [{ position: 'asc' }, { id: 'asc' }] as const;

@Injectable()
export class HomeService {
  constructor(
    private prisma: PrismaService,
    private imageSlots: ImageSlots,
    private products: ProductService,
    private giftPackages: GiftPackageService,
  ) {}

  // Everything the storefront needs to draw the landing page, in one request.
  async getPage() {
    const [announcements, sections, giftPackages] = await Promise.all([
      this.prisma.announcement.findMany({
        where: { isActive: true },
        orderBy: [...orderedByPosition],
        select: {
          id: true,
          text: true,
          textTk: true,
          textRu: true,
          linkUrl: true,
        },
      }),
      this.prisma.homeSection.findMany({
        where: { isActive: true },
        orderBy: [...orderedByPosition],
        include: sectionInclude(true),
      }),
      this.giftPackages.findActive(),
    ]);
    return {
      announcements,
      sections: await Promise.all(
        sections.map((section) => this.presentPublicSection(section)),
      ),
      giftPackages,
    };
  }

  // The editor's view: inactive sections, items and announcements included, no product lists.
  async getManage() {
    const [announcements, sections] = await Promise.all([
      this.prisma.announcement.findMany({ orderBy: [...orderedByPosition] }),
      this.prisma.homeSection.findMany({
        orderBy: [...orderedByPosition],
        include: sectionInclude(false),
      }),
    ]);
    return {
      announcements,
      sections: sections.map((section) => this.presentSection(section)),
    };
  }

  // ---- sections

  async createSection(dto: CreateHomeSectionDto) {
    const position = dto.position ?? (await this.nextSectionPosition());
    const section = await this.prisma.homeSection.create({
      data: { ...dto, position },
      include: sectionInclude(false),
    });
    return this.presentSection(section);
  }

  async updateSection(id: number, dto: UpdateHomeSectionDto) {
    const section = await this.prisma.homeSection.update({
      where: { id },
      data: dto,
      include: sectionInclude(false),
    });
    return this.presentSection(section);
  }

  async removeSection(id: number) {
    await this.prisma.homeSection.delete({ where: { id } });
    await this.imageSlots.cleanUp();
    return { id };
  }

  async reorderSections(ids: number[]) {
    await this.prisma.$transaction(async (transaction) => {
      const found = await transaction.homeSection.count({
        where: { id: { in: ids } },
      });
      if (found !== ids.length)
        throw new BadRequestException('One or more sections do not exist');
      for (const [position, id] of ids.entries()) {
        await transaction.homeSection.update({
          where: { id },
          data: { position },
        });
      }
    });
    return this.getManage();
  }

  async setSectionImage(id: number, file: Express.Multer.File | undefined) {
    await this.imageSlots.replace(this.sectionSlots(id), 0, file);
    return this.findSection(id);
  }

  async clearSectionImage(id: number) {
    await this.imageSlots.clear(this.sectionSlots(id), 0);
    return this.findSection(id);
  }

  // ---- items (slides, tabs, tiles, service blurbs)

  async createItem(sectionId: number, dto: CreateHomeItemDto) {
    const section = await this.prisma.homeSection.findUnique({
      where: { id: sectionId },
      select: { id: true },
    });
    if (!section)
      throw new NotFoundException(`Section with id:${sectionId} not found!`);
    const position = dto.position ?? (await this.nextItemPosition(sectionId));
    await this.prisma.homeSectionItem.create({
      data: { ...dto, position, sectionId },
    });
    return this.findSection(sectionId);
  }

  async updateItem(id: number, dto: UpdateHomeItemDto) {
    const item = await this.prisma.homeSectionItem.update({
      where: { id },
      data: dto,
      select: { sectionId: true },
    });
    return this.findSection(item.sectionId);
  }

  async removeItem(id: number) {
    const item = await this.prisma.homeSectionItem.delete({
      where: { id },
      select: { sectionId: true },
    });
    await this.imageSlots.cleanUp();
    return this.findSection(item.sectionId);
  }

  async reorderItems(sectionId: number, ids: number[]) {
    await this.prisma.$transaction(async (transaction) => {
      const found = await transaction.homeSectionItem.count({
        where: { id: { in: ids }, sectionId },
      });
      if (found !== ids.length)
        throw new BadRequestException(
          'ids must only contain items of this section',
        );
      for (const [position, id] of ids.entries()) {
        await transaction.homeSectionItem.update({
          where: { id },
          data: { position },
        });
      }
    });
    return this.findSection(sectionId);
  }

  async setItemImage(
    id: number,
    position: number,
    file: Express.Multer.File | undefined,
  ) {
    await this.imageSlots.replace(this.itemSlots(id), position, file);
    return this.findSection(await this.sectionOfItem(id));
  }

  async clearItemImage(id: number, position: number) {
    await this.imageSlots.clear(this.itemSlots(id), position);
    return this.findSection(await this.sectionOfItem(id));
  }

  // ---- announcements

  async createAnnouncement(dto: CreateAnnouncementDto) {
    const last = await this.prisma.announcement.aggregate({
      _max: { position: true },
    });
    return this.prisma.announcement.create({
      data: {
        ...dto,
        position: dto.position ?? (last._max.position ?? -1) + 1,
      },
    });
  }

  updateAnnouncement(id: number, dto: UpdateAnnouncementDto) {
    return this.prisma.announcement.update({ where: { id }, data: dto });
  }

  async removeAnnouncement(id: number) {
    await this.prisma.announcement.delete({ where: { id } });
    return { id };
  }

  // ---- shaping

  private presentSection(section: LoadedSection) {
    const { images, items, ...rest } = section;
    return {
      ...rest,
      image: imageAt(images, 0),
      items: items.map((item) => this.presentItem(item)),
    };
  }

  private presentItem(item: LoadedItem) {
    const { images, ...rest } = item;
    return {
      ...rest,
      image: imageAt(images, 0),
      secondaryImage: imageAt(images, 1),
    };
  }

  // Adds the products a FEATURED block or a PRODUCT_TABS tab shows. An inactive collection counts as unset.
  private async presentPublicSection(section: LoadedSection) {
    const base = this.presentSection(section);
    const source = (target: {
      categoryId: number | null;
      collection: { id: number; isActive: boolean } | null;
    }) => ({
      categoryId: target.categoryId,
      collectionId: target.collection?.isActive ? target.collection.id : null,
    });
    let products: ShowcaseProducts = [];
    if (section.type === HomeSectionType.FEATURED) {
      products = await this.products.findShowcase(
        source(section),
        FEATURED_PRODUCT_LIMIT,
      );
    }
    const items = await Promise.all(
      base.items.map(async (item, index) => {
        if (section.type !== HomeSectionType.PRODUCT_TABS) return item;
        return {
          ...item,
          products: await this.products.findShowcase(
            source(section.items[index]),
            TAB_PRODUCT_LIMIT,
          ),
        };
      }),
    );
    return { ...base, items, products };
  }

  private async findSection(id: number) {
    const section = await this.prisma.homeSection.findUnique({
      where: { id },
      include: sectionInclude(false),
    });
    if (!section)
      throw new NotFoundException(`Section with id:${id} not found!`);
    return this.presentSection(section);
  }

  private async sectionOfItem(id: number) {
    const item = await this.prisma.homeSectionItem.findUniqueOrThrow({
      where: { id },
      select: { sectionId: true },
    });
    return item.sectionId;
  }

  private async nextSectionPosition() {
    const last = await this.prisma.homeSection.aggregate({
      _max: { position: true },
    });
    return (last._max.position ?? -1) + 1;
  }

  private async nextItemPosition(sectionId: number) {
    const last = await this.prisma.homeSectionItem.aggregate({
      where: { sectionId },
      _max: { position: true },
    });
    return (last._max.position ?? -1) + 1;
  }

  private sectionSlots(sectionId: number): ImageSlotOwner {
    return {
      ensureExists: async (transaction) => {
        const found = await transaction.homeSection.count({
          where: { id: sectionId },
        });
        if (!found)
          throw new NotFoundException(
            `Section with id:${sectionId} not found!`,
          );
      },
      unlink: async (transaction, position) =>
        (
          await transaction.homeSectionImage.deleteMany({
            where: { sectionId, position },
          })
        ).count,
      link: async (transaction, imageId, position) => {
        await transaction.homeSectionImage.create({
          data: { sectionId, imageId, position },
        });
      },
    };
  }

  private itemSlots(itemId: number): ImageSlotOwner {
    return {
      ensureExists: async (transaction) => {
        const found = await transaction.homeSectionItem.count({
          where: { id: itemId },
        });
        if (!found)
          throw new NotFoundException(`Item with id:${itemId} not found!`);
      },
      unlink: async (transaction, position) =>
        (
          await transaction.homeItemImage.deleteMany({
            where: { itemId, position },
          })
        ).count,
      link: async (transaction, imageId, position) => {
        await transaction.homeItemImage.create({
          data: { itemId, imageId, position },
        });
      },
    };
  }
}
