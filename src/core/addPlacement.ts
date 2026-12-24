/**
 * D-246 F: gdzie trafi cena dodawana w kreatorze „Nowy wariant / produkt”.
 *
 * To jest strona RAZ DWA (znajomość kategorii) silnika src/core/addItem —
 * silnik opisuje wynik (describePlacement), tu go ustalamy. Źródłem prawdy są
 * te same funkcje i stałe, których używa kalkulator (czytniki progów, klasyfikacja
 * kart, ocena zakresów); gdy nie da się ustalić na pewno, zwracamy „unknown”
 * (bez blokady).
 */
import type { VariantCalcScheme } from "../services/priceService";
import type { Placement } from "./addItem/placement";
import { DUZY_CANON_MIN_QTY, DUZY_CANON_SATYNA_200 } from "../categories/plakaty";
import { isRangeFamilyKey, isRangeGroupPrefix, type RangeKeyEvaluation } from "./rangeTiers";
import { describePaperTableHint } from "./subgroupPaperLists";
import { hasNativeSubgroupRenderer } from "./variantKeys";

export interface AddPlacementInput {
  categoryId: string;
  /** Nazwa kategorii z BASE_PRICE_CATEGORIES — do zdania „Pojawi się w formularzu …”. */
  categoryLabel: string;
  /** Wybrany prefiks podgrupy z listy (albo wartość „nowa podgrupa”). */
  prefix: string;
  isCustomSubgroup: boolean;
  scheme: VariantCalcScheme | undefined;
  useQtyMode: boolean;
  /** Odczytana ilość (tryb ilościowy); null = jeszcze niewpisana. */
  qty: number | null;
  /** Klucz, który kreator zapisze (do oceny rodziny zakresów). */
  probeKey: string;
  /** Wynik evaluateRangeKeyAddition dla probeKey. */
  rangeEvaluation: RangeKeyEvaluation;
  subgroupName: string;
  material: string;
  size: string;
}

/** Wynik: placement albo null, gdy odpowiedź zależy od jeszcze niewpisanej ilości. */
export function resolveAddPlacement(input: AddPlacementInput): Placement | null {
  const { categoryId, prefix } = input;

  // Zakresy (Druk, Solwent, Banner, Roll-up, Folia): wynik evaluateRangeKeyAddition.
  if (isRangeFamilyKey(categoryId, input.probeKey)) {
    return input.rangeEvaluation.ok
      ? { kind: "form", formName: input.categoryLabel }
      : { kind: "none", hint: input.rangeEvaluation.message };
  }

  // Grupa zakresów m² i ilość w sztukach: czytnik zakresów takiego wpisu nie czyta.
  if (!input.isCustomSubgroup && input.useQtyMode && isRangeGroupPrefix(categoryId, prefix)) {
    return {
      kind: "none",
      hint: "Ta podgrupa liczy cenę za m² w zakresach (np. 41–60 m²). Zmień cenę zakresu w tabeli cennika.",
    };
  }

  if (input.isCustomSubgroup) {
    if (hasNativeSubgroupRenderer(categoryId)) {
      return { kind: "form", formName: input.categoryLabel };
    }
    const paper = describePaperTableHint({
      categoryId,
      scheme: input.scheme,
      name: input.subgroupName,
      material: input.material,
      size: input.size,
    });
    if (paper?.fitsForm) return { kind: "form", formName: input.categoryLabel };
    return { kind: "card" };
  }

  // Duży Canon: kreda czyta dopisane ilości od 10 szt., satyna tylko swoje progi.
  if (prefix.startsWith("plakaty-duzy-canon-")) {
    if (input.qty === null) return null;
    if (prefix.includes("-satyna-")) {
      const tiers: readonly number[] = DUZY_CANON_SATYNA_200.qtys;
      return tiers.includes(input.qty)
        ? { kind: "form", formName: input.categoryLabel }
        : {
            kind: "none",
            hint: `Satyna ma stałe progi (${tiers.join(", ")} szt.). Wpisz jeden z nich.`,
          };
    }
    return input.qty >= DUZY_CANON_MIN_QTY
      ? { kind: "form", formName: input.categoryLabel }
      : {
          kind: "none",
          hint: `Ten papier liczy ceny od ${DUZY_CANON_MIN_QTY} szt. Wpisz ilość od ${DUZY_CANON_MIN_QTY}.`,
        };
  }

  // Ulotki: kalkulator czyta każdy dopisany nakład (D-249).
  if (/^ulotki-(?:jed|dwu)-[a-z0-9]+-$/.test(prefix)) {
    return { kind: "form", formName: input.categoryLabel };
  }

  return { kind: "unknown" };
}
