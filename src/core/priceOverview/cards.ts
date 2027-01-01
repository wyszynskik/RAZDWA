import { computeSubgroupPrice, getRenderableProducts } from "../../ui/dynamicSubgroups";
import { getVariantDefinitions } from "../../services/priceService";
import { getDefaultPricesMap } from "../compat";
import { buildRouteToBaseIdMap } from "../categoryRegistry";
import { classifyPlakatySolwentKey } from "../productCat";
import { classifyVariantsIntoProducts, type ProductCalcType } from "../productModel";
import { hasNativeSubgroupRenderer } from "../variantKeys";
import { cell, safeAmount } from "./common";
import type { OverviewGroup, OverviewRow } from "./types";

const HIDDEN_NOTE = "Ukryty: klient go nie widzi";

export function calcSentence(calcType: ProductCalcType): string {
  if (calcType === "flat-rate") return "Stała cena, bez względu na ilość.";
  if (calcType === "flat-per-unit") return "Cena za sztukę razy ilość.";
  if (calcType === "interpolated") return "Cena z tabeli nakładów; ilości pomiędzy są wyliczane.";
  return "Cena z tabeli nakładów.";
}

/**
 * Grupa „Osobne karty pod formularzem”: produkty dodane w Ustawieniach, które
 * kalkulator pokazuje jako osobne karty (getRenderableProducts) i liczy tą samą
 * funkcją (computeSubgroupPrice). Produkt ukryty dostaje dopisek.
 */
export function cardsGroup(
  tileOrCategoryId: string,
  title = "Osobne karty pod formularzem"
): OverviewGroup | null {
  // Kafelek (trasa) → id kategorii, którego używa klasyfikacja produktów.
  const categoryId = buildRouteToBaseIdMap()[tileOrCategoryId] ?? tileOrCategoryId;
  // Artykuły i Usługi mają własne grupy na liście kategorii: router nie montuje tam kart.
  if (hasNativeSubgroupRenderer(categoryId)) return null;
  const rows: OverviewRow[] = [];
  const visible = getRenderableProducts(categoryId);
  const visibleIds = new Set(visible.map((p) => p.productId));
  for (const p of visible) {
    rows.push({
      label: `${p.subgroupLabel}: ${p.label}`,
      source: "own",
      recipe: `Cena wpisana w cenniku. ${calcSentence(p.calcType)}`,
      cells: p.tiers.map((t) =>
        cell(
          p.calcType === "flat-rate" ? "cena" : `${t.qty} szt.`,
          safeAmount(() =>
            computeSubgroupPrice(p.calcType, p.calcType === "flat-rate" ? 1 : t.qty, p.tiers)
          )
        )
      ),
    });
  }
  const report = classifyVariantsIntoProducts(getVariantDefinitions(), getDefaultPricesMap());
  for (const p of report.migrated) {
    if (p.status !== "published" || p.visibleInCalculator || visibleIds.has(p.productId)) continue;
    const owner =
      p.categoryId === "plakaty-wf" || p.categoryId === "solwent"
        ? (classifyPlakatySolwentKey(p.subcategoryPrefix) ?? p.categoryId)
        : p.categoryId;
    if (owner !== categoryId) continue;
    const tiers = p.entries
      .filter((e) => typeof e.price === "number" && (e.qty === null || e.qty > 0))
      .map((e) => ({ key: e.key, qty: e.qty ?? 1, price: e.price as number }))
      .sort((a, b) => a.qty - b.qty);
    rows.push({
      label: `${p.subgroupLabel}: ${p.label}`,
      source: "own",
      recipe: `Cena wpisana w cenniku. ${calcSentence(p.calcType)}`,
      note: HIDDEN_NOTE,
      cells: tiers.map((t) =>
        cell(
          p.calcType === "flat-rate" ? "cena" : `${t.qty} szt.`,
          safeAmount(() =>
            computeSubgroupPrice(p.calcType, p.calcType === "flat-rate" ? 1 : t.qty, tiers)
          )
        )
      ),
    });
  }
  return rows.length ? { title, rows } : null;
}
