/**
 * Podgląd cennika (D-254): wspólny kształt danych. Bez DOM i bez własnego
 * liczenia — kwoty dostarczają funkcje liczące kategorii (te same, co w
 * kalkulatorze), a rodzaj źródła wynika z danych cennika.
 */

/** Skąd bierze się cena (sześć oznaczeń; w widoku zawsze kolor + tekst). */
export type PriceSourceKind = "own" | "percent" | "same" | "computed" | "free" | "none";

export const PRICE_SOURCE_LABELS: Record<PriceSourceKind, string> = {
  own: "Własna cena",
  percent: "Procent od innej ceny",
  same: "Tak samo jak",
  computed: "Wyliczana",
  free: "Bez dopłaty",
  none: "Brak ceny",
};

/** Jedna para „ilość nad kwotą”; amount === null = brak ceny (widok pokazuje „—”). */
export interface OverviewCell {
  qty: string;
  amount: number | null;
}

export interface OverviewRow {
  /** Nazwa materiału/opcji; scalone papiery: „Kreda 130g, 170g, 200g”. */
  label: string;
  source: PriceSourceKind;
  /** Pełny przepis po polsku, np. „Kreda 350g +12%, a potem +20%.”. */
  recipe: string;
  /** Przepis użyty, gdy wiersz scala kilka papierów (np. „Kreda tej samej gramatury +12%.”). */
  mergedRecipe?: string;
  cells: OverviewCell[];
  /** Dopisek pod wierszem (np. „Ukryty: klient go nie widzi”). */
  note?: string;
}

export interface OverviewGroup {
  title: string;
  rows: OverviewRow[];
}

export interface CategoryOverview {
  /** Id kafelka (kategorii). */
  categoryId: string;
  title: string;
  /** Zdanie „jak się liczy”. */
  howItWorks: string;
  /** Etykiety dopłat: EXPRESS, dopłaty z Ustawień, minimum. */
  surchargeNotes: string[];
  groups: OverviewGroup[];
  /** Ustawiane przez rejestr, gdy adapter rzucił wyjątek. */
  failed?: boolean;
}

/** Adapter jednej kategorii: czysta funkcja czytająca bieżące ceny (jak kalkulator). */
export type CategoryAdapter = () => Omit<CategoryOverview, "categoryId" | "surchargeNotes"> & {
  surchargeNotes?: string[];
};
