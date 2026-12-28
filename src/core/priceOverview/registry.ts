import { dyplomyAdapter } from "./dyplomy";
import { voucheryAdapter } from "./vouchery";
import { ulotkiAdapter } from "./ulotki";
import { wizytowkiAdapter } from "./wizytowki";
import { zaproszeniaAdapter } from "./zaproszenia";
import { broszuryAdapter } from "./broszury";
import { cadUploadAdapter, drukCadAdapter } from "./cad";
import { canvasAdapter } from "./canvas";
import { drukA4A3Adapter } from "./drukA4A3";
import { laminowanieAdapter } from "./laminowanie";
import { plakatyAdapter, solwentPlakatyAdapter } from "./plakaty";
import { plakatyA4A3Adapter } from "./plakatyA4A3";
import { wlepkiAdapter } from "./wlepki";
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
  "druk-a4-a3": drukA4A3Adapter,
  "druk-cad": drukCadAdapter,
  "cad-upload": cadUploadAdapter,
  laminowanie: laminowanieAdapter,
  "broszury-katalogi": broszuryAdapter,
  "wlepki-naklejki": wlepkiAdapter,
  canvas: canvasAdapter,
  "plakaty-a4-a3": plakatyA4A3Adapter,
  // Kafelek „Plakaty A3-A0” obejmuje też Solwent (osobna trasa bez własnego kafelka).
  plakaty: () => {
    const wf = plakatyAdapter();
    const solwent = solwentPlakatyAdapter();
    return { ...wf, groups: [...wf.groups, ...solwent.groups] };
  },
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
