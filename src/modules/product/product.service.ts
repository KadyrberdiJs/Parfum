import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto, VariantChangesDto } from './dto/update-product.dto';
import { PaginationDto } from '../../common/pagination.dto';
import { Prisma } from '../../../generated/prisma/client';
import { ownedProductWhere, ownedShopWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ImageLink } from '../image/image-links';
import { ImageService } from '../image/image.service';
import { orderedImages } from './product-image.service';
import { ProductQueryDto } from './dto/product-query.dto';
import {
  presentProduct,
  publicProductInclude,
  publicProductWhere,
} from './product-presenter';
import { findFreeSlug, slugify } from './product-slug';

@Injectable()
export class ProductService {
  constructor(
    private prisma: PrismaService,
    private imageService: ImageService,
  ) {}

  async create(dto: CreateProductDto, user: AuthUser) {
    const { variants, stockMl = 0, ...productData } = dto;

    const shop = await this.prisma.shop.findFirst({
      where: { id: dto.shopId, ...ownedShopWhere(user) },
    });
    if (!shop) throw new ForbiddenException('You do not own this shop');

    const slug =
      productData.slug ?? (await this.generateFreeSlug(productData.name));

    try {
      const product = await this.prisma.product.create({
        data: {
          ...productData,
          slug,
          stockMl,
          stockMovements:
            stockMl > 0
              ? {
                  create: {
                    type: 'REFILL',
                    deltaMl: stockMl,
                    balanceMl: stockMl,
                    actorId: user.id,
                    note: 'Initial stock',
                  },
                }
              : undefined,
          variants: {
            create: variants,
          },
        },
        include: { variants: true, images: orderedImages },
      });
      return this.present(product);
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new BadRequestException(
          'Product with this slug, sku or duplicate ml already exists!',
        );
      }
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2003'
      ) {
        throw new BadRequestException(`Category or shop not found!`);
      }
      throw e;
    }
  }

  // Storefront listing: filter by category, collection, search text or ids; sort by date, name or price.
  async findAll(query: ProductQueryDto = new ProductQueryDto()) {
    const where = await this.buildPublicWhere(query);
    const sort = query.sort ?? 'newest';
    if (sort === 'price_asc' || sort === 'price_desc') {
      return this.findSortedByPrice(where, query, sort);
    }
    const products = await this.prisma.product.findMany({
      where,
      skip: query.skip,
      take: query.limit,
      include: publicProductInclude,
      orderBy:
        sort === 'name'
          ? [{ name: 'asc' }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return products.map((product) => presentProduct(product));
  }

  // Products for a landing-page block: a collection keeps its own order, a category shows the newest first.
  async findShowcase(
    source: { categoryId?: number | null; collectionId?: number | null },
    limit: number,
  ) {
    if (source.collectionId) {
      const links = await this.prisma.productCollection.findMany({
        where: {
          collectionId: source.collectionId,
          product: publicProductWhere,
        },
        orderBy: [{ position: 'asc' }, { productId: 'asc' }],
        take: limit,
        select: { product: { include: publicProductInclude } },
      });
      return links.map((link) => presentProduct(link.product));
    }
    if (!source.categoryId) return [];
    const categoryIds = await this.withChildCategories([source.categoryId]);
    const products = await this.prisma.product.findMany({
      where: { ...publicProductWhere, categoryId: { in: categoryIds } },
      take: limit,
      include: publicProductInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return products.map((product) => presentProduct(product));
  }

  private async buildPublicWhere(
    query: ProductQueryDto,
  ): Promise<Prisma.ProductWhereInput> {
    const where: Prisma.ProductWhereInput = { ...publicProductWhere };
    if (query.categoryId || query.category) {
      const roots = await this.prisma.category.findMany({
        where: query.categoryId
          ? { id: query.categoryId }
          : { slug: query.category },
        select: { id: true },
      });
      where.categoryId = {
        in: await this.withChildCategories(roots.map((root) => root.id)),
      };
    }
    if (query.collection) {
      where.collections = {
        some: { collection: { slug: query.collection, isActive: true } },
      };
    }
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { brand: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    if (query.ids?.length) where.id = { in: query.ids };
    return where;
  }

  private async withChildCategories(ids: number[]) {
    if (ids.length === 0) return [];
    const children = await this.prisma.category.findMany({
      where: { parentId: { in: ids } },
      select: { id: true },
    });
    return [...ids, ...children.map((child) => child.id)];
  }

  // Orders by each product's cheapest size, then loads that page of products in the same order.
  private async findSortedByPrice(
    where: Prisma.ProductWhereInput,
    query: ProductQueryDto,
    sort: 'price_asc' | 'price_desc',
  ) {
    const direction = sort === 'price_asc' ? 'asc' : 'desc';
    const cheapest = await this.prisma.productVariant.groupBy({
      by: ['productId'],
      where: { product: where },
      _min: { price: true },
      orderBy: [{ _min: { price: direction } }, { productId: 'desc' }],
      skip: query.skip,
      take: query.limit,
    });
    const ids = cheapest.map((row) => row.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      include: publicProductInclude,
    });
    const byId = new Map(products.map((product) => [product.id, product]));
    return ids.flatMap((id) => {
      const product = byId.get(id);
      return product ? [presentProduct(product)] : [];
    });
  }

  async findManaged(user: AuthUser, query: PaginationDto) {
    const products = await this.prisma.product.findMany({
      include: publicProductInclude,
      where: ownedProductWhere(user),
      skip: query.skip,
      take: query.limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return products.map((product) => this.present(product));
  }

  // One product for its manager, hidden or not.
  async findManagedOne(id: number, user: AuthUser) {
    const product = await this.prisma.product.findFirst({
      where: { id, AND: [ownedProductWhere(user)] },
      include: publicProductInclude,
    });
    if (!product)
      throw new NotFoundException(`Product with id:${id} not found!`);
    return this.present(product);
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id, ...publicProductWhere },
      include: { ...publicProductInclude, shop: true },
    });

    if (!product) {
      throw new NotFoundException(`Product with id:${id} not found!`);
    }
    return presentProduct(product);
  }

  // The storefront links products by slug (/products/oud-wood).
  async findBySlug(slug: string) {
    const product = await this.prisma.product.findUnique({
      where: { slug, ...publicProductWhere },
      include: { ...publicProductInclude, shop: true },
    });
    if (!product) {
      throw new NotFoundException(`Product "${slug}" not found!`);
    }
    return presentProduct(product);
  }

  async update(id: number, dto: UpdateProductDto, user: AuthUser) {
    const { variants, ...productData } = dto;

    const data: Prisma.ProductUncheckedUpdateInput = { ...productData };

    if (variants) {
      data.variants = this.buildVariantChanges(variants);
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const product = await tx.product.update({
            where: { id, AND: [ownedProductWhere(user)] },
            data: data,
            include: { variants: true, images: orderedImages },
          });
          if (product.variants.length === 0)
            throw new BadRequestException(
              'A product must have at least one variant',
            );
          return this.present(product);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2025'
      ) {
        throw new NotFoundException(
          `Product with id:${id} or one of its variants not found!`,
        );
      }
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new BadRequestException('Duplicate slug, sku or ml value!');
      }
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2003'
      ) {
        throw new BadRequestException(`Category or shop not found!`);
      }
      throw e;
    }
  }

  async remove(id: number, user: AuthUser) {
    const product = await this.prisma.product.findFirst({
      where: { id, AND: [ownedProductWhere(user)] },
      select: { _count: { select: { stockMovements: true } } },
    });
    if (!product) {
      throw new NotFoundException(`Product with id:${id} not found!`);
    }
    if (product._count.stockMovements > 0) {
      return this.archive(id, user);
    }
    try {
      const deleted = await this.prisma.product.delete({
        where: { id, AND: [ownedProductWhere(user)] },
      });
      await this.imageService.deleteQueuedFiles();
      return deleted;
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2025'
      ) {
        throw new NotFoundException(`Product with id:${id} not found!`);
      }
      throw e;
    }
  }

  private async archive(id: number, user: AuthUser) {
    const product = await this.prisma.product.update({
      where: { id, AND: [ownedProductWhere(user)] },
      data: { isActive: false },
      include: { variants: true, images: orderedImages },
    });
    return this.present(product);
  }

  private present<
    T extends {
      images: ImageLink[];
      stockMl: number;
      variants: { ml: number }[];
    },
  >(product: T) {
    return presentProduct(product);
  }

  private async generateFreeSlug(name: string) {
    const baseSlug = slugify(name);
    const similarProducts = await this.prisma.product.findMany({
      where: { slug: { startsWith: baseSlug } },
      select: { slug: true },
    });
    const takenSlugs = new Set(similarProducts.map((product) => product.slug));
    return findFreeSlug(baseSlug, takenSlugs);
  }

  private buildVariantChanges(
    changes: VariantChangesDto,
  ): Prisma.ProductUncheckedUpdateInput['variants'] {
    return {
      create: changes.create,
      update: changes.update?.map(({ id, ...variantData }) => ({
        where: { id },
        data: variantData,
      })),
      delete: changes.delete?.map((variantId) => ({ id: variantId })),
    };
  }
}
