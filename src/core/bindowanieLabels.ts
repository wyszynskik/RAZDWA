/**
 * D-249 pkt 6: Bindowanie plastik — wiersz cennika to liczba KARTEK w egzemplarzu
 * (1–50, 51–100, 101–200), kolumna to liczba SZTUK (do 50, 51–100, od 101).
 *
 * DLACZEGO nazwy kluczy mówią co innego: klucze `...-plastik-{wiersz}-do20 | 21-100 |
 * 100plus` powstały, gdy kod czytał je odwrotnie (wiersz = sztuki, kolumna = kartki).
 * Klucze i ceny zostają bez zmian (GAS/localStorage), więc `do20 / 21-100 / 100plus`
 * to teraz tylko NAZWY trzech kolumn; znaczenie nadaje to mapowanie.
 */

/** Progi liczby sztuk (kolumny) — jedna stała dla wyceny, legendy i Ustawień. */
export const BINDOWANIE_PLASTIK_QTY_COLUMNS = [
  { column: "do20", maxQty: 50, label: "do 50 szt." },
  { column: "21-100", maxQty: 100, label: "51–100 szt." },
  { column: "100+", maxQty: Number.POSITIVE_INFINITY, label: "od 101 szt." },
] as const;

export type BindowaniePlastikColumn = (typeof BINDOWANIE_PLASTIK_QTY_COLUMNS)[number]["column"];

/** Kolumna cennika (nazwa z klucza) dla liczby sztuk. */
export function bindowaniePlastikColumnForQty(qty: number): BindowaniePlastikColumn {
  return (
    BINDOWANIE_PLASTIK_QTY_COLUMNS.find((c) => qty <= c.maxQty) ??
    BINDOWANIE_PLASTIK_QTY_COLUMNS[BINDOWANIE_PLASTIK_QTY_COLUMNS.length - 1]
  ).column;
}

/** Wiersz cennika (zakres kartek w kluczu) dla liczby kartek; powyżej 200 — wiersz 101–200. */
export function bindowaniePlastikRowForPages(pages: number): "1-50" | "51-100" | "101-200" {
  return pages <= 50 ? "1-50" : pages <= 100 ? "51-100" : "101-200";
}

const PREFIX = "laminowanie-bindowanie-plastik-";
const ROWS = [
  { row: "1-50", text: "1–50" },
  { row: "51-100", text: "51–100" },
  { row: "101-200", text: "101–200" },
] as const;
const COLUMNS = [
  { suffix: "do20", oldText: "do 20 kartek", newText: "do 50 szt." },
  { suffix: "21-100", oldText: "21–100 kartek", newText: "51–100 szt." },
  { suffix: "100plus", oldText: "powyżej 100 kartek", newText: "od 101 szt." },
] as const;

/** Etykiety domyślne (nowe: wiersz = kartki, kolumna = sztuki) i dawne (do podmiany przy odczycie). */
export const BINDOWANIE_PLASTIK_DEFAULT_LABELS: Record<string, string> = {};
const OLD_DEFAULT_LABELS: Record<string, string> = {};
for (const { row, text } of ROWS) {
  for (const col of COLUMNS) {
    const variants =
      row === "1-50" && col.suffix === "do20"
        ? [
            {
              key: "-do20-listwa",
              tail: " • listwa zatrzaskowa",
              oldTail: " • listwa zatrzaskowa",
            },
            {
              key: "-do20-spirala",
              tail: " • spirala plastikowa",
              oldTail: " • spirala plastikowa",
            },
          ]
        : [{ key: `-${col.suffix}`, tail: "", oldTail: "" }];
    for (const v of variants) {
      const key = `${PREFIX}${row}${v.key}`;
      BINDOWANIE_PLASTIK_DEFAULT_LABELS[key] =
        `BINDOWANIE PLASTIK • ${text} kartek • ${col.newText}${v.tail}`;
      OLD_DEFAULT_LABELS[key] = `BINDOWANIE PLASTIK • ${text} szt. • ${col.oldText}${v.oldTail}`;
    }
  }
}

function normalizeLabel(label: string): string {
  return label.replace(/\s+/g, " ").trim();
}

/**
 * Odczyt etykiety: etykieta identyczna ze STARĄ domyślną (zapisana w przeglądarce
 * lub arkuszu) pokazuje się jako NOWA domyślna; ręcznie zmieniona zostaje. Bez
 * migracji danych — podmiana tylko przy odczycie.
 */
export function resolveBindowanieLabel(key: string, label: string): string {
  const old = OLD_DEFAULT_LABELS[key];
  if (old !== undefined && normalizeLabel(label) === normalizeLabel(old)) {
    return BINDOWANIE_PLASTIK_DEFAULT_LABELS[key];
  }
  return label;
}
