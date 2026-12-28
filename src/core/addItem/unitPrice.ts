import { DEFAULT_UNIT_FORMS, type UnitForms } from "./unit";

/** Cena jednej sztuki z kwoty za wpisaną ilość; null, gdy nie da się policzyć. */
export function unitPriceFromTotal(total: number, qty: number): number | null {
  if (!Number.isFinite(total) || !Number.isFinite(qty)) return null;
  if (total < 0 || qty <= 0) return null;
  return total / qty;
}

/** „= 0,50 zł za sztukę”; poniżej 1 zł pokazuje do 4 miejsc, żeby nie wyszło „0,00”. */
export function formatUnitPriceLine(
  total: number,
  qty: number,
  forms: UnitForms = DEFAULT_UNIT_FORMS
): string | null {
  const unit = unitPriceFromTotal(total, qty);
  if (unit === null || unit <= 0) return null;
  const text = unit.toLocaleString("pl-PL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: unit < 1 ? 4 : 2,
  });
  return `= ${text} zł za ${forms.perOne}`;
}
