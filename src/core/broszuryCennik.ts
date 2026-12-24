/**
 * Broszury i katalogi — cennik papier × format × liczba stron × nakład (D-218).
 *
 * Czysty moduł: stałe, etykiety, budowa i parsowanie kluczy, punkty cenowe
 * i wycena. Bez cen — ceny są wyłącznie w cenniku, pod kluczami
 * `broszury-katalogi-{papier}-{format}-{strony}str-{nakład}`.
 *
 * Papier stoi PRZED formatem, żeby nowy klucz nie pasował do dawnych
 * prefiksów `broszury-katalogi-a4-/a5-/dl-` (D-207).
 *
 * Wartość klucza = cena za CAŁY nakład (D-110). Dla jednej trójki
 * (papier, format, strony) punkty nakładu są interpolowane liniowo
 * (getInterpolatedPrice, "per-unit"). Między liczbami stron NIE interpolujemy
 * i nigdy nie sięgamy do innego papieru/formatu/liczby stron (D-102).
 */

import { getDefaultPricesMap, getInterpolatedPrice } from "./compat";
import { applySurcharges } from "./dynamicSurcharges";
import { buildTombstoneKey, isTombstoned } from "./tombstones";
import { resolveExpressRate } from "./modifiers";

export const BROSZURY_CATEGORY_ID = "broszury-katalogi";
export const BROSZURY_KEY_PREFIX = "broszury-katalogi-";

/** Maksymalna liczba stron w kreatorze i w kluczu. */
export const BROSZURY_MAX_PAGES = 500;

/** Liczby stron zawsze dostępne w formularzu (dotychczasowe opcje #bk-pages). */
export const BROSZURY_DEFAULT_PAGES: readonly number[] = [8, 12, 16, 20, 24, 32, 48, 64];

export type BroszuryPaper = "satyna120" | "kreda170" | "kreda250";
export type BroszuryFormat = "a4" | "a5" | "dl";

export const BROSZURY_PAPERS: readonly BroszuryPaper[] = ["satyna120", "kreda170", "kreda250"];
export const BROSZURY_FORMATS: readonly BroszuryFormat[] = ["a4", "a5", "dl"];

export const BROSZURY_PAPER_LABELS: Readonly<Record<BroszuryPaper, string>> = {
  satyna120: "Satyna 120g",
  kreda170: "Kreda 170g",
  kreda250: "Kreda 250g",
};

export const BROSZURY_FORMAT_LABELS: Readonly<Record<BroszuryFormat, string>> = {
  a4: "A4",
  a5: "A5",
  dl: "DL",
};

export function isBroszuryPaper(value: string): value is BroszuryPaper {
  return (BROSZURY_PAPERS as readonly string[]).includes(value);
}

export function isBroszuryFormat(value: string): value is BroszuryFormat {
  return (BROSZURY_FORMATS as readonly string[]).includes(value);
}

/** Liczba stron: całkowita w [1; BROSZURY_MAX_PAGES]. */
export function isValidBroszuryPages(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= BROSZURY_MAX_PAGES;
}

/** Nakład: całkowity ≥ 1. */
export function isValidBroszuryQty(n: number): boolean {
  return Number.isInteger(n) && n >= 1;
}

/** Prefiks kreatora (papier · format), np. `broszury-katalogi-kreda170-a4-`. */
export function buildBroszuryPrefix(paper: BroszuryPaper, format: BroszuryFormat): string {
  return `${BROSZURY_KEY_PREFIX}${paper}-${format}-`;
}

/** Prefiks podgrupy z liczbą stron, np. `broszury-katalogi-kreda170-a4-12str-`. */
export function buildBroszuryPagesPrefix(
  paper: BroszuryPaper,
  format: BroszuryFormat,
  pages: number
): string {
  return `${buildBroszuryPrefix(paper, format)}${pages}str-`;
}

/** Klucz ceny za cały nakład, np. `broszury-katalogi-kreda170-a4-12str-100`. */
export function buildBroszuryKey(
  paper: BroszuryPaper,
  format: BroszuryFormat,
  pages: number,
  qty: number
): string {
  return `${buildBroszuryPagesPrefix(paper, format, pages)}${qty}`;
}

