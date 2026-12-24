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

export function describePlacement(placement: Placement): PlacementDescription {
  switch (placement.kind) {
    case "form":
      return { text: `Pojawi się w formularzu ${placement.formName}.`, blocks: false };
    case "card":
      return { text: "Pojawi się jako osobna karta pod formularzem.", blocks: false };
    case "none":
      return {
        text: `Kalkulator nie użyje tej ceny.${placement.hint ? ` ${placement.hint}` : ""}`,
        blocks: true,
      };
    default:
      return { text: "Dodano do cennika. Sprawdź wynik w kalkulatorze.", blocks: false };
  }
}
