import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CATEGORY_REGISTRY } from "../src/core/categoryRegistry";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import { categoryAppliesSurcharges, surchargeCategoryIdFor } from "../src/core/surchargeCategories";
import { hasNativeSubgroupRenderer, viewSelfMountsSubgroups } from "../src/core/variantKeys";
import { categorySupportsCustomSubgroups } from "../src/ui/views/ustawienia";
import {
  getRenderableProducts,
  computeCartResult,
  type RenderableProduct,
} from "../src/ui/dynamicSubgroups";
import {
  setVariantDefinitions,
  setPriceSubgroups,
  setPrice,
  resetPrices,
  type VariantDefinition,
} from "../src/services/priceService";
import categoriesJson from "../data/categories.json";

/**
 * OFFSET — pusta kategoria dodawana przez GENERYCZNY renderer podgrup (jak
 * plakaty-a4-a3/vouchery/zaproszenia, NIE jak natywne artykuly/uslugi). Kod
 * daje strukturę (D-101), ceny/progi dodaje właścicielka w Ustawieniach,
 * brak ceny = "—" + blokada koszyka (D-102), progi liczone wg D-110,
 * dopłaty globalne wg D-113.
 */

function makeVariant(overrides: Partial<VariantDefinition>): VariantDefinition {
  return {
    key: "offset-druk-10",
    categoryId: "offset",
    subcategoryPrefix: "offset-druk-",
    subgroupLabel: "Druk offset",
    label: "Druk offset",
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    calcScheme: "interpolated",
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeProduct(overrides: Partial<RenderableProduct>): RenderableProduct {
  return {
    productId: "offset::offset-druk-",
    subgroupId: "offset::offset-druk-",
    subcategoryPrefix: "offset-druk-",
    subgroupLabel: "Druk offset",
    label: "Druk offset",
    legend: "",
    calcType: "flat-rate",
    tiers: [{ key: "offset-druk-1", qty: 1, price: 0 }],
    ...overrides,
  };
}

describe("OFFSET — rejestr i okablowanie kategorii", () => {
  it("jest w CATEGORY_REGISTRY bez kluczy fabrycznych (D-102) i z categoriesJsonId", () => {
    const entry = CATEGORY_REGISTRY.find((e) => e.baseId === "offset");
    expect(entry).toBeDefined();
    expect(entry?.pricesJsonKeys).toEqual([]);
    expect(entry?.routeIds).toEqual(["offset"]);
    expect(entry?.categoriesJsonId).toBe("offset");
  });

  it("jest w BASE_PRICE_CATEGORIES z prefiksem offset-", () => {
    const cat = BASE_PRICE_CATEGORIES.find((c) => c.id === "offset");
    expect(cat).toBeDefined();
    expect(cat?.prefixes).toContain("offset-");
    expect(cat?.newKeyPrefix).toBe("offset-");
  });

  it("ma wpis kafelka w data/categories.json", () => {
    const node = (categoriesJson as Array<{ id: string }>).find((c) => c.id === "offset");
    expect(node).toBeDefined();
  });

  it("idzie przez GENERYCZNY renderer, nie natywny (kreator progów działa)", () => {
    expect(hasNativeSubgroupRenderer("offset")).toBe(false);
    expect(viewSelfMountsSubgroups("offset")).toBe(false);
    expect(categorySupportsCustomSubgroups("offset")).toBe(true);
  });

  it("nalicza dopłaty globalne pod własnym id (D-113)", () => {
    expect(categoryAppliesSurcharges("offset")).toBe(true);
    expect(surchargeCategoryIdFor("offset")).toBe("offset");
  });
});

describe("OFFSET — ścieżka generycznego renderera (pusty stan, D-110, D-102)", () => {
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
    setVariantDefinitions([]);
    delete (globalThis as any).localStorage;
    resetPrices();
  });

  it("pusty stan: bez pozycji getRenderableProducts('offset') jest puste (widok pokazuje komunikat, zero kart)", () => {
    setVariantDefinitions([]);
    setPriceSubgroups({});
    expect(getRenderableProducts("offset")).toEqual([]);
  });

  it("D-102: podgrupa bez ceny w cenniku nie renderuje się (klient widzi '—', brak koszyka)", () => {
    setVariantDefinitions([makeVariant({})]);
    setPriceSubgroups({ offset: { "offset-druk-": "Druk offset" } });
    setPrice("defaultPrices", {});
    expect(getRenderableProducts("offset")).toEqual([]);
  });

  it("D-110: progi 1/10/50 tworzą jedną kartę interpolowaną i liczą się wg reguły punktów", () => {
    setVariantDefinitions([
      makeVariant({ key: "offset-druk-1" }),
      makeVariant({ key: "offset-druk-10" }),
      makeVariant({ key: "offset-druk-50" }),
    ]);
    setPriceSubgroups({ offset: { "offset-druk-": "Druk offset" } });
    setPrice("defaultPrices", {
      "offset-druk-1": 20,
      "offset-druk-10": 100,
      "offset-druk-50": 300,
    });

    const products = getRenderableProducts("offset");
    expect(products).toHaveLength(1);
    expect(products[0].calcType).toBe("interpolated");
    expect(products[0].tiers).toEqual([
      { key: "offset-druk-1", qty: 1, price: 20 },
      { key: "offset-druk-10", qty: 10, price: 100 },
      { key: "offset-druk-50", qty: 50, price: 300 },
    ]);

    const product = products[0];
    // ciągłość na najwyższym punkcie
    expect(computeCartResult(product, 50, false)?.totalPrice).toBe(300);
    // interpolacja liniowa między 10 (100) a 50 (300): qty 30 → 200
    expect(computeCartResult(product, 30, false)?.totalPrice).toBe(200);
    // powyżej najwyższego punktu: per-unit z punktu 50 (300/50=6) × 100 = 600
    expect(computeCartResult(product, 100, false)?.totalPrice).toBe(600);
  });

  it("D-102 (poziom wyceny): cena 0 daje totalPrice 0 — wartość ≤0 wyzwala placeholder i blokadę koszyka", () => {
    const product = makeProduct({
      calcType: "flat-rate",
      tiers: [{ key: "offset-x-1", qty: 1, price: 0 }],
    });
    expect(computeCartResult(product, 1, false)).toEqual({
      quantity: 1,
      unitPrice: 0,
      totalPrice: 0,
    });
  });
});
