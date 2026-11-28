import { Prisma } from '../../../generated/prisma/client';
import { ProductSort } from './dto/product-query.dto';

export const TRIGRAM_SIMILARITY_THRESHOLD = 0.3;
export const MIN_FUZZY_QUERY_LENGTH = 3;

const SEARCH_TEXT = Prisma.sql`(COALESCE(p.brand, '') || ' ' || p.name)`;

const IN_STOCK_ORDER = Prisma.sql`CASE
  WHEN EXISTS (
    SELECT 1
    FROM product_variants pv
    WHERE pv.product_id = p.id AND p.stock_ml >= pv.ml
  ) THEN 0
  ELSE 1
END ASC`;

const ACTIVE_DISCOUNT_CONDITION = Prisma.sql`(
  p.discount_percent IS NOT NULL
  AND (p.discount_starts_at IS NULL OR p.discount_starts_at <= NOW())
  AND (p.discount_ends_at IS NULL OR p.discount_ends_at > NOW())
)`;

const EFFECTIVE_MIN_PRICE = Prisma.sql`ROUND(
  cheapest.min_price * (
    CASE
      WHEN ${ACTIVE_DISCOUNT_CONDITION}
      THEN (100 - p.discount_percent)::numeric / 100
      ELSE 1
    END
  ),
  2
)`;

export interface ProductCatalogFilter {
  categoryIds?: number[];
  collectionSlug?: string;
  ids?: number[];
  onSale?: boolean;
  sort?: ProductSort;
  skip: number;
  limit: number;
}

export interface ProductSearchFilter extends ProductCatalogFilter {
  searchTerm: string;
}

export interface ProductShowcaseFilter {
  collectionId?: number | null;
  categoryIds?: number[];
  limit: number;
}

export function normalizeSearchQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function usesFuzzySearch(searchTerm: string): boolean {
  return searchTerm.length >= MIN_FUZZY_QUERY_LENGTH;
}

export function buildProductCatalogQuery(
  filter: ProductCatalogFilter,
): Prisma.Sql {
  const conditions = buildBaseConditions(filter);
  const priceJoin = buildPriceJoin(filter.sort);
  const orderBy = buildCatalogOrderBy(filter.sort);

  return Prisma.sql`
    SELECT p.id
    FROM products p
    JOIN shops s ON s.id = p.shop_id
    ${priceJoin}
    WHERE ${Prisma.join(conditions, ' AND ')}
    ORDER BY ${IN_STOCK_ORDER}, ${orderBy}
    LIMIT ${filter.limit}
    OFFSET ${filter.skip}
  `;
}

export function buildProductSearchQuery(
  filter: ProductSearchFilter,
): Prisma.Sql {
  const likePattern = `%${escapeLikePattern(filter.searchTerm)}%`;
  const conditions = [
    ...buildBaseConditions(filter),
    buildTextMatchCondition(filter.searchTerm, likePattern),
  ];
  const priceJoin = buildPriceJoin(filter.sort);
  const orderBy = buildSearchOrderBy(
    filter.searchTerm,
    likePattern,
    filter.sort,
  );

  return Prisma.sql`
    SELECT p.id
    FROM products p
    JOIN shops s ON s.id = p.shop_id
    ${priceJoin}
    WHERE ${Prisma.join(conditions, ' AND ')}
    ORDER BY ${IN_STOCK_ORDER}, ${orderBy}
    LIMIT ${filter.limit}
    OFFSET ${filter.skip}
  `;
}

export function buildShowcaseQuery(filter: ProductShowcaseFilter): Prisma.Sql {
  if (filter.collectionId) {
    return Prisma.sql`
      SELECT p.id
      FROM product_collections pc
      JOIN products p ON p.id = pc.product_id
      JOIN shops s ON s.id = p.shop_id
      WHERE pc.collection_id = ${filter.collectionId}
        AND p.is_active = true
        AND s.status = 'APPROVED'
      ORDER BY ${IN_STOCK_ORDER}, pc.position ASC, pc.product_id ASC
      LIMIT ${filter.limit}
    `;
  }
  return Prisma.sql`
    SELECT p.id
    FROM products p
    JOIN shops s ON s.id = p.shop_id
    WHERE p.is_active = true
      AND s.status = 'APPROVED'
      AND p.category_id IN (${Prisma.join(filter.categoryIds ?? [])})
    ORDER BY ${IN_STOCK_ORDER}, p.created_at DESC, p.id DESC
    LIMIT ${filter.limit}
  `;
}

