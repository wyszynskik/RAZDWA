import { dyplomyAdapter } from "./dyplomy";
import { voucheryAdapter } from "./vouchery";
import { ulotkiAdapter } from "./ulotki";
import { wizytowkiAdapter } from "./wizytowki";
import { zaproszeniaAdapter } from "./zaproszenia";
import { artykulyAdapter, offsetAdapter, uslugiAdapter } from "./simple";
import { bannerAdapter, foliaAdapter, rollUpAdapter, wycinanieAdapter } from "./m2";
import { buildSurchargeNotes } from "./common";
import type { CategoryAdapter, CategoryOverview } from "./types";

/** Rejestr adapterów kluczowany id kafelka kategorii (jak strona główna). */
export const PRICE_OVERVIEW_ADAPTERS: Readonly<Record<string, CategoryAdapter>> = {
  dyplomy: dyplomyAdapter,
  vouchery: voucheryAdapter,
  "ulotki-cyfrowe": ulotkiAdapter,
  "wizytowki-druk-cyfrowy": wizytowkiAdapter,
  "zaproszenia-kreda": zaproszeniaAdapter,
  banner: bannerAdapter,
  "folia-szroniona": foliaAdapter,
  "wycinanie-folii": wycinanieAdapter,
  "roll-up": rollUpAdapter,
  "artykuly-biurowe": artykulyAdapter,
  uslugi: uslugiAdapter,
  offset: offsetAdapter,
};

/** Id kafelków, które mają adapter. */
export function getAdapterIds(): string[] {
  return Object.keys(PRICE_OVERVIEW_ADAPTERS);
}

export const OVERVIEW_ERROR_TEXT = "Nie udało się pokazać tej kategorii.";

/**
 * Buduje podgląd jednej kategorii. Błąd adaptera nie psuje reszty: zwraca
 * kategorię z flagą `failed`, a wyjątek idzie do konsoli.
 */
export function buildCategoryOverview(
  categoryId: string,
  adapters: Readonly<Record<string, CategoryAdapter>> = PRICE_OVERVIEW_ADAPTERS
): CategoryOverview {
  try {
    const adapter = adapters[categoryId];
    if (!adapter) throw new Error(`Brak adaptera podglądu: ${categoryId}`);
    const out = adapter();
    return {
      ...out,
      categoryId,
      surchargeNotes: out.surchargeNotes ?? buildSurchargeNotes(categoryId),
    };
  } catch (error) {
    console.error(`[podgląd cennika] ${categoryId}`, error);
    return {
      categoryId,
      title: categoryId,
      howItWorks: OVERVIEW_ERROR_TEXT,
      surchargeNotes: [],
      groups: [],
      failed: true,
    };
  }
}
