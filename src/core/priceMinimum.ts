/**
 * D-236: minimalna cena usługi z blokadą koszyka — logika czysta, bez DOM.
 *
 * Reguła to wiersz w rejestrze dopłat globalnych (typ „minimum”, patrz
 * dynamicSurcharges.ts), ale NIGDY nie jest dopłatą. Tu jedyne miejsce, które
 * porównuje cenę usługi z minimum; widoki wołają evaluatePriceMinimum i
 * updatePriceMinimumNotice (viewHelpers) — żadnej drugiej kopii porównania.
 * Czyta rejestr świeżo przy każdym wywołaniu (bez cache modułu).
 *
 * Kategorie, które regułę czytają (wzór: SURCHARGE_APPLYING_CATEGORY_IDS):
 *   wycinanie-folii — src/ui/views/wycinanie-folii.ts (evaluatePriceMinimum w calculate)
 * UWAGA: dopisując kategorię, dodaj jej id tutaj ORAZ wywołanie w jej widoku —
 * picker w Ustawieniach pokazuje wyłącznie ten zbiór.
 */
import {
  SURCHARGE_AMOUNT_LIMIT,
  getSurchargeDefinitions,
  parseSurchargeAmountInput,
  priceMinimumRuleId,
} from "./dynamicSurcharges";
import { formatPLN } from "./money";

export const PRICE_MINIMUM_ENFORCING_CATEGORY_IDS: ReadonlySet<string> = new Set([
  "wycinanie-folii",
]);

/** Treść proponowana w formularzu Ustawień (z końcówką o obszarze wycinania). */
export const PRICE_MINIMUM_DEFAULT_MESSAGE =
  "Minimalna cena tej usługi to {kwota}, zwiększ rozmiar obszaru wycinania.";

export interface PriceMinimumRule {
  amount: number;
  /** Surowa treść z placeholderem {kwota}; pusta = treść domyślna krótka. */
  message: string;
}

export interface PriceMinimumViolation {
  amount: number;
  /** Gotowy tekst z wstawioną kwotą (do textContent, nigdy innerHTML). */
  message: string;
}

/** Reguła kategorii; kwota ≤ 0 lub nie-liczba = brak reguły (np. wyzerowanie wiersza w tabeli cen). */
export function getPriceMinimumRule(categoryId: string): PriceMinimumRule | null {
  const def = getSurchargeDefinitions().find(
    (s) =>
      s.kind === "minimum" &&
      s.id === priceMinimumRuleId(categoryId) &&
      s.categoryIds.includes(categoryId)
  );
  if (!def || !Number.isFinite(def.amount) || def.amount <= 0) return null;
  return { amount: def.amount, message: def.message ?? "" };
}

/** Podstawia {kwota} (formatPLN); pusta treść → „Minimalna cena tej usługi to X.”. */
export function formatPriceMinimumMessage(message: string, amount: number): string {
  const money = formatPLN(amount);
  const text = message.trim();
  if (!text) return `Minimalna cena tej usługi to ${money}.`;
  return text.split("{kwota}").join(money);
}

/**
 * Naruszenie minimum dla ceny SAMEJ usługi (przed dopłatami i EXPRESS). null:
 * brak reguły, kategoria spoza zbioru, cena ≤ 0 / nie-liczba („—” z D-102/D-224)
 * albo cena ≥ minimum (porównanie po zaokrągleniu do groszy).
 */
export function evaluatePriceMinimum(
  categoryId: string,
  servicePrice: number
): PriceMinimumViolation | null {
  if (!PRICE_MINIMUM_ENFORCING_CATEGORY_IDS.has(categoryId)) return null;
  if (typeof servicePrice !== "number" || !Number.isFinite(servicePrice) || servicePrice <= 0)
    return null;
  const rule = getPriceMinimumRule(categoryId);
  if (!rule) return null;
  if (Math.round(servicePrice * 100) >= Math.round(rule.amount * 100)) return null;
  return { amount: rule.amount, message: formatPriceMinimumMessage(rule.message, rule.amount) };
}

/** Kwota minimum z pola tekstowego: > 0, max 2 miejsca po przecinku, ≤ 99 999; inaczej null. */
export function parsePriceMinimumAmount(raw: string): number | null {
  const value = parseSurchargeAmountInput(raw);
  return value !== null && value <= SURCHARGE_AMOUNT_LIMIT ? value : null;
}
