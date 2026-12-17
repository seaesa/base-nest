const LOCALES = ['en', 'vi'] as const;
export type Locale = (typeof LOCALES)[number];

const isLocale = (value: string): value is Locale => LOCALES.some((locale) => locale === value);

/** First supported language in an `Accept-Language` header (quality order is the client's order), else English. */
export function localeOf(acceptLanguage: string | undefined): Locale {
  for (const part of (acceptLanguage ?? '').split(',')) {
    const [tag = ''] = part.trim().toLowerCase().split(/[;-]/u);
    if (isLocale(tag)) return tag;
  }
  return 'en';
}

/** A stored locale, falling back to English when a row holds one the API no longer writes. */
export const storedLocale = (value: string): Locale => (isLocale(value) ? value : 'en');
