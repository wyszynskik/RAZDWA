import { describe, it, expect } from "vitest";
import {
  buildSurchargeVariant,
  buildUpdatedSurchargeVariant,
  diffRemovedSurchargeCategories,
  findSurchargeNameCollision,
  resolveSurchargeCategoryIds,
} from "../src/core/dynamicSurcharges";

describe("buildUpdatedSurchargeVariant", () => {
  const base = buildSurchargeVariant("dwustronne", "Dwustronne", ["wlepki"]);

  it("zmienia label i kategorie, zostawia key/createdAt/sortOrder", () => {
    const next = buildUpdatedSurchargeVariant(base, "Obustronne", ["wlepki", "ulotki"]);
    expect(next.key).toBe(base.key);
    expect(next.createdAt).toBe(base.createdAt);
    expect(next.sortOrder).toBe(base.sortOrder);
    expect(next.label).toBe("Obustronne");
    expect(next.appliesToCategoryIds).toEqual(["wlepki", "ulotki"]);
  });

  it("pole zapasowe i appliesToCategoryIds zgodne (przeżywa 16 kolumn)", () => {
    const next = buildUpdatedSurchargeVariant(base, "X", ["ulotki"]);
    expect(next.legend).toBe("surcharge-cats:ulotki");
    const sheet16 = { ...next, appliesToCategoryIds: undefined };
    expect(resolveSurchargeCategoryIds(sheet16)).toEqual(["ulotki"]);
  });

  it("deduplikuje kategorie i nie mutuje wejścia", () => {
    const next = buildUpdatedSurchargeVariant(base, "X", ["a", "a", "b"]);
    expect(next.appliesToCategoryIds).toEqual(["a", "b"]);
    expect(base.appliesToCategoryIds).toEqual(["wlepki"]);
  });
});

describe("diffRemovedSurchargeCategories", () => {
  it("zwraca tylko odznaczone", () => {
    expect(diffRemovedSurchargeCategories(["a", "b", "c"], ["b"])).toEqual(["a", "c"]);
    expect(diffRemovedSurchargeCategories(["a"], ["a", "b"])).toEqual([]);
  });
});

describe("findSurchargeNameCollision", () => {
  const others = [
    { id: "dwustronne", label: "Dwustronne" },
    { id: "pilne", label: "Bardzo pilne" },
  ];
  it("kolizja po slugu innej dopłaty", () => {
    expect(findSurchargeNameCollision(others, "pilne", "Dwustronne", "dwustronne")?.id).toBe(
      "dwustronne"
    );
  });
  it("kolizja po etykiecie bez względu na wielkość liter", () => {
    expect(findSurchargeNameCollision(others, "x", "bardzo PILNE", "bardzo-pilne")?.id).toBe(
      "pilne"
    );
  });
  it("własna nazwa nie jest kolizją", () => {
    expect(findSurchargeNameCollision(others, "dwustronne", "Dwustronne", "dwustronne")).toBeNull();
  });
});
