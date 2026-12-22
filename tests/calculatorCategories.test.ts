import { describe, it, expect } from "vitest";
import {
  CALCULATOR_CATEGORY_EXCLUSIONS,
  getCalculatorCategoryIds,
} from "../src/core/calculatorCategories";
import { CATEGORY_REGISTRY } from "../src/core/categoryRegistry";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import {
  SURCHARGE_APPLYING_CATEGORY_IDS,
  categoryAppliesSurcharges,
} from "../src/core/surchargeCategories";

const EXPECTED_19 = [
  "banner",
  "broszury-katalogi",
  "canvas",
  "druk-a4-a3",
  "druk-cad",
  "dyplomy",
  "dyplomy-eko",
  "folia",
  "laminowanie",
  "offset",
  "plakaty-a4-a3",
  "rollup",
  "solwent",
  "ulotki",
  "vouchery",
  "wizytowki",
  "wlepki",
  "wycinanie-folii",
  "zaproszenia",
];

describe("getCalculatorCategoryIds — lista kategorii z rejestru (D-243)", () => {
  it("dziś daje dokładnie te same 19 id co dotychczasowy ręczny zbiór", () => {
    expect([...getCalculatorCategoryIds()].sort()).toEqual(EXPECTED_19);
  });

  it("każda kategoria rejestru jest na liście ALBO ma powód wykluczenia (kompletność)", () => {
    const listed = new Set(getCalculatorCategoryIds());
    for (const entry of CATEGORY_REGISTRY) {
      const excluded = entry.baseId in CALCULATOR_CATEGORY_EXCLUSIONS;
      expect(listed.has(entry.baseId) !== excluded).toBe(true);
    }
  });

  it("każde wykluczenie ma niepusty powód i dotyczy realnej kategorii rejestru", () => {
    const ids = new Set(CATEGORY_REGISTRY.map((e) => e.baseId));
    for (const [id, reason] of Object.entries(CALCULATOR_CATEGORY_EXCLUSIONS)) {
      expect(ids.has(id)).toBe(true);
      expect(reason.trim().length).toBeGreaterThan(5);
    }
  });

  it("wyklucza Usługi, Artykuły, Koperty, modifiers i alias plakaty-wf", () => {
    expect(Object.keys(CALCULATOR_CATEGORY_EXCLUSIONS).sort()).toEqual([
      "artykuly",
      "koperty",
      "modifiers",
      "plakaty-wf",
      "uslugi",
    ]);
  });

  it("sztuczna nowa kategoria w rejestrze pojawia się na liście sama", () => {
    const fake = [
      ...CATEGORY_REGISTRY,
      { baseId: "nowa-testowa", routeIds: [], pricesJsonKeys: [] },
    ];
    expect(getCalculatorCategoryIds(fake)).toContain("nowa-testowa");
  });

  it("lista dopłat jest wyprowadzona z tej samej funkcji", () => {
    expect([...SURCHARGE_APPLYING_CATEGORY_IDS]).toEqual(getCalculatorCategoryIds());
    for (const id of getCalculatorCategoryIds()) expect(categoryAppliesSurcharges(id)).toBe(true);
  });

  it("każda kategoria z listy ma id w BASE_PRICE_CATEGORIES (brak driftu rejestr ↔ cennik)", () => {
    const baseIds = new Set(BASE_PRICE_CATEGORIES.map((c) => c.id));
    for (const id of getCalculatorCategoryIds()) expect(baseIds.has(id)).toBe(true);
  });
});
