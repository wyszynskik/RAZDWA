import {
  calculateCanvas,
  formatCanvasSizeLabel,
  getCanvasFormatOptions,
  getCanvasMaterials,
  isCanvasCustomSizeAvailable,
  isCanvasSizeTombstoned,
  type CanvasFormatModeId,
} from "../../categories/canvas";
import { getPrice } from "../../services/priceService";
import { formatPLN } from "../money";
import { resolveStoredPriceOrNull } from "../compat";
import { cardsGroup } from "./cards";
import { cell, noPriceRow, safeAmount } from "./common";
import { materialRow } from "./materials";
import type { CategoryAdapter, OverviewGroup, OverviewRow } from "./types";

/** Wartości #cv-mode z docs/categories/canvas.html (test porównuje z plikiem). */
export const CANVAS_MODE_VALUES = ["framed", "unframed"];

const MODE_TITLES: Record<CanvasFormatModeId, string> = {
  framed: "Płótno z oprawą",
  unframed: "Płótno bez oprawy",
};

interface Mode {
  id: string;
  pricePerM2?: number;
  formats?: Array<{ id: string; label?: string; customSize?: boolean; customQuote?: boolean }>;
}

function modeOf(id: string): Mode | undefined {
  const data = getPrice("canvas") as { modes?: Mode[] } | undefined;
  return data?.modes?.find((m) => m.id === id);
}

function sizeRows(modeId: CanvasFormatModeId): OverviewRow[] {
  const data = getPrice("canvas");
  const mode = modeOf(modeId);
  if (!mode) return [];
  const categoryId = modeId === "framed" ? "canvasFramed" : "canvasUnframed";
  const pool = getCanvasMaterials(modeId, mode);
  const rows: OverviewRow[] = [];
  for (const opt of getCanvasFormatOptions(modeId, data)) {
    const label = `${formatCanvasSizeLabel(opt.name)} cm`;
    if (!opt.available) {
      rows.push({
        ...noPriceRow(label),
        note: "Rozmiar jest tylko w drugim trybie; klient go tu nie wybierze.",
      });
      continue;
    }
    const material = pool.find((m) => m.id === opt.id);
    const amount = safeAmount(
      () => calculateCanvas({ modeId, formatId: opt.id, quantity: 1, express: false }).totalPrice
    );
    rows.push(
      material
        ? materialRow(
            categoryId,
            material,
            pool,
            [cell(1, amount)],
            "Cena za sztukę wpisana w cenniku."
          )
        : noPriceRow(label, [cell(1, amount)])
    );
    rows[rows.length - 1].label = label;
  }
  // Rozmiar fabryczny usunięty (✕) znika z formularza: pokazujemy go jako brak ceny.
  for (const f of mode.formats ?? []) {
    if (f.customSize || f.customQuote) continue;
    if (!isCanvasSizeTombstoned(modeId, f.id)) continue;
    if (rows.some((r) => r.label === `${formatCanvasSizeLabel(String(f.label ?? f.id))} cm`))
      continue;
    rows.push({
      ...noPriceRow(`${formatCanvasSizeLabel(String(f.label ?? f.id))} cm`),
      note: "Usunięty w Ustawieniach.",
    });
  }
  return rows;
}

function customRow(modeId: CanvasFormatModeId): OverviewRow {
  const mode = modeOf(modeId);
  const entry = mode?.formats?.find((f) => f.customSize || f.customQuote);
  const label = "Własny rozmiar";
  if (!mode || !entry || !isCanvasCustomSizeAvailable(modeId, mode)) return noPriceRow(label);
  const calc = (w: number, h: number) =>
    calculateCanvas({
      modeId,
      formatId: entry.id,
      quantity: 1,
      widthMm: w,
      heightMm: h,
      express: false,
    });
  const print = safeAmount(() => calc(1000, 1000).printCost);
  if (print === null) return noPriceRow(label);
  const cells = [cell("1 m² wydruku", print)];
  const frameFor = safeAmount(() => calc(1000, 1000).frameCost);
  // Obwód 1000×1000 mm = 400 cm: stawka za 1 cm obwodu to koszt oprawy / 400.
  const perCm = frameFor === null ? null : Math.round((frameFor / 400) * 100) / 100;
  if (perCm !== null) cells.push(cell("oprawa: 1 cm obwodu", perCm));
  cells.push(
    cell(
      "przykład 100×70 cm",
      safeAmount(() => calc(1000, 700).totalPrice)
    )
  );
  return {
    label,
    source: "own",
    recipe:
      perCm !== null
        ? "Powierzchnia w m² razy stawka za m², plus obwód w cm razy stawka za cm oprawy."
        : "Powierzchnia w m² razy stawka za m².",
    cells,
  };
}

export const canvasAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [];
  for (const modeId of ["framed", "unframed"] as CanvasFormatModeId[]) {
    groups.push({
      title: `${MODE_TITLES[modeId]} (cena za sztukę)`,
      rows: [...sizeRows(modeId), customRow(modeId)],
    });
  }
  const m2 = modeOf("m2-unframed");
  const rate = safeAmount(
    () =>
      calculateCanvas({
        modeId: "m2-unframed",
        quantity: 1,
        widthMm: 1000,
        heightMm: 1000,
        express: false,
      }).totalPrice
  );
  groups.push({
    title: "Sam wydruk (cena za m²)",
    rows: [
      m2 && rate !== null
        ? {
            label: "Sam wydruk",
            source: "own",
            recipe: `Powierzchnia w m² razy stawka ${formatPLN(resolveStoredPriceOrNull("canvas-m2-unframed", m2.pricePerM2 ?? 180) ?? rate)} za m².`,
            cells: [cell("1 m²", rate)],
            note: "Formularz nie ma tego trybu; cena jest tylko w cenniku pod formularzem.",
          }
        : noPriceRow("Sam wydruk"),
    ],
  });
  const cards = cardsGroup("canvas");
  if (cards) groups.push(cards);
  return {
    title: "Canvas / Płótno",
    howItWorks:
      "Gotowe rozmiary mają cenę za sztukę (razy ilość). Własny rozmiar to powierzchnia w m² razy stawka, a przy płótnie z oprawą jeszcze obwód w cm razy stawka za cm. Rozmiar usunięty w Ustawieniach nie ma ceny. Kwoty za 1 sztukę, bez EXPRESS i dopłat.",
    groups,
  };
};
