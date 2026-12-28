import {
  calculateWlepki,
  calculateWlepkiSzt,
  getWlepkiM2Groups,
  getWlepkiSztTables,
  resolveWlepkiGroupTiers,
  resolveWlepkiSztTiers,
} from "../../categories/wlepki-naklejki";
import { getPrice } from "../../services/priceService";
import { resolveOptionalRate } from "../compat";
import { formatPLN } from "../money";
import { cardsGroup } from "./cards";
import { cell, noPriceRow, pct, safeAmount } from "./common";
import { materialRow, tierCells } from "./materials";
import type { CategoryAdapter, OverviewCell, OverviewGroup, OverviewRow } from "./types";

/** Opcje formularza z docs/categories/wlepki-naklejki.html (test porównuje z plikiem). */
export const WLEPKI_MODIFIER_VALUES = ["mocny_klej", "arkusze", "pojedyncze"];
/** Wykończenie papieru (.wlepki-piece-paper): ta sama cena, wybór tylko opisuje zamówienie. */
export const WLEPKI_PAPER_FINISH_VALUES = ["mat", "blysk"];
/** Rodzaj folii (.wlepki-piece-foil i .wlepki-area-foil). */
export const WLEPKI_FOIL_VALUES = ["biala", "transparentna"];
/** Połysk folii (.wlepki-area-foil-finish). */
export const WLEPKI_FOIL_FINISH_VALUES = ["mat", "blysk"];

const FINISH_NAMES: Record<string, string> = {
  mat: "mat",
  blysk: "błysk",
  biala: "biała",
  transparentna: "transparentna",
};
const names = (values: string[]): string => values.map((v) => FINISH_NAMES[v] ?? v).join(" i ");

interface ModifierDef {
  id: string;
  name?: string;
  type?: string;
  value: number;
}

function modifierDefs(): ModifierDef[] {
  const data = getPrice("wlepkiNaklejki") as { modifiers?: ModifierDef[] } | undefined;
  return data?.modifiers ?? [];
}

const modKey = (id: string): string => `wlepki-modifier-${id.replace(/_/g, "-")}`;

/** Dopłata za 1 m² (pierwsza grupa z ceną): różnica dwóch wywołań tej samej funkcji liczącej. */
function surchargeFor(groupId: string, modifierId: string): number | null {
  return safeAmount(() => {
    const base = calculateWlepki({ groupId, area: 1, modifiers: [], express: false }).totalPrice;
    const withMod = calculateWlepki({
      groupId,
      area: 1,
      modifiers: [modifierId],
      express: false,
    }).totalPrice;
    return base === null || withMod === null ? null : withMod - base;
  });
}

function m2Rows(): OverviewRow[] {
  const pool = getWlepkiM2Groups();
  return pool.map((g) => {
    const tiers = resolveWlepkiGroupTiers(g);
    const cells = tierCells(tiers, "m²", (t) => {
      const area = Math.max(t.min, 1);
      const total = safeAmount(
        () =>
          calculateWlepki({ groupId: g.id, area, modifiers: [], express: false }).totalPrice as
            | number
            | null
      );
      return total === null ? null : Math.round((total / area) * 100) / 100;
    });
    return materialRow(
      "wlepkiM2",
      { ...g, tiers },
      pool,
      cells,
      "Cena za m² wpisana w cenniku; najmniej 1 m²."
    );
  });
}

function surchargeForAny(modifierId: string): number | null {
  for (const g of getWlepkiM2Groups()) {
    const v = surchargeFor(g.id, modifierId);
    if (v !== null) return v;
  }
  return null;
}

function optionRows(): OverviewRow[] {
  const mods = modifierDefs();
  const rows: OverviewRow[] = [];
  for (const id of WLEPKI_MODIFIER_VALUES) {
    const def = mods.find((m) => m.id === id);
    const label = def?.name ?? id;
    if (!def) {
      rows.push(noPriceRow(label));
      continue;
    }
    const key = modKey(id);
    const rate = resolveOptionalRate(key, def.value);
    const amount = surchargeForAny(id);
    if (amount === null || rate <= 0) {
      rows.push(noPriceRow(label));
    } else if (def.type === "percent") {
      rows.push({
        label,
        source: "percent",
        recipe: `Cena za m² +${pct(rate)}.`,
        cells: [cell("za 1 m² (pierwsza grupa z ceną)", amount)],
      });
    } else {
      rows.push({
        label,
        source: "own",
        recipe: `Kwota ${formatPLN(rate)} za m² wpisana w cenniku.`,
        cells: [cell("za m²", amount)],
      });
    }
  }
  return rows;
}

function sztRows(): OverviewRow[] {
  const data = getPrice("wlepkiNaklejki") as { pieceTables?: Array<{ id: string }> } | undefined;
  const staticIds = new Set((data?.pieceTables ?? []).map((t) => t.id));
  const pool = getWlepkiSztTables();
  return pool.map((table) => {
    const tiers = resolveWlepkiSztTiers(table);
    const cells: OverviewCell[] = tiers
      .slice()
      .sort((a, b) => a.qty - b.qty)
      .map((t) =>
        cell(
          t.qty,
          safeAmount(
            () => calculateWlepkiSzt({ tableId: table.id, qty: t.qty, express: false }).totalPrice
          )
        )
      );
    const row = materialRow(
      "wlepkiSzt",
      { ...table, tiers: tiers.map((t) => ({ min: t.qty, max: t.qty, price: t.price })) },
      pool,
      cells,
      staticIds.has(table.id)
        ? "Cena za cały komplet wpisana w cenniku dla progu; między progami liczy się następny próg."
        : "Cena za cały komplet wpisana w cenniku; między wpisanymi ilościami cena jest wyliczana proporcjonalnie."
    );
    let note: string | undefined;
    if (table.id === "papier-sra3") {
      note = `Papier ${names(WLEPKI_PAPER_FINISH_VALUES)}: ta sama cena.`;
    } else if (table.id.includes("folia")) {
      note = `Folia ${names(WLEPKI_FOIL_VALUES)}: ta sama cena.`;
    }
    return note ? { ...row, note } : row;
  });
}

export const wlepkiAdapter: CategoryAdapter = () => {
  const m2 = m2Rows();
  const groups: OverviewGroup[] = [
    { title: "Wlepki i naklejki (cena za m²)", rows: m2 },
    { title: "Opcje dodatkowe (tryb m²)", rows: optionRows() },
    { title: "Naklejki na arkusze (cena za komplet)", rows: sztRows() },
  ];
  const cards = cardsGroup("wlepki");
  if (cards) groups.push(cards);
  return {
    title: "Wlepki i naklejki",
    howItWorks: `W trybie m² cena to powierzchnia (najmniej 1 m²) razy cena za m² z zakresu, w którym mieści się powierzchnia; dopłaty za opcje (mocny klej, cięcie) dochodzą do ceny. W trybie na arkusze płaci się za wpisaną ilość sztuk: w tabelach fabrycznych ilość pomiędzy wpisanymi zaokrąglamy w górę do następnej wpisanej, powyżej ostatniej cena rośnie proporcjonalnie, a w tabelach dodanych w Ustawieniach cena między wpisanymi ilościami jest wyliczana proporcjonalnie. Kwoty za 1 komplet, bez EXPRESS i dopłat.`,
    groups,
  };
};
