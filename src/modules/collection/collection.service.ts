import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCollectionDto, UpdateCollectionDto } from './dto/collection.dto';

const withProductCount = {
  _count: { select: { products: true } },
} as const;

@Injectable()
export class CollectionService {
  constructor(private prisma: PrismaService) {}

  findActive() {
    return this.prisma.collection.findMany({
      where: { isActive: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: withProductCount,
    });
  }

  async findBySlug(slug: string) {
    const collection = await this.prisma.collection.findUnique({
      where: { slug, isActive: true },
      include: withProductCount,
    });
    if (!collection)
      throw new NotFoundException(`Collection "${slug}" not found!`);
    return collection;
  }

  findAll() {
    return this.prisma.collection.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: {
        ...withProductCount,
        products: {
          orderBy: { position: 'asc' },
          select: { productId: true, position: true },
        },
      },
    });
  }

  create(dto: CreateCollectionDto) {
    return this.prisma.collection.create({
      data: dto,
      include: withProductCount,
    });
  }

  update(id: number, dto: UpdateCollectionDto) {
    return this.prisma.collection.update({
      where: { id },
      data: dto,
      include: withProductCount,
    });
  }

  remove(id: number) {
    return this.prisma.collection.delete({ where: { id } });
  }

  async setProducts(id: number, productIds: number[]) {
    return this.prisma.$transaction(async (transaction) => {
      const collection = await transaction.collection.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!collection)
        throw new NotFoundException(`Collection with id:${id} not found!`);
      const found = await transaction.product.count({
        where: { id: { in: productIds } },
      });
      if (found !== productIds.length)
        throw new BadRequestException('One or more products do not exist');
      await transaction.productCollection.deleteMany({
        where: { collectionId: id },
      });
      if (productIds.length)
        await transaction.productCollection.createMany({
          data: productIds.map((productId, position) => ({
            collectionId: id,
            productId,
            position,
          })),
        });
      return transaction.collection.findUniqueOrThrow({
        where: { id },
        include: {
          ...withProductCount,
          products: {
            orderBy: { position: 'asc' },
            select: { productId: true, position: true },
          },
        },
      });
    });
  }
}
