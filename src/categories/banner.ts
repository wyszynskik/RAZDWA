import { calculatePrice } from "../core/pricing";
import { PriceTable, CalculationResult } from "../core/types";
import { getPrice } from "../services/priceService";
import {
  overrideTiersWithStoredPricesAndRanges,
  resolveStoredPrice,
  resolveOptionalRate,
} from "../core/compat";
import {
  getCombinedMaterials,
  type MaterialDefinition,
  type MaterialTier,
} from "../core/dynamicMaterials";
import { applySurcharges } from "../core/dynamicSurcharges";
import { withResolvedExpress } from "../core/modifiers";

export interface BannerOptions {
  material: string;
  areaM2: number;
  oczkowanie: boolean;
  express?: boolean;
  checkedSurchargeIds?: string[];
}

/**
 * Statyczne materiały mają swoje progi pod starym kluczem
 * "banner-{materialId}-{min}-{max}"/"...{min}+" — dokładnie tą samą
 * konwencją, jaką buduje generyczny mechanizm materiałów. Wpięte też w
 * getCombinedMaterials() (3. argument) — nie tylko przy obliczeniu ceny
 * wybranego materiału, ale też w legendzie widoku, żeby materiał relatywny
 * do statycznej bazy mirrorował żywą cenę wszędzie, nie tylko przy checkout.
 */
export function resolveStaticBannerTiers(material: MaterialDefinition): MaterialTier[] {
  return overrideTiersWithStoredPricesAndRanges(`banner-${material.id}`, material.tiers);
}

export function calculateBanner(options: BannerOptions): CalculationResult {
  const tableData = getPrice("banner") as any;
  const materialData = getCombinedMaterials("banner", undefined, resolveStaticBannerTiers).find(
    (m) => m.id === options.material
  );

  if (!materialData) {
    throw new Error(`Unknown material: ${options.material}`);
  }

  const priceTable: PriceTable = {
    id: tableData.id,
    title: tableData.title,
    unit: tableData.unit,
    pricing: tableData.pricing,
    tiers: overrideTiersWithStoredPricesAndRanges(`banner-${options.material}`, materialData.tiers),
    modifiers: withResolvedExpress(
      tableData.modifiers.map((m: any) => {
        if (m.id === "oczkowanie") {
          const value = resolveOptionalRate("banner-oczkowanie", m.value);
          return {
            ...m,
            name: `Oczkowanie (+${value.toFixed(2)} zł/m2)`,
            value,
          };
        }

        return m;
      })
    ),
  };

  const activeModifiers: string[] = [];
  if (options.oczkowanie) {
    activeModifiers.push("oczkowanie");
  }
  if (options.express) {
    activeModifiers.push("express");
  }

  const result = calculatePrice(priceTable, options.areaM2, activeModifiers);
  result.totalPrice = parseFloat(
    applySurcharges(
      "banner",
      result.totalPrice,
      options.checkedSurchargeIds ?? [],
      !!options.express
    ).toFixed(2)
  );
  return result;
}
