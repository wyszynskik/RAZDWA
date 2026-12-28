/**
 * „Gdzie się pojawi” — zdanie przed dodaniem pozycji. Silnik nie zna żadnej
 * kategorii: ustalenie placement dla konkretnej drukarni jest po stronie wywołującego.
 */
export type Placement =
  | { kind: "form"; formName: string }
  | { kind: "card" }
  | { kind: "none"; hint: string }
  | { kind: "unknown" };

export interface PlacementDescription {
  text: string;
  /** true = kalkulator nie użyje ceny, dodanie ma być zablokowane. */
  blocks: boolean;
}

/**
 * Stan pola ceny przy tym zdaniu. „empty”/„zero” podawaj tylko tam, gdzie pozycja
 * bez ceny jest dla klienta niewidoczna — inaczej zostaw „given”.
 */
export type PlacementPriceState = "given" | "empty" | "zero";

const NO_PRICE_LEAD = "Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny";
const ZERO_PRICE_TEXT = "Cena 0 to brak ceny: klient zobaczy „—” i nie doda do koszyka.";

/** Zdanie dla pozycji bez ceny (null = cena jest, zostaje zwykły tekst). */
export function describeMissingPrice(
  price: PlacementPriceState,
  afterPrice: string
): string | null {
  if (price === "empty") return `${NO_PRICE_LEAD} ${afterPrice}`;
  if (price === "zero") return ZERO_PRICE_TEXT;
  return null;
}

function withPriceState(text: string, price: PlacementPriceState): string {
  return describeMissingPrice(price, `${text.charAt(0).toLowerCase()}${text.slice(1)}`) ?? text;
}

export function describePlacement(
  placement: Placement,
  price: PlacementPriceState = "given"
): PlacementDescription {
  switch (placement.kind) {
    case "form":
      return {
        text: withPriceState(`Pojawi się w formularzu ${placement.formName}.`, price),
        blocks: false,
      };
    case "card":
      return {
        text: withPriceState("Pojawi się jako osobna karta pod formularzem.", price),
        blocks: false,
      };
    case "none":
      return {
        text: `Kalkulator nie użyje tej ceny.${placement.hint ? ` ${placement.hint}` : ""}`,
        blocks: true,
      };
    default:
      return { text: "Dodano do cennika. Sprawdź wynik w kalkulatorze.", blocks: false };
  }
}
