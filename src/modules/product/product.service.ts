import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto, VariantChangesDto } from './dto/update-product.dto';
import { ManageProductsQueryDto } from './dto/manage-products-query.dto';
import { Prisma } from '../../../generated/prisma/client';
import { ownedProductWhere, ownedShopWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ImageLink } from '../image/image-links';
import { ImageService } from '../image/image.service';
import { orderedImages } from './product-image.service';
import { ProductQueryDto } from './dto/product-query.dto';
import {
  DiscountSchedule,
  hasDiscountInput,
  mergeDiscountUpdate,
  parseDiscountFields,
} from './product-discount';
import {
  presentProduct,
  publicProductInclude,
  publicProductWhere,
} from './product-presenter';
import {
  buildProductCatalogQuery,
  buildProductSearchQuery,
  buildShowcaseQuery,
  normalizeSearchQuery,
  ProductSearchFilter,
  TRIGRAM_SIMILARITY_THRESHOLD,
  usesFuzzySearch,
} from './product-search';
import { findFreeSlug, slugify } from './product-slug';

@Injectable()
export class ProductService {
  constructor(
    private prisma: PrismaService,
    private imageService: ImageService,
  ) {}

  async create(dto: CreateProductDto, user: AuthUser) {
    const {
      variants,
      stockMl = 0,
      discountPercent,
      discountStartsAt,
      discountEndsAt,
      ...productData
    } = dto;

    const shop = await this.prisma.shop.findFirst({
      where: { id: dto.shopId, ...ownedShopWhere(user) },
    });
    if (!shop) throw new ForbiddenException('You do not own this shop');

    const discountInput = { discountPercent, discountStartsAt, discountEndsAt };
    const discountData = hasDiscountInput(discountInput)
      ? parseDiscountFields(discountInput)
      : {};

    const slug =
      productData.slug ?? (await this.generateFreeSlug(productData.name));

    try {
      const product = await this.prisma.$transaction(async (transaction) => {
        const created = await transaction.product.create({
          data: {
            ...productData,
            ...discountData,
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
            stockCost: { create: { quantityMl: stockMl, value: 0 } },
            variants: {
              create: variants,
            },
          },
          include: { variants: true, images: orderedImages },
        });
        if (stockMl > 0) {
          await transaction.stockCostMove.create({
            data: {
              productId: created.id,
              source: 'OPENING',
              sourceId: created.id,
              quantityMl: stockMl,
              value: 0,
            },
          });
        }
        return created;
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

  // Storefront listing: filter by category, collection, sale state, search text or ids; in-stock items appear first.
  async findAll(query: ProductQueryDto = new ProductQueryDto()) {
    const categoryIds = await this.resolveCategoryIds(query);
    if (categoryIds && categoryIds.length === 0) return [];

    const searchTerm = query.q ? normalizeSearchQuery(query.q) : '';
    if (searchTerm) {
      const ids = await this.searchProductIds({
        searchTerm,
        categoryIds,
        collectionSlug: query.collection,
        ids: query.ids,
        onSale: query.onSale,
        sort: query.sort,
        skip: query.skip,
        limit: query.limit,
      });
      return this.loadProductsInOrder(ids);
    }

    const rows = await this.prisma.$queryRaw<{ id: number }[]>(
      buildProductCatalogQuery({
        categoryIds,
        collectionSlug: query.collection,
        ids: query.ids,
        onSale: query.onSale,
        sort: query.sort,
        skip: query.skip,
        limit: query.limit,
      }),
    );
    return this.loadProductsInOrder(rows.map((row) => row.id));
  }

  // Products for a landing-page block: in-stock first, keeping collection order or newest first for categories.
  async findShowcase(
    source: { categoryId?: number | null; collectionId?: number | null },
    limit: number,
  ) {
    if (source.collectionId) {
      const rows = await this.prisma.$queryRaw<{ id: number }[]>(
        buildShowcaseQuery({ collectionId: source.collectionId, limit }),
      );
      return this.loadProductsInOrder(rows.map((row) => row.id));
    }
    if (!source.categoryId) return [];
    const categoryIds = await this.withChildCategories([source.categoryId]);
    if (categoryIds.length === 0) return [];
    const rows = await this.prisma.$queryRaw<{ id: number }[]>(
      buildShowcaseQuery({ categoryIds, limit }),
    );
    return this.loadProductsInOrder(rows.map((row) => row.id));
  }

  private async searchProductIds(filter: ProductSearchFilter) {
    const searchQuery = buildProductSearchQuery(filter);
    if (!usesFuzzySearch(filter.searchTerm)) {
      const rows = await this.prisma.$queryRaw<{ id: number }[]>(searchQuery);
      return rows.map((row) => row.id);
    }
    const threshold = String(TRIGRAM_SIMILARITY_THRESHOLD);
    const rows = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT set_config('pg_trgm.word_similarity_threshold', ${threshold}, true),
               set_config('pg_trgm.similarity_threshold', ${threshold}, true)
      `;
      return tx.$queryRaw<{ id: number }[]>(searchQuery);
    });
    return rows.map((row) => row.id);
  }

  private async resolveCategoryIds(query: ProductQueryDto) {
    if (!query.categoryId && !query.category) return undefined;
    const roots = await this.prisma.category.findMany({
      where: query.categoryId
        ? { id: query.categoryId }
        : { slug: query.category },
      select: { id: true },
    });
    return this.withChildCategories(roots.map((root) => root.id));
  }

  private async withChildCategories(ids: number[]) {
    if (ids.length === 0) return [];
    const children = await this.prisma.category.findMany({
      where: { parentId: { in: ids } },
      select: { id: true },
    });
    return [...ids, ...children.map((child) => child.id)];
  }

  private async loadProductsInOrder(ids: number[]) {
    if (ids.length === 0) return [];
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

  async findManaged(user: AuthUser, query: ManageProductsQueryDto) {
    const products = await this.prisma.product.findMany({
      include: publicProductInclude,
      where: await this.buildManagedWhere(user, query),
      take: query.limit,
      ...(query.cursor && { cursor: { id: query.cursor }, skip: 1 }),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return products.map((product) => this.present(product));
  }

  private async buildManagedWhere(
    user: AuthUser,
    query: ManageProductsQueryDto,
  ): Promise<Prisma.ProductWhereInput> {
    const where: Prisma.ProductWhereInput = {
      AND: [ownedProductWhere(user)],
    };
    if (query.categoryId) {
      where.categoryId = {
        in: await this.withChildCategories([query.categoryId]),
      };
    }
    if (query.collectionId) {
      where.collections = { some: { collectionId: query.collectionId } };
    }
    return where;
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
    const {
      variants,
      discountPercent,
      discountStartsAt,
      discountEndsAt,
      ...productData
    } = dto;

    const data: Prisma.ProductUncheckedUpdateInput = { ...productData };
    const discountInput = { discountPercent, discountStartsAt, discountEndsAt };

    if (variants) {
      data.variants = this.buildVariantChanges(variants);
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          if (hasDiscountInput(discountInput)) {
            const existing = await tx.product.findFirst({
              where: { id, AND: [ownedProductWhere(user)] },
              select: {
                discountPercent: true,
                discountStartsAt: true,
                discountEndsAt: true,
              },
            });
            if (!existing) {
              throw new NotFoundException(`Product with id:${id} not found!`);
            }
            Object.assign(data, mergeDiscountUpdate(existing, discountInput));
          }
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
    T extends DiscountSchedule & {
      images: ImageLink[];
      stockMl: number;
      variants: { ml: number; price?: Prisma.Decimal }[];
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
