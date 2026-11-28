import { findFreeSlug, slugify } from './product-slug';

describe('product slugs', () => {
  it('turns a name into a lowercase, hyphenated slug', () => {
    expect(slugify('Oud Wood')).toBe('oud-wood');
    expect(slugify("  Angel's Share ")).toBe('angels-share');
    expect(slugify('Baccarat Rouge 540')).toBe('baccarat-rouge-540');
    expect(slugify('Ödül & Gül—Eau de Parfum')).toBe('odul-gul-eau-de-parfum');
  });

  it('falls back to "product" when nothing usable is left', () => {
    expect(slugify('Духи')).toBe('product');
    expect(slugify('!!!')).toBe('product');
  });

  it('keeps long slugs short enough for a suffix, without a trailing hyphen', () => {
    const slug = slugify(`${'a'.repeat(89)} b`);
    expect(slug.length).toBeLessThanOrEqual(90);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('adds the first free number when the slug is taken', () => {
    expect(findFreeSlug('libre', new Set())).toBe('libre');
    expect(findFreeSlug('libre', new Set(['libre', 'libre-2']))).toBe(
      'libre-3',
    );
  });
});
