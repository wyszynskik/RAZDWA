import { getPrice } from "../services/priceService";
import { resolveStoredPrice, resolveStoredPriceOrNull, getDefaultPricesMap } from "../core/compat";
import { applySurcharges } from "../core/dynamicSurcharges";
import { isTombstoned } from "../core/tombstones";
import {
  ZAPROSZENIA_SZT_DISCOUNT_KEY,
  buildZaproszeniaSztKey,
  isZaproszeniaSztBelowMinimum,
  isZaproszeniaSztCombinationAllowed,
  isZaproszeniaSztDiscountQty,
  normalizeZaproszeniaSztDiscountRate,
  type ZaproszeniaSztFormat,
  type ZaproszeniaSztMaterial,
} from "../core/zaproszeniaSzt";
import { resolveExpressRate } from "../core/modifiers";

const pricingData: any = getPrice("zaproszeniaKreda");

export interface ZaproszeniaKredaOptions {
  format: string;
  qty: number;
  sides: number;
  isFolded: boolean;
  isSatin: boolean;
  isModigliani: boolean;
  express: boolean;
  checkedSurchargeIds?: string[];
  /**
   * Materiał cennika „za sztukę" (kreda350 | kreda200 | satyna350 |
   * modigliani260). Bez tego pola liczenie jest dokładnie takie jak przed
   * wprowadzeniem cennika za sztukę (isSatin/isModigliani/isFolded).
   */
  material?: string;
}

export interface ZaproszeniaKredaResult {
  basePrice: number | null;
  totalPrice: number | null;
  interpolated: boolean;
  mode: ZaproszeniaPricingMode;
  unitPrice?: number;
  /** Tylko ścieżka `material`: skąd baza — nowy klucz za sztukę czy stara tabela. */
  priceSource?: "szt" | "legacy";
  /** Tylko cena z klucza za sztukę: stawka i kwota rabatu (0 = brak rabatu). */
  discountRate?: number;
  discountAmount?: number;
  /** Baza po rabacie — od niej liczony jest EXPRESS. */
  discountedBasePrice?: number;
  /** Tylko cena z klucza za sztukę: ilość poniżej minimum → koszyk zablokowany. */
  belowMinimum?: boolean;
}

export type ZaproszeniaPricingMode = "per-unit" | "tiers" | "missing";

export interface ZaproszeniaPricing {
  mode: ZaproszeniaPricingMode;
  price: number | null;
  interpolated: boolean;
  unitPrice?: number;
}

/**
 * Wyznacza cenę podstawową wariantu zaproszeń i jego tryb liczenia.
 *
 * REGUŁA PRZEŁĄCZANIA (D-212):
 *  - Jeśli pod kluczem `${customPrefix}1` istnieje użyteczna cena (> 0), wariant
 *    jest w trybie „per-unit": basePrice = cena × ilość. Pozostałe progi tego
 *    wariantu są ignorowane (w liczeniu i w legendzie).
 *  - W przeciwnym razie wariant liczy się po staremu (rawTiers + klucze
 *    defaultPrices + interpolacja liniowa), z uwzględnieniem znaczników usunięcia.
 *  - Brak progów i brak użytecznej ceny za sztukę → „missing" (D-102).
 *
 * Cena za sztukę czytana jest tak samo jak każda inna cena w legendzie
 * (resolveStoredPrice: IDB → localStorage → defaultPrices), z twardym
 * short-circuitem na znaczniku __deleted__, żeby usunięty klucz nie wskrzesił
 * trybu per-unit.
 */
