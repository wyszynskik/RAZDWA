/**
 * Opis kategorii dla okna „Dodaj nową rzecz” (D-248). Same dane: musi przejść
 * JSON.parse(JSON.stringify(opis)) bez zmian, żeby kiedyś mógł leżeć poza kodem.
 * Nazwa i początek klucza kategorii NIE są tu powtarzane — podaje je wywołujący.
 */
import { priceFieldLabel, type PriceBasis } from "./priceLabel";
import type { UnitForms } from "./unit";

/** „named-items” = lista „nazwa + cena” bez sposobu liczenia (kategorie z własnym widokiem). */
export type AddItemScheme = "interpolated" | "flat-per-unit" | "flat-rate" | "named-items";

export interface AddItemChoice {
  id: string;
  calcScheme: AddItemScheme;
  title: string;
  /** Jedno zdanie: jak policzy kalkulator. */
  help: string;
  priceBasis: PriceBasis;
  /** Własna nazwa pola ceny; brak = nazwa z priceBasis. */
  priceLabel?: string;
}

export interface AddItemCategoryDescription {
  categoryId: string;
  /** Jednostka ilości, np. „szt.”. */
  unit: string;
  /** Forma po „za”, np. „sztukę”; brak = „1 {unit}” (D-252 F). */
  unitPerOne?: string;
  /** Forma po „Cena”, np. „sztuki”; brak = „1 {unit}” (D-252 F). */
  unitOneOf?: string;
  /** Forma po „ilość”, np. „sztuk”; brak = jednostka (D-252 F). */
  unitMany?: string;
  namePlaceholder: string;
  choices: AddItemChoice[];
  /** Dopisywanie nakładów do istniejącego produktu; dotyczy sposobu „interpolated”. */
  extend: { title: string; help: string };
  extraFields: { material?: string; size?: string };
  /** false = kategoria bez panelu „Karty w kalkulatorze” (D-253). */
  cardsPanel?: boolean;
  /** Zdanie, gdzie szukać karty, gdy nie jest wprost pod formularzem. */
  placementNote?: string;
  /** Trasa kalkulatora, gdy kategoria nie ma własnej. */
  calculatorRoute?: string;
}

export function choicePriceLabel(choice: AddItemChoice, forms?: UnitForms): string {
  return choice.priceLabel ?? priceFieldLabel(choice.priceBasis, forms);
}

/** Czy przy tym sposobie liczenia podaje się tabelę nakładów. */
export function usesQuantityTable(scheme: AddItemScheme): boolean {
  return scheme === "interpolated";
}

/** Czy podaje się listę pozycji „nazwa + cena”. */
export function usesNamedItems(scheme: AddItemScheme): boolean {
  return scheme === "named-items";
}
