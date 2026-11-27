import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ImageSlots } from '../image/image-slots';
import { ProductService } from '../product/product.service';
import { GiftPackageService } from '../gift-package/gift-package.service';
import { CreateHomeSectionDto } from './dto/home.dto';
import {
  FEATURED_PRODUCT_LIMIT,
  HomeService,
  TAB_PRODUCT_LIMIT,
} from './home.service';

function section(overrides: Record<string, unknown>) {
  return {
    id: 1,
    type: 'EDITORIAL',
    position: 0,
    isActive: true,
    eyebrow: null,
    title: null,
    body: null,
    linkLabel: null,
    linkUrl: null,
    categoryId: null,
    collectionId: null,
    category: null,
    collection: null,
    images: [],
    items: [],
    ...overrides,
  };
}

function item(overrides: Record<string, unknown>) {
  return {
    id: 10,
    sectionId: 1,
    position: 0,
    isActive: true,
    title: null,
    categoryId: null,
    collectionId: null,
    category: null,
    collection: null,
    images: [],
    ...overrides,
  };
}

describe('HomeService landing page', () => {
  const db = {
    announcement: { findMany: jest.fn() },
    homeSection: { findMany: jest.fn() },
  };
  const products = { findShowcase: jest.fn() };
  const giftPackages = { findActive: jest.fn() };
  let service: HomeService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.announcement.findMany.mockResolvedValue([
      { id: 1, text: 'Free gift label', linkUrl: null },
    ]);
    giftPackages.findActive.mockResolvedValue([]);
    products.findShowcase.mockImplementation(
      (source: { categoryId?: number; collectionId?: number }) =>
        Promise.resolve([
          { id: source.collectionId ?? source.categoryId ?? 0 },
        ]),
    );
    service = new HomeService(
      db as unknown as PrismaService,
      {} as ImageSlots,
      products as unknown as ProductService,
      giftPackages as unknown as GiftPackageService,
    );
  });

  it('fills the featured carousel from its collection and flattens image slots', async () => {
    db.homeSection.findMany.mockResolvedValue([
      section({
        type: 'FEATURED',
        title: 'Perfumes for Winter',
        categoryId: 2,
        collection: { id: 4, name: 'Winter', slug: 'winter', isActive: true },
        images: [{ position: 0, image: { id: 9, url: '/uploads/w.avif' } }],
      }),
    ]);

    const page = await service.getPage();

    expect(products.findShowcase).toHaveBeenCalledWith(
      { categoryId: 2, collectionId: 4 },
      FEATURED_PRODUCT_LIMIT,
    );
    expect(page.announcements).toHaveLength(1);
    expect(page.sections[0]).toMatchObject({
      title: 'Perfumes for Winter',
      image: { id: 9, url: '/uploads/w.avif' },
      products: [{ id: 4 }],
    });
    expect(page.sections[0]).not.toHaveProperty('images');
  });

  it('ignores an inactive collection and loads products per tab', async () => {
    db.homeSection.findMany.mockResolvedValue([
      section({
        type: 'PRODUCT_TABS',
        items: [
          item({ id: 11, title: 'Women', categoryId: 5 }),
          item({
            id: 12,
            title: 'Gift ideas',
            categoryId: 6,
            collection: { id: 8, name: 'Old', slug: 'old', isActive: false },
            images: [{ position: 1, image: { id: 3, url: '/uploads/b.avif' } }],
          }),
        ],
      }),
    ]);

    const page = await service.getPage();

    expect(products.findShowcase).toHaveBeenNthCalledWith(
      1,
      { categoryId: 5, collectionId: null },
      TAB_PRODUCT_LIMIT,
    );
    expect(products.findShowcase).toHaveBeenNthCalledWith(
      2,
      { categoryId: 6, collectionId: null },
      TAB_PRODUCT_LIMIT,
    );
    expect(page.sections[0].items[1]).toMatchObject({
      products: [{ id: 6 }],
      image: null,
      secondaryImage: { id: 3, url: '/uploads/b.avif' },
    });
  });

  it('only accepts site paths or http(s) links', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const meta = { type: 'body' as const, metatype: CreateHomeSectionDto };
    await expect(
      pipe.transform(
        { type: 'HERO', linkUrl: '/shop?collection=winter' },
        meta,
      ),
    ).resolves.toMatchObject({ linkUrl: '/shop?collection=winter' });
    for (const linkUrl of ['javascript:alert(1)', '//evil.example', 'shop']) {
      await expect(
        pipe.transform({ type: 'HERO', linkUrl }, meta),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(
      pipe.transform({ type: 'CAROUSEL' }, meta),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
