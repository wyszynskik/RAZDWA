import { getVariantDefinitions } from "../../services/priceService";
import {
  buildMaterialAssignmentKey,
  type DynamicMaterialCategoryId,
  type MaterialDefinition,
  type MaterialTier,
} from "../dynamicMaterials";
import { formatRatePercent } from "../rateLabels";
import { formatPLN } from "../money";
import { amountOrNull, cell } from "./common";
import type { OverviewCell, OverviewRow } from "./types";

/**
 * Przepis materiału z ceną zależną od innego (priceFormula): nazwa materiału
 * bazowego i procent/kwota — czytane z danych materiału, nie wpisane na sztywno.
 */
export function materialFormulaRecipe(
  categoryId: DynamicMaterialCategoryId,
  material: MaterialDefinition,
  pool: MaterialDefinition[]
): string | null {
  const row = getVariantDefinitions().find(
    (v) => v.key === buildMaterialAssignmentKey(categoryId, material.id) && v.materialPriceFormula
  );
  const formula = row?.materialPriceFormula;
  if (!formula) return null;
  const base = pool.find((m) => m.id === formula.baseMaterialId)?.name ?? formula.baseMaterialId;
  const sign = formula.value < 0 ? "−" : "+";
  if (formula.op === "percent") {
    return `${base} ${sign}${formatRatePercent(Math.abs(formula.value) / 100)}%.`;
  }
  return `${base} ${sign}${formatPLN(Math.abs(formula.value))}.`;
}

/** „1–25 m²”, „51+ m²”. */
export function rangeLabel(t: MaterialTier, unit: string): string {
  const min = String(t.min).replace(".", ",");
  if (t.max === null) return `${min}+ ${unit}`;
  if (t.max === t.min) return `${min} ${unit}`;
  return `${min}–${String(t.max).replace(".", ",")} ${unit}`;
}

/** Jedna komórka na zakres: kwota za jednostkę z funkcji liczącej kategorii (null = „—”). */
export function tierCells(
  tiers: MaterialTier[],
  unit: string,
  amountAt: (tier: MaterialTier) => number | null
): OverviewCell[] {
  return tiers.map((t) => cell(rangeLabel(t, unit), amountOrNull(amountAt(t))));
}

export function materialRow(
  categoryId: DynamicMaterialCategoryId,
  material: MaterialDefinition,
  pool: MaterialDefinition[],
  cells: OverviewCell[],
  ownRecipe: string
): OverviewRow {
  if (cells.length === 0 || cells.every((c) => c.amount === null)) {
    return {
      label: material.name,
      source: "none",
      recipe: "Klient nie doda do koszyka.",
      cells,
    };
  }
  const formula = materialFormulaRecipe(categoryId, material, pool);
  return formula
    ? { label: material.name, source: "percent", recipe: formula, cells }
    : { label: material.name, source: "own", recipe: ownRecipe, cells };
}
