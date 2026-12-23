import type { Page } from "@playwright/test";

/**
 * D-242: „przepis” = jak doprowadzić JEDEN formularz do stanu z ceną, przy którym
 * jego przycisk „Dodaj do koszyka” jest aktywny (bez reguły minimum). Test tabelaryczny
 * (e2e/price-minimum-wszedzie.spec.ts) bierze każdy przepis dwa razy: bez reguły
 * (przycisk MUSI być aktywny — inaczej test byłby pusty) i z regułą powyżej ceny
 * (przycisk zablokowany, komunikat, klik i Enter nic nie dodają).
 */
export interface FormRecipe {
  /** Nazwa czytelna w raporcie, np. „laminowanie / Bindowanie”. */
  name: string;
  /** Hash trasy bez „#/”, np. "laminowanie". */
  route: string;
  /** Id kategorii, dla których ustawiamy regułę (np. ["dyplomy"], ["solwent"] dla plakatów WF). */
  ruleCategories: string[];
  /** Selektor CSS przycisku „Dodaj do koszyka” TEGO formularza (unikalny na stronie). */
  addButton: string;
  /** Selektor elementu, pod którym ma się pojawić komunikat (domyślnie: dowolny .price-minimum-notice). */
  noticeScope?: string;
  /** Wypełnia formularz do stanu z ceną; page jest już na `#/${route}`. */
  prepare: (page: Page) => Promise<void>;
}
