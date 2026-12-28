import {
  DEFAULT_UNIT_FORMS,
  unitForms,
  type AddItemCategoryDescription,
  type UnitForms,
} from "../core/addItem";

/**
 * Kategorie z oknem „Dodaj nową rzecz” (D-248). Same dane (bez funkcji); wpis
 * tutaj decyduje, że w zakładce kategorii pojawia się przycisk. Nazwa kategorii i
 * początek klucza są w BASE_PRICE_CATEGORIES.
 */
export const ADD_ITEM_CATEGORIES: readonly AddItemCategoryDescription[] = [
  {
    categoryId: "offset",
    unit: "szt.",
    unitPerOne: "sztukę",
    unitOneOf: "sztuki",
    unitMany: "sztuk",
    namePlaceholder: "np. Teczki A4",
    choices: [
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
    ],
    extend: {
      title: "Nowe nakłady do produktu, który już jest",
      help: "Dopisujesz kolejne ilości i ceny, a reszta produktu zostaje bez zmian.",
    },
    extraFields: { material: "Materiał (opcjonalnie)", size: "Rozmiar (opcjonalnie)" },
  },
];

export function getAddItemCategory(categoryId: string): AddItemCategoryDescription | null {
  return ADD_ITEM_CATEGORIES.find((c) => c.categoryId === categoryId) ?? null;
}

/** Jednostka kategorii; bez opisu „szt.” (D-252 F). */
export function getCategoryUnitForms(categoryId: string): UnitForms {
  const description = getAddItemCategory(categoryId);
  return description ? unitForms(description.unit, description) : DEFAULT_UNIT_FORMS;
}
