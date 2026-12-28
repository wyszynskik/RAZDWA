import { calculateZaproszeniaKreda } from "../../categories/zaproszenia-kreda";
import { getPrice } from "../../services/priceService";
import { getDefaultPricesMap, resolveStoredPrice } from "../compat";
import { formatPLN } from "../money";
import { isTombstoned } from "../tombstones";
import {
  ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD,
  ZAPROSZENIA_SZT_MIN_QTY,
  isZaproszeniaSztCombinationAllowed,
  resolveZaproszeniaPaperOptions,
} from "../zaproszeniaSzt";
import { resolveZaproszeniaSztDiscountRate } from "../../categories/zaproszenia-kreda";
import { cardsGroup } from "./cards";
import {
  cell,
  envelopesGroup,
  mergeRows,
  noPriceRow,
  paper,
  paperName,
  pct,
  safeAmount,
} from "./common";
import type { CategoryAdapter, OverviewGroup, OverviewRow } from "./types";

/** Wartości #zapFormat z docs/categories/zaproszenia-kreda.html (test porównuje z plikiem). */
export const ZAPROSZENIA_FORMATS = ["A6", "A5", "DL", "15x15", "Winietka"];

/** Wartości #zapPaper z docs/categories/zaproszenia-kreda.html. */
export const ZAPROSZENIA_PAPER_VALUES = [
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

const MODIGLIANI_DEFAULT = 0.2;

/** Ilości progów starej tabeli (wariant: format/strony/składane/baza papieru) — jak w resolveZaproszeniaPricing. */
function legacyQtys(
  format: string,
  sides: 1 | 2,
  folded: boolean,
  base: "kreda" | "satyna"
): number[] {
  const data: any = getPrice("zaproszeniaKreda");
  const formats = base === "satyna" ? data.satynaFormats : data.formats;
  const sidesKey = sides === 1 ? "single" : "double";
  const raw =
    formats?.[format]?.[sidesKey]?.[folded ? "folded" : "normal"] ??
    formats?.[format]?.[sidesKey]?.skladane ??
    {};
  const prefix = `${base === "satyna" ? "zaproszenia-satyna" : "zaproszenia"}-${format.toLowerCase()}-${sidesKey}-${folded ? "skladane" : "normal"}-`;
  const defaults = getDefaultPricesMap();
  const qtys = new Set<number>(Object.keys(raw).map(Number));
  for (const [key, value] of Object.entries(defaults)) {
    if (typeof value !== "number" || !key.startsWith(prefix)) continue;
    qtys.add(Number(key.slice(prefix.length)));
  }
  return [...qtys]
    .filter((q) => Number.isFinite(q) && q > 1 && !isTombstoned(defaults, `${prefix}${q}`))
    .sort((a, b) => a - b);
}

function groupRows(format: string, sides: 1 | 2, folded: boolean): OverviewRow[] {
  const modigliani = resolveStoredPrice("modifier-modigliani", MODIGLIANI_DEFAULT);
  const discount = resolveZaproszeniaSztDiscountRate();
  const rows: OverviewRow[] = [];
  for (const value of ZAPROSZENIA_PAPER_VALUES) {
    const p = paper(value);
    const opt = resolveZaproszeniaPaperOptions(value);
    const sidesKey = sides === 1 ? "single" : "double";
    const label = value === "modigliani" ? "Modigliani 260g" : paperName(p);
    if (
      opt.material &&
      !isZaproszeniaSztCombinationAllowed(opt.material, format.toLowerCase(), sidesKey)
    ) {
      continue; // Winietka: tylko jednostronna, bez Kredy 200g — formularz tej opcji nie daje.
    }
    // Format bez starej tabeli (15x15, Winietka) i papier bez ceny za sztukę: kalkulator
    // pokazuje brak ceny (widok używa MISSING_RESULT); wyjątek liczenia = to samo.
    const call = (qty: number) => {
      try {
        return calculateZaproszeniaKreda({
          format,
          qty,
          sides,
          isFolded: folded,
          isSatin: opt.isSatin,
          isModigliani: opt.isModigliani,
          express: false,
          material: opt.material,
        });
      } catch {
        return { basePrice: null, totalPrice: null, mode: "missing" } as ReturnType<
          typeof calculateZaproszeniaKreda
        >;
      }
    };
    // Tryb „za sztukę” rozpoznajemy po wyniku liczenia, nie po osobnej regule.
    const probe = call(ZAPROSZENIA_SZT_MIN_QTY);
    const perUnit = probe.priceSource === "szt";
    const qtys = perUnit
      ? [
          ZAPROSZENIA_SZT_MIN_QTY,
          ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD,
          ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD + 1,
        ]
      : legacyQtys(format, sides, folded, opt.isSatin || opt.isModigliani ? "satyna" : "kreda");
    const cells = qtys.map((qty) =>
      cell(
        qty,
        safeAmount(() => call(qty).totalPrice)
      )
    );
    if (cells.length === 0 || cells.every((c) => c.amount === null)) {
      rows.push(noPriceRow(label));
      continue;
    }
    if (perUnit) {
      const rabat =
        discount > 0
          ? ` Rabat −${pct(discount)} od ${ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD + 1} szt.`
          : "";
      rows.push({
        label,
        source: "own",
        recipe: `Cena za sztukę ${formatPLN(probe.unitPrice ?? 0)} × ilość. Minimum ${ZAPROSZENIA_SZT_MIN_QTY} szt.${rabat}`,
        cells,
      });
    } else if (opt.isModigliani) {
      rows.push({
        label,
        source: "percent",
        recipe: `Tabela satyny +${pct(modigliani)}.`,
        cells,
      });
    } else if (opt.isSatin || value.startsWith("satyna")) {
      rows.push({ label, source: "own", recipe: "Osobna tabela satyny.", cells });
    } else {
      rows.push({ label, source: "own", recipe: "Wspólna tabela kredy.", cells });
    }
  }
  return mergeRows(rows);
}

export const zaproszeniaAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [];
  for (const format of ZAPROSZENIA_FORMATS) {
    for (const sides of [1, 2] as const) {
      if (format === "Winietka" && sides === 2) continue;
      groups.push({
        title: `${format}, ${sides === 1 ? "jednostronne" : "dwustronne"}`,
        rows: groupRows(format, sides, false),
      });
    }
  }
  for (const format of ZAPROSZENIA_FORMATS) {
    for (const sides of [1, 2] as const) {
      if (format === "Winietka" && sides === 2) continue;
      groups.push({
        title: `${format} składane, ${sides === 1 ? "jednostronne" : "dwustronne"}`,
        rows: groupRows(format, sides, true),
      });
    }
  }
  groups.push(envelopesGroup());
  const cards = cardsGroup("zaproszenia-kreda");
  if (cards) groups.push(cards);
  return {
    title: "Zaproszenia",
    howItWorks:
      "Cztery materiały z ceną za sztukę liczą się jako cena × ilość (minimum 30 szt., rabat od 101 szt.). Pozostałe papiery liczą się z tabeli nakładów: kreda ze wspólnej tabeli, satyna z osobnej. Składane zawsze z tabeli.",
    groups,
  };
};
