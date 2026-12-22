/**
 * Lista kategorii z kalkulatorem — wyprowadzona z rejestru (CATEGORY_REGISTRY)
 * minus JAWNA mapa wykluczeń { id: powód } (D-243). Nowa kategoria dopisana do
 * rejestru trafia na listę sama; żeby ją pominąć, trzeba świadomie wpisać powód.
 *
 * Funkcja jest czysta i nie zna pojęcia „dopłata” — korzysta z niej picker dopłat
 * (surchargeCategories.ts), a w przyszłości także reguła minimalnej ceny.
 */
import { CATEGORY_REGISTRY } from "./categoryRegistry";

export const CALCULATOR_CATEGORY_EXCLUSIONS: Readonly<Record<string, string>> = {
  uslugi: "decyzja Karola (D-243): Usługi nie przyjmują reguł globalnych",
  artykuly: "decyzja Karola (D-243): Artykuły nie przyjmują reguł globalnych",
  koperty: "brak kalkulatora (tylko kubełek cenowy w Ustawieniach)",
  modifiers: "nie jest kategorią (kubełek modyfikatorów cen)",
  "plakaty-wf": "alias grupy „solwent” (wspólna lista, patrz surchargeCategoryIdFor)",
};

/** Id kategorii z kalkulatorem, w kolejności rejestru. */
export function getCalculatorCategoryIds(
  registry: ReadonlyArray<{ baseId: string }> = CATEGORY_REGISTRY,
  exclusions: Readonly<Record<string, string>> = CALCULATOR_CATEGORY_EXCLUSIONS
): string[] {
  return registry.map((entry) => entry.baseId).filter((id) => !(id in exclusions));
}
