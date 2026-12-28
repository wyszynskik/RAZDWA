import {
  getVoucheryTiers,
  getVoucheryVariantSource,
  quoteVouchery,
} from "../../categories/vouchery";
import { getVoucheryVariantPoints, type VoucheryFormat } from "../voucheryPaperTables";
import { resolveStoredPrice } from "../compat";
import { SATYNA_RATE_DEFAULT, SATYNA_RATE_KEY } from "../satynaPricing";
import { cardsGroup } from "./cards";
import {
  amountOrNull,
  cell,
  mergeRows,
  noPriceRow,
  paper,
  paperName,
  pct,
  safeAmount,
} from "./common";
import type { CategoryAdapter, OverviewGroup, OverviewRow } from "./types";

/** Wartości #v-paper z docs/categories/vouchery.html (test porównuje z plikiem). */
export const VOUCHERY_PAPER_VALUES = [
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

/** Wartości #v-format z docs/categories/vouchery.html. */
export const VOUCHERY_FORMATS: VoucheryFormat[] = ["DL", "A4", "A5", "A6"];

/** Rodzaje kopert z #v-envelope-type. */
export const VOUCHERY_ENVELOPE_TYPES = ["a", "b", "c", "d", "e", "f", "g"];

const MODIGLIANI_DEFAULT = 0.2;

function rowsFor(format: VoucheryFormat, sides: "single" | "double"): OverviewRow[] {
  const satyna = resolveStoredPrice(SATYNA_RATE_KEY, SATYNA_RATE_DEFAULT);
  const modigliani = resolveStoredPrice("modifier-modigliani", MODIGLIANI_DEFAULT);
  const a4Qtys = getVoucheryTiers().map((t) => t.qty);
  const rows: OverviewRow[] = [];
  for (const value of VOUCHERY_PAPER_VALUES) {
    const p = paper(value);
    const source = getVoucheryVariantSource(format, value, sides);
    const qtys =
      source === "grupa" ? getVoucheryVariantPoints(format, value).map((x) => x.qty) : a4Qtys;
    const cells = qtys.map((qty) =>
      cell(
        qty,
        safeAmount(
          () =>
            quoteVouchery({
              qty,
              sides,
              satin: p.kind === "satyna",
              modigliani: p.kind === "modigliani",
              express: false,
              format,
              paper: value,
            }).totalPrice
        )
      )
    );
    if (cells.length === 0 || cells.every((c) => c.amount === null)) {
      rows.push(noPriceRow(paperName(p)));
      continue;
    }
    if (source === "grupa") {
      rows.push({
        label: paperName(p),
        source: "own",
        recipe: `Własna grupa cen: ${format}, ${paperName(p)}.`,
        cells,
      });
      continue;
    }
    const sameAsA4 = format !== "A4";
    let recipe: string;
    let kind: OverviewRow["source"];
    let mergedRecipe: string | undefined;
    if (p.kind === "kreda") {
      kind = sameAsA4 ? "same" : "own";
      recipe = sameAsA4 ? "Tyle samo co cennik A4." : "Cena wpisana w cenniku A4.";
    } else if (p.kind === "satyna") {
      kind = "percent";
      recipe = `Cennik A4 +${pct(satyna)}.`;
    } else {
      kind = "percent";
      recipe = `Cennik A4 +${pct(satyna)}, a potem +${pct(modigliani)}.`;
    }
    if (sameAsA4 && p.kind === "satyna")
      recipe = `Tyle samo co satyna w cenniku A4 (kreda +${pct(satyna)}).`;
    if (sameAsA4 && p.kind === "modigliani")
      recipe = `Tyle samo co Modigliani w cenniku A4 (kreda +${pct(satyna)}, a potem +${pct(modigliani)}).`;
    rows.push({ label: paperName(p), source: kind, recipe, mergedRecipe, cells });
  }
  return mergeRows(rows);
}

function envelopeRows(): OverviewRow[] {
  return VOUCHERY_ENVELOPE_TYPES.map((type) => ({
    label: `Koperta ${type.toUpperCase()}`,
    source: "own" as const,
    recipe: "Cena za sztukę wpisana w cenniku.",
    cells: [cell("1 szt.", amountOrNull(resolveStoredPrice(`koperty-${type}`, 0)))],
  })).map((r) => (r.cells[0].amount === null ? { ...noPriceRow(r.label), cells: r.cells } : r));
}

export const voucheryAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [];
  for (const format of VOUCHERY_FORMATS) {
    groups.push({ title: `Vouchery ${format}, jednostronne`, rows: rowsFor(format, "single") });
  }
  groups.push({
    title: "Vouchery dwustronne (wszystkie formaty liczą się z cennika A4)",
    rows: rowsFor("A4", "double"),
  });
  groups.push({ title: "Koperty (cena za sztukę)", rows: envelopeRows() });
  const cards = cardsGroup("vouchery");
  if (cards) groups.push(cards);
  return {
    title: "Vouchery",
    howItWorks:
      "Cena zależy od nakładu, papieru i liczby stron. Podstawą jest cennik A4 (osobno jednostronny i dwustronny); satyna i Modigliani to procent od niego, a inne formaty liczą się tak samo jak A4, chyba że mają własną grupę cen (tylko jednostronne).",
    groups,
  };
};
