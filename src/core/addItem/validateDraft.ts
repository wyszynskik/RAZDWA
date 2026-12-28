/** Sprawdzenie tego, co wpisano w oknie „Dodaj nową rzecz” (D-248). Czyste, bez DOM. */
import { usesNamedItems, usesQuantityTable, type AddItemScheme } from "./description";
import { slugifyKeySegment } from "../variantKeys";
import { describeNeighbourWarning, type PriceTier } from "./neighbourWarning";
import type { TableRowInput } from "./pasteTable";
import { parsePriceText } from "./priceText";
import { parseQuantityInput } from "./quantity";

export interface AddItemDraft {
  scheme: AddItemScheme;
  /** Prefiks istniejącego produktu, do którego dopisujemy; null = nowy produkt. */
  existingPrefix: string | null;
  name: string;
  material: string;
  size: string;
  rows: TableRowInput[];
  /** Cena dla sposobów bez tabeli nakładów. */
  price: string;
  /** Opis pod nazwą: wpisany obowiązuje cały produkt, pusty = bez zmian (D-252). */
  legend?: string;
}

export interface DraftError {
  /** „name”, „price”, „qty-0”, „price-0”… (indeks wiersza tabeli). */
  field: string;
  message: string;
}

export interface DraftValues {
  tiers: PriceTier[];
  /** Cena bez nakładu (za sztukę, stała kwota). */
  price: number | null;
  /** Pozycje „nazwa + cena” (named-items); nazwa jest w polu ilości wiersza. */
  items: { name: string; price: number }[];
}

export type DraftValidation =
  | { ok: true; values: DraftValues }
  | { ok: false; errors: DraftError[]; values: DraftValues };

export function isBlankRow(row: TableRowInput): boolean {
  return row.qty.trim() === "" && row.price.trim() === "";
}

function stripUnit(raw: string, unit: string): string {
  const text = raw.trim();
  const bare = unit.replace(/\.$/, "").toLowerCase();
  const lower = text.toLowerCase().replace(/\.$/, "");
  return bare && lower.endsWith(bare) ? text.slice(0, lower.length - bare.length).trim() : text;
}

export function validateDraft(
  draft: AddItemDraft,
  options: {
    unit: string;
    nameProblem: (name: string) => string | null;
    /** Reguły kategorii dla całego produktu, np. papier spoza formularza (D-253). */
    draftProblem?: (draft: AddItemDraft) => DraftError | null;
  }
): DraftValidation {
  const errors: DraftError[] = [];
  const values: DraftValues = { tiers: [], price: null, items: [] };

  if (draft.existingPrefix === null) {
    if (!draft.name.trim()) errors.push({ field: "name", message: "Wpisz nazwę produktu." });
    else {
      const problem = options.nameProblem(draft.name);
      if (problem) errors.push({ field: "name", message: problem });
    }
    const problem = options.draftProblem?.(draft);
    if (problem && !errors.some((e) => e.field === problem.field)) errors.push(problem);
  }

  if (usesNamedItems(draft.scheme)) {
    const seen = new Map<string, number>();
    draft.rows.forEach((row, index) => {
      if (isBlankRow(row)) return;
      if (row.unreadable) {
        errors.push({
          field: `qty-${index}`,
          message: "Nie udało się odczytać tej linii. Wpisz osobno nazwę i cenę.",
        });
        return;
      }
      const name = row.qty.trim();
      const slug = slugifyKeySegment(name);
      const price = parsePriceText(row.price);
      if (!name) errors.push({ field: `qty-${index}`, message: "Wpisz nazwę pozycji." });
      else if (!slug) {
        errors.push({
          field: `qty-${index}`,
          message: "Nazwa musi zawierać przynajmniej jedną literę lub cyfrę.",
        });
      } else if (seen.has(slug)) {
        errors.push({
          field: `qty-${index}`,
          message: `Taka nazwa jest już w wierszu ${seen.get(slug)! + 1}.`,
        });
      } else {
        seen.set(slug, index);
        if (price.ok) values.items.push({ name, price: price.price });
      }
      if (!price.ok) errors.push({ field: `price-${index}`, message: price.message });
    });
    if (draft.rows.every(isBlankRow)) {
      errors.push({ field: "qty-0", message: "Wpisz przynajmniej jedną nazwę i jej cenę." });
    }
  } else if (!usesQuantityTable(draft.scheme)) {
    const parsed = parsePriceText(draft.price);
    if (parsed.ok) values.price = parsed.price;
    else errors.push({ field: "price", message: parsed.message });
  } else {
    const seen = new Map<number, number>();
    draft.rows.forEach((row, index) => {
      if (isBlankRow(row)) return;
      if (row.unreadable) {
        errors.push({
          field: `qty-${index}`,
          message: "Nie udało się odczytać tej linii. Wpisz osobno ilość i cenę.",
        });
        return;
      }
      const qty = parseQuantityInput(stripUnit(row.qty, options.unit));
      const price = parsePriceText(row.price);
      if (!qty.ok) errors.push({ field: `qty-${index}`, message: qty.message });
      else if (seen.has(qty.qty)) {
        errors.push({
          field: `qty-${index}`,
          message: `Ilość ${qty.qty} jest już w wierszu ${seen.get(qty.qty)! + 1}.`,
        });
      } else seen.set(qty.qty, index);
      if (!price.ok) errors.push({ field: `price-${index}`, message: price.message });
      if (qty.ok && price.ok && seen.get(qty.qty) === index) {
        values.tiers.push({ qty: qty.qty, price: price.price });
      }
    });
    if (draft.rows.every(isBlankRow)) {
      errors.push({ field: "qty-0", message: "Wpisz przynajmniej jedną ilość i jej cenę." });
    }
  }
  return errors.length > 0 ? { ok: false, errors, values } : { ok: true, values };
}

/** Ostrzeżenia bez blokady: większa ilość tańsza od mniejszej, tylko jeden nakład. */
export function describeTierWarnings(
  existing: readonly PriceTier[],
  typed: readonly PriceTier[],
  unit: string
): string[] {
  const typedQtys = new Set(typed.map((t) => t.qty));
  const all = [...existing.filter((t) => !typedQtys.has(t.qty)), ...typed].sort(
    (a, b) => a.qty - b.qty
  );
  const out: string[] = [];
  for (let i = 1; i < all.length; i += 1) {
    const pair = [all[i - 1], all[i]];
    const about = typedQtys.has(pair[1].qty)
      ? pair[1].qty
      : typedQtys.has(pair[0].qty)
        ? pair[0].qty
        : null;
    const warning = about === null ? null : describeNeighbourWarning(pair, about, unit);
    if (warning) out.push(warning);
  }
  if (all.length === 1 && typed.length === 1) {
    out.push(
      `Cena zadziała tylko dla ${all[0].qty} ${unit}${unit.endsWith(".") ? "" : "."} Dodaj drugi nakład, żeby liczyć ilości pomiędzy.`
    );
  }
  return out;
}
