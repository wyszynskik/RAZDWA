import { DEFAULT_UNIT_FORMS, type UnitForms } from "./unit";

/** Za co podawana jest cena — źródłem jest sposób liczenia podgrupy, nie nazwa kategorii. */
export type PriceBasis = "total-qty" | "per-unit" | "per-m2" | "per-page" | "fixed";

export function priceFieldLabel(basis: PriceBasis, forms: UnitForms = DEFAULT_UNIT_FORMS): string {
  const labels: Record<PriceBasis, string> = {
    "total-qty": `Cena za wpisaną ilość ${forms.many} (zł)`,
    "per-unit": `Cena za ${forms.perOne} (zł)`,
    "per-m2": "Cena za m² (zł)",
    "per-page": "Cena za stronę (zł)",
    fixed: "Cena stała (zł)",
  };
  return labels[basis];
}
