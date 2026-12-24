import { getPrice } from "../services/priceService";
import {
  getDefaultPricesMap,
  getInterpolatedPrice,
  resolveStoredPrice,
  tombstonedQuantities,
} from "../core/compat";
import { applySurcharges } from "../core/dynamicSurcharges";
import {
  getVoucheryVariantPoints,
  type VoucheryFormat,
  type VoucheryPaperPoint,
} from "../core/voucheryPaperTables";
import { resolveExpressRate } from "../core/modifiers";

export type VoucheryVariantSource = "grupa" | "a4";

/** Klucz bazowy (kreda) — jedyny, który liczy się do ceny bazowej (D-207). */
const VOUCHERY_BASE_KEY_RE = /^vouchery-(\d+)-(jed|dwu)$/;

type VoucherSide = "jed" | "dwu";

type VoucherTier = {
  qty: number;
  single: number;
  double: number;
};

function parseBaseKeyQty(key: string, side: VoucherSide): number | null {
  const match = key.match(VOUCHERY_BASE_KEY_RE);
  return match && match[2] === side ? Number.parseInt(match[1], 10) : null;
}

function getResolvedBaseTiers(): VoucherTier[] {
  const baseTiers =
    (getPrice("vouchery") as Array<{ qty: number; single: number; double: number }> | undefined) ??
    [];
  const tiersByQty = new Map<number, VoucherTier>();

  // D-224: próg z trwałym usunięciem (znacznik __deleted__) dla danej strony
  // znika przed interpolacją (wartość 0 = "brak punktu", odfiltrowana w
  // getPriceForQuantity jak każdy próg ≤0), zamiast wracać do ceny fabrycznej.
  const removedSingle = tombstonedQuantities("vouchery-", (key) => parseBaseKeyQty(key, "jed"));
  const removedDouble = tombstonedQuantities("vouchery-", (key) => parseBaseKeyQty(key, "dwu"));

  for (const tier of baseTiers) {
    tiersByQty.set(tier.qty, {
      qty: tier.qty,
      single: removedSingle.has(tier.qty)
        ? 0
        : resolveStoredPrice(`vouchery-${tier.qty}-jed`, tier.single),
      double: removedDouble.has(tier.qty)
        ? 0
        : resolveStoredPrice(`vouchery-${tier.qty}-dwu`, tier.double),
    });
  }

  // D-207: odczyt zawężony do kluczy bazowych `vouchery-{qty}-{jed|dwu}`.
  // Podkategorie custom (inny papier, np. "vouchery-satyna-300g-jednostronna-10")
  // mają własną, osobną cenę liczoną przez generyczny renderer podgrup —
  // czytanie TUTAJ każdego klucza zaczynającego się na "vouchery-" (dawne
  // zachowanie) pozwalało podgrupie o nazwie zawierającej rozpoznawalną
  // ilość i stronę nadpisać cenę bazową kredy dla tej samej ilości.
  const storedPrices = getDefaultPricesMap();
  for (const [key, priceValue] of Object.entries(storedPrices)) {
    if (typeof priceValue !== "number") continue;
    const match = key.match(VOUCHERY_BASE_KEY_RE);
    if (!match) continue;

    const quantity = Number.parseInt(match[1], 10);
    const side = match[2] as VoucherSide;
    if ((side === "jed" ? removedSingle : removedDouble).has(quantity)) continue;

    const currentTier = tiersByQty.get(quantity) ?? {
      qty: quantity,
      single: Number.NaN,
      double: Number.NaN,
    };

    if (side === "jed") {
      currentTier.single = priceValue;
    } else {
      currentTier.double = priceValue;
    }

    tiersByQty.set(quantity, currentTier);
  }

  const tiers = [...tiersByQty.values()].sort((a, b) => a.qty - b.qty);

  // D-249 pkt 7: próg dopisany dla jednej strony NIE tworzy progu drugiej —
  // brakująca strona to 0 („brak punktu", odfiltrowane w getPriceForQuantity),
  // a nie cena skopiowana z poprzedniego progu.
  for (const tier of tiers) {
    if (!Number.isFinite(tier.single)) tier.single = 0;
    if (!Number.isFinite(tier.double)) tier.double = 0;
  }

  return tiers;
}

