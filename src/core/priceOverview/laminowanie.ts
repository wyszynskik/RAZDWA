import {
  getFoliowanieTiers,
  getIntroligatorniaServices,
  getLaminowanieFormatTiers,
  getLaminowanieFormats,
  isIntroServiceUnavailable,
  quoteFoliowanie,
  quoteIntroligatornia,
  quoteLaminowanie,
} from "../../categories/laminowanie";
import {
  BIND_CUSTOM_PREFIX,
  getBindingUnitPrice,
  getCurrentOprawyCdPrice,
  getLaminowanieCustomItems,
  getOprawyPrices,
  getOprUnitPrice,
  OPR_CUSTOM_PREFIX,
} from "../../ui/views/laminowanie";
import { BINDOWANIE_PLASTIK_QTY_COLUMNS } from "../bindowanieLabels";
import { resolveOptionalRate } from "../compat";
import { cardsGroup } from "./cards";
import { amountOrNull, cell, freeChoiceRow, mergeRows, noPriceRow, safeAmount } from "./common";
import { materialRow, tierCells } from "./materials";
import type { CategoryAdapter, OverviewCell, OverviewGroup, OverviewRow } from "./types";

/** Wartości #opr-type z docs/categories/laminowanie.html (test porównuje z plikiem). */
export const LAMINOWANIE_OPR_TYPES = [
  "grzbietowa",
  "kanałowa",
  "zaciskowa",
  "thermo",
  "skoroszyt",
  "zbijana",
  "skrecana",
] as const;
/** Wartości #opr-color (kanałowa) z docs/categories/laminowanie.html. */
export const LAMINOWANIE_OPR_COLORS = [
  "czarny",
  "granat",
  "zielony",
  "bordo",
  "pozostale",
  "bezNapisu",
  "wkarta",
] as const;
/** Wartości #opr-format z docs/categories/laminowanie.html. */
export const LAMINOWANIE_OPR_FORMATS = ["A4", "A3"] as const;
/** Wartości #opr-doc-source z docs/categories/laminowanie.html. */
export const LAMINOWANIE_OPR_DOC_SOURCES = ["printed-here", "client-supplied"] as const;
/** Wartości .bind-color-check z docs/categories/laminowanie.html. */
export const LAMINOWANIE_BIND_COLORS = ["czarny", "biały"] as const;
/** Wartości #opr-grzbiet-color z docs/categories/laminowanie.html. */
export const LAMINOWANIE_OPR_GRZBIET_COLORS = ["czarna", "biała"] as const;
/** Wartości #opr-zacisk-color z docs/categories/laminowanie.html. */
export const LAMINOWANIE_OPR_ZACISK_COLORS = ["czarny", "biały"] as const;
/** Zakładki z docs/categories/laminowanie.html (data-tab). */
export const LAMINOWANIE_TABS = [
  "laminowanie",
  "bindowanie",
  "oprawy",
  "introligatornia",
  "foliowanie",
] as const;

const OPR_TYPE_LABEL: Record<(typeof LAMINOWANIE_OPR_TYPES)[number], string> = {
  grzbietowa: "Oprawa grzbietowa (listwa wsuwana)",
  kanałowa: "Oprawa kanałowa dyplomowa",
  zaciskowa: "Oprawa zaciskowa (miękka)",
  thermo: "Oprawa biała, zszywka THERMO",
  skoroszyt: "Skoroszyt + zszywanie",
  zbijana: "Oprawa zbijana",
  skrecana: "Oprawa skręcana",
};

const OPR_COLOR_LABEL: Record<(typeof LAMINOWANIE_OPR_COLORS)[number], string> = {
  czarny: "z napisem STANDARD, czarny",
  granat: "z napisem STANDARD, granat",
  zielony: "z napisem STANDARD, zielony",
  bordo: "z napisem STANDARD, bordo",
  pozostale: "z napisem KOLORY, pozostałe kolory",
  bezNapisu: "bez napisu Standard",
  wkarta: "Wkarta okładka",
};

/** Nazwy usług w cenniku fabrycznym mają zepsute polskie znaki (jak w widoku Introligatorni). */
function fixPolish(text: string): string {
  return text
    .replace(/CiÄ™cie/g, "Cięcie")
    .replace(/ciÄ™cie/g, "cięcie")
    .replace(/rÄ™czne/g, "ręczne")
    .replace(/powyĹĽej/g, "powyżej");
}

function laminowanieGroup(): OverviewGroup {
  const pool = getLaminowanieFormats();
  const rows = pool.map((m) => {
    const tiers = getLaminowanieFormatTiers(m);
    return materialRow(
      "laminowanieFormat",
      m,
      pool,
      tierCells(tiers, "szt.", (t) =>
        safeAmount(() => quoteLaminowanie({ qty: t.min, format: m.id, express: false }).tierPrice)
      ),
      "Cena za sztukę wpisana w cenniku; kwota = liczba sztuk × cena z zakresu."
    );
  });
  return { title: "Laminowanie (cena za sztukę, format arkusza)", rows: mergeRows(rows) };
}