export function resolveZaproszeniaPricing(
  format: string,
  qty: number,
  sides: number,
  isFolded: boolean,
  paperBase: "kreda" | "satyna"
): ZaproszeniaPricing {
  const formats = pricingData.formats as Record<string, any>;
  const satynaFormats = pricingData.satynaFormats as Record<string, any> | undefined;
  const formatData = formats[format];
  if (!formatData) throw new Error(`Unknown format: ${format}`);

  const sidesKey = sides === 1 ? "single" : "double";
  const foldKey = isFolded ? "folded" : "normal";
  const foldStorageKey = isFolded ? "skladane" : "normal";
  const rawTiers = (
    paperBase === "satyna"
      ? (satynaFormats?.[format]?.[sidesKey]?.[foldKey] ??
        satynaFormats?.[format]?.[sidesKey]?.["skladane"])
      : (formatData[sidesKey][foldKey] ?? formatData[sidesKey]["skladane"])
  ) as Record<string, number>;

  if (!rawTiers) {
    throw new Error(`Missing price tiers for ${format}/${sidesKey}/${foldKey}/${paperBase}`);
  }

  const keyPrefix = paperBase === "satyna" ? "zaproszenia-satyna" : "zaproszenia";
  const customPrefix = `${keyPrefix}-${format.toLowerCase()}-${sidesKey}-${foldStorageKey}-`;
  const tombstoneSource = getDefaultPricesMap();

  // Tryb „per-unit": cena za 1 szt. czytana tą samą ścieżką co legenda
  // (resolveStoredPrice). Znacznik __deleted__ twardo zeruje cenę — usunięty
  // klucz nie może wskrzesić trybu per-unit mimo rezydualnej wartości w IDB.
  const unitKey = `${customPrefix}1`;
  const unitDefault = getDefaultPricesMap()[unitKey];
  const unitPrice = isTombstoned(tombstoneSource, unitKey)
    ? 0
    : resolveStoredPrice(unitKey, typeof unitDefault === "number" ? unitDefault : 0);
  if (Number.isFinite(unitPrice) && unitPrice > 0) {
    return {
      mode: "per-unit",
      unitPrice,
      price: parseFloat((unitPrice * qty).toFixed(2)),
      interpolated: false,
    };
  }

  const resolvedTiersByQty = new Map<number, { qty: number; price: number }>();

  Object.keys(rawTiers)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
    .forEach((tierQty) => {
      resolvedTiersByQty.set(tierQty, {
        qty: tierQty,
        price: resolveStoredPrice(`${customPrefix}${tierQty}`, rawTiers[String(tierQty)]),
      });
    });

  for (const [key, value] of Object.entries(getDefaultPricesMap())) {
    if (typeof value !== "number" || !key.startsWith(customPrefix)) continue;
    const customQty = Number(key.slice(customPrefix.length));
    if (!Number.isFinite(customQty) || resolvedTiersByQty.has(customQty)) continue;
    resolvedTiersByQty.set(customQty, { qty: customQty, price: value });
  }

  // Trwałe usunięcia: wytnij progi oznaczone znacznikiem __deleted__. Dotyczy
  // obu źródeł progów (zaproszeniaKreda.formats oraz klucze defaultPrices), bo
  // filtrujemy po `qty` w zebranej mapie.
  for (const tierQty of [...resolvedTiersByQty.keys()]) {
    if (isTombstoned(tombstoneSource, `${customPrefix}${tierQty}`)) {
      resolvedTiersByQty.delete(tierQty);
    }
  }

  // Cena za sztukę ≤ 0 pod kluczem -1 jest ignorowana (reguła g): nie włącza
  // trybu per-unit i nie może zanieczyścić interpolacji jako najniższy próg.
  // Fabryka nie ma progu qty=1, więc usunięcie jest bezpieczne.
  const unitTier = resolvedTiersByQty.get(1);
  if (unitTier && !(unitTier.price > 0)) resolvedTiersByQty.delete(1);

  // D-249 pkt 7: próg z ceną ≤ 0 (D-102: „brak ceny”, nie 0 zł) nie wchodzi do
  // obliczeń na żadnej ilości — inaczej zaniżałby ceny sąsiednich progów.
  for (const [tierQty, tier] of [...resolvedTiersByQty.entries()]) {
    if (!Number.isFinite(tier.price) || !(tier.price > 0)) resolvedTiersByQty.delete(tierQty);
  }

  const resolvedTiers = [...resolvedTiersByQty.values()].sort((a, b) => a.qty - b.qty);

  // Wszystkie progi wariantu usunięte → brak ceny (D-102). Kalkulator pokazuje
  // „—" i blokuje dodanie do koszyka. Bez wyjątku.
  if (resolvedTiers.length === 0) return { mode: "missing", price: null, interpolated: false };

  if (qty <= resolvedTiers[0].qty)
    return { mode: "tiers", price: resolvedTiers[0].price, interpolated: false };
  if (qty >= resolvedTiers[resolvedTiers.length - 1].qty) {
    const lastTier = resolvedTiers[resolvedTiers.length - 1];
    // D-249 pkt 1 (D-110): powyżej ostatniego progu cena sztuki z tego progu × ilość.
    return {
      mode: "tiers",
      price:
        qty === lastTier.qty
          ? lastTier.price
          : parseFloat(((lastTier.price / lastTier.qty) * qty).toFixed(2)),
      interpolated: false,
    };
  }

  const upperIdx = resolvedTiers.findIndex((t) => t.qty > qty);
  const lower = resolvedTiers[upperIdx - 1];
  const upper = resolvedTiers[upperIdx];

  if (lower.qty === qty) return { mode: "tiers", price: lower.price, interpolated: false };

  const ratio = (qty - lower.qty) / (upper.qty - lower.qty);
  const interpolated = parseFloat((lower.price + ratio * (upper.price - lower.price)).toFixed(2));
  return { mode: "tiers", price: interpolated, interpolated: true };
}

