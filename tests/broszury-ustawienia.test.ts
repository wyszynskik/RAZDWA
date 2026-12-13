import { describe, it, expect } from "vitest";
import {
  BROSZURY_LEGACY_SECTION_TITLE,
  BROSZURY_OTHER_PAGES_VALUE,
  getAutoPriceLabel,
  getBroszurySubgroupTitle,
  getCategoryKeys,
  getCategorySectionTitle,
  getNativePrefixValues,
  isNativeWizardPrefix,
  listBroszuryWizardPages,
  parseBroszuryPagesField,
  sortBroszuryKatalogiCategoryKeys,
} from "../src/ui/views/ustawienia";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import { classifyVariantsIntoProducts } from "../src/core/productModel";
import { getFactoryDefaultPricesMap } from "../src/core/orphanedPriceKeys";
import { filterSubgroupWarnings } from "../src/core/subgroupWarnings";
import { buildQuantityKey } from "../src/core/variantKeys";
import { buildTombstoneKey } from "../src/core/tombstones";
import {
  buildBroszuryKey,
  buildBroszuryPagesPrefix,
  isBroszuryKeyTaken,
} from "../src/core/broszuryCennik";
import type { VariantDefinition } from "../src/services/priceService";

const broszury = BASE_PRICE_CATEGORIES.find((c) => c.id === "broszury-katalogi")!;

function nativeTier(prefix: string, key: string): VariantDefinition {
  return {
    key,
    categoryId: "broszury-katalogi",
    subcategoryPrefix: prefix,
    subgroupLabel: "",
    label: key,
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: "2026-12-13T00:00:00.000Z",
    updatedAt: "2026-12-13T00:00:00.000Z",
  };
}

