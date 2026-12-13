/**
 * Zaproszenia — cennik „za sztukę" (materiał × format × strony).
 *
 * Czysty moduł: stałe reguł, dozwolone kombinacje, budowa i parsowanie kluczy.
 * Bez cen — ceny są wyłącznie w cenniku (klucze `…-1`), stawka rabatu pod
 * kluczem ZAPROSZENIA_SZT_DISCOUNT_KEY.
 *
 * Reguły rabatu i minimum mogą nie być jeszcze potwierdzone przez klientkę,
 * dlatego każda jest w JEDNYM miejscu (stała tutaj albo klucz w cenniku).
 */

import { formatPLN } from "./money";
import { formatRatePercent } from "./rateLabels";
import { buildTombstoneKey } from "./tombstones";

export const ZAPROSZENIA_SZT_KEY_PREFIX = "zaproszenia-szt-";

/** Rabat przysługuje, gdy ilość na pozycji jest WIĘKSZA niż ten próg (101+). */
export const ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD = 100;

/** Minimalna ilość na pozycji; poniżej cena jest widoczna, koszyk zablokowany. */
export const ZAPROSZENIA_SZT_MIN_QTY = 30;

/** Stawka rabatu (0.10 = −10%), edytowalna w Ustawieniach jak modifier-modigliani. */
export const ZAPROSZENIA_SZT_DISCOUNT_KEY = "modifier-zaproszenia-rabat";

export type ZaproszeniaSztMaterial = "kreda350" | "kreda200" | "satyna350" | "modigliani260";
export type ZaproszeniaSztFormat = "a6" | "a5" | "dl" | "15x15" | "winietka";
export type ZaproszeniaSztSides = "single" | "double";

export const ZAPROSZENIA_SZT_MATERIALS: readonly ZaproszeniaSztMaterial[] = [
  "kreda350",
  "kreda200",
  "satyna350",
  "modigliani260",
];

export const ZAPROSZENIA_SZT_FORMATS: readonly ZaproszeniaSztFormat[] = [
  "a6",
  "a5",
  "dl",
  "15x15",
  "winietka",
];

export const ZAPROSZENIA_SZT_SIDES: readonly ZaproszeniaSztSides[] = ["single", "double"];

export const ZAPROSZENIA_SZT_MATERIAL_LABELS: Readonly<Record<ZaproszeniaSztMaterial, string>> = {
  kreda350: "Kreda 350g",
  kreda200: "Kreda 200g (ekonomiczna)",
  satyna350: "Satyna 350g",
  modigliani260: "Modigliani 260g",
};

export const ZAPROSZENIA_SZT_FORMAT_LABELS: Readonly<Record<ZaproszeniaSztFormat, string>> = {
  a6: "A6",
  a5: "A5",
  dl: "DL",
  "15x15": "15x15",
  winietka: "Winietka",
};

export function isZaproszeniaSztMaterial(value: string): value is ZaproszeniaSztMaterial {
  return (ZAPROSZENIA_SZT_MATERIALS as readonly string[]).includes(value);
}

/**
 * Wartość `#zapPaper` → materiał cennika za sztukę albo stara ścieżka.
 * Selekt ma 13 opcji z 1cef14e6 (stare `value`: kreda_130 … modigliani);
 * tylko 4 z nich są materiałami cennika za sztukę. Nowe id (kreda200 …)
 * też są przyjmowane, żeby nie zgubić zapisanego stanu. Pozostałe papiery
 * liczą się dokładnie jak na 1cef14e6 (kreda_* → kreda, satyna_* → satyna).
 */
const ZAPROSZENIA_PAPER_TO_MATERIAL: Readonly<Record<string, ZaproszeniaSztMaterial>> = {
  kreda_200: "kreda200",
  kreda_350: "kreda350",
  satyna_350: "satyna350",
  modigliani: "modigliani260",
};

export type ZaproszeniaPaperSelection =
  | { material: ZaproszeniaSztMaterial }
  | { legacy: { isSatin: boolean; isModigliani: boolean } };

export function resolveZaproszeniaPaper(value: string): ZaproszeniaPaperSelection {
  const v = String(value ?? "").trim();
  if (isZaproszeniaSztMaterial(v)) return { material: v };
  const material = ZAPROSZENIA_PAPER_TO_MATERIAL[v];
  if (material) return { material };
  return { legacy: { isSatin: v.startsWith("satyna"), isModigliani: false } };
}

/** Pola opcji liczenia dla wybranego papieru (`material` tylko dla 4 materiałów). */
export function resolveZaproszeniaPaperOptions(value: string): {
  isSatin: boolean;
  isModigliani: boolean;
  material?: ZaproszeniaSztMaterial;
} {
  const choice = resolveZaproszeniaPaper(value);
  if ("legacy" in choice) return { ...choice.legacy };
  return {
    isSatin: choice.material === "satyna350",
    isModigliani: choice.material === "modigliani260",
    material: choice.material,
  };
}

export function isZaproszeniaSztFormat(value: string): value is ZaproszeniaSztFormat {
  return (ZAPROSZENIA_SZT_FORMATS as readonly string[]).includes(value);
}

/**
 * Winietka jest tylko jednostronna i nie występuje na Kredzie 200g.
 * Nieznany materiał/format → niedozwolone (nigdy cudza cena).
 */
export function isZaproszeniaSztCombinationAllowed(
  material: string,
  format: string,
  sides: string
): boolean {
  if (!isZaproszeniaSztMaterial(material) || !isZaproszeniaSztFormat(format)) return false;
  if (sides !== "single" && sides !== "double") return false;
  if (format === "winietka") return sides === "single" && material !== "kreda200";
  return true;
}

