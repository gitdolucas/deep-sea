import { staticPortuguese } from "./static-copy.js";
import { loadLocale, saveLocale, LOCALE_STORAGE_KEY, type Locale, type LocaleStorage } from "./locale.js";
import "./selector.css";

function browserStorage(): LocaleStorage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}

const browserLanguages = typeof navigator === "undefined" ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language]);
const urlLanguage = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("lang");
export const locale: Locale = urlLanguage === "en" || urlLanguage === "pt-BR" ? urlLanguage : loadLocale(browserStorage(), browserLanguages);
export const tr = (english: string, portuguese: string): string => locale === "pt-BR" ? portuguese : english;

/** Install only on navigable pages; language changes reload so all UI is rebuilt consistently. */
export function installLanguageSelector(container: HTMLElement): void {
  document.documentElement.lang = locale;
  const label = document.createElement("label");
  label.className = "language-selector";
  const caption = document.createElement("span");
  caption.textContent = tr("Language", "Idioma");
  label.append(caption);
  const icon = document.createElement("span");
  icon.className = "language-selector__icon";
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9Z"/></svg>';
  label.append(icon);
  const select = document.createElement("select");
  select.setAttribute("aria-label", tr("Language", "Idioma"));
  for (const [value, name] of [["en", "English"], ["pt-BR", "Português (Brasil)"]] as const) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = name;
    select.append(option);
  }
  select.value = locale;
  select.addEventListener("change", () => {
    if (select.value !== "en" && select.value !== "pt-BR") return;
    const storage = browserStorage();
    saveLocale(storage, select.value);
    const url = new URL(window.location.href);
    try {
      if (storage?.getItem(LOCALE_STORAGE_KEY) === select.value) url.searchParams.delete("lang");
      else url.searchParams.set("lang", select.value);
    } catch {
      url.searchParams.set("lang", select.value);
    }
    window.location.assign(url.href);
  });
  label.append(select);
  container.append(label);
}

/** Translate only static document copy, before dynamic components mount. */
export function translateStaticDocument(): void {
  if (locale !== "pt-BR") return;
  const visit = (root: Node): void => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (node instanceof HTMLTemplateElement) visit(node.content);
      if (node instanceof Element) {
        for (const attribute of ["aria-label", "title", "alt"]) {
          const value = node.getAttribute(attribute);
          if (value && staticPortuguese[value]) node.setAttribute(attribute, staticPortuguese[value]!);
        }
      } else if (node.nodeType === Node.TEXT_NODE && !node.parentElement?.closest("script, style, svg")) {
        const value = node.textContent ?? "";
        const trimmed = value.trim();
        if (staticPortuguese[trimmed]) node.textContent = value.replace(trimmed, staticPortuguese[trimmed]!);
      }
    }
  };
  visit(document.body);
}
