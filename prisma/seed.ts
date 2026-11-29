// Fills a development database with the Gladius storefront: categories, a "Perfumes for Winter" collection,
// sample perfumes sized 10/20/30/50 ml, gift packages and an editable landing page.
// Safe to run twice: catalogue rows are upserted by slug; landing page, gift packages and announcements
// are only created while their tables are empty.
//
//   yarn seed                                   (uses an existing ADMIN/SUPER_ADMIN as the shop owner)
//   SEED_ADMIN_PASSWORD=... yarn seed           (also creates the "gladius" super admin if none exists)
// Runs from the compiled build (the generated Prisma client imports .js paths ts-node cannot resolve).
// Photos come from prisma/seed-assets and are copied into uploads/ of the current directory.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import { copyFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { randomUUID } from 'crypto';
import { extname, join } from 'path';
import { PrismaClient, Prisma } from '../generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const SIZES = [10, 20, 30, 50];
const ASSETS =
  process.env.SEED_ASSETS_DIR ?? join(process.cwd(), 'prisma', 'seed-assets');
const UPLOADS = join(process.cwd(), 'uploads');

const CATEGORIES = [
  {
    slug: 'women',
    name: 'Women',
    description: 'Florals, musks and gourmands.',
  },
  { slug: 'men', name: 'Men', description: 'Woods, citrus and ambers.' },
  {
    slug: 'unisex',
    name: 'Unisex',
    description: 'Scents for whoever wears them.',
  },
];

const COLLECTIONS = [
  {
    slug: 'perfumes-for-winter',
    name: 'Perfumes for Winter',
    description: 'Warm, enveloping scents for the cold months.',
    products: [
      'oud-wood',
      'angels-share',
      'baccarat-rouge-540',
      'aventus',
      'valaya',
    ],
  },
  {
    slug: 'bestsellers',
    name: 'Bestsellers',
    description: 'The fragrances our clients ask for most.',
    products: [
      'oud-wood',
      'baccarat-rouge-540',
      'aventus',
      'bleu-de-chanel',
      'valaya',
      'sedley',
    ],
  },
];

// Sample prices per millilitre in TMT; replace with real ones from the admin.
const PERFUMES: Array<{
  slug: string;
  name: string;
  brand: string;
  category: string;
  perMl: number;
  stockMl: number;
  description: string;
}> = [
  {
    slug: 'oud-wood',
    name: 'Oud Wood',
    brand: 'Tom Ford',
    category: 'unisex',
    perMl: 12,
    stockMl: 420,
    description:
      'Rare oud softened by rosewood and cardamom — warm, quietly smoky and refined. Top: rosewood, cardamom. Heart: oud, sandalwood. Base: tonka, amber.',
  },
  {
    slug: 'bleu-de-chanel',
    name: 'Bleu de Chanel',
    brand: 'Chanel',
    category: 'men',
    perMl: 9,
    stockMl: 560,
    description:
      'Fresh citrus over smooth incense and cedar, easy from morning to evening. Top: grapefruit, mint. Heart: ginger, jasmine. Base: incense, cedar.',
  },
  {
    slug: 'valaya',
    name: 'Valaya',
    brand: 'Parfums de Marly',
    category: 'women',
    perMl: 14,
    stockMl: 300,
    description:
      'Soft white musk and aldehydes with a delicate floral heart — luminous and polished. Top: bergamot, aldehydes. Heart: orange blossom, peach. Base: white musk, vanilla.',
  },
  {
    slug: 'molecule-02',
    name: 'Molecule 02',
    brand: 'Escentric Molecules',
    category: 'unisex',
    perMl: 7,
    stockMl: 600,
    description:
      'A single molecule — ambroxan — that settles close to the skin and becomes your own.',
  },
  {
    slug: 'sedley',
    name: 'Sedley',
    brand: 'Parfums de Marly',
    category: 'men',
    perMl: 13,
    stockMl: 280,
    description:
      'Fresh mint and citrus over aromatic lavender — crisp and effortless. Top: spearmint, grapefruit. Heart: lavender, geranium. Base: sandalwood, cedar.',
  },
  {
    slug: 'aventus',
    name: 'Aventus',
    brand: 'Creed',
    category: 'men',
    perMl: 16,
    stockMl: 40,
    description:
      'Fruity and smoky — pineapple and birch over a mossy, musky base.',
  },
  {
    slug: 'baccarat-rouge-540',
    name: 'Baccarat Rouge 540',
    brand: 'Maison Francis Kurkdjian',
    category: 'unisex',
    perMl: 18,
    stockMl: 260,
    description:
      'Saffron and jasmine over ambergris and fir resin — an airy, glowing trail.',
  },
  {
    slug: 'angels-share',
    name: 'Angels’ Share',
    brand: 'Kilian',
    category: 'unisex',
    perMl: 15,
    stockMl: 220,
    description:
      'Cognac, cinnamon and praline — a warm, gourmand scent for winter evenings.',
  },
  {
    slug: 'erba-pura',
    name: 'Erba Pura',
    brand: 'Xerjoff',
    category: 'unisex',
    perMl: 14,
    stockMl: 240,
    description:
      'Sicilian citrus and ripe fruits over white musk and amber — radiant and sweet.',
  },
  {
    slug: 'libre',
    name: 'Libre',
    brand: 'Yves Saint Laurent',
    category: 'women',
    perMl: 8,
    stockMl: 380,
    description:
      'Lavender and orange blossom with a warm vanilla musk — bold and floral.',
  },
  {
    slug: 'delina',
    name: 'Delina',
    brand: 'Parfums de Marly',
    category: 'women',
    perMl: 14,
    stockMl: 200,
    description:
      'Turkish rose and lychee with soft vanilla — a modern, romantic floral.',
  },
];

