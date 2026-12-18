/** Supported interface languages. Language choice never changes game progress keys. */
export type Locale = "en" | "pt-BR";
export const LOCALE_STORAGE_KEY = "deepSeaLocale";

export interface LocaleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Respect an explicit choice, then use the browser's preferred supported language. */
export function resolveLocale(saved: string | null, languages: readonly string[]): Locale {
  if (saved === "en" || saved === "pt-BR") return saved;
  for (const language of languages) {
    const normalized = language.toLowerCase();
    if (normalized === "pt" || normalized.startsWith("pt-")) return "pt-BR";
    if (normalized === "en" || normalized.startsWith("en-")) return "en";
  }
  return "en";
}

export function loadLocale(storage: LocaleStorage | undefined, languages: readonly string[]): Locale {
  try {
    return resolveLocale(storage?.getItem(LOCALE_STORAGE_KEY) ?? null, languages);
  } catch {
    return resolveLocale(null, languages);
  }
}

/** A blocked storage API must not prevent the current page from using a language. */
export function saveLocale(storage: LocaleStorage | undefined, locale: Locale): void {
  try {
    storage?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // The caller can still use the choice for this page session.
  }
}

export function formatNumber(locale: Locale, value: number): string {
  return new Intl.NumberFormat(locale).format(value);
}
