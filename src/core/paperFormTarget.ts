/**
 * Nowy produkt z okna „Dodaj nową rzecz”, który nie będzie kartą, tylko zasili formularz
 * Dyplomów albo Voucherów (papier × format; D-201, D-221, D-253). Te same parsery, tabele i
 * interpolacja co w kalkulatorze; dane można podać z zewnątrz (próba przed zapisem). Bez DOM.
 */
import type { AddItemScheme, DraftError, ExistingProduct } from "./addItem";
import { getInterpolatedPrice } from "./compat";
import {
  getDyplomySubgroupPaperTables,
  isDyplomyPaperTableProduct,
  parseDyplomyPaperOption,
  type DyplomyPaperFormat,
  type PaperTableSource,
} from "./dyplomyPaperTables";
import { getCombinedMaterials } from "./dynamicMaterials";
import { DYPLOMY_FORM_GRAMATURY } from "./subgroupPaperLists";
import {
  getVoucheryVariantPoints,
  isVoucheryPaperTableProduct,
  parseVoucheryPaperVariant,
  type VoucheryFormat,
} from "./voucheryPaperTables";

export interface PaperFormTarget {
  categoryId: "dyplomy" | "vouchery";
  format: string;
  /** Dyplomy: gramatura kredy, Vouchery: wartość pola papieru. */
  paper: string;
  /** false = tego papieru nie ma na liście w formularzu, więc klient go nie wybierze. */
  selectable: boolean;
}

interface PaperProduct {
  categoryId: string;
  scheme: AddItemScheme;
  name: string;
  materials: { material: string; size: string }[];
}

export function resolvePaperFormTarget(product: PaperProduct): PaperFormTarget | null {
  const { categoryId, scheme, name, materials } = product;
  if (scheme === "named-items") return null;
  const shape = {
    categoryId,
    calcType: scheme,
    materialSizeOptions: materials.length > 0 ? materials : undefined,
    subgroupLabel: name.trim(),
  };
  if (categoryId === "dyplomy" && isDyplomyPaperTableProduct(shape)) {
    const { format, gramatura } = parseDyplomyPaperOption(materials[0])!;
    return {
      categoryId,
      format,
      paper: String(gramatura),
      selectable: DYPLOMY_FORM_GRAMATURY.includes(gramatura),
    };
  }
  if (categoryId === "vouchery" && isVoucheryPaperTableProduct(shape)) {
    return { categoryId, ...parseVoucheryPaperVariant(shape)!, selectable: true };
  }
  return null;
}

function hasOwnMaterialPrices(target: PaperFormTarget): boolean {
  if (target.categoryId !== "dyplomy" || target.format === "A3") return false;
  return getCombinedMaterials(target.format === "A4" ? "dyplomyA4" : "dyplomyA5").some(
    (m) => m.id === `kreda-${target.paper}`
  );
}

/**
 * Dlaczego takiego produktu nie wolno dodać z okna:
 * - papier spoza listy formularza: ceny nikt nie zobaczy, a zmieniłaby sąsiednie gramatury;
 * - ten sam papier i format ma już ceny: jedna grupa po cichu wygrałaby z drugą.
 */
export function findPaperFormProblem(
  product: PaperProduct,
  existing: readonly ExistingProduct[]
): DraftError | null {
  const target = resolvePaperFormTarget(product);
  if (!target) return null;
  // Vouchery czytają papier z nazwy, gdy pole materiału jest puste.
  const field = product.materials[0]?.material.trim() ? "material" : "name";
  if (!target.selectable) {
    return {
      field,
      message: `W formularzu nie ma kredy ${target.paper}g, więc klient jej nie wybierze. Wpisz jedną z tych: ${DYPLOMY_FORM_GRAMATURY.join(", ")} (np. „250g”).`,
    };
  }
  const owner = existing.find((p) => {
    const other = resolvePaperFormTarget({ ...p, categoryId: product.categoryId });
    return other?.format === target.format && other.paper === target.paper;
  });
  if (owner) {
    return {
      field,
      message: `Ten papier i format ma już ceny w produkcie „${owner.name}”. Dopisz nakłady do niego.`,
    };
  }
  return hasOwnMaterialPrices(target)
    ? { field, message: "Ten papier i format ma już ceny w cenniku. Zmień je w tabeli cen." }
    : null;
}

/** Cena podstawowa, którą pokaże formularz dla tej ilości; null = „—”. */
export function previewPaperFormPrice(
  target: PaperFormTarget,
  qty: number,
  source: PaperTableSource
): number | null {
  if (!target.selectable) return null;
  const points =
    target.categoryId === "dyplomy"
      ? (getDyplomySubgroupPaperTables(target.format as DyplomyPaperFormat, source).find(
          (t) => String(t.gramatura) === target.paper
        )?.points ?? [])
      : getVoucheryVariantPoints(target.format as VoucheryFormat, target.paper, source);
  const price = getInterpolatedPrice(points, qty, "per-unit");
  return price !== null && Number.isFinite(price) && price > 0 ? price : null;
}
