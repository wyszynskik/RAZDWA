/**
 * Wklejanie dwóch kolumn (ilość, cena) z arkusza. Nie zgaduje: linia, której nie
 * da się podzielić na dwie kolumny, wraca w całości w polu ilości z `unreadable`.
 */
export const MAX_TABLE_ROWS = 100;

export interface TableRowInput {
  qty: string;
  price: string;
  /** Linia wklejona, której nie dało się podzielić na ilość i cenę. */
  unreadable?: boolean;
}

export interface PasteResult {
  rows: TableRowInput[];
  headerSkipped: boolean;
  /** Liczba linii pominiętych przez limit wierszy. */
  overLimit: number;
}

/** Czy tekst wygląda na tabelę (a nie na pojedynczą wartość do zwykłego wklejenia). */
export function looksLikeTable(text: string): boolean {
  return /[\t\n\r]/.test(text.trim());
}

export function parsePastedTable(text: string, freeRows: number = MAX_TABLE_ROWS): PasteResult {
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((line) => {
      const cells = line.split("\t").map((c) => c.trim());
      while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
      return cells;
    })
    .filter((cells) => cells.length > 0);
  const headerSkipped = lines.length > 0 && !lines[0].some((cell) => /\d/.test(cell));
  if (headerSkipped) lines.shift();
  const limit = Math.max(0, freeRows);
  const rows = lines
    .slice(0, limit)
    .map((cells) =>
      cells.length === 2
        ? { qty: cells[0], price: cells[1] }
        : { qty: cells.join(" ").trim(), price: "", unreadable: true }
    );
  return { rows, headerSkipped, overLimit: Math.max(0, lines.length - limit) };
}