function foliowanieGroup(): OverviewGroup {
  const tiers = getFoliowanieTiers();
  const cells: OverviewCell[] = tiers.map((t) =>
    cell(
      `do ${t.qty} szt.`,
      safeAmount(() => quoteFoliowanie({ qty: t.qty })?.unitPrice)
    )
  );
  const row: OverviewRow =
    cells.length === 0 || cells.every((c) => c.amount === null)
      ? noPriceRow("Foliowanie", cells)
      : {
          label: "Foliowanie",
          source: "own",
          recipe:
            "Cena za sztukę z przedziału, w którym mieści się ilość (każdy przedział kończy się na podanej ilości), razy liczba sztuk; powyżej ostatniego przedziału brak ceny.",
          cells,
        };
  return { title: "Foliowanie (cena za sztukę, przedziały)", rows: [row] };
}

/** Pierwsza sztuka kolumny cennika bindowania: koniec poprzedniej kolumny + 1. */
function columnRepresentativeQty(index: number): number {
  return index === 0 ? 1 : BINDOWANIE_PLASTIK_QTY_COLUMNS[index - 1].maxQty + 1;
}

/** Pozycje dodane w Ustawieniach, które formularz pokazuje na osobnej liście (cena × sztuki). */
function customItemsGroup(title: string, prefix: string): OverviewGroup | null {
  const rows = getLaminowanieCustomItems(prefix).map((item): OverviewRow => {
    const label = fixPolish(item.name);
    const amount = amountOrNull(item.price);
    return amount === null
      ? noPriceRow(label)
      : {
          label,
          source: "own",
          recipe: "Cena za sztukę wpisana w cenniku, razy liczba sztuk.",
          cells: [cell(1, amount)],
        };
  });
  return rows.length ? { title, rows } : null;
}

function bindowanieGroups(): OverviewGroup[] {
  const recipe =
    "Cena za sztukę wpisana w cenniku: wiersz = liczba kartek, kolumna = liczba sztuk; kwota = cena za sztukę × liczba sztuk.";
  const qtyCells = (price: (qty: number) => number): OverviewCell[] =>
    BINDOWANIE_PLASTIK_QTY_COLUMNS.map((col, i) => {
      const qty = columnRepresentativeQty(i);
      return cell(
        col.label,
        safeAmount(() => price(qty))
      );
    });
  const row = (label: string, cells: OverviewCell[]): OverviewRow =>
    cells.every((c) => c.amount === null)
      ? noPriceRow(label, cells)
      : { label, source: "own", recipe, cells };

  const plastic = (subtype: "spirala" | "listwa"): OverviewGroup => ({
    title: `Bindowanie plastikowe, ${subtype === "spirala" ? "spirala" : "listwa"} (cena za sztukę)`,
    rows: mergeRows(
      ([50, 100, 200] as const).map((pages) =>
        row(
          pages === 50 ? "do 50 kartek" : pages === 100 ? "51–100 kartek" : "101–200 kartek",
          qtyCells((qty) => getBindingUnitPrice("plastik", subtype, qty, pages))
        )
      )
    ),
  });
  const metal: OverviewGroup = {
    title: "Bindowanie metalowe, spirala (cena za sztukę)",
    rows: mergeRows(
      ([40, 80, 120] as const).map((pages) =>
        row(
          pages === 40 ? "do 40 kartek" : pages === 80 ? "41–80 kartek" : "81–120 kartek",
          qtyCells((qty) => getBindingUnitPrice("metal", "spirala", qty, pages))
        )
      )
    ),
  };
  const color: OverviewGroup = {
    title: "Bindowanie, kolor",
    rows: [freeChoiceRow(`Kolor: ${LAMINOWANIE_BIND_COLORS.join(", ")}`)],
  };
  const custom = customItemsGroup("Bindowanie, pozycje dodane w Ustawieniach", BIND_CUSTOM_PREFIX);
  return [plastic("spirala"), plastic("listwa"), metal, color, ...(custom ? [custom] : [])];
}

