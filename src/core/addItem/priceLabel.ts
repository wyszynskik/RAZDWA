/** Za co podawana jest cena — źródłem jest sposób liczenia podgrupy, nie nazwa kategorii. */
export type PriceBasis = "total-qty" | "per-unit" | "per-m2" | "per-page" | "fixed";

const LABELS: Record<PriceBasis, string> = {
  "total-qty": "Cena za wpisaną ilość sztuk (zł)",
  "per-unit": "Cena za sztukę (zł)",
  "per-m2": "Cena za m² (zł)",
  "per-page": "Cena za stronę (zł)",
  fixed: "Cena stała (zł)",
};

export function priceFieldLabel(basis: PriceBasis): string {
  return LABELS[basis];
}
