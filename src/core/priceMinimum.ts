/**
 * D-236 / D-242: minimalna cena usługi z blokadą koszyka — logika czysta, bez DOM.
 *
 * Reguła to wiersz w rejestrze dopłat globalnych (typ „minimum”, patrz
 * dynamicSurcharges.ts), ale NIGDY nie jest dopłatą. Tu jedyne miejsce, które
 * porównuje cenę usługi z minimum; widoki wołają evaluatePriceMinimum i
 * updatePriceMinimumNotice (viewHelpers), a koszyk (main.ts) — checkPriceMinimumGate.
 * Czyta rejestr świeżo przy każdym wywołaniu (bez cache modułu).
 *
 * D-242: lista kategorii pochodzi z rejestru (getCalculatorCategoryIds =
 * CATEGORY_REGISTRY minus jawna mapa wykluczeń { id: powód } w
 * calculatorCategories.ts). Nowa kategoria w rejestrze trafia na listę sama;
 * jej widok MUSI przekazać do koszyka { categoryId, servicePrice } (typ
 * CartGate jest wymagany przez typecheck).
 */
import {
  PRICE_MINIMUM_MESSAGE_MAX,
  SURCHARGE_AMOUNT_LIMIT,
  getSurchargeDefinitions,
  parseSurchargeAmountInput,
  priceMinimumRuleId,
  surchargeRateKey,
} from "./dynamicSurcharges";
import { CATEGORY_REGISTRY } from "./categoryRegistry";
import { getCalculatorCategoryIds } from "./calculatorCategories";
import { surchargeCategoryIdFor } from "./surchargeCategories";
import { formatPLN } from "./money";

/** Kategorie, dla których można ustawić regułę (D-242: z rejestru, nie ręczny zbiór). */
export const PRICE_MINIMUM_ENFORCING_CATEGORY_IDS: ReadonlySet<string> = new Set(
  getCalculatorCategoryIds()
);

/** Początek zdania układanego przez program (klientka nie wpisuje znaczników). */
export const PRICE_MINIMUM_LEAD = "Minimalna cena tej usługi to";
/** Podpowiedź proponowana w formularzu Ustawień. */
export const PRICE_MINIMUM_DEFAULT_HINT = "Zwiększ ilość lub rozmiar.";
/** Pełna treść proponowana w nowym formularzu (zapis: zdanie + podpowiedź). */
export const PRICE_MINIMUM_DEFAULT_MESSAGE = `${PRICE_MINIMUM_LEAD} {kwota}. ${PRICE_MINIMUM_DEFAULT_HINT}`;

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

/** Id grupy reguły: alias jak przy dopłatach (plakaty-wf → solwent). */
export function priceMinimumCategoryFor(categoryId: string): string {
  return surchargeCategoryIdFor(categoryId);
}

/** Reguła kategorii; kwota ≤ 0 lub nie-liczba = brak reguły (np. wyzerowanie wiersza w tabeli cen). */
export function getPriceMinimumRule(categoryId: string): PriceMinimumRule | null {
  const id = priceMinimumCategoryFor(categoryId);
  const def = getSurchargeDefinitions().find(
    (s) => s.kind === "minimum" && s.id === priceMinimumRuleId(id) && s.categoryIds.includes(id)
  );
  if (!def || !Number.isFinite(def.amount) || def.amount <= 0) return null;
  return { amount: def.amount, message: def.message ?? "" };
}

// Znaczniki, które klientka mogła wpisać w starszej wersji: {kwota}, {liczba},
// {30}, {30 zł}, {liczba zł}. Wszystkie znaczą „aktualna kwota reguły”; zł tuż
// po klamrze jest połykane, żeby nie wyszło „30,00 zł zł”.
const AMOUNT_TOKEN =
  /\{\s*(?:kwota|liczba|\d+(?:[.,]\d+)?)\s*(?:zł|zl|pln)?\s*\}(?:[  ]*(?:zł|zl)(?!\p{L}))?/giu;
