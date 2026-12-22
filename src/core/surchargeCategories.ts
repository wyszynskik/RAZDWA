import { getCalculatorCategoryIds } from "./calculatorCategories";

/**
 * Kategorie, w których dopłata globalna (dynamicSurcharges) może być wybrana
 * i realnie wpływa na cenę — D-243: lista pochodzi z rejestru kategorii
 * (getCalculatorCategoryIds = CATEGORY_REGISTRY minus jawna mapa wykluczeń
 * { id: powód } w calculatorCategories.ts), nie z ręcznie wpisanego zbioru.
 * Nowa kategoria w rejestrze dochodzi sama; test tests/calculatorCategories.test.ts
 * pilnuje, że każda kategoria listy ma powierzchnię dopłat.
 *
 * Poza listą (powody w CALCULATOR_CATEGORY_EXCLUSIONS):
 *   artykuly, uslugi — decyzja Karola; koperty — brak kalkulatora;
 *   modifiers — nie kategoria; plakaty-wf — alias grupy „solwent”
 *   (surchargeCategoryIdFor): karty podgrup na #/plakaty wołają applySurcharges
 *   pod id "solwent", który obsługuje dopłaty obu zakładek.
 */
export const SURCHARGE_APPLYING_CATEGORY_IDS: ReadonlySet<string> = new Set(
  getCalculatorCategoryIds()
);

/** Czy dopłata globalna przypisana do tej kategorii realnie wpłynie na cenę. */
export function categoryAppliesSurcharges(categoryId: string): boolean {
  return SURCHARGE_APPLYING_CATEGORY_IDS.has(categoryId);
}

/**
 * Kategorie, które nie mają własnej grupy dopłat, lecz dzielą ją z inną.
 * "plakaty-wf" (zakładka „Plakaty A3-A0", trasa #/plakaty) współdzieli dopłaty
 * z "solwent" (zakładka „Solwent - Plakaty") — rozdzielone w listopadzie 2026,
 * ale jedna wspólna lista dopłat. Dzięki temu karty podgrup na #/plakaty
 * (dynamicSubgroups) renderują i naliczają te same dopłaty co Solwent, mimo że
 * router podaje im categoryId "plakaty-wf".
 */
const SURCHARGE_CATEGORY_ALIASES: Readonly<Record<string, string>> = {
  "plakaty-wf": "solwent",
};

/**
 * Mapuje categoryId z routera na id grupy dopłat, której należy użyć w
 * renderSurchargeCheckboxesHtml / applySurcharges / formatCheckedSurcharge*.
 * Dla większości kategorii zwraca to samo id; wyjątki w SURCHARGE_CATEGORY_ALIASES.
 */
export function surchargeCategoryIdFor(categoryId: string): string {
  return SURCHARGE_CATEGORY_ALIASES[categoryId] ?? categoryId;
}
