import { describe, expect, it } from "vitest";
import { formatNumber, loadLocale, LOCALE_STORAGE_KEY, resolveLocale, saveLocale } from "../src/i18n/locale.js";

describe("locale preferences", () => {
  it("prefers a saved choice over browser languages", () => {
    expect(resolveLocale("en", ["pt-BR"])).toBe("en");
    expect(resolveLocale("pt-BR", ["en-US"])).toBe("pt-BR");
  });

  it("uses the first supported browser language and falls back to English", () => {
    expect(resolveLocale(null, ["fr", "pt-PT", "en-US"])).toBe("pt-BR");
    expect(resolveLocale(null, ["en-US", "pt-BR"])).toBe("en");
    expect(resolveLocale("invalid", ["fr"])).toBe("en");
  });

  it("stores a choice and tolerates unavailable storage", () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    saveLocale(storage, "pt-BR");
    expect(values.get(LOCALE_STORAGE_KEY)).toBe("pt-BR");
    expect(loadLocale(storage, ["en"])).toBe("pt-BR");
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(loadLocale(blocked, ["pt-BR"])).toBe("pt-BR");
    expect(() => saveLocale(blocked, "en")).not.toThrow();
  });

  it("formats numbers using the selected locale", () => {
    expect(formatNumber("pt-BR", 1234.5)).toBe("1.234,5");
    expect(formatNumber("en", 1234.5)).toBe("1,234.5");
  });
});