export function calculateZaproszeniaKreda(
  options: ZaproszeniaKredaOptions
): ZaproszeniaKredaResult {
  if (typeof options.material === "string") {
    return calculateZaproszeniaByMaterial({ ...options, material: options.material });
  }
  const paperBase: "kreda" | "satyna" =
    options.isSatin || options.isModigliani ? "satyna" : "kreda";
  const pricing = resolveZaproszeniaPricing(
    options.format,
    options.qty,
    options.sides,
    options.isFolded,
    paperBase
  );
  const { price: basePrice, interpolated, mode, unitPrice } = pricing;

  // Brak ceny (wszystkie progi wariantu usunięte) propaguje się jako null —
  // widok pokazuje „—" i blokuje koszyk (D-102), bez mnożenia null.
  if (basePrice === null) {
    return { basePrice: null, totalPrice: null, interpolated: false, mode: "missing" };
  }

  const modiglianiRate = resolveStoredPrice("modifier-modigliani", 0.2);
  const expressRate = resolveExpressRate(pricingData.modifiers.express);

  // D-113 (potwierdzone w D-250): cena pozycji = baza × (1 + Modigliani), zaokrąglona
  // do grosza, dopiero potem × (1 + EXPRESS) — tak jak w koszyku. Bez Modigliani
  // wyrażenie jest dosłownie takie jak dotąd.
  let totalPriceBeforeSurcharges: number;
  if (options.isModigliani) {
    const itemPrice = parseFloat((basePrice * (1 + modiglianiRate)).toFixed(2));
    totalPriceBeforeSurcharges = options.express
      ? parseFloat((itemPrice * (1 + expressRate)).toFixed(2))
      : itemPrice;
  } else {
    const multiplier = options.express ? 1 + expressRate : 1;
    totalPriceBeforeSurcharges = parseFloat((basePrice * multiplier).toFixed(2));
  }
  const totalPrice = parseFloat(
    applySurcharges(
      "zaproszenia",
      totalPriceBeforeSurcharges,
      options.checkedSurchargeIds ?? [],
      !!options.express
    ).toFixed(2)
  );
  return { basePrice, totalPrice, interpolated, mode, unitPrice };
}

/**
 * Cena za 1 szt. z cennika „za sztukę" (klucz `zaproszenia-szt-…-1`) albo null.
 * Znacznik __deleted__ i wartość ≤ 0/nieliczbowa → null (D-102), wtedy
 * wywołujący wraca do starej ścieżki albo pokazuje brak ceny.
 */
