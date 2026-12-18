import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  buildSurchargeVariant,
  decodeSurchargeCategoriesLegend,
  encodeSurchargeCategoriesLegend,
  getSurchargesForCategory,
  resolveSurchargeCategoryIds,
} from "../src/core/dynamicSurcharges";
import { setVariantDefinitions, setPrice } from "../src/services/priceService";

describe("pole zapasowe kategorii dopłaty (legend)", () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = String(v)),
      removeItem: (k: string) => void delete store[k],
      clear: () => {},
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("koduje i dekoduje round-trip", () => {
    const legend = encodeSurchargeCategoriesLegend(["wlepki", "ulotki"]);
    expect(legend).toBe("surcharge-cats:wlepki,ulotki");
    expect(decodeSurchargeCategoriesLegend(legend)).toEqual(["wlepki", "ulotki"]);
  });

  it("puste i uszkodzone dane dają []", () => {
    expect(encodeSurchargeCategoriesLegend([])).toBe("");
    for (const bad of ["", "abc", "surcharge-cats:", null, undefined, 5, {}]) {
      expect(decodeSurchargeCategoriesLegend(bad)).toEqual([]);
    }
  });

  it("odrzuca śmieci i XSS w id, zachowuje poprawne", () => {
    expect(
      decodeSurchargeCategoriesLegend('surcharge-cats:wlepki,<img onerror=x>,"a",,a b,ulotki')
    ).toEqual(["wlepki", "ulotki"]);
    expect(encodeSurchargeCategoriesLegend(["<script>", "wlepki", "wlepki"])).toBe(
      "surcharge-cats:wlepki"
    );
  });

  it("resolve: appliesToCategoryIds ma pierwszeństwo, inaczej legend", () => {
    const legend = "surcharge-cats:ulotki";
    expect(resolveSurchargeCategoryIds({ appliesToCategoryIds: ["wlepki"], legend })).toEqual([
      "wlepki",
    ]);
    expect(resolveSurchargeCategoryIds({ appliesToCategoryIds: [], legend })).toEqual(["ulotki"]);
    expect(resolveSurchargeCategoryIds({ legend })).toEqual(["ulotki"]);
    expect(resolveSurchargeCategoryIds({ legend: "" })).toEqual([]);
  });

  it("dopłata z arkusza 16-kolumnowego (bez appliesToCategoryIds) jest przypisana do kategorii", () => {
    const v = buildSurchargeVariant("klej", "Klej", ["wlepki"]);
    expect(v.legend).toBe("surcharge-cats:wlepki");
    const fromSheet = { ...v };
    delete fromSheet.appliesToCategoryIds;
    setVariantDefinitions([fromSheet]);
    setPrice("modifier-dyn-klej", 0.1);
    expect(getSurchargesForCategory("wlepki").map((s) => s.id)).toEqual(["klej"]);
    expect(getSurchargesForCategory("ulotki")).toEqual([]);
  });

  it("dopłata bez kategorii (stare dane) nadal się wczytuje, bez kategorii", () => {
    const v = buildSurchargeVariant("stara", "Stara", []);
    expect(v.legend).toBe("");
    setVariantDefinitions([{ ...v, appliesToCategoryIds: [] }]);
    expect(getSurchargesForCategory("wlepki")).toEqual([]);
  });
});