function buildBaseConditions(filter: ProductCatalogFilter): Prisma.Sql[] {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`p.is_active = true`,
    Prisma.sql`s.status = 'APPROVED'`,
  ];

  if (filter.categoryIds) {
    conditions.push(
      Prisma.sql`p.category_id IN (${Prisma.join(filter.categoryIds)})`,
    );
  }
  if (filter.collectionSlug) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1
      FROM product_collections pc
      JOIN collections c ON c.id = pc.collection_id
      WHERE pc.product_id = p.id
        AND c.slug = ${filter.collectionSlug}
        AND c.is_active = true
    )`);
  }
  if (filter.onSale) {
    conditions.push(ACTIVE_DISCOUNT_CONDITION);
  }
  if (filter.ids?.length) {
    conditions.push(Prisma.sql`p.id IN (${Prisma.join(filter.ids)})`);
  }
  return conditions;
}

function buildTextMatchCondition(
  searchTerm: string,
  likePattern: string,
): Prisma.Sql {
  if (!usesFuzzySearch(searchTerm)) {
    return Prisma.sql`${SEARCH_TEXT} ILIKE ${likePattern} ESCAPE '\\'`;
  }
  return Prisma.sql`(
    ${SEARCH_TEXT} ILIKE ${likePattern} ESCAPE '\\'
    OR ${searchTerm} <% ${SEARCH_TEXT}
    OR ${searchTerm} % ${SEARCH_TEXT}
  )`;
}

function buildPriceJoin(sort?: ProductSort): Prisma.Sql {
  if (sort !== 'price_asc' && sort !== 'price_desc') return Prisma.empty;
  return Prisma.sql`
    JOIN (
      SELECT product_id, MIN(price) AS min_price
      FROM product_variants
      GROUP BY product_id
    ) cheapest ON cheapest.product_id = p.id
  `;
}

function buildCatalogOrderBy(sort?: ProductSort): Prisma.Sql {
  if (sort === 'price_asc') {
    return Prisma.sql`${EFFECTIVE_MIN_PRICE} ASC, p.id DESC`;
  }
  if (sort === 'price_desc') {
    return Prisma.sql`${EFFECTIVE_MIN_PRICE} DESC, p.id DESC`;
  }
  if (sort === 'name') return Prisma.sql`p.name ASC, p.id ASC`;
  return Prisma.sql`p.created_at DESC, p.id DESC`;
}

function buildSearchOrderBy(
  searchTerm: string,
  likePattern: string,
  sort?: ProductSort,
): Prisma.Sql {
  if (sort === 'price_asc') {
    return Prisma.sql`${EFFECTIVE_MIN_PRICE} ASC, p.id DESC`;
  }
  if (sort === 'price_desc') {
    return Prisma.sql`${EFFECTIVE_MIN_PRICE} DESC, p.id DESC`;
  }
  if (sort === 'name') return Prisma.sql`p.name ASC, p.id ASC`;
  if (sort === 'newest') return Prisma.sql`p.created_at DESC, p.id DESC`;

  return Prisma.sql`
    CASE
      WHEN lower(p.name) = lower(${searchTerm}) THEN 3
      WHEN ${SEARCH_TEXT} ILIKE ${likePattern} ESCAPE '\\' THEN 2
      ELSE 1
    END DESC,
    (
      word_similarity(${searchTerm}, p.name)
      + word_similarity(${searchTerm}, ${SEARCH_TEXT})
      + similarity(${searchTerm}, ${SEARCH_TEXT})
    ) DESC,
    p.created_at DESC,
    p.id DESC
  `;
}
