import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { publicProductWhere } from '../product/product-presenter';

type SitemapPage = { path: string; lastModified?: Date };

// The paths match the storefront's routes: /products/:slug and /shop?category= / ?collection=.
@Injectable()
export class SitemapService {
  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  async buildSitemap() {
    const storefrontUrl = this.config.get<string>('STOREFRONT_URL')?.trim();
    if (!storefrontUrl)
      throw new NotFoundException('Set STOREFRONT_URL to publish the sitemap');

    const pages: SitemapPage[] = [
      { path: '/' },
      { path: '/shop' },
      ...(await this.findProductPages()),
      ...(await this.findCategoryPages()),
      ...(await this.findCollectionPages()),
    ];
    return renderSitemap(storefrontUrl.replace(/\/+$/, ''), pages);
  }

  private async findProductPages(): Promise<SitemapPage[]> {
    const products = await this.prisma.product.findMany({
      where: publicProductWhere,
      select: { slug: true, updatedAt: true },
      orderBy: { id: 'asc' },
    });
    return products.map((product) => ({
      path: `/products/${product.slug}`,
      lastModified: product.updatedAt,
    }));
  }

  private async findCategoryPages(): Promise<SitemapPage[]> {
    const categories = await this.prisma.category.findMany({
      select: { slug: true, updatedAt: true },
      orderBy: { id: 'asc' },
    });
    return categories.map((category) => ({
      path: `/shop?category=${category.slug}`,
      lastModified: category.updatedAt,
    }));
  }

  private async findCollectionPages(): Promise<SitemapPage[]> {
    const collections = await this.prisma.collection.findMany({
      where: { isActive: true },
      select: { slug: true, updatedAt: true },
      orderBy: { id: 'asc' },
    });
    return collections.map((collection) => ({
      path: `/shop?collection=${collection.slug}`,
      lastModified: collection.updatedAt,
    }));
  }
}

function renderSitemap(origin: string, pages: SitemapPage[]) {
  const entries = pages.map((page) => renderEntry(origin, page)).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries,
    '</urlset>',
    '',
  ].join('\n');
}

function renderEntry(origin: string, page: SitemapPage) {
  const location = `<loc>${escapeXml(origin + page.path)}</loc>`;
  if (!page.lastModified) return `  <url>${location}</url>`;
  const lastModified = `<lastmod>${page.lastModified.toISOString()}</lastmod>`;
  return `  <url>${location}${lastModified}</url>`;
}

function escapeXml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
