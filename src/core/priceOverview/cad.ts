import {
  calculateCad,
  calculateCadFold,
  calculateWfScan,
  isCadFoldUnavailable,
} from "../compat-logic";
import { getFormatToleranceMm, resolveOptionalRate, resolveZadruk25Rate } from "../compat";
import { getCombinedCadBase } from "../dynamicCadFormats";
import { calculateCadUpload } from "../../categories/cad-upload";
import { cardsGroup } from "./cards";
import { amountOrNull, cell, noPriceRow, pct, safeAmount } from "./common";
import type { CategoryAdapter, OverviewCell, OverviewGroup, OverviewRow } from "./types";

/** Formaty fabryczne z #cad-format w docs/categories/druk-cad.html (test porównuje z plikiem). */
export const DRUK_CAD_STATIC_FORMATS = ["A0p", "A0", "A1p", "A1", "A2", "A3", "R1067"];
/** Wartości #cad-mode z docs/categories/druk-cad.html. */
export const DRUK_CAD_MODES = ["bw", "color"] as const;
/** Wartości #cad-fold-format z docs/categories/druk-cad.html. */
export const DRUK_CAD_FOLD_FORMATS = ["A0+", "A0", "A1+", "A1", "A2", "A3", "A3-poprzeczne"];

type Mode = (typeof DRUK_CAD_MODES)[number];

const MODE_TITLE: Record<Mode, string> = { bw: "Czarno-biały", color: "Kolorowy" };

/** Jak w widoku Druku CAD (normalizeFoldFormat): wartość z listy składania → format z cennika. */
function foldFormatKey(value: string): string {
  if (value === "A0+") return "A0p";
  if (value === "A1+") return "A1p";
  if (value === "A3-poprzeczne") return "A3L";
  return value;
}

/** Nazwa formatu jak na liście formularza Druku CAD; własne formaty mają nazwę z cennika. */
function formatLabel(id: string, label: string): string {
  if (id === "A0p") return "A0+";
  if (id === "A1p") return "A1+";
  if (id === "R1067") return "Rolka 1067";
  if (DRUK_CAD_STATIC_FORMATS.includes(id)) return id;
  return label || id;
}

function formatsOf(): Array<{ id: string; label: string; w?: number; l: number }> {
  return Object.entries(getCombinedCadBase()).map(([id, b]) => ({
    id,
    label: formatLabel(id, b.label),
    w: b.w,
    l: b.l,
  }));
}

function formatRow(mode: Mode, f: { id: string; label: string; l: number }): OverviewRow {
  const sheet = (() => {
    try {
      return calculateCad({ mode, format: f.id, lengthMm: f.l, qty: 1 });
    } catch {
      return null;
    }
  })();
  const sheetAmount = amountOrNull(sheet?.total);
  // Długość daleko od formatowej: wtedy kalkulator liczy metry × cena za mb.
  const meter = (() => {
    try {
      const res = calculateCad({
        mode,
        format: f.id,
        lengthMm: f.l + 1000 + getFormatToleranceMm(),
        qty: 1,
      });
      return res.detectedType === "mb" ? amountOrNull(res.rate) : null;
    } catch {
      return null;
    }
  })();
  const cells: OverviewCell[] = [cell("cały arkusz", sheetAmount), cell("1 mb", meter)];
  if (sheetAmount === null && meter === null) return noPriceRow(f.label, cells);
  if (sheet && sheet.detectedType === "mb") {
    return {
      label: f.label,
      source: "computed",
      recipe: `Brak stałej ceny za cały arkusz: liczone jako metry (długość ${f.l} mm) × cena za mb.`,
      cells,
    };
  }
  return {
    label: f.label,
    source: "own",
    recipe:
      "Cały arkusz = stała cena za format; inna długość = metry × cena za mb. Obie ceny wpisane w cenniku.",
    cells,
  };
}

function modeGroup(mode: Mode): OverviewGroup {
  return {
    title: `Druk CAD ${MODE_TITLE[mode].toLowerCase()}`,
    rows: formatsOf().map((f) => formatRow(mode, f)),
  };
}