function oprawyGroup(): OverviewGroup {
  const prices = getOprawyPrices();
  const unit = (
    type: Parameters<typeof getOprUnitPrice>[0],
    format: "A4" | "A3",
    pages: number,
    color = "czarny"
  ): number | null => safeAmount(() => getOprUnitPrice(type, format, pages, color));
  const ownRow = (label: string, cells: OverviewCell[], recipe: string): OverviewRow =>
    cells.length === 0 || cells.every((c) => c.amount === null)
      ? noPriceRow(label, cells)
      : { label, source: "own", recipe, cells };
  const perPiece = "Cena za sztukę wpisana w cenniku, razy liczba sztuk.";
  const rows: OverviewRow[] = [];

  for (const type of LAMINOWANIE_OPR_TYPES) {
    const label = OPR_TYPE_LABEL[type];
    if (type === "grzbietowa") {
      const cells: OverviewCell[] = [];
      for (const format of LAMINOWANIE_OPR_FORMATS)
        for (const pages of [30, 60, 90, 150])
          cells.push(
            cell(
              `${format}, ${pages === 150 ? "91–150" : pages === 90 ? "61–90" : pages === 60 ? "31–60" : "do 30"} str.`,
              unit(type, format, pages)
            )
          );
      rows.push(ownRow(label, cells, `${perPiece} Cena zależy od formatu i liczby stron.`));
    } else if (type === "kanałowa") {
      const cells = LAMINOWANIE_OPR_COLORS.map((color) =>
        cell(OPR_COLOR_LABEL[color], unit(type, "A4", 1, color))
      );
      rows.push(ownRow(label, cells, `${perPiece} Cena zależy od wariantu napisu.`));
    } else if (type === "zbijana" || type === "skrecana") {
      const z = prices.zbijana;
      const client = type === "zbijana" ? z.zbijaneClientSupplied : z.skrecaneClientSupplied;
      const cells = [
        cell("dokumentacja drukowana u nas", unit(type, "A4", 1)),
        cell("dokumentacja od klienta", amountOrNull(client)),
        cell(
          "każdy cm grubości ponad 5 cm, drukowane u nas",
          amountOrNull(z.extraPerCmPrintedHere)
        ),
        cell("każdy cm grubości ponad 5 cm, od klienta", amountOrNull(z.extraPerCmClientSupplied)),
      ];
      rows.push(
        ownRow(
          label,
          cells,
          `${perPiece} Cena zależy od tego, kto dostarcza dokumentację; dokumentacja grubsza niż 5 cm dolicza kwotę za każdy kolejny centymetr.`
        )
      );
    } else {
      rows.push(ownRow(label, [cell("1 szt.", unit(type, "A4", 1))], perPiece));
    }
  }

  const extras: Array<[string, number | null]> = [
    [
      "Rozszycie oprawy twardej (tylko kanałowa)",
      amountOrNull(resolveOptionalRate("laminowanie-oprawa-twarda-rozszycie", 25)),
    ],
    [
      "Ponowne zszycie oprawy twardej (tylko kanałowa)",
      amountOrNull(resolveOptionalRate("laminowanie-oprawa-twarda-ponowne-zszycie", 25)),
    ],
    ["Nagrywanie płyty", amountOrNull(getCurrentOprawyCdPrice())],
  ];
  for (const [label, amount] of extras) {
    rows.push(
      amount === null
        ? noPriceRow(label)
        : {
            label,
            source: "own",
            recipe: "Kwota za usługę wpisana w cenniku, doliczana jednorazowo do pozycji.",
            cells: [cell("cena", amount)],
          }
    );
  }
  rows.push(
    freeChoiceRow(`Kolor oprawy grzbietowej: ${LAMINOWANIE_OPR_GRZBIET_COLORS.join(", ")}`),
    freeChoiceRow(`Kolor oprawy zaciskowej: ${LAMINOWANIE_OPR_ZACISK_COLORS.join(", ")}`)
  );
  return { title: "Oprawy i usługi do opraw (cena za sztukę)", rows };
}

function introligatorniaGroup(): OverviewGroup {
  const rows: OverviewRow[] = getIntroligatorniaServices().map((s) => {
    const label = fixPolish(s.name);
    if (isIntroServiceUnavailable(s.id)) return noPriceRow(label);
    const amount = safeAmount(
      () => quoteIntroligatornia({ serviceId: s.id, qty: 1, express: false }).totalPrice
    );
    return amount === null
      ? noPriceRow(label)
      : {
          label,
          source: "own",
          recipe: "Cena za jedną operację wpisana w cenniku, razy liczba operacji.",
          cells: [cell("1 operacja", amount)],
        };
  });
  return { title: "Introligatornia (usługi, cena za operację)", rows: mergeRows(rows) };
}

export const laminowanieAdapter: CategoryAdapter = () => {
  const customOprawy = customItemsGroup("Oprawy dodane w Ustawieniach", OPR_CUSTOM_PREFIX);
  const groups: OverviewGroup[] = [
    laminowanieGroup(),
    foliowanieGroup(),
    ...bindowanieGroups(),
    oprawyGroup(),
    ...(customOprawy ? [customOprawy] : []),
    introligatorniaGroup(),
  ];
  const cards = cardsGroup("laminowanie");
  if (cards) groups.push(cards);
  return {
    title: "Introligatornia",
    howItWorks:
      "Wszystko liczy się jako liczba sztuk razy cena za sztukę z cennika. Laminowanie i foliowanie mają ceny za sztukę zależne od przedziału ilości, bindowanie od liczby kartek i sztuk, oprawy od rodzaju i formatu, a usługi introligatorskie to cena za operację.",
    groups,
  };
};
