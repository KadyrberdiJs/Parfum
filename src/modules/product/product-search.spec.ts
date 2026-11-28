import {
  buildProductCatalogQuery,
  buildProductSearchQuery,
  buildShowcaseQuery,
  escapeLikePattern,
  normalizeSearchQuery,
  usesFuzzySearch,
} from './product-search';

describe('product catalog and trigram search query builders', () => {
  it('normalizes whitespace and escapes LIKE wildcards', () => {
    expect(normalizeSearchQuery('  tom   ford  ')).toBe('tom ford');
    expect(escapeLikePattern('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });

  it('enables fuzzy matching only for queries with at least 3 characters', () => {
    expect(usesFuzzySearch('ou')).toBe(false);
    expect(usesFuzzySearch('oud')).toBe(true);
  });

  it('orders catalog queries with in-stock products first and supports onSale filtering', () => {
    const query = buildProductCatalogQuery({
      categoryIds: [3, 7],
      collectionSlug: 'winter',
      onSale: true,
      sort: 'price_asc',
      skip: 10,
      limit: 20,
    });

    expect(query.sql).toContain("p.is_active = true AND s.status = 'APPROVED'");
    expect(query.sql).toContain('p.stock_ml >= pv.ml');
    expect(query.sql).toContain('p.discount_percent IS NOT NULL');
    expect(query.sql).toContain('MIN(price) AS min_price');
    expect(query.sql).toContain('(100 - p.discount_percent)::numeric / 100');
    expect(query.values).toEqual(
      expect.arrayContaining([3, 7, 'winter', 20, 10]),
    );
  });

  it('builds a parameterized trigram query ranked in-stock first then by relevance', () => {
    const query = buildProductSearchQuery({
      searchTerm: 'bakarat',
      categoryIds: [3, 7],
      collectionSlug: 'winter',
      ids: [10, 20],
      onSale: true,
      skip: 20,
      limit: 10,
    });

    expect(query.sql).toContain("p.is_active = true AND s.status = 'APPROVED'");
    expect(query.sql).toContain('<%');
    expect(query.sql).toContain('word_similarity');
    expect(query.sql).toContain('p.stock_ml >= pv.ml');
    expect(query.sql).toContain('p.discount_percent IS NOT NULL');
    expect(query.sql).toContain('p.category_id IN');
    expect(query.sql).toContain('c.slug =');
    expect(query.sql).toContain('p.id IN');
    expect(query.sql).not.toContain('bakarat');
    expect(query.values).toContain('%bakarat%');
    expect(query.values).toContain('bakarat');
    expect(query.values).toContain('winter');
    expect(query.values).toEqual(
      expect.arrayContaining([3, 7, 10, 20, 10, 20]),
    );
  });

  it('uses substring matching only for short queries', () => {
    const query = buildProductSearchQuery({
      searchTerm: 'ou',
      skip: 0,
      limit: 20,
    });

    expect(query.sql).toContain('ILIKE');
    expect(query.sql).not.toContain('<%');
    expect(query.values).toContain('%ou%');
  });

  it('joins cheapest variant price and applies active discounts when sorting search results by price', () => {
    const asc = buildProductSearchQuery({
      searchTerm: 'oud',
      sort: 'price_asc',
      skip: 0,
      limit: 20,
    });
    const desc = buildProductSearchQuery({
      searchTerm: 'oud',
      sort: 'price_desc',
      skip: 0,
      limit: 20,
    });

    expect(asc.sql).toContain('MIN(price) AS min_price');
    expect(asc.sql).toContain('(100 - p.discount_percent)::numeric / 100');
    expect(asc.sql).toContain('ASC, p.id DESC');
    expect(desc.sql).toContain('DESC, p.id DESC');
  });

  it('respects explicit name and newest sorting after in-stock ordering', () => {
    const byName = buildProductSearchQuery({
      searchTerm: 'oud',
      sort: 'name',
      skip: 0,
      limit: 20,
    });
    const byNewest = buildProductSearchQuery({
      searchTerm: 'oud',
      sort: 'newest',
      skip: 0,
      limit: 20,
    });

    expect(byName.sql).toContain('p.stock_ml >= pv.ml');
    expect(byName.sql).toContain('p.name ASC, p.id ASC');
    expect(byNewest.sql).toContain('p.created_at DESC, p.id DESC');
  });

  it('orders showcase queries with in-stock products first', () => {
    const byCollection = buildShowcaseQuery({ collectionId: 4, limit: 12 });
    const byCategory = buildShowcaseQuery({ categoryIds: [3, 7], limit: 4 });

    expect(byCollection.sql).toContain('p.stock_ml >= pv.ml');
    expect(byCollection.sql).toContain('pc.position ASC, pc.product_id ASC');
    expect(byCollection.values).toEqual([4, 12]);

    expect(byCategory.sql).toContain('p.stock_ml >= pv.ml');
    expect(byCategory.sql).toContain('p.created_at DESC, p.id DESC');
    expect(byCategory.values).toEqual([3, 7, 4]);
  });
});
