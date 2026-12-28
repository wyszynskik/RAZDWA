import {
  calculatePlakatyFormat,
  type PlakatyDiscountTier,
  type PlakatyFormatMaterial,
} from "../../categories/plakaty";
import {
  calculateSolwentPlakaty,
  resolveStaticSolwentTiers,
} from "../../categories/solwent-plakaty";
import { getPrice } from "../../services/priceService";
import { getCombinedMaterials } from "../dynamicMaterials";
import { cardsGroup } from "./cards";
import { cell, mergeRows, noPriceRow, pct, safeAmount } from "./common";
import { materialRow, tierCells } from "./materials";
import type { CategoryAdapter, OverviewCell, OverviewGroup, OverviewRow } from "./types";

/** Nazwy formatów z listy „Format” w kalkulatorze Plakatów A3-A0 (widok ma ją tylko w kodzie). */
export const PLAKATY_FORMAT_LABELS: Record<string, string> = {
  "297x420": "A3 (297×420 mm)",
  "420x594": "A2 (420×594 mm)",
  "594x841": "A1 (594×841 mm)",
  "610x841": "A1+ (610×841 mm)",
  "841x1189": "A0 (841×1189 mm)",
  "914x1292": "A0+ (914×1292 mm)",
  rolka1067: "Rolka 1067 mm",
};

interface Formatowe {
  materials: PlakatyFormatMaterial[];
  discounts: Record<string, PlakatyDiscountTier[]>;
}

function formatowe(): Formatowe {
  const data = getPrice("plakaty") as { formatowe?: Formatowe } | undefined;
  return data?.formatowe ?? { materials: [], discounts: {} };
}

// Ta sama reguła co w widoku Plakatów (isNieformatMaterial) i w calculatePlakatyFormat.
const isNieformatowe = (m: PlakatyFormatMaterial): boolean =>
  m.id.toLowerCase().includes("nieformat");

const formatLabel = (key: string): string => PLAKATY_FORMAT_LABELS[key] ?? key;

function formatCells(m: PlakatyFormatMaterial, withMeter: boolean): OverviewCell[] {
  const cells: OverviewCell[] = [];
  for (const key of Object.keys(m.prices)) {
    cells.push(
      cell(
        formatLabel(key),
        safeAmount(
          () =>
            calculatePlakatyFormat({ materialId: m.id, formatKey: key, qty: 1, express: false })
              .totalPrice
        )
      )
    );
  }
  if (withMeter) {
    for (const key of Object.keys(m.prices)) {
      const dims = key.match(/^(\d+)x(\d+)$/);
      if (!dims) continue;
      cells.push(
        cell(
          `${dims[1]} mm × 1 m długości`,
          safeAmount(
            () =>
              calculatePlakatyFormat({
                materialId: m.id,
                formatKey: key,
                qty: 1,
                customLengthMm: 1000,
                express: false,
              }).totalPrice
          )
        )
      );
    }
  }
  return cells;
}

function materialRows(nieformatowe: boolean): OverviewRow[] {
  const rows: OverviewRow[] = [];
  for (const m of formatowe().materials) {
    if (isNieformatowe(m) !== nieformatowe) continue;
    const cells = formatCells(m, nieformatowe);
    if (cells.every((c) => c.amount === null)) {
      rows.push(noPriceRow(m.name, cells));
      continue;
    }
    rows.push({
      label: m.name,
      source: "own",
      recipe: nieformatowe
        ? "Cena rozmiaru wpisana w cenniku. Własna długość: cena rozmiaru podzielona przez jego długość, razy wpisana długość."
        : "Cena za sztukę wpisana w cenniku dla rozmiaru.",
      cells,
    });
  }
  return mergeRows(rows);
}

const rangeText = (t: PlakatyDiscountTier, lastMin: number): string =>
  t.max == null || t.min === lastMin ? `${t.min}+ szt.` : `${t.min}–${t.max} szt.`;