function surchargesGroup(): OverviewGroup {
  const rows: OverviewRow[] = [];

  const zadruk = resolveZadruk25Rate();
  rows.push(
    zadruk > 0
      ? {
          label: "Zadruk powyżej 25%",
          source: "percent",
          recipe: `+${pct(zadruk)} ceny wydruku.`,
          cells: [],
        }
      : noPriceRow("Zadruk powyżej 25%")
  );
  rows.push({
    label: "Skalowanie",
    source: "percent",
    recipe: "+50% ceny wydruku.",
    cells: [],
  });

  const flat = (label: string, key: string, def: number, unit: string, recipe: string): void => {
    const amount = amountOrNull(resolveOptionalRate(key, def));
    rows.push(
      amount === null
        ? noPriceRow(label)
        : { label, source: "own", recipe, cells: [cell(unit, amount)] }
    );
  };
  flat("Wysyłka e-mail", "druk-email", 1, "cena", "Stała kwota za zamówienie.");

  for (const value of DRUK_CAD_FOLD_FORMATS) {
    const key = foldFormatKey(value);
    const label = `Składanie ${value}`;
    const amount = isCadFoldUnavailable(key)
      ? null
      : safeAmount(() => calculateCadFold({ format: key, qty: 1 }).total);
    rows.push(
      amount === null
        ? noPriceRow(label)
        : {
            label,
            source: "own",
            recipe: "Cena za sztukę wpisana w cenniku, razy liczba złożonych arkuszy.",
            cells: [cell("1 szt.", amount)],
          }
    );
  }

  const scan1 = safeAmount(() => calculateWfScan({ lengthMm: 10, qty: 1 }).total);
  const scan100 = safeAmount(() => calculateWfScan({ lengthMm: 1000, qty: 1 }).total);
  rows.push(
    scan1 === null
      ? noPriceRow("Skanowanie wielkoformatowe")
      : {
          label: "Skanowanie wielkoformatowe",
          source: "own",
          recipe: "Cena za centymetr długości wpisana w cenniku, razy długość w cm i liczba sztuk.",
          cells: [cell("1 cm", scan1), cell("100 cm", scan100)],
        }
  );

  flat(
    "Składanie od klienta",
    "cad-klient-skladanie",
    4,
    "1 szt.",
    "Cena za sztukę wpisana w cenniku."
  );
  flat(
    "Składanie nieformatowych",
    "cad-nieformatowe-skladanie",
    2.5,
    "1 m²",
    "Cena za m² wpisana w cenniku."
  );
  flat(
    "Doklejanie pasków wzmacniających",
    "cad-paski-wzmacniajace",
    0.8,
    "1 szt.",
    "Cena za sztukę wpisana w cenniku."
  );
  return { title: "Dopłaty i usługi dodatkowe", rows };
}

export const drukCadAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [modeGroup("bw"), modeGroup("color"), surchargesGroup()];
  const cards = cardsGroup("druk-cad");
  if (cards) groups.push(cards);
  return {
    title: "Druk CAD",
    howItWorks:
      "Plik w formacie z cennika (cały arkusz) kosztuje stałą cenę za ten format; plik o innej długości liczy się jako metry razy cena za metr bieżący. Czarno-biały i kolor mają osobne ceny. Opcje dodatkowe doliczają procent do ceny wydruku albo stałą kwotę.",
    groups,
  };
};

function uploadRow(
  mode: Mode,
  f: { id: string; label: string; w?: number; l: number }
): OverviewRow {
  if (f.w == null) {
    return {
      ...noPriceRow(f.label),
      note: "Format bez szerokości: CAD Upload go nie rozpoznaje.",
    };
  }
  const result = (() => {
    try {
      return calculateCadUpload({ wMm: f.w as number, hMm: f.l, mode, qty: 1 });
    } catch {
      return null;
    }
  })();
  const amount = amountOrNull(result?.totalPrice);
  if (amount === null) return noPriceRow(f.label, [cell("cały arkusz", null)]);
  // Ta sama kwota co w Druku CAD = „tyle samo”; różnica (inne rozpoznanie wymiarów) jest pokazana uczciwie.
  const drukCad = safeAmount(
    () => calculateCad({ mode, format: f.id, lengthMm: f.l, qty: 1 }).total
  );
  if (drukCad !== amount) {
    return {
      label: f.label,
      source: "computed",
      recipe:
        "Format rozpoznany z wymiarów pliku i policzony jako metry × cena za mb; wychodzi inaczej niż w Druku CAD.",
      cells: [cell("cały arkusz", amount)],
    };
  }
  return {
    label: f.label,
    source: "same",
    recipe: `Tyle samo co w Druku CAD (${MODE_TITLE[mode].toLowerCase()}, ${f.label}, cały arkusz).`,
    cells: [cell("cały arkusz", amount)],
  };
}

export const cadUploadAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = DRUK_CAD_MODES.map((mode) => ({
    title: `Format rozpoznany z pliku, ${MODE_TITLE[mode].toLowerCase()}`,
    rows: formatsOf().map((f) => uploadRow(mode, f)),
  }));
  const cards = cardsGroup("cad-upload");
  if (cards) groups.push(cards);
  return {
    title: "CAD Upload",
    howItWorks:
      "CAD Upload nie ma własnych cen: format rozpoznany z wymiarów pliku liczy się dokładnie tak samo jak w Druku CAD (cały arkusz = stała cena za format, inna długość = metry razy cena za mb). Składanie, skanowanie i opcje dodatkowe mają te same stawki co w Druku CAD.",
    groups,
  };
};