async function main() {
  const owner = await findOrCreateOwner();
  const shop = await prisma.shop.upsert({
    where: { slug: 'gladius' },
    update: {},
    create: {
      name: 'Gladius',
      slug: 'gladius',
      email: 'hello@gladius.example',
      description: 'Original fragrances, refilled by the millilitre.',
      status: 'APPROVED',
      ownerId: owner.id,
    },
  });

  const categories = new Map<string, number>();
  for (const category of CATEGORIES) {
    const row = await prisma.category.upsert({
      where: { slug: category.slug },
      update: {},
      create: category,
    });
    categories.set(category.slug, row.id);
  }

  const products = new Map<string, number>();
  for (const perfume of PERFUMES) {
    const existing = await prisma.product.findUnique({
      where: { slug: perfume.slug },
    });
    if (existing) {
      products.set(perfume.slug, existing.id);
      continue;
    }
    const created = await prisma.product.create({
      data: {
        slug: perfume.slug,
        name: perfume.name,
        brand: perfume.brand,
        description: perfume.description,
        categoryId: categories.get(perfume.category)!,
        shopId: shop.id,
        stockMl: perfume.stockMl,
        stockMovements: {
          create: {
            type: 'REFILL',
            deltaMl: perfume.stockMl,
            balanceMl: perfume.stockMl,
            actorId: owner.id,
            note: 'Initial stock (seed)',
          },
        },
        stockCost: { create: { quantityMl: perfume.stockMl, value: 0 } },
        variants: {
          create: SIZES.map((ml) => ({
            ml,
            price: new Prisma.Decimal(perfume.perMl * ml),
            sku: `${perfume.slug}-${ml}`,
          })),
        },
      },
    });
    await prisma.stockCostMove.create({
      data: {
        productId: created.id,
        source: 'OPENING',
        sourceId: created.id,
        quantityMl: perfume.stockMl,
        value: 0,
      },
    });
    products.set(perfume.slug, created.id);
  }

  // Product photos: prisma/seed-assets/products/<slug>.jpg, attached to products that have none yet.
  for (const [slug, productId] of products) {
    const hasImages = await prisma.productImage.count({ where: { productId } });
    if (hasImages) continue;
    const links = await imageLink(join('products', `${slug}.jpg`));
    if (links)
      await prisma.product.update({
        where: { id: productId },
        data: { images: links },
      });
  }

  const collections = new Map<string, number>();
  for (const collection of COLLECTIONS) {
    const row = await prisma.collection.upsert({
      where: { slug: collection.slug },
      update: {},
      create: {
        slug: collection.slug,
        name: collection.name,
        description: collection.description,
      },
    });
    collections.set(collection.slug, row.id);
    if (
      (await prisma.productCollection.count({
        where: { collectionId: row.id },
      })) === 0
    ) {
      await prisma.productCollection.createMany({
        data: collection.products.map((slug, position) => ({
          collectionId: row.id,
          productId: products.get(slug)!,
          position,
        })),
      });
    }
  }

  if ((await prisma.giftPackage.count()) === 0) {
    await prisma.giftPackage.create({
      data: {
        name: 'Gift bag',
        description:
          'Chocolate kraft bag, satin ribbon and a label written with their name.',
        price: new Prisma.Decimal(30),
        position: 0,
        images: await imageLink('bag.avif'),
      },
    });
    await prisma.giftPackage.create({
      data: {
        name: 'Signature gift',
        description:
          'The gift bag, plus a card with your message and QR code, and Gladius chocolates.',
        price: new Prisma.Decimal(70),
        position: 1,
        images: await imageLink('gift.avif'),
      },
    });
  }

  if ((await prisma.announcement.count()) === 0) {
    await prisma.announcement.createMany({
      data: [
        {
          text: 'Original fragrances, refilled by the millilitre',
          position: 0,
        },
        {
          text: 'Gift wrapping with ribbon, a name label, a card and chocolates',
          linkUrl: '/#gift',
          position: 1,
        },
        {
          text: 'Delivery or boutique pickup — we call to confirm',
          position: 2,
        },
      ],
    });
  }

  if ((await prisma.homeSection.count()) === 0) {
    await seedHome(categories, collections);
  }

  console.log(`Seeded shop "${shop.name}" with ${products.size} perfumes.`);
}

