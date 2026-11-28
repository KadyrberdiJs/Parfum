import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { SitemapService } from './sitemap.service';

const updatedAt = new Date('2026-11-01T10:00:00.000Z');

function createService(storefrontUrl: string | undefined) {
  const db = {
    product: {
      findMany: jest.fn().mockResolvedValue([{ slug: 'oud-wood', updatedAt }]),
    },
    category: {
      findMany: jest.fn().mockResolvedValue([{ slug: 'men', updatedAt }]),
    },
    collection: {
      findMany: jest.fn().mockResolvedValue([{ slug: 'winter', updatedAt }]),
    },
  };
  const config = { get: jest.fn().mockReturnValue(storefrontUrl) };
  const service = new SitemapService(
    db as unknown as PrismaService,
    config as unknown as ConfigService,
  );
  return { service, db };
}

describe('SitemapService', () => {
  it('lists storefront pages, products, categories and active collections', async () => {
    const { service, db } = createService('https://shop.example/');
    const xml = await service.buildSitemap();

    expect(xml).toContain('<loc>https://shop.example/</loc>');
    expect(xml).toContain('<loc>https://shop.example/shop</loc>');
    expect(xml).toContain(
      '<loc>https://shop.example/products/oud-wood</loc><lastmod>2026-11-01T10:00:00.000Z</lastmod>',
    );
    expect(xml).toContain('<loc>https://shop.example/shop?category=men</loc>');
    expect(xml).toContain(
      '<loc>https://shop.example/shop?collection=winter</loc>',
    );
    expect(db.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true, shop: { status: 'APPROVED' } },
      }),
    );
    expect(db.collection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isActive: true } }),
    );
  });

  it('escapes XML characters in the storefront address', async () => {
    const { service } = createService('https://shop.example/?a=1&b=2');
    const xml = await service.buildSitemap();
    expect(xml).toContain('?a=1&amp;b=2');
  });

  it('is unavailable until STOREFRONT_URL is set', async () => {
    const { service } = createService(undefined);
    await expect(service.buildSitemap()).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
