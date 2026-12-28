import {
  BROSZURY_DEFAULT_PAGES,
  BROSZURY_FORMATS,
  BROSZURY_FORMAT_LABELS,
  BROSZURY_PAPERS,
  BROSZURY_PAPER_LABELS,
  formatBroszuryPages,
  getBroszuryPoints,
  listBroszuryPageCounts,
  quoteBroszury,
  type BroszuryFormat,
  type BroszuryPaper,
} from "../broszuryCennik";
import { getDefaultPricesMap } from "../compat";
import { cardsGroup } from "./cards";
import { cell, noPriceRow, safeAmount } from "./common";
import type { CategoryAdapter, OverviewGroup, OverviewRow } from "./types";

/** Wartości #bk-format z docs/categories/broszury-katalogi.html (test porównuje z plikiem). */
export const BROSZURY_FORM_FORMATS: readonly BroszuryFormat[] = ["a4", "a5", "dl"];
/** Wartości #bk-paper z docs/categories/broszury-katalogi.html. */
export const BROSZURY_FORM_PAPERS: readonly BroszuryPaper[] = ["satyna120", "kreda170", "kreda250"];
/** Dotychczasowe wartości #bk-pages z docs/categories/broszury-katalogi.html. */
export const BROSZURY_FORM_PAGES: readonly number[] = BROSZURY_DEFAULT_PAGES;

const PRICE_RECIPE =
  "Cena za cały nakład wpisana w cenniku dla tego papieru, formatu i liczby stron; nakłady pomiędzy wpisanymi liczą się proporcjonalnie.";

function formatGroup(
  format: BroszuryFormat,
  pages: number[],
  prices: Record<string, unknown>
): OverviewGroup {
  const rows: OverviewRow[] = [];
  for (const paper of BROSZURY_PAPERS) {
    const missing: number[] = [];
    for (const n of pages) {
      const points = getBroszuryPoints(prices, paper, format, n);
      const cells = points.map((p) =>
        cell(
          p.qty,
          safeAmount(
            () =>
              quoteBroszury({
                paper,
                format,
                pages: n,
                qty: p.qty,
                express: false,
                surchargeIds: [],
              }).totalPrice
          )
        )
      );
      if (cells.length === 0 || cells.every((c) => c.amount === null)) {
        missing.push(n);
        continue;
      }
      rows.push({
        label: `${BROSZURY_PAPER_LABELS[paper]}, ${formatBroszuryPages(n)}`,
        source: "own",
        recipe: PRICE_RECIPE,
        cells,
      });
    }
    // Brak ceny (D-102): jedna linia na papier, żeby nie powielać pustych wierszy.
    if (missing.length > 0) {
      rows.push(noPriceRow(`${BROSZURY_PAPER_LABELS[paper]}, liczba stron: ${missing.join(", ")}`));
    }
  }
  return { title: `Format ${BROSZURY_FORMAT_LABELS[format]}`, rows };
}

export const broszuryAdapter: CategoryAdapter = () => {
  const prices = getDefaultPricesMap() as Record<string, unknown>;
  const pages = [
    ...new Set<number>([...BROSZURY_DEFAULT_PAGES, ...listBroszuryPageCounts(prices)]),
  ].sort((a, b) => a - b);
  const groups: OverviewGroup[] = BROSZURY_FORMATS.map((f) => formatGroup(f, pages, prices));
  const cards = cardsGroup("broszury-katalogi");
  if (cards) groups.push(cards);
  return {
    title: "Broszury i katalogi",
    howItWorks:
      "Cena zależy od papieru, formatu i liczby stron; dla każdej takiej trójki w cenniku są ceny za cały nakład, a nakłady pomiędzy wpisanymi liczą się proporcjonalnie. Każdy papier, także satyna, ma własne ceny.",
    groups,
  };
};
