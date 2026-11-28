import {
  buildProductSearchQuery,
  escapeLikePattern,
  normalizeSearchQuery,
  usesFuzzySearch,
} from './product-search';

describe('product trigram search query builder', () => {
  it('normalizes whitespace and escapes LIKE wildcards', () => {
    expect(normalizeSearchQuery('  tom   ford  ')).toBe('tom ford');
    expect(escapeLikePattern('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });

  it('enables fuzzy matching only for queries with at least 3 characters', () => {
    expect(usesFuzzySearch('ou')).toBe(false);
    expect(usesFuzzySearch('oud')).toBe(true);
  });

  it('builds a parameterized trigram query ranked by relevance by default', () => {
    const query = buildProductSearchQuery({
      searchTerm: 'bakarat',
      categoryIds: [3, 7],
      collectionSlug: 'winter',
      ids: [10, 20],
      skip: 20,
      limit: 10,
    });

    expect(query.sql).toContain("p.is_active = true AND s.status = 'APPROVED'");
    expect(query.sql).toContain('<%');
    expect(query.sql).toContain('word_similarity');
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

  it('joins cheapest variant price when sorting search results by price', () => {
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
    expect(asc.sql).toContain('ORDER BY cheapest.min_price ASC, p.id DESC');
    expect(desc.sql).toContain('ORDER BY cheapest.min_price DESC, p.id DESC');
  });

  it('respects explicit name and newest sorting on search results', () => {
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

    expect(byName.sql).toContain('ORDER BY p.name ASC, p.id ASC');
    expect(byNewest.sql).toContain('ORDER BY p.created_at DESC, p.id DESC');
  });
});
