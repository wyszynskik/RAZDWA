import { formatPriceAlternative } from "../money";

/** Co zrobić, gdy dodawana pozycja już ma wpis w cenniku. */
export type ExistingPriceDecision =
  | { kind: "ask"; message: string; confirmLabel: string }
  | { kind: "same"; message: string }
  | { kind: "blocked-empty"; message: string };

/** Pole dodatkowe istniejącej pozycji, które zapis by zmienił (D-246 P3). */
export interface ExistingFieldChange {
  /** Nazwa pola, np. „materiał”. */
  name: string;
  /** true = zapisana wartość została wyczyszczona. */
  removed?: boolean;
  /** true = pole wspólne dla wszystkich nakładów pozycji (materiał, rozmiar). */
  shared?: boolean;
}

export interface ExistingFieldInput {
  name: string;
  /** Wartość zapisana dziś. */
  saved: string;
  /** Wartość, która zostałaby zapisana. */
  typed: string;
  /**
   * true = pole pokazuje zapisaną wartość, więc puste znaczy „usuń” (materiał,
   * rozmiar). Bez tego puste pole znaczy „bez zmian” (opisy).
   */
  showsSaved?: boolean;
}

/** Pola, które różnią się od zapisanych — do pytania przed zapisem. */
export function collectFieldChanges(fields: readonly ExistingFieldInput[]): ExistingFieldChange[] {
  const out: ExistingFieldChange[] = [];
  for (const field of fields) {
    const saved = field.saved.trim();
    const typed = field.typed.trim();
    if (saved === typed) continue;
    if (!typed && !field.showsSaved) continue;
    out.push({
      name: field.name,
      ...(typed ? {} : { removed: true }),
      ...(field.showsSaved ? { shared: true } : {}),
    });
  }
  return out;
}

export interface ExistingPriceInput {
  /** Cena zapisana dziś (null albo 0 = pozycja jest, ale bez ceny). */
  oldPrice: number | null;
  /** Cena wpisana w kreatorze (null = pole puste). */
  newPrice: number | null;
  /** Np. „1000 szt.” albo nazwa pozycji. */
  itemText: string;
  subgroupLabel: string;
  /** Zmienione pola dodatkowe; brak = nic poza ceną. */
  changedFields?: readonly ExistingFieldChange[];
}

function money(value: number): string {
  return formatPriceAlternative(value);
}

function listFields(changes: readonly ExistingFieldChange[]): string {
  return changes.map((c) => (c.removed ? `${c.name}: usunięty` : c.name)).join(", ");
}

/** Cena 0 to brak ceny (D-102). */
function realPrice(price: number | null): number | null {
  return price !== null && price > 0 ? price : null;
}

/**
 * Cicha zmiana ceny innej pozycji jest niedozwolona (D-246 B): zmiana tylko po
 * potwierdzeniu, ta sama cena bez zapisu, pusta cena nie zeruje istniejącej.
 * Zmienione pola dodatkowe zapisują się po zgodzie albo komunikat mówi, że nie (P3).
 */
export function evaluateExistingPrice(input: ExistingPriceInput): ExistingPriceDecision {
  const { newPrice, itemText, subgroupLabel } = input;
  const oldPrice = realPrice(input.oldPrice);
  const changes = input.changedFields ?? [];
  const where = `${itemText} w „${subgroupLabel}”`;
  const notSaved =
    changes.length > 0 ? ` Zmienione pola nie zostały zapisane: ${listFields(changes)}.` : "";
  const alsoSaved = changes.length > 0 ? ` Zapiszą się też: ${listFields(changes)}.` : "";

  if (oldPrice === null && realPrice(newPrice) === null) {
    return { kind: "same", message: `Ta pozycja już jest w cenniku (bez ceny).${notSaved}` };
  }
  if (newPrice === null) {
    return {
      kind: "blocked-empty",
      message: `${where} ma już cenę ${money(oldPrice!)}. Wpisz nową cenę albo zmień ją w tabeli cennika — puste pole nie usunie ceny.${notSaved}`,
    };
  }
  if (oldPrice === null) {
    return {
      kind: "ask",
      message: `${where} nie ma jeszcze ceny. Ustawić ${money(newPrice)}?${alsoSaved}`,
      confirmLabel: "Zmień",
    };
  }
  if (oldPrice === newPrice) {
    if (changes.length === 0) return { kind: "same", message: "Ta cena już jest w cenniku." };
    const sharedNote = changes.some((c) => c.shared)
      ? ` Materiał i rozmiar zmienią się dla wszystkich nakładów w „${subgroupLabel}”.`
      : "";
    return {
      kind: "ask",
      message: `Cena bez zmian (${money(oldPrice)}). Zapisać zmienione pola: ${listFields(changes)}?${sharedNote}`,
      confirmLabel: "Zapisz zmiany",
    };
  }
  if (realPrice(newPrice) === null) {
    return {
      kind: "ask",
      message: `${where} ma już cenę ${money(oldPrice)}. Wpisano 0, więc klient zobaczy „—”. Zmienić?${alsoSaved}`,
      confirmLabel: "Zmień",
    };
  }
  return {
    kind: "ask",
    message: `${where} ma już cenę ${money(oldPrice)}. Zmienić na ${money(newPrice)}?${alsoSaved}`,
    confirmLabel: "Zmień",
  };
}

/** Odmowa (bez pytania) tam, gdzie kategoria nie pozwala zmienić ceny kreatorem. */
export function describeExistingPriceRefusal(price: number | null): string {
  const real = realPrice(price);
  return real === null
    ? "Ta pozycja już istnieje. Zmień jej cenę w tabeli cennika."
    : `Ta cena już istnieje: ${money(real)}. Zmień ją w tabeli cennika.`;
}