async function seedHome(
  categories: Map<string, number>,
  collections: Map<string, number>,
) {
  await prisma.homeSection.create({
    data: {
      type: 'HERO',
      position: 0,
      items: {
        create: [
          {
            position: 0,
            eyebrow: 'Gladius · Extrait de parfum',
            title: 'The Refill Edit',
            linkLabel: 'Discover More',
            linkUrl: '/shop',
            images: await slotLinks(['hero.avif', 'sprays.avif']),
          },
          {
            position: 1,
            eyebrow: 'Gift wrapping',
            title: 'The Gift Edit',
            linkLabel: 'Discover More',
            linkUrl: '/#gift',
            images: await slotLinks(['gift.avif', 'bag.avif']),
          },
          {
            position: 2,
            eyebrow: 'Hand-labelled',
            title: 'Your Fragrance, Our Bottle',
            linkLabel: 'Discover More',
            linkUrl: '/shop',
            images: await slotLinks(['refill.avif', 'lineup.avif']),
          },
        ],
      },
    },
  });
  await prisma.homeSection.create({
    data: {
      type: 'PRODUCT_TABS',
      position: 1,
      title: 'The Refill Edit',
      linkLabel: 'Discover More',
      linkUrl: '/shop',
      body: 'Gladius brings you the world’s most loved fragrances — Tom Ford, Creed, Parfums de Marly, Kurkdjian and more — decanted to order into our own bottles, from 10 to 50 ml, and wrapped as a gift when it’s for someone else.',
      items: {
        create: CATEGORIES.map((category, position) => ({
          position,
          title: category.name,
          categoryId: categories.get(category.slug),
        })),
      },
    },
  });
  await prisma.homeSection.create({
    data: {
      type: 'TILES',
      position: 2,
      items: {
        create: [
          {
            position: 0,
            eyebrow: 'The refill',
            title: 'Travel Sprays',
            linkLabel: '10 & 20 ml',
            linkUrl: '/shop',
            images: await slotLinks(['sprays.avif']),
          },
          {
            position: 1,
            eyebrow: 'Hand-labelled',
            title: 'Gladius Flacons',
            linkLabel: '30 & 50 ml',
            linkUrl: '/shop',
            images: await slotLinks(['refill.avif']),
          },
          {
            position: 2,
            eyebrow: 'Gift wrapping',
            title: 'Made to Be Given',
            linkLabel: 'Discover More',
            linkUrl: '/#gift',
            images: await slotLinks(['bag.avif']),
          },
        ],
      },
    },
  });
  await prisma.homeSection.create({
    data: {
      type: 'FEATURED',
      position: 3,
      eyebrow: 'Winter 2026',
      title: 'Perfumes for Winter',
      linkLabel: 'Discover the collection',
      linkUrl: '/shop?collection=perfumes-for-winter',
      collectionId: collections.get('perfumes-for-winter'),
      images: await imageLink('hero.avif'),
    },
  });
  await prisma.homeSection.create({
    data: {
      type: 'GIFTS',
      position: 4,
      eyebrow: 'Gift Wrapping',
      title: 'The Gift Edit',
      body: 'Give any fragrance in Gladius wrapping: our chocolate kraft bag tied with satin ribbon, a label written with their name — and for the Signature gift, a card carrying your message and Gladius chocolates.',
      linkLabel: 'Choose a fragrance',
      linkUrl: '/shop',
      images: await imageLink('gift.avif'),
    },
  });
  await prisma.homeSection.create({
    data: {
      type: 'SERVICES',
      position: 5,
      items: {
        create: [
          {
            position: 0,
            eyebrow: 'refill',
            title: 'Refilled to order',
            body: 'Every bottle is decanted from the original when you order — then labelled by hand.',
          },
          {
            position: 1,
            eyebrow: 'phone',
            title: 'Delivery or pickup',
            body: 'We call to confirm your order and the delivery fee. Pickup from the boutique is free.',
          },
          {
            position: 2,
            eyebrow: 'instagram',
            title: '@gladius_fragrance',
            body: 'Follow us for new arrivals and the gifts our clients send.',
            linkLabel: 'Follow us',
            linkUrl: 'https://www.instagram.com/gladius_fragrance/',
          },
        ],
      },
    },
  });
}

