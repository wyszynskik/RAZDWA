import {
  DEFAULT_UNIT_FORMS,
  unitForms,
  type AddItemCategoryDescription,
  type UnitForms,
} from "../core/addItem";

const CHOICES: AddItemCategoryDescription["choices"] = [
  {
    id: "tiers",
    calcScheme: "interpolated",
    title: "Produkt z tabelą nakładów",
    help: "Podajesz ceny dla kilku ilości, a kalkulator sam liczy ilości pomiędzy.",
    priceBasis: "total-qty",
  },
  {
    id: "per-unit",
    calcScheme: "flat-per-unit",
    title: "Produkt liczony za sztukę",
    help: "Kalkulator mnoży cenę jednej sztuki przez ilość.",
    priceBasis: "per-unit",
  },
  {
    id: "fixed",
    calcScheme: "flat-rate",
    title: "Produkt za stałą kwotę",
    help: "Klient płaci tę samą kwotę bez względu na ilość.",
    priceBasis: "fixed",
  },
];

/** Wspólny opis produktu w sztukach (standard OFFSET, D-252). */
function piecesCategory(
  categoryId: string,
  namePlaceholder: string,
  extra: Partial<AddItemCategoryDescription> = {}
): AddItemCategoryDescription {
  return {
    categoryId,
    unit: "szt.",
    unitPerOne: "sztukę",
    unitOneOf: "sztuki",
    unitMany: "sztuk",
    namePlaceholder,
    choices: CHOICES,
    extend: {
      title: "Nowe nakłady do produktu, który już jest",
      help: "Dopisujesz kolejne ilości i ceny, a reszta produktu zostaje bez zmian.",
    },
    extraFields: { material: "Materiał (opcjonalnie)", size: "Rozmiar (opcjonalnie)" },
    ...extra,
  };
}

/**
 * Kategorie z własną listą „nazwa + cena” (Artykuły, Usługi): bez nakładów i bez panelu
 * kart, bo ich kalkulator nie zna kolejności, ukrywania ani listy materiałów.
 */
function namedListCategory(
  categoryId: string,
  namePlaceholder: string,
  help: string
): AddItemCategoryDescription {
  return piecesCategory(categoryId, namePlaceholder, {
    choices: [
      {
        id: "items",
        calcScheme: "named-items",
        title: "Nowa grupa z cenami",
        help,
        priceBasis: "per-unit",
      },
    ],
    extraFields: {},
    cardsPanel: false,
  });
}

/**
 * Kategorie z oknem „Dodaj nową rzecz” (D-248, D-253). Same dane; wpis tutaj decyduje,
 * że w zakładce kategorii jest przycisk, a „Nowa, niezależna podkategoria…” w kreatorze
 * otwiera okno. Nazwa kategorii i początek klucza są w BASE_PRICE_CATEGORIES.
 */
export const ADD_ITEM_CATEGORIES: readonly AddItemCategoryDescription[] = [
  piecesCategory("offset", "np. Teczki A4"),
  piecesCategory("druk-a4-a3", "np. Druk na kalce A4"),
  piecesCategory("plakaty-wf", "np. Plakat na płycie A2"),
  piecesCategory("solwent", "np. Plakat na siatce A1"),
  piecesCategory("plakaty-a4-a3", "np. Plakat na papierze ozdobnym A3", {
    placementNote: "Karta będzie w zakładce „Ekonomiczne”.",
  }),
  piecesCategory("vouchery", "np. Kreda 250g A6"),
  piecesCategory("wlepki", "np. Naklejki okrągłe 5 cm"),
  piecesCategory("wizytowki", "np. Papier ozdobny 85x55"),
  piecesCategory("zaproszenia", "np. Kwadratowe 14x14"),
  piecesCategory("ulotki", "np. Składane DL"),
  piecesCategory("dyplomy", "np. Papier ozdobny A4"),
  piecesCategory("dyplomy-eko", "np. Papier kremowy A4", {
    placementNote: "Karta będzie w Dyplomach, w zakładce „Ekonomiczny”.",
    calculatorRoute: "dyplomy",
  }),
  piecesCategory("broszury-katalogi", "np. Katalog kwadratowy"),
  namedListCategory("artykuly", "np. Segregatory", "Podajesz nazwy artykułów i cenę sztuki."),
  namedListCategory("uslugi", "np. Pakowanie", "Podajesz nazwy usług i cenę sztuki."),
];

export function getAddItemCategory(categoryId: string): AddItemCategoryDescription | null {
  return ADD_ITEM_CATEGORIES.find((c) => c.categoryId === categoryId) ?? null;
}

/** Jednostka kategorii; bez opisu „szt.” (D-252 F). */
export function getCategoryUnitForms(categoryId: string): UnitForms {
  const description = getAddItemCategory(categoryId);
  return description ? unitForms(description.unit, description) : DEFAULT_UNIT_FORMS;
}
