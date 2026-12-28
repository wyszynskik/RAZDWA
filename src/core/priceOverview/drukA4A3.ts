import { calculateDrukA4A3Skan } from "../../categories/druk-a4-a3-skan";
import {
  appendStoredAdjacentRanges,
  getPRICE,
  isStoredPriceTombstoned,
  resolveZadruk25Rate,
} from "../compat";
import { cardsGroup } from "./cards";
import { amountOrNull, cell, noPriceRow, pct, safeAmount } from "./common";
import { rangeLabel } from "./materials";
import type { CategoryAdapter, OverviewCell, OverviewGroup, OverviewRow } from "./types";

/** Wartości #d-mode z docs/categories/druk-a4-a3-skan.html (test porównuje z plikiem). */
export const DRUK_A4A3_MODES = ["bw", "color"] as const;
/** Wartości #d-format z docs/categories/druk-a4-a3-skan.html. */
export const DRUK_A4A3_FORMATS = ["A4", "A3"] as const;
/** Wartości #d-scan-type z docs/categories/druk-a4-a3-skan.html („none” = bez skanu, bez ceny). */
export const DRUK_A4A3_SCAN_VALUES = ["none", "auto", "manual"] as const;

type Mode = (typeof DRUK_A4A3_MODES)[number];
type Format = (typeof DRUK_A4A3_FORMATS)[number];
type ScanType = "auto" | "manual";

const MODE_LABEL: Record<Mode, string> = { bw: "Czarno-biały", color: "Kolorowy" };
const SCAN_LABEL: Record<ScanType, string> = {
  auto: "Skanowanie automatyczne (podajnik)",
  manual: "Skanowanie ręczne (szyba)",
};

const BASE_OPTIONS = {
  email: false,
  surcharge: false,
  surchargeQty: 0,
  express: false,
} as const;

interface Range {
  min: number;
  max: number | null;
}

/** Zakresy druku: fabryczne bez usuniętych (✕) i dopisane w Ustawieniach (jak w calculateSimplePrint). */
function printRanges(mode: Mode, format: Format): Range[] {
  const factory = ((getPRICE()?.print as any)?.[mode]?.[format] ?? []) as Array<{
    from: number;
    to: number;
    unit: number;
  }>;
  const prefix = `druk-${mode === "bw" ? "bw" : "kolor"}-${format.toLowerCase()}`;
  const suffix = (t: { from: number; to: number }): string =>
    t.to > 50000 ? `${t.from}+` : `${t.from}-${t.to}`;
  const base = factory.map((t) => ({
    min: t.from,
    max: t.to > 50000 ? null : t.to,
    price: t.unit,
  }));
  const live = base.filter((_, i) => !isStoredPriceTombstoned(`${prefix}-${suffix(factory[i])}`));
  return appendStoredAdjacentRanges(prefix, base, live);
}

function scanRanges(type: ScanType): Range[] {
  const factory = ((getPRICE()?.scan as any)?.[type] ?? []) as Array<{
    from: number;
    to: number;
  }>;
  const key = type === "auto" ? "auto" : "reczne";
  return factory
    .filter((t) => {
      const suffix = t.to > 50000 ? `${t.from}+` : `${t.from}-${t.to}`;
      return !isStoredPriceTombstoned(`skan-${key}-${suffix}`);
    })
    .map((t) => ({ min: t.from, max: t.to > 50000 ? null : t.to }));
}

function rangeCells(ranges: Range[], amountAt: (from: number) => number | null): OverviewCell[] {
  return ranges.map((r) =>
    cell(rangeLabel({ min: r.min, max: r.max, price: 0 }, "str."), amountAt(r.min))
  );
}

function priceRow(label: string, cells: OverviewCell[], recipe: string): OverviewRow {
  if (cells.length === 0 || cells.every((c) => c.amount === null)) return noPriceRow(label, cells);
  return { label, source: "own", recipe, cells };
}

function printGroup(mode: Mode): OverviewGroup {
  const rows = DRUK_A4A3_FORMATS.map((format) =>
    priceRow(
      format,
      rangeCells(printRanges(mode, format), (from) =>
        safeAmount(
          () =>
            calculateDrukA4A3Skan({
              ...BASE_OPTIONS,
              mode,
              format,
              printQty: from,
              scanType: "none",
              scanQty: 0,
            }).unitPrintPrice
        )
      ),
      "Cena za stronę wpisana w cenniku; kwota = liczba stron × cena z zakresu."
    )
  );
  return { title: `Druk ${MODE_LABEL[mode].toLowerCase()} (cena za stronę)`, rows };
}

function scanGroup(): OverviewGroup {
  const rows = (["auto", "manual"] as const).map((type) =>
    priceRow(
      SCAN_LABEL[type],
      rangeCells(scanRanges(type), (from) =>
        safeAmount(
          () =>
            calculateDrukA4A3Skan({
              ...BASE_OPTIONS,
              mode: "bw",
              format: "A4",
              printQty: 1,
              scanType: type,
              scanQty: from,
            }).unitScanPrice
        )
      ),
      "Cena za stronę wpisana w cenniku; kwota = liczba stron × cena z zakresu."
    )
  );
  return { title: "Skanowanie (cena za stronę)", rows };
}

function extrasGroup(): OverviewGroup {
  const one = (extra: Partial<Parameters<typeof calculateDrukA4A3Skan>[0]>) =>
    calculateDrukA4A3Skan({
      ...BASE_OPTIONS,
      mode: "bw",
      format: "A4",
      printQty: 1,
      scanType: "none",
      scanQty: 0,
      ...extra,
    });
  const rows: OverviewRow[] = [];

  const zadruk = resolveZadruk25Rate();
  rows.push(
    zadruk > 0
      ? {
          label: "Zadruk powyżej 25%",
          source: "percent",
          recipe: `Strony z dużym zadrukiem kosztują +${pct(zadruk)} ceny strony z zakresu; reszta stron bez zmian.`,
          cells: [],
        }
      : noPriceRow("Zadruk powyżej 25%")
  );

  const fixed: Array<[string, () => number | null, string]> = [
    ["Wysyłka e-mailem", () => one({ email: true }).emailPrice, "Stała kwota za zamówienie."],
    [
      "Naklejka A6",
      () => one({ labelSticker: true }).stickerPrice,
      "Stała kwota za zamówienie wpisana w cenniku.",
    ],
    [
      "Koszulka",
      () => one({ sleeve: true, sleeveQty: 1 }).sleevePrice,
      "Cena za sztukę wpisana w cenniku, razy liczba koszulek.",
    ],
  ];
  for (const [label, calc, recipe] of fixed) {
    const amount = safeAmount(calc);
    rows.push(
      amount === null
        ? noPriceRow(label)
        : {
            label,
            source: "own",
            recipe,
            cells: [cell(label === "Koszulka" ? "1 szt." : "cena", amountOrNull(amount))],
          }
    );
  }
  return { title: "Dodatki do druku", rows };
}

export const drukA4A3Adapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [
    printGroup("bw"),
    printGroup("color"),
    scanGroup(),
    extrasGroup(),
  ];
  const cards = cardsGroup("druk-a4-a3");
  if (cards) groups.push(cards);
  return {
    title: "Druk A4/A3 i skan",
    howItWorks:
      "Cena to liczba stron razy cena za stronę z zakresu, w którym mieści się cała liczba stron; czarno-biały i kolor mają osobne ceny dla A4 i A3. Skan liczy się tak samo (strony razy cena z zakresu), a dodatki to stałe kwoty.",
    groups,
  };
};