/** Prefiks podgrupy kreatora (bez ilości), np. `zaproszenia-szt-kreda350-a5-single-`. */
export function buildZaproszeniaSztPrefix(
  material: ZaproszeniaSztMaterial,
  format: ZaproszeniaSztFormat,
  sides: ZaproszeniaSztSides
): string {
  return `${ZAPROSZENIA_SZT_KEY_PREFIX}${material}-${format}-${sides}-`;
}

/** Klucz ceny za 1 szt., np. `zaproszenia-szt-kreda350-a5-single-1`. */
export function buildZaproszeniaSztKey(
  material: ZaproszeniaSztMaterial,
  format: ZaproszeniaSztFormat,
  sides: ZaproszeniaSztSides
): string {
  return `${buildZaproszeniaSztPrefix(material, format, sides)}1`;
}

export interface ParsedZaproszeniaSztKey {
  material: ZaproszeniaSztMaterial;
  format: ZaproszeniaSztFormat;
  sides: ZaproszeniaSztSides;
}

const SZT_KEY_RE =
  /^zaproszenia-szt-(kreda350|kreda200|satyna350|modigliani260)-(a6|a5|dl|15x15|winietka)-(single|double)-1$/;
const SZT_PREFIX_RE =
  /^zaproszenia-szt-(kreda350|kreda200|satyna350|modigliani260)-(a6|a5|dl|15x15|winietka)-(single|double)-$/;

function toParsed(m: RegExpMatchArray | null): ParsedZaproszeniaSztKey | null {
  if (!m) return null;
  const parsed = {
    material: m[1] as ZaproszeniaSztMaterial,
    format: m[2] as ZaproszeniaSztFormat,
    sides: m[3] as ZaproszeniaSztSides,
  };
  return isZaproszeniaSztCombinationAllowed(parsed.material, parsed.format, parsed.sides)
    ? parsed
    : null;
}

/** Parsuje klucz ceny `…-1`; niedozwolona kombinacja → null. */
export function parseZaproszeniaSztKey(key: string): ParsedZaproszeniaSztKey | null {
  return toParsed(key.match(SZT_KEY_RE));
}

/** Parsuje prefiks kreatora `…-` (bez ilości); niedozwolona kombinacja → null. */
export function parseZaproszeniaSztPrefix(prefix: string): ParsedZaproszeniaSztKey | null {
  return toParsed(prefix.match(SZT_PREFIX_RE));
}

/** Wszystkie dozwolone kombinacje w kolejności materiał → format → strony. */
export function listZaproszeniaSztCombinations(): ParsedZaproszeniaSztKey[] {
  const out: ParsedZaproszeniaSztKey[] = [];
  for (const material of ZAPROSZENIA_SZT_MATERIALS) {
    for (const format of ZAPROSZENIA_SZT_FORMATS) {
      for (const sides of ZAPROSZENIA_SZT_SIDES) {
        if (isZaproszeniaSztCombinationAllowed(material, format, sides)) {
          out.push({ material, format, sides });
        }
      }
    }
  }
  return out;
}

/**
 * Stawka rabatu z surowej wartości cennika: tylko liczba w (0; 1), inaczej 0
 * (klucz usunięty, pusty, 0, ≥ 1 albo nieliczbowy → brak rabatu i brak wiersza).
 */
export function normalizeZaproszeniaSztDiscountRate(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 && raw < 1 ? raw : 0;
}

export function isZaproszeniaSztDiscountQty(qty: number): boolean {
  return qty > ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD;
}

export function isZaproszeniaSztBelowMinimum(qty: number): boolean {
  return qty < ZAPROSZENIA_SZT_MIN_QTY;
}

/** Etykieta wiersza rabatu, np. „Rabat −10% (od 101 szt.)". */
export function formatZaproszeniaSztDiscountLabel(rate: number): string {
  return `Rabat −${formatRatePercent(rate)}% (od ${ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD + 1} szt.)`;
}

/** Komunikat minimum albo null, gdy ilość jest wystarczająca. */
export function formatZaproszeniaSztMinimumMessage(qty: number): string | null {
  if (!isZaproszeniaSztBelowMinimum(qty)) return null;
  return `Minimum ${ZAPROSZENIA_SZT_MIN_QTY} szt. — brakuje ${ZAPROSZENIA_SZT_MIN_QTY - qty} szt.`;
}

/**
 * Wiersze legendy w trybie za sztukę. Brak ceny → „—" (D-102), bez linii
 * rabatu i minimum. Rabat 0% → bez linii rabatu.
 */
export function buildZaproszeniaSztLegendRows(
  unitPrice: number | null,
  discountRate: number
): Array<[string, string]> {
  if (unitPrice === null || !(unitPrice > 0)) return [["Cena za sztukę", "—"]];
  const rows: Array<[string, string]> = [["Cena za sztukę", `${formatPLN(unitPrice)} / szt`]];
  if (discountRate > 0) {
    rows.push([
      `od ${ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD + 1} szt.`,
      `−${formatRatePercent(discountRate)}%`,
    ]);
  }
  rows.push(["minimum", `${ZAPROSZENIA_SZT_MIN_QTY} szt.`]);
  return rows;
}

/**
 * Kreator „Dodaj cenę" nie nadpisuje istniejącej ceny za sztukę: klucz jest
 * zajęty, gdy jest w mapie cen i nie niesie znacznika trwałego usunięcia
 * (po ✕ można dodać cenę ponownie — kreator zdejmuje wtedy znacznik).
 */
export function isZaproszeniaSztKeyTaken(prices: Record<string, unknown>, key: string): boolean {
  return (
    Object.prototype.hasOwnProperty.call(prices, key) &&
    !Object.prototype.hasOwnProperty.call(prices, buildTombstoneKey(key))
  );
}