export interface ParsedBroszuryPrefix {
  paper: BroszuryPaper;
  format: BroszuryFormat;
}

export interface ParsedBroszuryPagesPrefix extends ParsedBroszuryPrefix {
  pages: number;
}

export interface ParsedBroszuryKey extends ParsedBroszuryPagesPrefix {
  qty: number;
}

// Liczby bez zer wiodących: jeden kanoniczny klucz na punkt cenowy.
const KEY_RE =
  /^broszury-katalogi-(satyna120|kreda170|kreda250)-(a4|a5|dl)-([1-9]\d*)str-([1-9]\d*)$/;
const PREFIX_RE = /^broszury-katalogi-(satyna120|kreda170|kreda250)-(a4|a5|dl)-$/;
const PAGES_PREFIX_RE =
  /^broszury-katalogi-(satyna120|kreda170|kreda250)-(a4|a5|dl)-([1-9]\d*)str-$/;

/** Parsuje klucz ceny; stary schemat, zły papier/format albo 0 → null. */
export function parseBroszuryKey(key: string): ParsedBroszuryKey | null {
  const m = String(key ?? "").match(KEY_RE);
  if (!m) return null;
  const pages = Number(m[3]);
  const qty = Number(m[4]);
  if (!isValidBroszuryPages(pages) || !isValidBroszuryQty(qty)) return null;
  return { paper: m[1] as BroszuryPaper, format: m[2] as BroszuryFormat, pages, qty };
}

/** Parsuje prefiks kreatora `…-{papier}-{format}-` (bez liczby stron). */
export function parseBroszuryPrefix(prefix: string): ParsedBroszuryPrefix | null {
  const m = String(prefix ?? "").match(PREFIX_RE);
  if (!m) return null;
  return { paper: m[1] as BroszuryPaper, format: m[2] as BroszuryFormat };
}

/** Parsuje prefiks podgrupy `…-{papier}-{format}-{N}str-`. */
export function parseBroszuryPagesPrefix(prefix: string): ParsedBroszuryPagesPrefix | null {
  const m = String(prefix ?? "").match(PAGES_PREFIX_RE);
  if (!m) return null;
  const pages = Number(m[3]);
  if (!isValidBroszuryPages(pages)) return null;
  return { paper: m[1] as BroszuryPaper, format: m[2] as BroszuryFormat, pages };
}

/** Wszystkie 9 kombinacji papier · format w kolejności papier → format. */
export function listBroszuryCombinations(): ParsedBroszuryPrefix[] {
  const out: ParsedBroszuryPrefix[] = [];
  for (const paper of BROSZURY_PAPERS) {
    for (const format of BROSZURY_FORMATS) out.push({ paper, format });
  }
  return out;
}