const LEAD_PREFIX = new RegExp(
  `^\\s*${PRICE_MINIMUM_LEAD}\\s*\\{[^}]*\\}(?:[ \\u00a0]*(?:zł|zl)(?!\\p{L}))?[\\s.,;:]*`,
  "iu"
);

/** Podstawia znaczniki kwoty (formatPLN); pusta treść → „Minimalna cena tej usługi to X.”. */
export function formatPriceMinimumMessage(message: string, amount: number): string {
  const money = formatPLN(amount);
  const text = message.trim();
  if (!text) return `${PRICE_MINIMUM_LEAD} ${money}.`;
  return text.replace(AMOUNT_TOKEN, () => money);
}

/** Maksymalna długość podpowiedzi: limit dotyczy całego zapisanego zdania. */
export function priceMinimumHintMax(): number {
  return PRICE_MINIMUM_MESSAGE_MAX - `${PRICE_MINIMUM_LEAD} {kwota}. `.length;
}

/** Klamry w podpowiedzi są niedozwolone (program sam wstawia kwotę). */
export function priceMinimumHintHasBraces(hint: string): boolean {
  return /[{}]/.test(hint);
}

/** Zapis: pełne zdanie „Minimalna cena tej usługi to {kwota}. {podpowiedź}”. */
export function composePriceMinimumMessage(hint: string): string {
  const clean = hint.replace(/\s+/g, " ").trim();
  return clean ? `${PRICE_MINIMUM_LEAD} {kwota}. ${clean}` : `${PRICE_MINIMUM_LEAD} {kwota}.`;
}

/**
 * Edycja: podpowiedź wyciągnięta z zapisanej treści (bez klamer). Zapis w
 * formacie zdania → reszta po „…to {…}” (razem z separatorem , . ; :). Własny
 * tekst o innej budowie → cały tekst z podstawioną kwotą. Nic nie zapisuje.
 */
export function splitPriceMinimumMessage(message: string, amount: number): string {
  const text = message.trim();
  if (!text) return "";
  const rest = text.replace(LEAD_PREFIX, "");
  return rest.replace(AMOUNT_TOKEN, () => formatPLN(amount)).trim();
}

/** Podgląd na żywo w formularzu: to samo zdanie, które zobaczy klient w kalkulatorze. */
export function previewPriceMinimumSentence(hint: string, amount: number): string {
  return formatPriceMinimumMessage(composePriceMinimumMessage(hint), amount);
}

/**
 * Naruszenie minimum dla ceny SAMEJ usługi (przed dopłatami i EXPRESS) — do
 * komunikatu w formularzu. null: brak reguły, kategoria spoza zbioru, cena ≤ 0 /
 * nie-liczba („—” z D-102/D-224) albo cena ≥ minimum (porównanie w groszach).
 * UWAGA: do bramki koszyka służy checkPriceMinimumGate (ścisła, fail-closed).
 */
export function evaluatePriceMinimum(
  categoryId: string,
  servicePrice: number
): PriceMinimumViolation | null {
  if (!PRICE_MINIMUM_ENFORCING_CATEGORY_IDS.has(priceMinimumCategoryFor(categoryId))) return null;
  if (typeof servicePrice !== "number" || !Number.isFinite(servicePrice) || servicePrice <= 0)
    return null;
  const rule = getPriceMinimumRule(categoryId);
  if (!rule) return null;
  if (Math.round(servicePrice * 100) >= Math.round(rule.amount * 100)) return null;
  return { amount: rule.amount, message: formatPriceMinimumMessage(rule.message, rule.amount) };
}

/**
 * Kontekst ceny wymagany od KAŻDEGO wejścia do koszyka (D-242). `servicePrice`
 * = cena CAŁEJ pozycji przed dopłatami globalnymi i bez EXPRESS. `exempt` tylko
 * dla pozycji bez kalkulatora (Usługi, Artykuły — gotowe pozycje z cennika) oraz
 * dodatków z listy PRICE_MINIMUM_EXEMPT_ADDONS (wtedy wymagane `addonId`).
 * Kontekst nie wchodzi do CartItem, localStorage ani zamówienia.
 */