function getSelectedTier(qty: number, tiers: VoucherTier[]): VoucherTier {
  let selectedTier = tiers[0];

  for (const tier of tiers) {
    if (qty >= tier.qty) {
      selectedTier = tier;
    } else {
      break;
    }
  }

  return selectedTier;
}

function getPriceForQuantity(qty: number, isSingle: boolean): number | null {
  const tiers = getResolvedBaseTiers();
  const priceKey = isSingle ? "single" : "double";
  // D-102: próg z ceną ≤0/NaN dla tej strony to "do uzupełnienia", nie punkt
  // danych 0 zł — wycinamy go z interpolacji (reguła jak przy progu qty=1 w
  // zaproszenia-kreda.ts), żeby nie zaniżał ceny sąsiednich, wypełnionych progów.
  const validTiers = tiers.filter((t) => Number.isFinite(t[priceKey]) && t[priceKey] > 0);
  // D-110: powyżej najwyższego progu cena/szt tego progu × ilość (per-unit),
  // nie płaska kwota ostatniego progu. Zaczepione o najwyższy DODATNI próg
  // (validTiers już wycięły ≤0), więc wyzerowany szczyt nie daje 0 zł.
  const price = getInterpolatedPrice(
    validTiers.map((t) => ({ qty: t.qty, price: t[priceKey] })),
    qty,
    "per-unit"
  );
  // Pusta tabela/brak dodatniej ceny tej strony po odfiltrowaniu — wartość ≤0.
  return price !== null && Number.isFinite(price) && price > 0 ? price : null;
}

export interface VoucheryOptions {
  qty: number;
  sides: "single" | "double";
  satin: boolean;
  modigliani: boolean;
  express: boolean;
  checkedSurchargeIds?: string[];
  /** Format vouchera; brak = "A4" (zachowanie sprzed D-221). */
  format?: VoucheryFormat;
  /** Wartość #v-paper ("kreda_350"/"satyna_250"/"modigliani"); brak = bez grupy. */
  paper?: string;
}

/**
 * Cena bazowa z grupy cen (format × papier) dla danej ilości — interpolacja
 * D-110 po punktach grupy, powyżej najwyższego progu per-unit. Null gdy grupa
 * nie istnieje albo cena ≤0 (D-102). To JUŻ cena wybranego papieru (kreda/
 * satyna/Modigliani tej gramatury), więc modyfikatory materiału się nie
 * doliczają (D-221).
 */
function resolveVoucheryGroupBase(
  format: VoucheryFormat,
  paper: string,
  qty: number
): number | null {
  const points: VoucheryPaperPoint[] = getVoucheryVariantPoints(format, paper);
  if (points.length === 0) return null;
  const price = getInterpolatedPrice(
    points.map((p) => ({ qty: p.qty, price: p.price })),
    qty,
    "per-unit"
  );
  return price !== null && Number.isFinite(price) && price > 0 ? price : null;
}

