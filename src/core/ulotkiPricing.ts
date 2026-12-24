import { getInterpolatedPrice } from "./compat";

/**
 * D-249 pkt 4: baza ulotek dla ilości BEZ własnego progu = interpolacja liniowa
 * między sąsiednimi progami (powyżej ostatniego: cena sztuki z ostatniego progu
 * × ilość, D-110). Poniżej pierwszego progu zwraca null — zostaje dotychczasowa
 * reguła (cena pierwszego progu). Próg usunięty ✕ jest już wycięty z `tiers`
 * przez mergeStoredNumericTiers, więc interpolacja przechodzi przez lukę.
 */
export function interpolateUlotkiBase(
  tiers: ReadonlyArray<{ min: number; price: number }>,
  qty: number
): number | null {
  const points = tiers
    .filter((t) => Number.isFinite(t.price) && t.price > 0)
    .map((t) => ({ qty: t.min, price: t.price }));
  if (points.length === 0) return null;
  const first = Math.min(...points.map((p) => p.qty));
  if (qty < first) return null;
  return getInterpolatedPrice(points, qty, "per-unit");
}
