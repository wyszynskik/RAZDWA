import {
  calculateDyplomy,
  calculateDyplomyEko,
  getDyplomyKredaMaterials,
  getResolvedDyplomyEkoTiers,
  getResolvedDyplomyTiers,
} from "../../categories/dyplomy";
import { resolveStoredPrice } from "../compat";
import { SATYNA_RATE_DEFAULT, SATYNA_RATE_KEY } from "../satynaPricing";
import { cardsGroup } from "./cards";
import { cell, mergeRows, noPriceRow, paper, paperName, pct, safeAmount } from "./common";
import type { CategoryAdapter, OverviewCell, OverviewGroup, OverviewRow } from "./types";

/** Wartości #dypPaper z docs/categories/dyplomy.html (test porównuje z plikiem). */
export const DYPLOMY_PAPER_VALUES = [
  "kreda_130",
  "kreda_170",
  "kreda_200",
  "kreda_250",
  "kreda_300",
  "kreda_350",
  "satyna_130",
  "satyna_170",
  "satyna_200",
  "satyna_250",
  "satyna_300",
  "satyna_350",
  "modigliani",
];

/** Wartości #ekoPaper z docs/categories/dyplomy.html. */
export const DYPLOMY_EKO_PAPER_VALUES = [
  "kreda_130",
  "kreda_170",
  "kreda_200",
  "kreda_250",
  "satyna_130",
  "satyna_170",
  "satyna_200",
  "satyna_250",
];

// Domyślne stawki te same co w calculateDyplomy / calculateDyplomyEko (klucze żywe).
const MODIGLIANI_KEY = "modifier-modigliani";
const MODIGLIANI_DEFAULT = 0.2;
const SATYNA_EKO_KEY = "modifier-satyna-eko";
const SATYNA_EKO_DEFAULT = 0.07;

type Format = "A4" | "A5" | "A3";

function mainQtys(format: Format): number[] {
  const qtys = new Set<number>();
  for (const m of getDyplomyKredaMaterials(format)) {
    (m.points ?? []).forEach((p) => qtys.add(p.qty));
    (m.tiers ?? []).forEach((t) => qtys.add(t.min));
  }
  if (qtys.size === 0 && format !== "A3") getResolvedDyplomyTiers().forEach((t) => qtys.add(t.qty));
  return [...qtys].sort((a, b) => a - b);
}

function mainRows(format: Format): OverviewRow[] {
  const qtys = mainQtys(format);
  if (qtys.length === 0) return [noPriceRow("Wszystkie papiery")];
  const tracked = getDyplomyKredaMaterials(format)
    .map((m) => m.gramatura)
    .sort((a, b) => a - b);
  const satyna = resolveStoredPrice(SATYNA_RATE_KEY, SATYNA_RATE_DEFAULT);
  const modigliani = resolveStoredPrice(MODIGLIANI_KEY, MODIGLIANI_DEFAULT);
  const rows: OverviewRow[] = [];
  for (const value of DYPLOMY_PAPER_VALUES) {
    const p = paper(value);
    const cells: OverviewCell[] = qtys.map((qty) =>
      cell(
        qty,
        safeAmount(
          () =>
            calculateDyplomy({
              format,
              qty,
              isSatin: p.kind === "satyna",
              isModigliani: p.kind === "modigliani",
              gramatura: p.gramatura,
              express: false,
            }).totalPrice
        )
      )
    );
    if (cells.every((c) => c.amount === null)) {
      rows.push(noPriceRow(paperName(p)));
      continue;
    }
    const g = p.gramatura ?? 350;
    let source: OverviewRow["source"] = "own";
    let recipe = "Cena wpisana w cenniku.";
    let mergedRecipe: string | undefined;
    const lo = tracked[0];
    const hi = tracked[tracked.length - 1];
    if (p.kind === "modigliani") {
      source = "percent";
      recipe = `Kreda 350g +${pct(satyna)}, a potem +${pct(modigliani)}.`;
    } else if (p.kind === "satyna") {
      source = "percent";
      recipe = `Kreda ${g}g +${pct(satyna)}.`;
      mergedRecipe = `Kreda tej samej gramatury +${pct(satyna)}.`;
    } else if (tracked.length === 0 || g > hi) {
      recipe = "Wspólna tabela cen Dyplomów.";
    } else if (!tracked.includes(g)) {
      if (g < lo) {
        source = "same";
        recipe = `Tyle samo co kreda ${lo}g.`;
      } else {
        const below = [...tracked].reverse().find((t) => t < g)!;
        const above = tracked.find((t) => t > g)!;
        source = "computed";
        recipe = `Bez własnej ceny: między kredą ${below}g i ${above}g.`;
      }
    }
    rows.push({ label: paperName(p), source, recipe, mergedRecipe, cells });
  }
  return mergeRows(rows);
}

function ekoRows(format: Format): OverviewRow[] {
  const tiers = getResolvedDyplomyEkoTiers(format);
  const satyna = resolveStoredPrice(SATYNA_EKO_KEY, SATYNA_EKO_DEFAULT);
  const rows: OverviewRow[] = [];
  for (const value of DYPLOMY_EKO_PAPER_VALUES) {
    const p = paper(value);
    const cells = tiers.map((t) =>
      cell(
        t.qty,
        safeAmount(
          () =>
            calculateDyplomyEko({
              format,
              qty: t.qty,
              isSatin: p.kind === "satyna",
              express: false,
            }).totalPrice
        )
      )
    );
    if (cells.length === 0 || cells.every((c) => c.amount === null)) {
      rows.push(noPriceRow(paperName(p)));
    } else if (p.kind === "satyna") {
      rows.push({
        label: paperName(p),
        source: "percent",
        recipe: `Kreda ${p.gramatura}g +${pct(satyna)}.`,
        mergedRecipe: `Kreda tej samej gramatury +${pct(satyna)}.`,
        cells,
      });
    } else {
      rows.push({
        label: paperName(p),
        source: "own",
        recipe: "Cena wpisana w cenniku (wspólna dla wszystkich gramatur kredy).",
        cells,
      });
    }
  }
  return mergeRows(rows);
}

export const dyplomyAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [];
  for (const format of ["A4", "A5", "A3"] as Format[]) {
    groups.push({ title: `Dyplomy ${format}`, rows: mainRows(format) });
  }
  for (const format of ["A5", "A4", "A3"] as Format[]) {
    groups.push({ title: `Dyplomy Ekonomiczne ${format}`, rows: ekoRows(format) });
  }
  const cards = cardsGroup("dyplomy");
  if (cards) groups.push(cards);
  const ekoCards = cardsGroup("dyplomy-eko", "Osobne karty w zakładce Ekonomiczny");
  if (ekoCards) groups.push(ekoCards);
  return {
    title: "Dyplomy",
    howItWorks: `Cena zależy od formatu, papieru i ilości. Poniżej najniższej wycenionej gramatury kredy liczy się cena tej najniższej, pomiędzy wycenionymi cena jest wyliczana, a satyna to kreda tej gramatury plus ${pct(resolveStoredPrice(SATYNA_RATE_KEY, SATYNA_RATE_DEFAULT))}. Kwoty za 1 komplet, bez EXPRESS i dopłat.`,
    groups,
  };
};
