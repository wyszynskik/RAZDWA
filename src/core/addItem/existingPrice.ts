import { formatPriceAlternative } from "../money";

/** Co zrobić, gdy dodawana pozycja już ma wpis w cenniku. */
export type ExistingPriceDecision =
  | { kind: "ask"; message: string }
  | { kind: "same"; message: string }
  | { kind: "blocked-empty"; message: string };

export interface ExistingPriceInput {
  /** Cena zapisana dziś (null = pozycja jest, ale bez ceny). */
  oldPrice: number | null;
  /** Cena wpisana w kreatorze (null = pole puste). */
  newPrice: number | null;
  /** Np. „1000 szt.” albo nazwa pozycji. */
  itemText: string;
  subgroupLabel: string;
}

function money(value: number): string {
  return formatPriceAlternative(value);
}

/**
 * Cicha zmiana ceny innej pozycji jest niedozwolona (D-246 B): zmiana tylko po
 * potwierdzeniu, ta sama cena bez zapisu, pusta cena nie zeruje istniejącej.
 */
export function evaluateExistingPrice(input: ExistingPriceInput): ExistingPriceDecision {
  const { oldPrice, newPrice, itemText, subgroupLabel } = input;
  const where = `${itemText} w „${subgroupLabel}”`;
  if (newPrice === null) {
    if (oldPrice === null) {
      return { kind: "same", message: "Ta pozycja już jest w cenniku (bez ceny)." };
    }
    return {
      kind: "blocked-empty",
      message: `${where} ma już cenę ${money(oldPrice)}. Wpisz nową cenę albo zmień ją w tabeli cennika — puste pole nie usunie ceny.`,
    };
  }
  if (oldPrice === newPrice) {
    return { kind: "same", message: "Ta cena już jest w cenniku." };
  }
  if (oldPrice === null) {
    return {
      kind: "ask",
      message: `${where} nie ma jeszcze ceny. Ustawić ${money(newPrice)}?`,
    };
  }
  return {
    kind: "ask",
    message: `${where} ma już cenę ${money(oldPrice)}. Zmienić na ${money(newPrice)}?`,
  };
}

/** Odmowa (bez pytania) tam, gdzie kategoria nie pozwala zmienić ceny kreatorem. */
export function describeExistingPriceRefusal(price: number | null): string {
  return price === null
    ? "Ta pozycja już istnieje. Zmień jej cenę w tabeli cennika."
    : `Ta cena już istnieje: ${money(price)}. Zmień ją w tabeli cennika.`;
}