export function resolveZaproszeniaSztUnitPrice(
  material: string,
  format: string,
  sides: number
): number | null {
  const sidesKey = sides === 1 ? "single" : "double";
  const formatKey = format.toLowerCase();
  if (!isZaproszeniaSztCombinationAllowed(material, formatKey, sidesKey)) return null;
  const key = buildZaproszeniaSztKey(
    material as ZaproszeniaSztMaterial,
    formatKey as ZaproszeniaSztFormat,
    sidesKey
  );
  // Znacznik __deleted__ sprawdzany też w mapie defaultPrices (jak dla -1 z
  // D-212) — resolveStoredPriceOrNull widzi tylko IDB/localStorage.
  const defaults = getDefaultPricesMap();
  if (isTombstoned(defaults, key)) return null;
  const fallback = defaults[key];
  const value = resolveStoredPriceOrNull(key, typeof fallback === "number" ? fallback : NaN);
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** Stawka rabatu za sztukę z cennika; usunięta/pusta/spoza (0; 1) → 0. */
export function resolveZaproszeniaSztDiscountRate(): number {
  const defaults = getDefaultPricesMap();
  if (isTombstoned(defaults, ZAPROSZENIA_SZT_DISCOUNT_KEY)) return 0;
  const fallback = defaults[ZAPROSZENIA_SZT_DISCOUNT_KEY];
  return normalizeZaproszeniaSztDiscountRate(
    resolveStoredPriceOrNull(
      ZAPROSZENIA_SZT_DISCOUNT_KEY,
      typeof fallback === "number" ? fallback : NaN
    )
  );
}

const LEGACY_FORMATS: Readonly<Record<string, string>> = { a6: "A6", a5: "A5", dl: "DL" };

/**
 * Ścieżka z wybranym materiałem. Kolejność (tylko cena z klucza za sztukę):
 * baza = cena × ilość → rabat (ilość > progu) → × (1 + EXPRESS) → dopłaty
 * globalne. Bez ceny za sztukę liczy się DOKŁADNIE starą ścieżką (bez rabatu
 * i minimum): kreda350/kreda200 → tabela kredy, satyna350 → tabela satyny,
 * modigliani260 → satyna × (1 + modifier-modigliani), bez składania.
 *
 * Składane (isFolded) — decyzja właścicielki 2026-12-13: ZAWSZE stara ścieżka
 * z isFolded: true (stare progi `…-skladane-`), klucz za sztukę nie jest
 * czytany; 15x15/Winietka nie mają starych progów → brak ceny (D-102).
 */
function calculateZaproszeniaByMaterial(
  options: ZaproszeniaKredaOptions & { material: string }
): ZaproszeniaKredaResult {
  const missing: ZaproszeniaKredaResult = {
    basePrice: null,
    totalPrice: null,
    interpolated: false,
    mode: "missing",
  };
  const { material, qty } = options;
  const formatKey = options.format.toLowerCase();
  const sidesKey = options.sides === 1 ? "single" : "double";
  if (!isZaproszeniaSztCombinationAllowed(material, formatKey, sidesKey)) return missing;

  const unitPrice = options.isFolded
    ? null
    : resolveZaproszeniaSztUnitPrice(material, formatKey, options.sides);
  if (unitPrice !== null) {
    const basePrice = parseFloat((unitPrice * qty).toFixed(2));
    const discountRate = isZaproszeniaSztDiscountQty(qty) ? resolveZaproszeniaSztDiscountRate() : 0;
    const discountAmount = parseFloat((basePrice * discountRate).toFixed(2));
    const discountedBasePrice = parseFloat((basePrice - discountAmount).toFixed(2));
    const expressRate = options.express ? resolveExpressRate(pricingData.modifiers.express) : 0;
    const totalPriceBeforeSurcharges = parseFloat(
      (discountedBasePrice * (1 + expressRate)).toFixed(2)
    );
    const totalPrice = parseFloat(
      applySurcharges(
        "zaproszenia",
        totalPriceBeforeSurcharges,
        options.checkedSurchargeIds ?? [],
        !!options.express
      ).toFixed(2)
    );
    return {
      basePrice,
      totalPrice,
      interpolated: false,
      mode: "per-unit",
      unitPrice,
      priceSource: "szt",
      discountRate,
      discountAmount,
      discountedBasePrice,
      belowMinimum: isZaproszeniaSztBelowMinimum(qty),
    };
  }

  const legacyFormat = LEGACY_FORMATS[formatKey];
  if (!legacyFormat) return missing;
  const legacy = calculateZaproszeniaKreda({
    format: legacyFormat,
    qty,
    sides: options.sides,
    isFolded: options.isFolded,
    isSatin: material === "satyna350",
    isModigliani: material === "modigliani260",
    express: options.express,
    checkedSurchargeIds: options.checkedSurchargeIds,
  });
  return { ...legacy, priceSource: "legacy" };
}
