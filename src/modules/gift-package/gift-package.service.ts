import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { imageAt, slotImages } from '../image/image-links';
import { ImageSlotOwner, ImageSlots } from '../image/image-slots';
import {
  CreateGiftPackageDto,
  UpdateGiftPackageDto,
} from './dto/gift-package.dto';

const giftPackageInclude = {
  images: slotImages,
} satisfies Prisma.GiftPackageInclude;

type LoadedGiftPackage = Prisma.GiftPackageGetPayload<{
  include: typeof giftPackageInclude;
}>;

export function presentGiftPackage(giftPackage: LoadedGiftPackage) {
  const { images, ...rest } = giftPackage;
  return {
    ...rest,
    price: giftPackage.price.toFixed(2),
    image: imageAt(images, 0),
  };
}

@Injectable()
export class GiftPackageService {
  constructor(
    private prisma: PrismaService,
    private imageSlots: ImageSlots,
  ) {}

  async findActive() {
    const packages = await this.prisma.giftPackage.findMany({
      where: { isActive: true },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      include: giftPackageInclude,
    });
    return packages.map(presentGiftPackage);
  }

  async findAll() {
    const packages = await this.prisma.giftPackage.findMany({
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      include: giftPackageInclude,
    });
    return packages.map(presentGiftPackage);
  }

  async create(dto: CreateGiftPackageDto) {
    const created = await this.prisma.giftPackage.create({
      data: dto,
      include: giftPackageInclude,
    });
    return presentGiftPackage(created);
  }

  async update(id: number, dto: UpdateGiftPackageDto) {
    const updated = await this.prisma.giftPackage.update({
      where: { id },
      data: dto,
      include: giftPackageInclude,
    });
    return presentGiftPackage(updated);
  }

  // Past orders keep their snapshot of the package, so deleting is always safe.
  async remove(id: number) {
    await this.prisma.giftPackage.delete({ where: { id } });
    await this.imageSlots.cleanUp();
    return { id };
  }

  async setImage(id: number, file: Express.Multer.File | undefined) {
    await this.imageSlots.replace(this.slotOwner(id), 0, file);
    return this.findOne(id);
  }

  async clearImage(id: number) {
    await this.imageSlots.clear(this.slotOwner(id), 0);
    return this.findOne(id);
  }

  private async findOne(id: number) {
    const giftPackage = await this.prisma.giftPackage.findUniqueOrThrow({
      where: { id },
      include: giftPackageInclude,
    });
    return presentGiftPackage(giftPackage);
  }

  private slotOwner(giftPackageId: number): ImageSlotOwner {
    return {
      ensureExists: async (transaction) => {
        const found = await transaction.giftPackage.count({
          where: { id: giftPackageId },
        });
        if (!found)
          throw new NotFoundException(
            `Gift package with id:${giftPackageId} not found!`,
          );
      },
      unlink: async (transaction, position) =>
        (
          await transaction.giftPackageImage.deleteMany({
            where: { giftPackageId, position },
          })
        ).count,
      link: async (transaction, imageId, position) => {
        await transaction.giftPackageImage.create({
          data: { giftPackageId, imageId, position },
        });
      },
    };
  }
}
