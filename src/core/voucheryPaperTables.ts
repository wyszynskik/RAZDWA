/**
 * Grupy cen Voucherów (format × papier) wprowadzane przez panel jako
 * PODKATEGORIE ("Dodaj wariant" z punktami ilości). Rozpoznawane po danych
 * wariantu — materialSizeOptions i (gdy pole puste) etykiecie podgrupy —
 * żeby scalić je z głównym formularzem Voucherów zamiast renderować jako
 * osobne karty. Wzorem src/core/dyplomyPaperTables.ts (scalenie formularzy,
 * D-201/D-219), z trzema różnicami wymuszonymi przez model Voucherów (D-221):
 *  - papier to para rodzaj+gramatura ("kreda_350"/"satyna_250"/"modigliani"),
 *    nie sama gramatura — bo #v-paper niesie i rodzaj, i gramaturę;
 *  - format obejmuje DL/A4/A5/A6 (A3 nie istnieje w Voucherach);
 *  - grupy są JEDNOSTRONNE — „dwustronne" w nazwie to weto (null), bo cennik
 *    dwustronny liczy się dziś inną ścieżką (D-221, poza zakresem).
 *
 * Pure, bez DOM. W core (nie w categories/vouchery.ts), bo potrzebuje go
 * jednocześnie wycena (categories/vouchery.ts) i wykluczenie z kart
 * (ui/dynamicSubgroups.ts) — import z categories tworzyłby cykl przez
 * ui/router (jak w dyplomyPaperTables.ts).
 */
import {
  getVariantDefinitions,
  type MaterialSizeOption,
  type VariantCalcScheme,
} from "../services/priceService";
import { getDefaultPricesMap, tombstonedQuantities } from "./compat";
import type { PaperTableSource } from "./dyplomyPaperTables";
import { classifyVariantsIntoProducts } from "./productModel";
import { buildTombstoneKey } from "./tombstones";

export type VoucheryFormat = "DL" | "A4" | "A5" | "A6";

export interface VoucheryPaperVariant {
  format: VoucheryFormat;
  /** Wartość #v-paper: "kreda_{g}" | "satyna_{g}" | "modigliani". */
  paper: string;
}

export interface VoucheryPaperPoint {
  qty: number;
  price: number;
}

