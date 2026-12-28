import { formatPLN } from "../money";
import { isExpressAvailable, resolveExpressRate } from "../modifiers";
import { formatRatePercent } from "../rateLabels";
import { getSurchargesForCategory } from "../dynamicSurcharges";
import { getPriceMinimumRule } from "../priceMinimum";
import { resolveStoredPrice } from "../compat";
import { surchargeCategoryIdFor } from "../surchargeCategories";
import type { OverviewCell, OverviewGroup, OverviewRow } from "./types";

/** Procent po polsku z ułamka: 0.12 → „12%”. */
export function pct(rate: number): string {
  return `${formatRatePercent(rate)}%`;
}

/** Wynik funkcji liczącej → kwota albo null („—”): nigdy 0,00 zł (D-102). */
export function amountOrNull(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

/** Wywołanie funkcji liczącej, które nie psuje wiersza: wyjątek = brak ceny. */
export function safeAmount(fn: () => unknown): number | null {
  try {
    return amountOrNull(fn());
  } catch {
    return null;
  }
}

export function cell(qty: number | string, amount: number | null): OverviewCell {
  return { qty: typeof qty === "number" ? `${qty} szt.` : qty, amount };
}

/** Wiersz bez ceny: „—” i „Klient nie doda do koszyka.”. */
export function noPriceRow(label: string, cells: OverviewCell[] = []): OverviewRow {
  return { label, source: "none", recipe: "Klient nie doda do koszyka.", cells };
}

/** Rodzaje kopert z #v-envelope-type (Vouchery) i #zapEnvelopeType (Zaproszenia). */
export const ENVELOPE_TYPES = ["a", "b", "c", "d", "e", "f", "g"];

/** Koperty: jeden cennik dla Voucherów i Zaproszeń. */
export function envelopesGroup(): OverviewGroup {
  return {
    title: "Koperty (cena za sztukę)",
    rows: mergeRows(
      ENVELOPE_TYPES.map((type): OverviewRow => {
        const label = `Koperta ${type.toUpperCase()}`;
        const cells = [cell(1, amountOrNull(resolveStoredPrice(`koperty-${type}`, 0)))];
        return cells[0].amount === null
          ? noPriceRow(label, cells)
          : { label, source: "own", recipe: "Cena za sztukę wpisana w cenniku.", cells };
      })
    ),
  };
}

/** Wybór w formularzu, który tylko opisuje zamówienie: każda możliwość kosztuje tyle samo. */
export function freeChoiceRow(label: string, note?: string): OverviewRow {
  return {
    label,
    source: "free",
    recipe: "Każdy wybór kosztuje tyle samo.",
    cells: [],
    ...(note ? { note } : {}),
  };
}

/**
 * Łączy wiersze o tym samym źródle, przepisie i tych samych kwotach w jeden
 * („Kreda 130g, 170g, 200g”). Powtórzone pierwsze słowo jest podane raz.
 */
export function mergeRows(rows: OverviewRow[]): OverviewRow[] {
  const sigOf = (r: OverviewRow): string =>
    JSON.stringify([r.source, r.mergedRecipe ?? r.recipe, r.cells, r.note ?? ""]);
  const out: Array<{ row: OverviewRow; labels: string[] }> = [];
  for (const row of rows) {
    const hit = out.find((o) => sigOf(o.row) === sigOf(row));
    if (hit) hit.labels.push(row.label);
    else out.push({ row: { ...row }, labels: [row.label] });
  }
  return out.map(({ row, labels }) => ({
    ...row,
    label: joinLabels(labels),
    recipe: labels.length > 1 ? (row.mergedRecipe ?? row.recipe) : row.recipe,
  }));
}

function joinLabels(labels: string[]): string {
  if (labels.length === 1) return labels[0];
  // Sąsiednie nazwy o tym samym pierwszym słowie dostają je raz; różne grupy dzieli średnik
  // („Kreda 300g, 350g; Satyna 300g, 350g”).
  const runs: Array<{ first: string; rest: string[] }> = [];
  for (const label of labels) {
    const [first, ...words] = label.split(" ");
    const last = runs[runs.length - 1];
    if (last && words.length && last.first === first) last.rest.push(words.join(" "));
    else runs.push({ first, rest: words.length ? [words.join(" ")] : [] });
  }
  const shortened = runs.some((r) => r.rest.length > 1);
  return runs
    .map((r) => (r.rest.length ? `${r.first} ${r.rest.join(", ")}` : r.first))
    .join(shortened ? "; " : ", ");
}

/** Etykiety dopłat kategorii: EXPRESS z aktualną stawką, dopłaty z Ustawień, minimum. */
export function buildSurchargeNotes(categoryId: string): string[] {
  const notes: string[] = [];
  if (isExpressAvailable()) {
    notes.push(`EXPRESS: +${pct(resolveExpressRate(0.2))} do ceny`);
  } else {
    notes.push("EXPRESS: wyłączony");
  }
  const surchargeCat = surchargeCategoryIdFor(categoryId);
  for (const s of getSurchargesForCategory(surchargeCat)) {
    if (s.kind === "percent") notes.push(`${s.label}: +${pct(s.percent)}`);
    else if (s.kind === "perQty") notes.push(`${s.label}: +${formatPLN(s.amount)} za sztukę`);
    else notes.push(`${s.label}: kwota wpisywana przy zamówieniu`);
  }
  const min = getPriceMinimumRule(categoryId);
  if (min) notes.push(`Minimalna cena: ${formatPLN(min.amount)}`);
  return notes;
}

/** Opcja papieru z formularza: wartość z <select>, nazwa na ekranie, rodzaj i gramatura. */
export interface PaperOption {
  value: string;
  kind: "kreda" | "satyna" | "modigliani";
  gramatura?: number;
}

export function paperName(p: PaperOption): string {
  if (p.kind === "modigliani") return "Modigliani";
  const kind = p.kind === "kreda" ? "Kreda" : "Satyna";
  return `${kind} ${p.gramatura}g`;
}

/** „kreda_130” → opcja. Lista wartości jest w adapterze, bo istnieje tylko w pliku HTML formularza. */
export function paper(value: string): PaperOption {
  if (value === "modigliani") return { value, kind: "modigliani" };
  const [kind, g] = value.split("_");
  return { value, kind: kind as "kreda" | "satyna", gramatura: Number(g) };
}
