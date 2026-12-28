/**
 * Porównanie sąsiednich progów ilościowych (ten sam tekst w kreatorze i w D-249).
 * Dotyczy tylko cen za CAŁĄ wpisaną ilość. Czysta, bez DOM.
 */
import { formatPriceAlternative } from "../money";

export interface PriceTier {
  qty: number;
  price: number;
}

function isPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** Fragmenty zdań (bez „Sprawdź:” i kropki) dla progu o ilości changedQty. */
export function neighbourIssues(
  tiers: readonly PriceTier[],
  changedQty: number,
  unit = "szt."
): string[] {
  const valid = tiers.filter((t) => isPositive(t.qty) && isPositive(t.price));
  const self = valid.find((t) => t.qty === changedQty);
  if (!self) return [];
  const lower = valid.filter((t) => t.qty < changedQty).sort((a, b) => b.qty - a.qty)[0];
  const higher = valid.filter((t) => t.qty > changedQty).sort((a, b) => a.qty - b.qty)[0];
  const out: string[] = [];
  if (lower && self.price + 0.005 < lower.price) {
    out.push(
      `${changedQty} ${unit} kosztuje mniej (${formatPriceAlternative(self.price)}) niż ${lower.qty} ${unit} (${formatPriceAlternative(lower.price)})`
    );
  }
  if (higher && self.price > higher.price + 0.005) {
    out.push(
      `${changedQty} ${unit} kosztuje więcej (${formatPriceAlternative(self.price)}) niż ${higher.qty} ${unit} (${formatPriceAlternative(higher.price)})`
    );
  }
  return out;
}

export function joinNeighbourIssues(issues: readonly string[]): string | null {
  if (issues.length === 0) return null;
  const rest = issues.length - 1;
  return `Sprawdź: ${issues[0]}${rest > 0 ? ` oraz ${rest} innych` : ""}.`;
}

/** Zdanie „Sprawdź: …” albo null. */
export function describeNeighbourWarning(
  tiers: readonly PriceTier[],
  changedQty: number,
  unit?: string
): string | null {
  return joinNeighbourIssues(neighbourIssues(tiers, changedQty, unit));
}
