import {
  getUlotkiDwustronneTable,
  quoteUlotkiDwustronne,
} from "../../categories/ulotki-cyfrowe-dwustronne";
import {
  getUlotkiJednostronneTable,
  quoteJednostronne,
} from "../../categories/ulotki-cyfrowe-jednostronne";
import { resolveStoredPrice } from "../compat";
import { SATYNA_RATE_DEFAULT, SATYNA_RATE_KEY } from "../satynaPricing";
import { cardsGroup } from "./cards";
import { cell, mergeRows, noPriceRow, paper, paperName, pct, safeAmount } from "./common";
import type { CategoryAdapter, OverviewGroup, OverviewRow } from "./types";

/** Wartości #u-format z docs/categories/ulotki-cyfrowe.html (test porównuje z plikiem). */
export const ULOTKI_FORMATS = ["A6", "A5", "DL", "A4"];

/** Wartości #u-paper z docs/categories/ulotki-cyfrowe.html. */
export const ULOTKI_PAPER_VALUES = [
  "kreda_130",
  "kreda_170",
  "kreda_200",
  "kreda_250",
  "satyna_130",
  "satyna_170",
  "satyna_200",
  "satyna_250",
];

function rows(side: "jed" | "dwu", format: string): OverviewRow[] {
  const table = (side === "jed" ? getUlotkiJednostronneTable : getUlotkiDwustronneTable)(format);
  const quote = side === "jed" ? quoteJednostronne : quoteUlotkiDwustronne;
  const qtys = table.tiers.map((t: { min: number }) => t.min);
  const satyna = resolveStoredPrice(SATYNA_RATE_KEY, SATYNA_RATE_DEFAULT);
  const out: OverviewRow[] = [];
  for (const value of ULOTKI_PAPER_VALUES) {
    const p = paper(value);
    const cells = qtys.map((qty: number) =>
      cell(
        qty,
        safeAmount(
          () => quote({ qty, format, express: false, isSatin: p.kind === "satyna" }).totalPrice
        )
      )
    );
    if (cells.length === 0 || cells.every((c) => c.amount === null)) {
      out.push(noPriceRow(paperName(p)));
    } else if (p.kind === "satyna") {
      out.push({
        label: paperName(p),
        source: "percent",
        recipe: `Kreda ${p.gramatura}g +${pct(satyna)}.`,
        mergedRecipe: `Kreda tej samej gramatury +${pct(satyna)}.`,
        cells,
      });
    } else {
      out.push({
        label: paperName(p),
        source: "own",
        recipe: "Cena wpisana w cenniku (każda kreda tyle samo).",
        cells,
      });
    }
  }
  return mergeRows(out);
}

export const ulotkiAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [];
  for (const [side, name] of [
    ["jed", "jednostronne"],
    ["dwu", "dwustronne"],
  ] as const) {
    for (const format of ULOTKI_FORMATS) {
      groups.push({ title: `Ulotki ${name} ${format}`, rows: rows(side, format) });
    }
  }
  const cards = cardsGroup("ulotki-cyfrowe");
  if (cards) groups.push(cards);
  return {
    title: "Ulotki cyfrowe",
    howItWorks:
      "Cena zależy od formatu, liczby stron i nakładu; nakład pomiędzy progami jest liczony proporcjonalnie. Każda kreda kosztuje tyle samo, satyna to kreda plus procent. Dwustronne mają własne ceny.",
    groups,
  };
};