/** Rabaty ilościowe: procent z danych, kwota = cena sztuki wzorcowego rozmiaru z funkcji liczącej. */
function discountRows(): OverviewRow[] {
  const { materials, discounts } = formatowe();
  const rows: OverviewRow[] = [];
  for (const [group, tiers] of Object.entries(discounts)) {
    const members = materials.filter((m) => m.discountGroup === group);
    if (tiers.length === 0 || members.length === 0) continue;
    // Wzorzec: pierwszy materiał grupy i jego pierwszy rozmiar, który ma cenę.
    let ref: { m: PlakatyFormatMaterial; key: string } | null = null;
    for (const m of members) {
      const key = Object.keys(m.prices).find(
        (k) =>
          safeAmount(
            () => calculatePlakatyFormat({ materialId: m.id, formatKey: k, qty: 1 }).totalPrice
          ) !== null
      );
      if (key) {
        ref = { m, key };
        break;
      }
    }
    const sorted = [...tiers].sort((a, b) => a.min - b.min);
    const lastMin = sorted[sorted.length - 1].min;
    const pricePerPiece = (qty: number): number | null =>
      ref
        ? safeAmount(
            () =>
              calculatePlakatyFormat({
                materialId: ref!.m.id,
                formatKey: ref!.key,
                qty,
                express: false,
              }).pricePerPiece
          )
        : null;
    const cells: OverviewCell[] = [cell("1 szt.", pricePerPiece(1))];
    for (const t of sorted) {
      cells.push(
        cell(`${rangeText(t, lastMin)} (−${pct(1 - Number(t.factor))})`, pricePerPiece(t.min))
      );
    }
    const recipe = `Cena sztuki pomniejszona o ${sorted
      .map((t) => `${pct(1 - Number(t.factor))} (${rangeText(t, lastMin)})`)
      .join(", ")}.`;
    rows.push({
      label: `Rabat grupy ${group}: ${members.map((m) => m.name).join(", ")}`,
      source: "percent",
      recipe,
      note: ref
        ? `Kwoty: cena 1 szt. rozmiaru ${formatLabel(ref.key)} (${ref.m.name}) po rabacie.`
        : undefined,
      cells,
    });
  }
  return rows;
}

export const plakatyAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [
    { title: "Formatowe (cena za sztukę)", rows: materialRows(false) },
    { title: "Nieformatowe (cena rozmiaru i za 1 m długości)", rows: materialRows(true) },
    { title: "Rabaty ilościowe", rows: discountRows() },
  ];
  const cards = cardsGroup("plakaty-wf");
  if (cards) groups.push(cards);
  return {
    title: "Plakaty A3-A0",
    howItWorks:
      "Cena to cena sztuki wybranego rozmiaru razy ilość, pomniejszona o rabat za ilość (rabat zależy od grupy papieru). Przy papierach nieformatowych można wpisać własną długość: cena rozmiaru jest przeliczana na długość. Cięcie trymerem (2 cięcia +1 zł, 4 cięcia +2 zł za sztukę) doliczane jest w kalkulatorze. Kwoty za 1 sztukę, bez EXPRESS i dopłat.",
    groups,
  };
};

/** Solwent - Plakaty: osobna zakładka (#/solwent-plakaty) z własnym cennikiem m². */
export const solwentPlakatyAdapter: CategoryAdapter = () => {
  const pool = getCombinedMaterials("solwentPlakaty", undefined, resolveStaticSolwentTiers);
  const rows: OverviewRow[] = pool.map((m) =>
    materialRow(
      "solwentPlakaty",
      m,
      pool,
      tierCells(m.tiers, "m²", (t) => {
        const area = Math.max(t.min, 1);
        const total = safeAmount(
          () => calculateSolwentPlakaty({ material: m.id, areaM2: area, express: false }).totalPrice
        );
        return total === null ? null : Math.round((total / area) * 100) / 100;
      }),
      "Cena za m² wpisana w cenniku."
    )
  );
  const groups: OverviewGroup[] = [{ title: "Solwent, materiały (cena za m²)", rows }];
  const cards = cardsGroup("solwent", "Osobne karty pod formularzem Solwentu");
  if (cards) groups.push(cards);
  return {
    title: "Solwent - Plakaty",
    howItWorks:
      "Cena to powierzchnia w m² (najmniej 1 m²) razy cena za m² z zakresu, w którym mieści się powierzchnia.",
    groups,
  };
};