/** Gramatury kredy/satyny obecne w #v-paper (docs/categories/vouchery.html). */
const GRAMATURY = new Set([130, 170, 200, 250, 300, 350]);

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Papier (#v-paper) z tekstu materiału/etykiety. Akceptuje zarówno pełny
 * string ("350g", "kreda 250g", "satyna 250g", "modigliani"), jak i token
 * wewnątrz nazwy podgrupy ("Voucher 350g (A6)" → kreda_350). Goła gramatura
 * bez rodzaju = kreda. Gramatura spoza zbioru kalkulatora (np. 280) albo brak
 * gramatury (gołe "kreda"/"satyna") → null — to nie jest papier formularza.
 */
function parsePaperToken(rawText: string | undefined): string | null {
  const text = normalize((rawText ?? "").trim());
  if (!text) return null;
  if (text.includes("modigliani")) return "modigliani";
  const match = /(kreda|satyna)?\s*(\d{2,4})\s*g\b/.exec(text);
  if (!match) return null;
  const gramatura = Number(match[2]);
  if (!GRAMATURY.has(gramatura)) return null;
  const kind = match[1] ?? "kreda";
  return `${kind}_${gramatura}`;
}

function formatFromToken(token: string): VoucheryFormat | null {
  switch (token) {
    case "dl":
      return "DL";
    case "a4":
      return "A4";
    case "a5":
      return "A5";
    case "a6":
      return "A6";
    default:
      return null;
  }
}

/**
 * Format z pola rozmiaru (dopasowanie dokładne: "a4"/"a5"/"a6"/"dl"; "a3" i
 * inne → null). Pole puste — szukamy tokenu formatu w etykiecie podgrupy,
 * a gdy i tam go nie ma → A4 (domyślny format Voucherów, D-221).
 */
function parseFormat(sizeRaw: string | undefined, label: string): VoucheryFormat | null {
  const size = normalize((sizeRaw ?? "").trim());
  if (size) return formatFromToken(size);
  const fromLabel = /\b(dl|a[0-6])\b/.exec(normalize(label))?.[1];
  if (fromLabel) return formatFromToken(fromLabel);
  return "A4";
}

/**
 * {format, paper} grupy cen Voucherów, albo null gdy wariant nie jest taką
 * grupą. Źródła pól: materialSizeOptions[0] (materiał → papier, rozmiar →
 * format); puste pole uzupełnia etykieta podgrupy (NIE prefiks klucza, NIE
 * klucze cen). „Dwustronne" w nazwie/materiale → null (weto, grupy są
 * jednostronne).
 */
export function parseVoucheryPaperVariant(product: {
  materialSizeOptions?: MaterialSizeOption[];
  subgroupLabel?: string;
}): VoucheryPaperVariant | null {
  const option = product.materialSizeOptions?.[0];
  const label = product.subgroupLabel ?? "";

  if (/dwustronn/.test(normalize(`${label} ${option?.material ?? ""}`))) return null;

  // Etykieta uzupełnia TYLKO puste pole materiału (D-221). Materiał wpisany, ale
  // nierozpoznany (np. „kreda 280g") → null, nie cichy fallback na papier z nazwy.
  const materialText = option?.material?.trim();
  const paper = materialText ? parsePaperToken(materialText) : parsePaperToken(label);
  if (!paper) return null;

  const format = parseFormat(option?.size, label);
  if (!format) return null;

  return { format, paper };
}

/**
 * Czy produkt podkategorii jest grupą cen Voucherów scalaną z formularzem
 * (a nie osobną kartą). Tylko "interpolated" (punkty ilości D-110); ryczałt/
 * za-sztukę nie są grupą cen. Więcej niż jedna materialSizeOption → null
 * (grupa opisuje jedną kombinację format × papier).
 */
export function isVoucheryPaperTableProduct(product: {
  categoryId: string;
  calcType: VariantCalcScheme;
  materialSizeOptions?: MaterialSizeOption[];
  subgroupLabel?: string;
}): boolean {
  if (product.categoryId !== "vouchery") return false;
  if (product.calcType !== "interpolated") return false;
  if (product.materialSizeOptions && product.materialSizeOptions.length > 1) return false;
  return parseVoucheryPaperVariant(product) !== null;
}

/**
 * Punkty {qty, price} opublikowanych, widocznych w kalkulatorze grup cen dla
 * danej pary format × papier — posortowane rosnąco po ilości, z cenami > 0
 * (D-102: ≤0/NaN/znacznik usunięcia to „do uzupełnienia", nie punkt 0 zł).
 * Ta sama klasyfikacja i filtry widoczności, których używa renderer kart —
 * grupa ukryta w panelu znika też z wyceny formularza.
 *
 * Dwie grupy tej samej pary format × papier: punkty scalone; przy tej samej
 * ilości wygrywa niższy subgroupSortOrder (a przy równym — wcześniejszy
 * prefiks, dla determinizmu).
 */
export function getVoucheryVariantPoints(
  format: VoucheryFormat,
  paper: string,
  /** Cennik z niezapisanymi zmianami (próba ceny w oknie, D-253); brak = zapisany. */
  source?: PaperTableSource
): VoucheryPaperPoint[] {
  const variants = source?.variants ?? getVariantDefinitions();
  const orderByPrefix = new Map<string, number>();
  for (const variant of variants) {
    if (!variant.subcategoryPrefix) continue;
    const order = variant.subgroupSortOrder ?? variant.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const current = orderByPrefix.get(variant.subcategoryPrefix);
    if (current === undefined || order < current)
      orderByPrefix.set(variant.subcategoryPrefix, order);
  }

  const report = classifyVariantsIntoProducts(variants, source?.prices ?? getDefaultPricesMap());
  const byQty = new Map<number, { price: number; order: number; prefix: string }>();

  for (const product of report.migrated) {
    if (product.status !== "published" || !product.visibleInCalculator) continue;
    if (!isVoucheryPaperTableProduct(product)) continue;
    const variant = parseVoucheryPaperVariant(product)!;
    if (variant.format !== format || variant.paper !== paper) continue;

    const order = orderByPrefix.get(product.subcategoryPrefix) ?? Number.MAX_SAFE_INTEGER;
    // D-216: próg z trwałym usunięciem (znacznik __deleted__) wycinamy PRZED
    // interpolacją — jak gdyby nigdy nie istniał (powrót do cennika A4).
    const tombstoned = tombstonedQuantities(product.subcategoryPrefix, (key) => {
      const suffix = key.slice(product.subcategoryPrefix.length);
      const parsed = Number.parseInt(suffix, 10);
      return Number.isFinite(parsed) ? parsed : null;
    });
    for (const entry of product.entries) {
      if (typeof entry.price !== "number" || !Number.isFinite(entry.price) || entry.price <= 0) {
        continue;
      }
      if (entry.qty === null || entry.qty <= 0) continue;
      const removed = source
        ? buildTombstoneKey(entry.key) in source.prices
        : tombstoned.has(entry.qty);
      if (removed) continue;
      const existing = byQty.get(entry.qty);
      const wins =
        !existing ||
        order < existing.order ||
        (order === existing.order && product.subcategoryPrefix < existing.prefix);
      if (wins)
        byQty.set(entry.qty, { price: entry.price, order, prefix: product.subcategoryPrefix });
    }
  }

  return [...byQty.entries()]
    .map(([qty, value]) => ({ qty, price: value.price }))
    .sort((a, b) => a.qty - b.qty);
}
