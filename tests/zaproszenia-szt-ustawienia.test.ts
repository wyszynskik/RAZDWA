import { describe, it, expect } from "vitest";
import {
  getAutoPriceLabel,
  getCategorySectionTitle,
  getNativePrefixValues,
  sortZaproszeniaCategoryKeys,
} from "../src/ui/views/ustawienia";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import { classifyVariantsIntoProducts } from "../src/core/productModel";
import { getFactoryDefaultPricesMap } from "../src/core/orphanedPriceKeys";
import { filterSubgroupWarnings } from "../src/core/subgroupWarnings";
import { buildTombstoneKey } from "../src/core/tombstones";
import {
  buildZaproszeniaSztPrefix,
  isZaproszeniaSztKeyTaken,
  listZaproszeniaSztCombinations,
} from "../src/core/zaproszeniaSzt";
import type { VariantDefinition } from "../src/services/priceService";

const zaproszenia = BASE_PRICE_CATEGORIES.find((c) => c.id === "zaproszenia")!;

function nativeTier(prefix: string, key: string): VariantDefinition {
  return {
    key,
    categoryId: "zaproszenia",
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

describe("Ustawienia — Zaproszenia za sztukę", () => {
  it("kreator: 35 kombinacji, bez Winietki dwustronnej i Winietki na Kredzie 200g; stare prefiksy zostają", () => {
    const native = getNativePrefixValues("zaproszenia");
    const szt = native.filter((p) => p.startsWith("zaproszenia-szt-"));
    expect(szt).toHaveLength(35);
    expect(szt).toContain("zaproszenia-szt-kreda350-a5-single-");
    expect(szt).toContain("zaproszenia-szt-modigliani260-winietka-single-");
    expect(szt).not.toContain("zaproszenia-szt-kreda350-winietka-double-");
    expect(szt).not.toContain("zaproszenia-szt-kreda200-winietka-single-");
    expect(native).toContain("zaproszenia-a6-single-normal-");
    expect(native).toContain("zaproszenia-satyna-dl-double-skladane-");
  });

  it("nowe klucze -1 nie trafiają do ostrzeżenia „podgrup nie załadowano” (#316)", () => {
    const variants = listZaproszeniaSztCombinations().map((c) => {
      const prefix = buildZaproszeniaSztPrefix(c.material, c.format, c.sides);
      return nativeTier(prefix, `${prefix}1`);
    });
    const report = classifyVariantsIntoProducts(variants, {});
    const warnings = filterSubgroupWarnings(report, {
      variants,
      factoryPrices: getFactoryDefaultPricesMap(),
      isNativePrefix: (categoryId, prefix) => getNativePrefixValues(categoryId).includes(prefix),
    });
    expect(warnings).toEqual([]);
  });

  it("etykieta „Cena za 1 szt” i nagłówki sekcji/podsekcji", () => {
    expect(getAutoPriceLabel("zaproszenia-szt-kreda350-a5-single-1")).toBe("Cena za 1 szt");
    expect(getCategorySectionTitle(zaproszenia, "zaproszenia-szt-kreda350-a5-single-1")).toBe(
      "ZAPROSZENIA ZA SZTUKĘ — KREDA 350G"
    );
    // Stare klucze bez zmian.
    expect(getCategorySectionTitle(zaproszenia, "zaproszenia-a5-single-normal-50")).toBe(
      "ZAPROSZENIA KREDA"
    );
    expect(getAutoPriceLabel("zaproszenia-a5-single-normal-1")).toBe("Cena za 1 szt");
  });

  it("sortowanie: stare klucze, potem za sztukę materiał → format → strony", () => {
    const sorted = sortZaproszeniaCategoryKeys([
      "zaproszenia-szt-satyna350-a6-single-1",
      "zaproszenia-szt-kreda350-dl-double-1",
      "zaproszenia-a6-single-normal-50",
      "zaproszenia-szt-kreda350-a6-single-1",
      "zaproszenia-szt-kreda350-dl-single-1",
      "zaproszenia-satyna-a6-single-normal-10",
    ]);
    expect(sorted).toEqual([
      "zaproszenia-a6-single-normal-50",
      "zaproszenia-satyna-a6-single-normal-10",
      "zaproszenia-szt-kreda350-a6-single-1",
      "zaproszenia-szt-kreda350-dl-single-1",
      "zaproszenia-szt-kreda350-dl-double-1",
      "zaproszenia-szt-satyna350-a6-single-1",
    ]);
  });

  it("kreator nie nadpisuje istniejącego -1; po ✕ (znacznik) można dodać ponownie", () => {
    const key = "zaproszenia-szt-kreda350-a5-single-1";
    expect(isZaproszeniaSztKeyTaken({}, key)).toBe(false);
    expect(isZaproszeniaSztKeyTaken({ [key]: 3 }, key)).toBe(true);
    expect(isZaproszeniaSztKeyTaken({ [key]: null }, key)).toBe(true);
    expect(isZaproszeniaSztKeyTaken({ [buildTombstoneKey(key)]: 1 }, key)).toBe(false);
  });
});