describe("Ustawienia — kreator cennika Broszur (D-218)", () => {
  it("kreator: 9 opcji papier · format zamiast 3 starych", () => {
    const native = getNativePrefixValues("broszury-katalogi");
    expect(native).toEqual([
      "broszury-katalogi-satyna120-a4-",
      "broszury-katalogi-satyna120-a5-",
      "broszury-katalogi-satyna120-dl-",
      "broszury-katalogi-kreda170-a4-",
      "broszury-katalogi-kreda170-a5-",
      "broszury-katalogi-kreda170-dl-",
      "broszury-katalogi-kreda250-a4-",
      "broszury-katalogi-kreda250-a5-",
      "broszury-katalogi-kreda250-dl-",
    ]);
    expect(native).not.toContain("broszury-katalogi-a4-");
    expect(broszury.newKeyPrefix).toBe("broszury-katalogi-satyna120-a4-");
  });

  it("klucz kreatora = prefiks z liczbą stron + nakład (buildQuantityKey)", () => {
    const prefix = buildBroszuryPagesPrefix("kreda170", "a4", 12);
    expect(buildQuantityKey("broszury-katalogi", prefix, "100")).toBe(
      buildBroszuryKey("kreda170", "a4", 12, 100)
    );
  });

  it("liczba stron: lista 8–64 + strony z cennika; „Inna liczba stron…” → pole liczbowe", () => {
    expect(listBroszuryWizardPages({ [buildBroszuryKey("kreda250", "dl", 36, 10)]: 5 })).toEqual([
      8, 12, 16, 20, 24, 32, 36, 48, 64,
    ]);
    expect(parseBroszuryPagesField("12", "")).toBe(12);
    expect(parseBroszuryPagesField(BROSZURY_OTHER_PAGES_VALUE, "36")).toBe(36);
    expect(parseBroszuryPagesField(BROSZURY_OTHER_PAGES_VALUE, "500")).toBe(500);
    for (const bad of ["", "0", "501", "2.5", "-4", "abc"]) {
      expect(parseBroszuryPagesField(BROSZURY_OTHER_PAGES_VALUE, bad), bad).toBeNull();
    }
  });

  it("kreator nie nadpisuje istniejącego punktu; po ✕ z nagrobkiem można dodać ponownie", () => {
    const key = buildBroszuryKey("kreda170", "a4", 12, 50);
    expect(isBroszuryKeyTaken({}, key)).toBe(false);
    expect(isBroszuryKeyTaken({ [key]: 100 }, key)).toBe(true);
    expect(isBroszuryKeyTaken({ [key]: null }, key)).toBe(true);
    expect(isBroszuryKeyTaken({ [key]: 100, [buildTombstoneKey(key)]: 1 }, key)).toBe(false);
  });

  it("nowe klucze nie trafiają do ostrzeżenia „podgrup nie załadowano” (#316)", () => {
    const variants = [
      [buildBroszuryPagesPrefix("kreda170", "a4", 12), 50],
      [buildBroszuryPagesPrefix("kreda170", "a4", 12), 100],
      [buildBroszuryPagesPrefix("satyna120", "dl", 36), 10],
    ].map(([prefix, qty]) => nativeTier(String(prefix), `${prefix}${qty}`));
    const prices = Object.fromEntries(variants.map((v) => [v.key, 1]));
    const report = classifyVariantsIntoProducts(variants, prices);
    const warnings = filterSubgroupWarnings(report, {
      variants,
      factoryPrices: getFactoryDefaultPricesMap(),
      isNativePrefix: isNativeWizardPrefix,
    });
    expect(warnings.filter((w) => w.categoryId === "broszury-katalogi")).toEqual([]);
    // Kontrola: sam getNativePrefixValues (bez prefiksu z liczbą stron) dałby ostrzeżenie.
    const withoutPages = filterSubgroupWarnings(report, {
      variants,
      factoryPrices: getFactoryDefaultPricesMap(),
      isNativePrefix: (categoryId, prefix) => getNativePrefixValues(categoryId).includes(prefix),
    });
    expect(withoutPages.some((w) => w.categoryId === "broszury-katalogi")).toBe(true);
  });

  it("isNativeWizardPrefix: prefiks z liczbą stron tylko w Broszurach", () => {
    expect(isNativeWizardPrefix("broszury-katalogi", "broszury-katalogi-kreda170-a4-12str-")).toBe(
      true
    );
    expect(isNativeWizardPrefix("broszury-katalogi", "broszury-katalogi-kreda170-a4-")).toBe(true);
    expect(isNativeWizardPrefix("broszury-katalogi", "broszury-katalogi-a4-")).toBe(false);
    expect(isNativeWizardPrefix("ulotki", "broszury-katalogi-kreda170-a4-12str-")).toBe(false);
  });

  it("tabela: nagłówek papieru, podsekcja format · strony, etykieta „{N} szt.”", () => {
    const key = buildBroszuryKey("kreda170", "a4", 12, 100);
    expect(getCategorySectionTitle(broszury, key)).toBe("BROSZURY — KREDA 170G");
    expect(getBroszurySubgroupTitle(key)).toBe("A4 · 12 STRON");
    expect(getBroszurySubgroupTitle(buildBroszuryKey("kreda250", "dl", 24, 5))).toBe(
      "DL · 24 STRONY"
    );
    expect(getAutoPriceLabel(key)).toBe("100 szt.");
  });

  it("nierozpoznane klucze Broszur → sekcja „STARE KLUCZE (DO USUNIĘCIA ✕)”", () => {
    for (const key of [
      "broszury-katalogi-a4-1-50",
      "broszury-katalogi-dl-201-500",
      "broszury-katalogi-kreda350-a4-12str-100",
    ]) {
      expect(getCategorySectionTitle(broszury, key), key).toBe(BROSZURY_LEGACY_SECTION_TITLE);
      expect(getBroszurySubgroupTitle(key)).toBe("");
    }
    // Widoczne w zakładce Broszur (do ✕), więc nie w „Pozycjach bez zakładki”.
    const prices = {
      "broszury-katalogi-a4-1-50": 0,
      [buildBroszuryKey("kreda170", "a4", 12, 100)]: 160,
    };
    expect(getCategoryKeys(prices, broszury)).toEqual([
      buildBroszuryKey("kreda170", "a4", 12, 100),
      "broszury-katalogi-a4-1-50",
    ]);
  });

  it("sortowanie: papier → format → strony → nakład, stare klucze na końcu", () => {
    const sorted = sortBroszuryKatalogiCategoryKeys([
      "broszury-katalogi-a4-1-50",
      buildBroszuryKey("kreda250", "a4", 8, 10),
      buildBroszuryKey("kreda170", "a5", 8, 10),
      buildBroszuryKey("kreda170", "a4", 12, 100),
      buildBroszuryKey("kreda170", "a4", 12, 50),
      buildBroszuryKey("kreda170", "a4", 8, 500),
      buildBroszuryKey("satyna120", "dl", 64, 1),
    ]);
    expect(sorted).toEqual([
      buildBroszuryKey("satyna120", "dl", 64, 1),
      buildBroszuryKey("kreda170", "a4", 8, 500),
      buildBroszuryKey("kreda170", "a4", 12, 50),
      buildBroszuryKey("kreda170", "a4", 12, 100),
      buildBroszuryKey("kreda170", "a5", 8, 10),
      buildBroszuryKey("kreda250", "a4", 8, 10),
      "broszury-katalogi-a4-1-50",
    ]);
  });
});
