// Leaves room for a "-2", "-3"… suffix within the 100-character slug limit.
const MAX_BASE_SLUG_LENGTH = 90;

// "Angel's Share" → "angels-share", "Ödül Gül" → "odul-gul".
export function slugify(text: string) {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_BASE_SLUG_LENGTH)
    .replace(/^-+|-+$/g, '');
  // Names with no Latin letters or digits (e.g. Cyrillic) have nothing left to use.
  return slug || 'product';
}

export function findFreeSlug(baseSlug: string, takenSlugs: Set<string>) {
  let slug = baseSlug;
  for (let suffix = 2; takenSlugs.has(slug); suffix++) {
    slug = `${baseSlug}-${suffix}`;
  }
  return slug;
}
