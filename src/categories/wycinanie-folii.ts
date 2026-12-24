import { calculatePrice } from "../core/pricing";
import { CalculationResult, PriceTable } from "../core/types";
import {
  getCombinedMaterials,
  type MaterialDefinition,
  type MaterialTier,
} from "../core/dynamicMaterials";
import { resolveStoredPriceOrNull } from "../core/compat";
import { applySurcharges } from "../core/dynamicSurcharges";
import { getPriceMinimumRule } from "../core/priceMinimum";
import { resolveExpressRate } from "../core/modifiers";

export interface WycinanieFoliiOptions {
  variantId: string;
  widthMm: number;
  heightMm: number;
  express: boolean;
  checkedSurchargeIds?: string[];
}

/**
 * Kolorowa/zloto-srebro istniały jako płaskie klucze (bez konwencji progowej
 * {min}-{max}/{min}+) na długo przed mechanizmem dynamicznych materiałów —
 * admin mógł już wcześniej nadpisać te 2 stawki przez panel ustawień. Żeby
 * nie osierocić tych wpisów, te dwa warianty nadal czytają swoje stare klucze
 * jako nadpisanie ponad wartościami z prices.json; każdy NOWY (dynamicznie
 * dodany) wariant używa wyłącznie generycznej konwencji z dynamicMaterials.ts.
 */
const LEGACY_RATE_KEYS: Partial<Record<string, { above: string; below: string }>> = {
  kolorowa: { above: "wycinanie-folii-kolorowa", below: "wycinanie-folii-kolorowa-ponizej" },
  "zloto-srebro": {
    above: "wycinanie-folii-zloto-srebro",
    below: "wycinanie-folii-zloto-srebro-ponizej",
  },
};

/** Progi sortowane rosnąco: pierwszy = "poniżej 1 m²", ostatni = "od 1 m² wzwyż". */
export function resolveVariantRates(material: MaterialDefinition): {
  below: number;
  above: number;
} {
  const sorted = [...material.tiers].sort((a, b) => a.min - b.min);
  const belowPrice = sorted[0]?.price ?? 0;
  const abovePrice = sorted[sorted.length - 1]?.price ?? belowPrice;
  const legacy = LEGACY_RATE_KEYS[material.id];
  if (!legacy) return { below: belowPrice, above: abovePrice };
  return {
    below: resolveStoredPriceOrNull(legacy.below, belowPrice) ?? 0,
    above: resolveStoredPriceOrNull(legacy.above, abovePrice) ?? 0,
  };
}

/**
 * Stawka za m² dla danej powierzchni. D-224: gdy zakres dla tej powierzchni
 * został trwale usunięty (✕, stawka 0), liczy się z drugiego zakresu materiału
 * (sąsiedni zakres); gdy usunięto oba — 0, czyli "—" i blokada koszyka (D-102).
 * Bez nagrobka = dokładnie `areaM2 < 1 ? below : above` jak dotąd.
 */
export function resolveActiveRate(material: MaterialDefinition, areaM2: number): number {
  const { below, above } = resolveVariantRates(material);
  const own = areaM2 < 1 ? below : above;
  if (own > 0) return own;
  const neighbor = areaM2 < 1 ? above : below;
  return neighbor > 0 ? neighbor : 0;
}

/**
 * Tier-shaped odpowiednik resolveVariantRates(), do wpięcia w
 * getCombinedMaterials() jako resolveStaticOverride — żeby materiał
 * relatywny do "kolorowa"/"zloto-srebro" mirrorował żywą (nadpisaną) cenę
 * bazy, nie surową z prices.json. Pierwszy próg (po sortowaniu) = "poniżej",
 * ostatni = "od 1 m² wzwyż" — ta sama konwencja co resolveVariantRates.
 */
export function resolveStaticFoilTiers(material: MaterialDefinition): MaterialTier[] {
  const sorted = [...material.tiers].sort((a, b) => a.min - b.min);
  const legacy = LEGACY_RATE_KEYS[material.id];
  if (!legacy || sorted.length === 0) return sorted;
  const lastIndex = sorted.length - 1;
  return sorted.map((tier, i) => {
    if (i === 0) return { ...tier, price: resolveStoredPriceOrNull(legacy.below, tier.price) ?? 0 };
    if (i === lastIndex)
      return { ...tier, price: resolveStoredPriceOrNull(legacy.above, tier.price) ?? 0 };
    return tier;
  });
}

export function calculateWycinanieFolii(options: WycinanieFoliiOptions): CalculationResult {
  const areaM2 = (options.widthMm * options.heightMm) / 1_000_000;
  if (!isFinite(areaM2) || areaM2 <= 0) {
    throw new Error("Nieprawidłowa powierzchnia");
  }

  const material = getCombinedMaterials("wycinanieFolii", undefined, resolveStaticFoilTiers).find(
    (m) => m.id === options.variantId
  );
  if (!material) {
    throw new Error("Nieznany rodzaj folii");
  }

  const activeRate = resolveActiveRate(material, areaM2);

  // Brak ceny (tombstone bez nadpisania) musi dać "—" + blokadę koszyka
  // (D-102) — tabela ma `rules: minimum 30 zł`, które inaczej wymusiłoby
  // totalPrice=30 nawet z activeRate=0, maskując usunięcie. Early return
  // z pominięciem calculatePrice, jak przy formacie custom w canvas.ts.
  if (!(activeRate > 0)) {
    return {
      basePrice: 0,
      tierPrice: 0,
      totalPrice: 0,
      modifiersTotal: 0,
      effectiveQuantity: areaM2,
      appliedModifiers: [],
    };
  }

  const table: PriceTable = {
    id: `wycinanie-folii-${options.variantId}`,
    title: "Wycinanie z folii",
    unit: "m2",
    pricing: "per_unit",
    tiers: [{ min: 0, max: null, price: activeRate }],
    // D-236: gdy klientka ustawiła regułę „minimalna cena usługi”, cena NIE jest podnoszona
    // do literału 30 zł — widok pokazuje komunikat i blokuje koszyk. Bez reguły: jak dotąd.
    rules: getPriceMinimumRule("wycinanie-folii")
      ? []
      : [{ type: "minimum" as const, unit: "pln", value: 30 }],
    modifiers: [
      {
        id: "express",
        type: "percent" as const,
        name: "EXPRESS",
        value: resolveExpressRate(0.2),
      },
    ],
  };

  const activeModifiers: string[] = [];
  if (options.express) activeModifiers.push("express");

  const result = calculatePrice(table, areaM2, activeModifiers);
  result.totalPrice = parseFloat(
    applySurcharges(
      "wycinanie-folii",
      result.totalPrice,
      options.checkedSurchargeIds ?? [],
      !!options.express
    ).toFixed(2)
  );
  return result;
}
