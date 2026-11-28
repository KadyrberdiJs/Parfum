// Languages the API answers errors in. The storefront and admin send their chosen language in
// Accept-Language; anything else (other API clients, missing header) gets English.
export type Locale = 'en' | 'tk' | 'ru';

export function resolveLocale(header: string | string[] | undefined): Locale {
  const value = Array.isArray(header) ? header[0] : header;
  const primary = value
    ?.split(',')[0]
    ?.split(';')[0]
    ?.trim()
    .toLowerCase()
    .split('-')[0];
  return primary === 'tk' || primary === 'ru' ? primary : 'en';
}
