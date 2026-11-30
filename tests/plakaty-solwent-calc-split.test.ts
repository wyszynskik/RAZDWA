import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getRenderableProducts } from "../src/ui/dynamicSubgroups";
import {
  setVariantDefinitions,
  setPriceSubgroups,
  setPrice,
  resetPrices,
  type VariantDefinition,
} from "../src/services/priceService";

function makeVariant(overrides: Partial<VariantDefinition>): VariantDefinition {
  return {
    key: "x",
    categoryId: "solwent",
    subcategoryPrefix: "x",
    subgroupLabel: "Grupa",
    label: "Wariant",
    legend: "",
    calcScheme: "flat-rate",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("getRenderableProducts — rozdział zakładek plakaty-wf / solwent po prefiksie klucza", () => {
  const mockStorage: Record<string, string> = {};

  beforeEach(() => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
    (globalThis as any).localStorage = {
      getItem: (k: string) => mockStorage[k] ?? null,
      setItem: (k: string, v: string) => {
        mockStorage[k] = v;
      },
      removeItem: (k: string) => {
        delete mockStorage[k];
      },
    };
    resetPrices();
  });

  afterEach(() => {
    delete (globalThis as any).localStorage;
    resetPrices();
  });

  it("stary wariant categoryId 'solwent' z kluczem plakaty-format-* renderuje się w plakaty-wf, nie w solwent", () => {
    setVariantDefinitions([
      makeVariant({
        categoryId: "solwent",
        subcategoryPrefix: "plakaty-format-eko-",
        key: "plakaty-format-eko-flat",
        subgroupLabel: "Plakat formatowy eko",
        label: "Plakat formatowy eko",
      }),
    ]);
    setPrice("defaultPrices", { "plakaty-format-eko-flat": 42 });

    const wf = getRenderableProducts("plakaty-wf");
    const sol = getRenderableProducts("solwent");

    expect(wf).toHaveLength(1);
    expect(wf[0].subgroupLabel).toBe("Plakat formatowy eko");
    expect(sol).toHaveLength(0);
  });

  it("wariant categoryId 'solwent' z kluczem solwent-* zostaje w solwent, nie w plakaty-wf", () => {
    setVariantDefinitions([
      makeVariant({
        categoryId: "solwent",
        subcategoryPrefix: "solwent-200g-",
        key: "solwent-200g-flat",
        subgroupLabel: "Solwent 200g",
      }),
    ]);
    setPrice("defaultPrices", { "solwent-200g-flat": 55 });

    expect(getRenderableProducts("solwent")).toHaveLength(1);
    expect(getRenderableProducts("plakaty-wf")).toHaveLength(0);
  });

  it("wariant categoryId 'plakaty-wf' z kluczem plakaty-format-* renderuje się w plakaty-wf", () => {
    setVariantDefinitions([
      makeVariant({
        categoryId: "plakaty-wf",
        subcategoryPrefix: "plakaty-format-120g-",
        key: "plakaty-format-120g-flat",
        subgroupLabel: "Plakat 120g",
      }),
    ]);
    setPrice("defaultPrices", { "plakaty-format-120g-flat": 30 });

    expect(getRenderableProducts("plakaty-wf")).toHaveLength(1);
    expect(getRenderableProducts("solwent")).toHaveLength(0);
  });

  it("wariant plakaty-a4-a3 z kluczem plakaty-duzy-canon-* NIE trafia do plakaty-wf ani solwent", () => {
    setVariantDefinitions([
      makeVariant({
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-duzy-canon-",
        key: "plakaty-duzy-canon-flat",
        subgroupLabel: "Duży Canon",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-duzy-canon-": "Duży Canon" } });
    setPrice("defaultPrices", { "plakaty-duzy-canon-flat": 70 });

    expect(getRenderableProducts("plakaty-a4-a3")).toHaveLength(1);
    expect(getRenderableProducts("plakaty-wf")).toHaveLength(0);
    expect(getRenderableProducts("solwent")).toHaveLength(0);
  });

  it("freshSubgroups zapisane pod węzłem 'solwent' z prefiksem plakaty-* zasilają etykietę zakładki plakaty-wf", () => {
    setVariantDefinitions([
      makeVariant({
        categoryId: "solwent",
        subcategoryPrefix: "plakaty-format-eko-",
        key: "plakaty-format-eko-flat",
        subgroupLabel: "Stara etykieta wariantu",
      }),
    ]);
    // Etykieta z arkusza/registry pod STARYM węzłem "solwent" — po rozdziale
    // musi nadal zasilać zakładkę plakaty-wf.
    setPriceSubgroups({ solwent: { "plakaty-format-eko-": "Etykieta z arkusza" } });
    setPrice("defaultPrices", { "plakaty-format-eko-flat": 42 });

    const wf = getRenderableProducts("plakaty-wf");
    expect(wf).toHaveLength(1);
    expect(wf[0].subgroupLabel).toBe("Etykieta z arkusza");
  });
});
