import { quoteWizytowki } from "../../categories/wizytowki-druk-cyfrowy";
import { deluxeStoragePrefix, type DeluxeOpt } from "../compat-logic";
import { mergeStoredQuantityTable, resolveStoredPrice } from "../compat";
import { getPrice } from "../../services/priceService";
import { SATYNA_RATE_DEFAULT, SATYNA_RATE_KEY } from "../satynaPricing";
import { cardsGroup } from "./cards";
import { cell, mergeRows, noPriceRow, paper, paperName, pct, safeAmount } from "./common";
import type { CategoryAdapter, OverviewCell, OverviewGroup, OverviewRow } from "./types";

/** Wartości #w-paper z docs/categories/wizytowki-druk-cyfrowy.html (test porównuje z plikiem). */
export const WIZYTOWKI_PAPER_VALUES = ["kreda_300", "kreda_350", "satyna_300", "satyna_350"];

/** Rozmiary #w-size z docs/categories/wizytowki-druk-cyfrowy.html. */
export const WIZYTOWKI_SIZES: Array<"85x55" | "90x50"> = ["85x55", "90x50"];

export const WIZYTOWKI_DELUXE_OPTIONS: Array<{ id: DeluxeOpt; label: string }> = [
  { id: "uv3d_softtouch", label: "DELUXE – UV 3D + SOFTTOUCH" },
  { id: "uv3d_gold_softtouch", label: "DELUXE – UV 3D + ZŁOCENIE + SOFTTOUCH" },
];

// Ta sama reguła odczytu ilości z klucza, co w kalkulatorze (calculateBusinessCards).
const parseQty = (key: string): number | null => {
  const match = key.match(/^(?:.*-)?(\d+)szt$/i);
  return match ? Number.parseInt(match[1], 10) : null;
};

function qtysOf(prefix: string, base: Record<number, number>): number[] {
  return Object.keys(mergeStoredQuantityTable(prefix, base, parseQty))
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
}

function paperRows(
  qtys: number[],
  quote: (qty: number, satin: boolean) => number | null
): OverviewRow[] {
  const satyna = resolveStoredPrice(SATYNA_RATE_KEY, SATYNA_RATE_DEFAULT);
  const rows: OverviewRow[] = [];
  for (const value of WIZYTOWKI_PAPER_VALUES) {
    const p = paper(value);
    const cells: OverviewCell[] = qtys.map((qty) => cell(qty, quote(qty, p.kind === "satyna")));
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
        recipe: "Cena wpisana w cenniku (kreda 300g i 350g tyle samo).",
        cells,
      });
    }
  }
  return mergeRows(rows);
}

export const wizytowkiAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [];
  const biz = getPrice("wizytowki") as any;
  for (const size of WIZYTOWKI_SIZES) {
    const sizeLabel = size.replace("x", "×");
    const kinds: Array<{
      title: string;
      folia: "none" | "matt_gloss";
      finish: "mat" | "softtouch";
      prefixKind: string;
      base: Record<number, number>;
    }> = [
      {
        title: `Standard ${sizeLabel} mm`,
        folia: "none",
        finish: "mat",
        prefixKind: "none",
        base: biz?.cyfrowe?.standardPrices?.[size]?.noLam ?? {},
      },
      {
        title: `Foliowane ${sizeLabel} mm (mat i błysk tyle samo)`,
        folia: "matt_gloss",
        finish: "mat",
        prefixKind: "matt_gloss",
        base: biz?.cyfrowe?.standardPrices?.[size]?.lam ?? {},
      },
      {
        title: `SoftTouch ${sizeLabel} mm`,
        folia: "matt_gloss",
        finish: "softtouch",
        prefixKind: "softtouch",
        base: biz?.cyfrowe?.softtouchPrices?.[size]?.lam ?? {},
      },
    ];
    for (const k of kinds) {
      const qtys = qtysOf(`wizytowki-${size}-${k.prefixKind}-`, k.base);
      groups.push({
        title: k.title,
        rows: paperRows(qtys, (qty, satin) =>
          safeAmount(
            () =>
              quoteWizytowki({
                family: "standard",
                format: size,
                folia: k.folia,
                finish: k.finish,
                qty,
                express: false,
                isSatin: satin,
              }).totalPrice
          )
        ),
      });
    }
  }
  for (const opt of WIZYTOWKI_DELUXE_OPTIONS) {
    const qtys = qtysOf(deluxeStoragePrefix(opt.id), {});
    const cells = qtys.map((qty) =>
      cell(
        qty,
        safeAmount(
          () =>
            quoteWizytowki({ family: "deluxe", deluxeOpt: opt.id, qty, express: false }).totalPrice
        )
      )
    );
    groups.push({
      title: `Wizytówki ${opt.label}`,
      rows:
        cells.length === 0 || cells.every((c) => c.amount === null)
          ? [noPriceRow("Cena za komplet")]
          : [
              {
                label: "Cena za komplet (rozmiar nie zmienia ceny)",
                source: "own",
                recipe: "Cena wpisana w cenniku.",
                cells,
              },
            ],
    });
  }
  const cards = cardsGroup("wizytowki-druk-cyfrowy");
  if (cards) groups.push(cards);
  return {
    title: "Wizytówki",
    howItWorks:
      "Cena zależy od nakładu; ilość pomiędzy progami jest liczona proporcjonalnie, a powyżej ostatniego progu cena sztuki z ostatniego progu. Standard: każda kreda tyle samo, satyna to kreda plus procent. Foliowane, SoftTouch i DELUXE mają własne ceny.",
    groups,
  };
};
