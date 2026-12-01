import { getPrice } from "../services/priceService";
import { resolveStoredPrice, getDefaultPricesMap } from "../core/compat";
import { applySurcharges } from "../core/dynamicSurcharges";
import { isTombstoned } from "../core/tombstones";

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
}

export interface ZaproszeniaKredaResult {
  basePrice: number | null;
  totalPrice: number | null;
  interpolated: boolean;
  mode: ZaproszeniaPricingMode;
  unitPrice?: number;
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

  const resolvedTiers = [...resolvedTiersByQty.values()].sort((a, b) => a.qty - b.qty);

  // Wszystkie progi wariantu usunięte → brak ceny (D-102). Kalkulator pokazuje
  // „—" i blokuje dodanie do koszyka. Bez wyjątku.
  if (resolvedTiers.length === 0) return { mode: "missing", price: null, interpolated: false };

  if (qty <= resolvedTiers[0].qty)
    return { mode: "tiers", price: resolvedTiers[0].price, interpolated: false };
  if (qty >= resolvedTiers[resolvedTiers.length - 1].qty)
    return {
      mode: "tiers",
      price: resolvedTiers[resolvedTiers.length - 1].price,
      interpolated: false,
    };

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
  const expressRate = resolveStoredPrice("modifier-express", pricingData.modifiers.express);

  let multiplier = 1;
  if (options.isModigliani) multiplier += modiglianiRate;
  if (options.express) multiplier += expressRate;

  const totalPriceBeforeSurcharges = parseFloat((basePrice * multiplier).toFixed(2));
  const totalPrice = parseFloat(
    applySurcharges(
      "zaproszenia",
      totalPriceBeforeSurcharges,
      options.checkedSurchargeIds ?? []
    ).toFixed(2)
  );
  return { basePrice, totalPrice, interpolated, mode, unitPrice };
}