// Copies a seed photo into uploads/ and returns a nested create for an owner's image links.
async function storeAsset(fileName: string) {
  const source = join(ASSETS, fileName);
  if (!existsSync(source)) return null;
  const storageKey = `images/${randomUUID()}${extname(fileName)}`;
  await mkdir(join(UPLOADS, 'images'), { recursive: true });
  await copyFile(source, join(UPLOADS, storageKey));
  return { storageKey, url: `/uploads/${storageKey}` };
}

async function imageLink(fileName: string) {
  const stored = await storeAsset(fileName);
  return stored
    ? { create: [{ position: 0, image: { create: stored } }] }
    : undefined;
}

async function slotLinks(fileNames: string[]) {
  const create: Array<{
    position: number;
    image: { create: { storageKey: string; url: string } };
  }> = [];
  for (const [position, fileName] of fileNames.entries()) {
    const stored = await storeAsset(fileName);
    if (stored) create.push({ position, image: { create: stored } });
  }
  return create.length ? { create } : undefined;
}

async function findOrCreateOwner() {
  const shop = await prisma.shop.findUnique({
    where: { slug: 'gladius' },
    select: { owner: true },
  });
  if (shop) return shop.owner;
  const free = await prisma.user.findFirst({
    where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, shop: null },
    orderBy: { id: 'asc' },
  });
  if (free) return free;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password || password.length < 8)
    throw new Error(
      'No admin without a shop exists. Set SEED_ADMIN_PASSWORD (8+ characters) to create the "gladius" super admin.',
    );
  return prisma.user.create({
    data: {
      username: 'gladius',
      fullName: 'Gladius Admin',
      password: await bcrypt.hash(password, 10),
      role: 'SUPER_ADMIN',
    },
  });
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
