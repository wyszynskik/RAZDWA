import { calculatePrice } from "../core/pricing";
import { PriceTable } from "../core/types";
import { getPrice } from "../services/priceService";
import {
  overrideTiersWithStoredPrices,
  overrideTiersWithStoredPricesAndRanges,
  appendStoredAdjacentRanges,
} from "../core/compat";
import {
  getCombinedMaterials,
  type MaterialDefinition,
  type MaterialTier,
} from "../core/dynamicMaterials";
import { applySurcharges } from "../core/dynamicSurcharges";
import { withResolvedExpress } from "../core/modifiers";

export interface FoliaSzronionaOptions {
  widthMm: number;
  heightMm: number;
  serviceId: string;
  express: boolean;
  checkedSurchargeIds?: string[];
}

/**
 * Statyczne materiały kluczują swoje progi po storageId (nie id) — patrz
 * MaterialDefinition.storageId. Wpięte też w getCombinedMaterials() (3.
 * argument) — nie tylko przy obliczeniu ceny wybranej usługi, ale też w
 * legendzie widoku, żeby materiał relatywny do statycznej bazy mirrorował
 * żywą cenę wszędzie, nie tylko przy checkout.
 */
export function resolveStaticFoliaTiers(material: MaterialDefinition): MaterialTier[] {
  return overrideTiersWithStoredPricesAndRanges(
    `folia-szroniona-${material.storageId ?? material.id}`,
    material.tiers
  );
}

/** Usługi z oklejaniem: powyżej 20 m² bez wpisanej ceny to wycena indywidualna. */
export function isFoliaCustomService(serviceId: string): boolean {
  return serviceId === "full-service" || serviceId === "owv-full-service";
}

type FoliaTier = { min: number; max: number | null; price: number };

/**
 * Progi usługi z oklejaniem. Zerowy próg fabryczny (21+ = 0) to tylko znacznik
 * „wycena indywidualna" — nie blokuje zakresów dopisanych w Ustawieniach (D-250).
 * Zakres dopisany powyżej 20 m² liczy cenę, a znacznik przesuwa się na pierwszą
 * powierzchnię bez ceny (np. 51+). Bez dopisanych zakresów wynik = dotychczasowy.
 * Wspólne appendStoredAdjacentRanges nie jest zmieniane: dostaje listę bez zer.
 */
export function resolveFoliaCustomServiceTiers(prefix: string, tiers: FoliaTier[]): FoliaTier[] {
  const live = overrideTiersWithStoredPrices(prefix, tiers);
  const sentinels = live.filter((t) => !(t.price > 0));
  if (sentinels.length === 0) return overrideTiersWithStoredPricesAndRanges(prefix, tiers);

  const priced = live.filter((t) => t.price > 0);
  const withRanges = appendStoredAdjacentRanges(prefix, tiers, priced);
  const added = withRanges.filter((t) => !priced.includes(t));
  const shifted: FoliaTier[] = [];
  for (const sentinel of sentinels) {
    const covering = added.filter((a) => a.max === null || a.max >= sentinel.min);
    if (covering.some((a) => a.max === null)) continue;
    if (covering.length === 0) {
      shifted.push(sentinel);
      continue;
    }
    const min = Math.max(...covering.map((a) => a.max as number)) + 1;
    if (sentinel.max !== null && min > sentinel.max) continue;
    shifted.push({ ...sentinel, min });
  }
  return [...withRanges, ...shifted].sort((a, b) => a.min - b.min);
}

/** Progi usługi do liczenia i legendy: oklejanie z zakresami dopisanymi powyżej 20 m². */
export function resolveFoliaServiceTiers(material: MaterialDefinition): FoliaTier[] {
  const prefix = `folia-szroniona-${material.storageId ?? material.id}`;
  return isFoliaCustomService(material.id)
    ? resolveFoliaCustomServiceTiers(prefix, material.tiers)
    : overrideTiersWithStoredPricesAndRanges(prefix, material.tiers);
}

/**
 * Granica (m²), od której oklejanie to wycena indywidualna: koniec ostatniego
 * zakresu z ceną, ale nie mniej niż 20 (dotychczasowa granica).
 */
export function getFoliaCustomQuoteLimit(serviceId: string): number {
  const material = getCombinedMaterials("foliaSzroniona", undefined, resolveStaticFoliaTiers).find(
    (m) => m.id === serviceId
  );
  if (!material) return 20;
  const maxes = resolveFoliaServiceTiers(material)
    .filter((t) => t.price > 0 && t.max !== null)
    .map((t) => t.max as number);
  return Math.max(20, ...maxes);
}

export interface FoliaSzronionaResult {
  basePrice: number | null;
  effectiveQuantity: number;
  tierPrice: number | null;
  modifiersTotal: number;
  /** null = brak ceny (wycena indywidualna albo usunięte zakresy) — D-102, nigdy 0. */
  totalPrice: number | null;
  appliedModifiers: string[];
  isCustom: boolean;
}

export function calculateFoliaSzroniona(options: FoliaSzronionaOptions): FoliaSzronionaResult {
  const tableData = getPrice("foliaSzroniona") as any;
  const materialData = getCombinedMaterials(
    "foliaSzroniona",
    undefined,
    resolveStaticFoliaTiers
  ).find((m) => m.id === options.serviceId);

  if (!materialData) {
    throw new Error(`Unknown service: ${options.serviceId}`);
  }

  const areaM2 = (options.widthMm * options.heightMm) / 1000000;
  const isCustomService = isFoliaCustomService(options.serviceId);

  const priceTable: PriceTable = {
    id: tableData.id,
    title: tableData.title,
    unit: tableData.unit,
    pricing: tableData.pricing,
    rules: tableData.rules,
    tiers: resolveFoliaServiceTiers(materialData),
    modifiers: withResolvedExpress(tableData.modifiers),
  };

  const activeModifiers: string[] = [];
  if (options.express) {
    activeModifiers.push("express");
  }

  const result = calculatePrice(priceTable, areaM2, activeModifiers);
  // Oklejanie powyżej 20 m²: cena tylko z zakresu zawierającego powierzchnię albo
  // następnego wyższego z ceną (D-230). Powyżej ostatniego zakresu z ceną to wycena
  // indywidualna — nie wolno wziąć ceny „ostatniego niższego" (findSimpleTier).
  const coveredAbove20 =
    !isCustomService ||
    areaM2 <= 20 ||
    priceTable.tiers.some((t) => (t.price ?? 0) > 0 && (t.max === null || t.max >= areaM2));
  const hasPrice = coveredAbove20 && Number.isFinite(result.tierPrice) && result.tierPrice > 0;
  const isCustom = isCustomService && areaM2 > 20 && !hasPrice;

  if (!hasPrice) {
    return {
      ...result,
      basePrice: null,
      tierPrice: null,
      modifiersTotal: 0,
      totalPrice: null,
      isCustom,
    };
  }

  const totalPrice = parseFloat(
    applySurcharges(
      "folia",
      result.totalPrice,
      options.checkedSurchargeIds ?? [],
      !!options.express
    ).toFixed(2)
  );

  return {
    ...result,
    totalPrice,
    isCustom,
  };
}