export type CartGate =
  | { categoryId: string; servicePrice: number }
  | { exempt: string; categoryId?: string; addonId?: string };

/**
 * Dodatki do usługi zwolnione z minimum mimo kategorii z regułą (decyzja Karola
 * 2026-12-23). Lista zamknięta, żeby sam `exempt` nie otwierał obejścia bramki:
 * nowy dodatek wymaga świadomego wpisu tutaj.
 */
const PRICE_MINIMUM_EXEMPT_ADDONS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  [
    "druk-cad",
    new Set(["cad-klient-skladanie", "cad-nieformatowe-skladanie", "cad-paski-wzmacniajace"]),
  ],
]);

export type CartGateResult =
  | { ok: true }
  | { ok: false; reason: "unknown-category" | "invalid-exempt" | "invalid-price" }
  | { ok: false; reason: "below-minimum"; message: string };

const REGISTRY_IDS: ReadonlySet<string> = new Set(
  CATEGORY_REGISTRY.flatMap((e) => [e.baseId, ...e.routeIds])
);

/**
 * Ścisła bramka koszyka (fail-closed). Czyta regułę świeżo w chwili kliknięcia.
 * Odrzuca: kategorię spoza rejestru, exempt bez powodu lub z kategorią, która
 * ma regułę, oraz — gdy reguła istnieje — servicePrice niebędącą liczbą > 0
 * albo niższą od minimum (porównanie w groszach, równa = OK).
 */
export function checkPriceMinimumGate(gate: CartGate | undefined | null): CartGateResult {
  if (!gate || typeof gate !== "object") return { ok: false, reason: "unknown-category" };
  if ("exempt" in gate) {
    if (typeof gate.exempt !== "string" || !gate.exempt.trim())
      return { ok: false, reason: "invalid-exempt" };
    if (gate.addonId !== undefined)
      return PRICE_MINIMUM_EXEMPT_ADDONS.get(gate.categoryId ?? "")?.has(gate.addonId)
        ? { ok: true }
        : { ok: false, reason: "invalid-exempt" };
    if (
      gate.categoryId !== undefined &&
      PRICE_MINIMUM_ENFORCING_CATEGORY_IDS.has(priceMinimumCategoryFor(gate.categoryId))
    )
      return { ok: false, reason: "invalid-exempt" };
    return { ok: true };
  }
  if (typeof gate.categoryId !== "string" || !REGISTRY_IDS.has(gate.categoryId))
    return { ok: false, reason: "unknown-category" };
  if (!PRICE_MINIMUM_ENFORCING_CATEGORY_IDS.has(priceMinimumCategoryFor(gate.categoryId)))
    return { ok: true };
  const rule = getPriceMinimumRule(gate.categoryId);
  if (!rule) return { ok: true };
  const price = gate.servicePrice;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0)
    return { ok: false, reason: "invalid-price" };
  if (Math.round(price * 100) >= Math.round(rule.amount * 100)) return { ok: true };
  return {
    ok: false,
    reason: "below-minimum",
    message: formatPriceMinimumMessage(rule.message, rule.amount),
  };
}

/** Klucz ceny w tabeli cen, który niesie kwotę reguły minimum (modifier-dyn-minimum-{kategoria}). */
export function isPriceMinimumRateKey(key: string): boolean {
  return key.startsWith(surchargeRateKey(priceMinimumRuleId("")));
}

/** Kwota minimum z pola tekstowego: > 0, max 2 miejsca po przecinku, ≤ 99 999; inaczej null. */
export function parsePriceMinimumAmount(raw: string): number | null {
  const value = parseSurchargeAmountInput(raw);
  return value !== null && value <= SURCHARGE_AMOUNT_LIMIT ? value : null;
}
