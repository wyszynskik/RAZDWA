/**
 * Listy „Materiał" i „Rozmiar" kreatora podgrupy dla Dyplomów i Voucherów
 * (D-241) oraz podpowiedź, czy cena trafi do głównego formularza.
 *
 * Lista zapisuje WYŁĄCZNIE teksty, które parsery (dyplomyPaperTables /
 * voucheryPaperTables) już czytają — parsery i wycena bez zmian. Test
 * tests/subgroupPaperLists.test.ts pilnuje, że każda opcja listy przechodzi
 * przez odpowiedni parser.
 *
 * Pure, bez DOM.
 */
import type { MaterialSizeOption, VariantCalcScheme } from "../services/priceService";
import { describeMissingPrice, type PlacementPriceState } from "./addItem/placement";
import { isDyplomyPaperTableProduct, parseDyplomyPaperOption } from "./dyplomyPaperTables";
import { isVoucheryPaperTableProduct, parseVoucheryPaperVariant } from "./voucheryPaperTables";

/** Wartość opcji „Inne (wpisz ręcznie)" — pokazuje dzisiejsze pole tekstowe. */
export const SUBGROUP_LIST_OTHER_VALUE = "__other__";

export interface SubgroupListOption {
  /** Tekst zapisywany w polu materiał/rozmiar. */
  value: string;
  label: string;
}

export interface SubgroupMaterialSizeLists {
  materials: SubgroupListOption[];
  sizes: SubgroupListOption[];
}

const GRAMATURY = [130, 170, 200, 250, 300, 350];

/** Gramatury kredy do wyboru w formularzu Dyplomów (docs/categories/dyplomy.html). */
export const DYPLOMY_FORM_GRAMATURY: readonly number[] = GRAMATURY;

const DYPLOMY_LISTS: SubgroupMaterialSizeLists = {
  // Parser Dyplomów czyta tylko „{g}g"/„kreda {g}g" — satyna i Modigliani to
  // dopłata % od kredy w formularzu, nie osobne tabele (D-201).
  materials: GRAMATURY.map((g) => ({ value: `${g}g`, label: `${g}g Kreda` })),
  sizes: ["A3", "A4", "A5"].map((s) => ({ value: s, label: s })),
};

const VOUCHERY_LISTS: SubgroupMaterialSizeLists = {
  materials: [
    ...GRAMATURY.map((g) => ({ value: `${g}g`, label: `${g}g Kreda` })),
    ...GRAMATURY.map((g) => ({ value: `satyna ${g}g`, label: `${g}g Satyna` })),
    { value: "modigliani", label: "Modigliani" },
  ],
  sizes: ["DL", "A4", "A5", "A6"].map((s) => ({ value: s, label: s })),
};

export function getSubgroupMaterialSizeLists(categoryId: string): SubgroupMaterialSizeLists | null {
  if (categoryId === "dyplomy") return DYPLOMY_LISTS;
  if (categoryId === "vouchery") return VOUCHERY_LISTS;
  return null;
}

/**
 * Wartość <select> odpowiadająca tekstowi z pola: "" dla pustego, wartość
 * opcji przy dokładnym trafieniu, w przeciwnym razie „Inne" (tekst zapisany
 * inaczej, np. „Kreda 250g"/„a4", zostaje w polu tekstowym bez przepisywania).
 */
export function resolveListSelection(options: SubgroupListOption[], currentText: string): string {
  const text = currentText.trim();
  if (!text) return "";
  return options.some((o) => o.value === text) ? text : SUBGROUP_LIST_OTHER_VALUE;
}

export interface PaperTableHintInput {
  categoryId: string;
  /** Efektywny schemat podgrupy; brak (undefined) = nie wiadomo → bez podpowiedzi. */
  scheme: VariantCalcScheme | undefined;
  /** Nazwa podgrupy (Vouchery uzupełniają z niej puste pola, „dwustronne" wyklucza). */
  name: string;
  material: string;
  size: string;
  /** Stan pola ceny (D-246 P1); brak = jak przy wpisanej cenie. */
  price?: PlacementPriceState;
}

export interface PaperTableHint {
  fitsForm: boolean;
  text: string;
}

const CARD_TEXT = "Ta podgrupa będzie osobną kartą pod formularzem.";

function voucheryPaperLabel(paper: string): string {
  if (paper === "modigliani") return "Modigliani";
  return `${paper.replace("_", " ")}g`;
}

/**
 * Informacja (bez blokady dodawania) liczona tymi samymi funkcjami, których
 * używa kalkulator i renderer kart — więc zgodna z faktycznym zachowaniem.
 * null dla kategorii bez listy albo gdy schemat nie jest znany.
 */
export function describePaperTableHint(input: PaperTableHintInput): PaperTableHint | null {
  const hint = resolvePaperTableHint(input);
  if (!hint) return null;
  // Bez ceny nie ma ani karty, ani działającej ceny w formularzu.
  const afterPrice = hint.fitsForm
    ? hint.text.replace(/^Cena zadziała/, "zadziała")
    : "pojawi się jako osobna karta pod formularzem.";
  return {
    ...hint,
    text: describeMissingPrice(input.price ?? "given", afterPrice) ?? hint.text,
  };
}

function resolvePaperTableHint(input: PaperTableHintInput): PaperTableHint | null {
  const { categoryId, scheme, name, material, size } = input;
  if (!scheme) return null;
  const trimmedMaterial = material.trim();
  const trimmedSize = size.trim();
  const options: MaterialSizeOption[] | undefined =
    trimmedMaterial || trimmedSize ? [{ material: trimmedMaterial, size: trimmedSize }] : undefined;

  if (categoryId === "dyplomy") {
    const product = { categoryId, calcType: scheme, materialSizeOptions: options };
    if (!isDyplomyPaperTableProduct(product)) return { fitsForm: false, text: CARD_TEXT };
    const paper = parseDyplomyPaperOption(options![0])!;
    return {
      fitsForm: true,
      text: `Cena zadziała w formularzu Dyplomy: ${paper.format}, kreda ${paper.gramatura}g.`,
    };
  }

  if (categoryId === "vouchery") {
    const product = {
      categoryId,
      calcType: scheme,
      materialSizeOptions: options,
      subgroupLabel: name.trim(),
    };
    if (!isVoucheryPaperTableProduct(product)) return { fitsForm: false, text: CARD_TEXT };
    const variant = parseVoucheryPaperVariant(product)!;
    return {
      fitsForm: true,
      text: `Cena zadziała w formularzu Vouchery: ${variant.format}, ${voucheryPaperLabel(variant.paper)}.`,
    };
  }

  return null;
}