/** „1 strona", „24 strony", „12 stron" (polska odmiana). */
export function formatBroszuryPages(n: number): string {
  const lastDigit = n % 10;
  const lastTwo = n % 100;
  if (n === 1) return `${n} strona`;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${n} strony`;
  return `${n} stron`;
}

/** Klucze Broszur w nowym schemacie, bez kluczy z nagrobkiem. */
function liveBroszuryKeys(
  prices: Readonly<Record<string, unknown>>
): Array<ParsedBroszuryKey & { key: string }> {
  const out: Array<ParsedBroszuryKey & { key: string }> = [];
  for (const key of Object.keys(prices)) {
    const parsed = parseBroszuryKey(key);
    if (parsed && !isTombstoned(prices, key)) out.push({ ...parsed, key });
  }
  return out;
}

/**
 * Liczby stron obecne w cenniku (unia po wszystkich papierach i formatach),
 * rosnąco, bez duplikatów. Opcjonalnie zawężone do papieru i formatu.
 */
export function listBroszuryPageCounts(
  prices: Readonly<Record<string, unknown>>,
  filter?: Partial<ParsedBroszuryPrefix>
): number[] {
  const set = new Set<number>();
  for (const k of liveBroszuryKeys(prices)) {
    if (filter?.paper && k.paper !== filter.paper) continue;
    if (filter?.format && k.format !== filter.format) continue;
    set.add(k.pages);
  }
  return [...set].sort((a, b) => a - b);
}

/**
 * Punkty cenowe (nakład → cena za cały nakład) dla jednej trójki
 * (papier, format, strony), rosnąco po nakładzie. Klucze z nagrobkiem,
 * wartości nieliczbowe i ≤ 0 są wycięte PRZED interpolacją (D-216).
 */
export function getBroszuryPoints(
  prices: Readonly<Record<string, unknown>>,
  paper: BroszuryPaper,
  format: BroszuryFormat,
  pages: number
): Array<{ qty: number; price: number }> {
  const points: Array<{ qty: number; price: number }> = [];
  for (const k of liveBroszuryKeys(prices)) {
    if (k.paper !== paper || k.format !== format || k.pages !== pages) continue;
    const raw = prices[k.key];
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) continue;
    points.push({ qty: k.qty, price: raw });
  }
  return points.sort((a, b) => a.qty - b.qty);
}

/**
 * Kreator nie nadpisuje istniejącej ceny: klucz jest zajęty, gdy jest w mapie
 * i nie niesie znacznika trwałego usunięcia.
 */
export function isBroszuryKeyTaken(prices: Record<string, unknown>, key: string): boolean {
  return (
    Object.prototype.hasOwnProperty.call(prices, key) &&
    !Object.prototype.hasOwnProperty.call(prices, buildTombstoneKey(key))
  );
}

export interface BroszuryQuoteInput {
  paper: BroszuryPaper;
  format: BroszuryFormat;
  pages: number;
  qty: number;
  surchargeIds: string[];
  express: boolean;
}

export interface BroszuryQuote {
  /** Cena z cennika za cały nakład; null = brak ceny (D-102). */
  basePrice: number | null;
  /** Cena po dopłatach globalnych (przed EXPRESS); null przy braku ceny. */
  afterSurcharges: number | null;
  /** Kwota EXPRESS liczona od ceny po dopłatach (D-113); 0 bez EXPRESS. */
  expressCost: number;
  /** Stawka EXPRESS użyta w wycenie (0 bez EXPRESS). */
  expressRate: number;
  /** Razem = po dopłatach + EXPRESS; null przy braku ceny. */
  totalPrice: number | null;
  /** Razem / nakład; null przy braku ceny. */
  unitPrice: number | null;
}

export interface BroszuryQuoteContext {
  prices?: Readonly<Record<string, unknown>>;
  expressRate?: number;
  applySurcharges?: (basePrice: number, surchargeIds: string[]) => number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Wycena: baza z cennika → dopłaty globalne → EXPRESS (D-113), jedno
 * zaokrąglenie na krok (D-110). Brak ceny → wszystkie kwoty null.
 */
export function quoteBroszury(
  input: BroszuryQuoteInput,
  ctx: BroszuryQuoteContext = {}
): BroszuryQuote {
  const empty: BroszuryQuote = {
    basePrice: null,
    afterSurcharges: null,
    expressCost: 0,
    expressRate: 0,
    totalPrice: null,
    unitPrice: null,
  };
  if (!isValidBroszuryQty(input.qty) || !isValidBroszuryPages(input.pages)) return empty;
  if (!isBroszuryPaper(input.paper) || !isBroszuryFormat(input.format)) return empty;

  const prices = ctx.prices ?? getDefaultPricesMap();
  const points = getBroszuryPoints(prices, input.paper, input.format, input.pages);
  const interpolated = getInterpolatedPrice(points, input.qty, "per-unit");
  if (interpolated === null || !(interpolated > 0)) return empty;

  const basePrice = round2(interpolated);
  const surcharge =
    ctx.applySurcharges ??
    ((base: number, ids: string[]) => applySurcharges(BROSZURY_CATEGORY_ID, base, ids));
  const afterSurcharges = round2(surcharge(basePrice, input.surchargeIds));
  const expressRate = input.express ? (ctx.expressRate ?? resolveExpressRate(0.2)) : 0;
  const expressCost = input.express ? round2(afterSurcharges * expressRate) : 0;
  const totalPrice = round2(afterSurcharges + expressCost);
  return {
    basePrice,
    afterSurcharges,
    expressCost,
    expressRate,
    totalPrice,
    unitPrice: round2(totalPrice / input.qty),
  };
}