export function quoteVouchery(options: VoucheryOptions): any {
  const format = options.format ?? "A4";

  // D-221: grupa cen podpina się pod formularz TYLKO dla jednostronnych.
  // Dwustronne i każdy papier bez własnej grupy → ścieżka A4 poniżej, bez zmian.
  const groupBase =
    options.sides === "single" && options.paper
      ? resolveVoucheryGroupBase(format, options.paper, options.qty)
      : null;

  if (groupBase !== null) {
    const expressRate = resolveExpressRate(0.2);
    // D-113: baza z grupy → dopłaty globalne → EXPRESS mnożnikiem na końcu.
    let price = applySurcharges("vouchery", groupBase, options.checkedSurchargeIds ?? []);
    if (options.express) {
      price = price * (1 + expressRate);
    }
    return {
      tierQty: options.qty,
      basePrice: groupBase,
      modifiersTotal: 0,
      totalPrice: parseFloat(price.toFixed(2)),
      variantSource: "grupa" as VoucheryVariantSource,
    };
  }

  const voucheryData = getResolvedBaseTiers();
  const selectedTier = getSelectedTier(options.qty, voucheryData);

  const basePrice = getPriceForQuantity(options.qty, options.sides === "single");

  // D-102: brak ceny bazowej (pusta tabela/brak ceny tej strony/cena 0) —
  // nie liczymy satyny/Modigliani/dopłat/EXPRESS na null.
  if (basePrice === null) {
    return {
      tierQty: selectedTier.qty,
      basePrice: null,
      modifiersTotal: 0,
      totalPrice: null,
      variantSource: "a4" as VoucheryVariantSource,
    };
  }

  const satinRate = resolveStoredPrice("modifier-satyna", 0.12);
  const modiglianiRate = resolveStoredPrice("modifier-modigliani", 0.2);
  const expressRate = resolveExpressRate(0.2);

  let materialModifiersTotal = 0;

  if (options.modigliani) {
    const satinModifier = basePrice * satinRate;
    const satinSubtotal = basePrice + satinModifier;
    const modiglianiModifier = satinSubtotal * modiglianiRate;
    materialModifiersTotal = satinModifier + modiglianiModifier;
  } else if (options.satin) {
    materialModifiersTotal = basePrice * satinRate;
  }

  // D-113: baza z papierem → satyna/Modigliani → dopłaty globalne → EXPRESS
  // mnożnikiem na końcu, jedno zaokrąglenie (jak finalizeSatynaPrice/Dyplomy).
  let price = basePrice + materialModifiersTotal;
  price = applySurcharges("vouchery", price, options.checkedSurchargeIds ?? []);
  if (options.express) {
    price = price * (1 + expressRate);
  }

  return {
    tierQty: selectedTier.qty,
    basePrice,
    // Tylko dopłata materiałowa (satyna/Modigliani); EXPRESS i dopłaty globalne
    // są mnożnikami poza tą kwotą, dlatego nie wchodzą do wiersza "+".
    modifiersTotal: parseFloat(materialModifiersTotal.toFixed(2)),
    totalPrice: parseFloat(price.toFixed(2)),
    variantSource: "a4" as VoucheryVariantSource,
  };
}

export interface VoucheryLegendRow {
  qty: number;
  price: number | null;
}

/**
 * Źródło ceny dla wybranej kombinacji: "grupa" (jednostronne + istnieje grupa
 * cen dla pary format × papier) albo "a4" (każdy inny przypadek — liczy się po
 * cenie A4). Pozwala widokowi dopisać "wg cennika A4" i ukryć wiersze satyny/
 * Modigliani, gdy cena pochodzi z grupy (D-221).
 */
export function getVoucheryVariantSource(
  format: VoucheryFormat,
  paper: string | undefined,
  sides: "single" | "double"
): VoucheryVariantSource {
  if (sides !== "single" || !paper) return "a4";
  return getVoucheryVariantPoints(format, paper).length > 0 ? "grupa" : "a4";
}

/**
 * Progi i ceny bazowe legendy (bez EXPRESS i dopłat globalnych) — tą samą
 * ścieżką co quoteVouchery, więc grosz w grosz równe jego basePrice.
 *  - grupa: progi grupy, cena = basePrice z grupy (modyfikatory się nie liczą);
 *  - A4 (b): progi A4 z bazą kredy + satyna/Modigliani wg papieru, jak dziś.
 */
export function getVoucheryLegendRows(
  format: VoucheryFormat,
  paper: string | undefined,
  sides: "single" | "double"
): VoucheryLegendRow[] {
  if (sides === "single" && paper) {
    const points = getVoucheryVariantPoints(format, paper);
    if (points.length > 0) {
      return points.map((point) => {
        const quote = quoteVouchery({
          qty: point.qty,
          sides,
          satin: false,
          modigliani: false,
          express: false,
          format,
          paper,
        });
        return { qty: point.qty, price: quote.basePrice };
      });
    }
  }

  // (b) A4: baza kredy + satyna/Modigliani wg papieru, jak dziś legenda.
  const isSatin = paper?.startsWith("satyna") ?? false;
  const isModigliani = paper === "modigliani";
  return getResolvedBaseTiers().map((tier) => {
    const quote = quoteVouchery({
      qty: tier.qty,
      sides,
      satin: isSatin,
      modigliani: isModigliani,
      express: false,
    });
    const price =
      quote.basePrice === null
        ? null
        : parseFloat((quote.basePrice + quote.modifiersTotal).toFixed(2));
    return { qty: tier.qty, price };
  });
}

export function getVoucheryTiers(): VoucherTier[] {
  return getResolvedBaseTiers();
}

export function getVoucheryPriceForQuantity(qty: number, isSingle: boolean): number | null {
  return getPriceForQuantity(qty, isSingle);
}
