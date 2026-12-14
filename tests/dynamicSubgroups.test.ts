import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getRenderableProducts,
  resolveProductCardTitle,
  safeInterpolate,
  computeSubgroupPrice,
  computeCartResult,
  buildCartItem,
  formatMaterialSizeOption,
  hasDefinedPriceForQty,
  type DynamicSubgroupTier,
  type RenderableProduct,
} from "../src/ui/dynamicSubgroups";
import {
  setVariantDefinitions,
  setPriceSubgroups,
  setPrice,
  resetPrices,
  type VariantDefinition,
} from "../src/services/priceService";

function makeVariant(overrides: Partial<VariantDefinition>): VariantDefinition {
  return {
    key: "cat-prefix-10",
    categoryId: "cat",
    subcategoryPrefix: "cat-prefix-",
    subgroupLabel: "Grupa",
    label: "Wariant",
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("getRenderableProducts", () => {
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

  it("collapses numeric-suffix tiers sharing a prefix into ONE interpolated product card (plakaty-a4-a3)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-prefix-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix-",
      }),
      makeVariant({
        key: "plakaty-prefix-5",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix-",
      }),
      makeVariant({
        key: "plakaty-prefix-20",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix-",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-prefix-": "Grupa A" } });
    setPrice("defaultPrices", {
      "plakaty-prefix-10": 100,
      "plakaty-prefix-5": 60,
      "plakaty-prefix-20": 150,
    });

    const products = getRenderableProducts("plakaty-a4-a3");

    expect(products).toHaveLength(1);
    expect(products[0].label).toBe("Grupa A");
    expect(products[0].calcType).toBe("interpolated");
    expect(products[0].tiers).toEqual([
      { key: "plakaty-prefix-5", qty: 5, price: 60 },
      { key: "plakaty-prefix-10", qty: 10, price: 100 },
      { key: "plakaty-prefix-20", qty: 20, price: 150 },
    ]);
  });

  it("threads materialSizeOptions through to the renderable product when present on the variant", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-eko-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-eko-",
        materialSizeOptions: [{ material: "130g", size: "A4" }],
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-eko-": "Plakaty ekonomiczne A4" } });
    setPrice("defaultPrices", { "plakaty-eko-10": 10 });

    const products = getRenderableProducts("plakaty-a4-a3");

    expect(products).toHaveLength(1);
    expect(products[0].materialSizeOptions).toEqual([{ material: "130g", size: "A4" }]);
  });

  it("materialSizeOptions is undefined when absent on the variant — no crash, nothing rendered downstream", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-stare-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-stare-",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-stare-": "Stara podgrupa" } });
    setPrice("defaultPrices", { "plakaty-stare-10": 10 });

    const products = getRenderableProducts("plakaty-a4-a3");

    expect(products).toHaveLength(1);
    expect(products[0].materialSizeOptions).toBeUndefined();
  });

  it("gives two DISTINCT product cards for two text-suffixed keys sharing one subgroup prefix (artykuly) — no more one-card-per-prefix", () => {
    setVariantDefinitions([
      makeVariant({
        key: "artykuly-teczka-niebieska",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-teczka-",
        label: "Teczka niebieska",
      }),
      makeVariant({
        key: "artykuly-teczka-czerwona",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-teczka-",
        label: "Teczka czerwona",
      }),
    ]);
    setPriceSubgroups({ artykuly: { "artykuly-teczka-": "Teczki" } });
    setPrice("defaultPrices", { "artykuly-teczka-niebieska": 3.5, "artykuly-teczka-czerwona": 4 });

    const products = getRenderableProducts("artykuly");

    expect(products).toHaveLength(2);
    const labels = products.map((p) => p.label).sort();
    expect(labels).toEqual(["Teczka czerwona", "Teczka niebieska"]);
    for (const product of products) {
      expect(product.calcType).toBe("flat-per-unit");
      expect(product.subgroupLabel).toBe("Teczki");
      expect(product.tiers).toHaveLength(1);
    }
    // same subgroup, two independent products
    expect(products[0].subgroupId).toBe(products[1].subgroupId);
    expect(products[0].productId).not.toBe(products[1].productId);
  });

  it("a text-suffixed (historical) key in artykuly is not dropped — renders as a flat-per-unit product", () => {
    setVariantDefinitions([
      makeVariant({
        key: "artykuly-item-opis-slowny",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-item-",
        label: "Stary produkt tekstowy",
      }),
    ]);
    setPriceSubgroups({ artykuly: { "artykuly-item-": "Grupa" } });
    setPrice("defaultPrices", { "artykuly-item-opis-slowny": 12 });

    const products = getRenderableProducts("artykuly");

    expect(products).toHaveLength(1);
    expect(products[0].calcType).toBe("flat-per-unit");
    expect(products[0].tiers).toEqual([{ key: "artykuly-item-opis-slowny", qty: 1, price: 12 }]);
  });

  it("orders products by subgroup.sortOrder, NOT alphabetically by label/prefix text (artykuly)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "artykuly-b-zebra",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-b-",
        label: "Zebra",
      }),
      makeVariant({
        key: "artykuly-a-alfa",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-a-",
        label: "Alfa",
      }),
    ]);
    // "artykuly-b-" ma NIŻSZY sortOrder (0) — odwrotnie niż alfabet ("a" < "b") —
    // więc poprawny wynik dowodzi, że o kolejności decyduje sortOrder, nie tekst.
    setPriceSubgroups({
      artykuly: {
        "artykuly-b-": { label: "Grupa B", sortOrder: 0 },
        "artykuly-a-": { label: "Grupa A", sortOrder: 1 },
      },
    });
    setPrice("defaultPrices", { "artykuly-b-zebra": 10, "artykuly-a-alfa": 20 });

    const products = getRenderableProducts("artykuly");

    expect(products.map((p) => p.label)).toEqual(["Zebra", "Alfa"]);
  });

  it("orders variants WITHIN one subgroup by variant.sortOrder, not by label/key/input array order", () => {
    setVariantDefinitions([
      // "Alfa" jest pierwsze w tablicy ORAZ alfabetycznie pierwsze, ale ma
      // WYŻSZY sortOrder — tylko logika oparta o sortOrder wyrenderuje je jako drugie.
      makeVariant({
        key: "artykuly-teczka-alfa",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-teczka-",
        label: "Alfa",
        sortOrder: 1,
      }),
      makeVariant({
        key: "artykuly-teczka-zebra",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-teczka-",
        label: "Zebra",
        sortOrder: 0,
      }),
    ]);
    setPriceSubgroups({
      artykuly: { "artykuly-teczka-": { label: "Teczki", sortOrder: 0 } },
    });
    setPrice("defaultPrices", { "artykuly-teczka-alfa": 10, "artykuly-teczka-zebra": 20 });

    const products = getRenderableProducts("artykuly");

    expect(products.map((p) => p.label)).toEqual(["Zebra", "Alfa"]);
  });

  it("an invalid subgroup.sortOrder (1.5) is treated as absent (renders last), a valid one renders first", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-zla-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-zla-",
      }),
      makeVariant({
        key: "plakaty-dobra-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-dobra-",
      }),
    ]);
    setPriceSubgroups({
      "plakaty-a4-a3": {
        "plakaty-zla-": { label: "Zla podgrupa", sortOrder: 1.5 },
        "plakaty-dobra-": { label: "Dobra podgrupa", sortOrder: 0 },
      },
    });
    setPrice("defaultPrices", { "plakaty-zla-10": 10, "plakaty-dobra-10": 20 });

    const products = getRenderableProducts("plakaty-a4-a3");

    expect(products.map((p) => p.subgroupLabel)).toEqual(["Dobra podgrupa", "Zla podgrupa"]);
  });

  it("an invalid variant.sortOrder (-1) is treated as absent (renders last), a valid one renders first", () => {
    setVariantDefinitions([
      makeVariant({
        key: "artykuly-teczka-zla",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-teczka-",
        label: "Zla wartosc",
        sortOrder: -1,
      }),
      makeVariant({
        key: "artykuly-teczka-dobra",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-teczka-",
        label: "Dobra wartosc",
        sortOrder: 0,
      }),
    ]);
    setPriceSubgroups({
      artykuly: { "artykuly-teczka-": { label: "Teczki", sortOrder: 0 } },
    });
    setPrice("defaultPrices", { "artykuly-teczka-zla": 10, "artykuly-teczka-dobra": 20 });

    const products = getRenderableProducts("artykuly");

    expect(products.map((p) => p.label)).toEqual(["Dobra wartosc", "Zla wartosc"]);
  });

  it("resolves each product's own sortOrder via a (categoryId, subcategoryPrefix, key) identity — a raw key reused by an unrelated category/subgroup does not affect the current category's order", () => {
    setVariantDefinitions([
      makeVariant({
        key: "dup-key",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "dup-",
        calcScheme: "flat-rate",
        sortOrder: 1,
      }),
      makeVariant({
        key: "plakaty-y-2",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-y-",
        calcScheme: "flat-rate",
        sortOrder: 2,
      }),
      // Inna kategoria, ale ten sam (prefix, key) — naiwna Map<key, variant>
      // (goły klucz, bez kategorii/prefiksu) pozwoliłaby temu nadpisać wpis
      // z plakaty-a4-a3 powyżej.
      makeVariant({
        key: "dup-key",
        categoryId: "banner",
        subcategoryPrefix: "dup-",
        calcScheme: "flat-rate",
        sortOrder: 99,
      }),
    ]);
    setPriceSubgroups({
      "plakaty-a4-a3": {
        "dup-": { label: "Plakaty X", sortOrder: 0 },
        "plakaty-y-": { label: "Plakaty Y", sortOrder: 0 },
      },
      banner: { "dup-": { label: "Banner Z", sortOrder: 0 } },
    });
    setPrice("defaultPrices", { "dup-key": 10, "plakaty-y-2": 20 });

    const products = getRenderableProducts("plakaty-a4-a3");

    expect(products.map((p) => p.subgroupLabel)).toEqual(["Plakaty X", "Plakaty Y"]);
  });

  it("excludes variants belonging to a different (but also confirmed) category", () => {
    setVariantDefinitions([
      makeVariant({
        key: "artykuly-prefix-abc",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-prefix-",
      }),
      makeVariant({
        key: "uslugi-prefix-abc",
        categoryId: "uslugi",
        subcategoryPrefix: "uslugi-prefix-",
      }),
    ]);
    setPriceSubgroups({
      artykuly: { "artykuly-prefix-": "Grupa" },
      uslugi: { "uslugi-prefix-": "Inna grupa" },
    });
    setPrice("defaultPrices", { "artykuly-prefix-abc": 10, "uslugi-prefix-abc": 20 });

    const products = getRenderableProducts("artykuly");

    expect(products).toHaveLength(1);
    // flat-per-unit: .label is the product's own name (here the fixture
    // default "Wariant"), NOT the subgroup — .subgroupLabel is the correct
    // field to assert "this surviving product belongs to the right subgroup".
    expect(products[0].subgroupLabel).toBe("Grupa");
  });

  it("excludes variants with no matching price in defaultPrices (plakaty-a4-a3)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-prefix4-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix4-",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-prefix4-": "Grupa" } });
    setPrice("defaultPrices", {});

    expect(getRenderableProducts("plakaty-a4-a3")).toEqual([]);
  });

  it("a material-assignment sentinel (dynamicMaterials.ts) never renders as a phantom product card — even on 'banner', where categoryId happens to match the router's BASE_PRICE_CATEGORIES.id", () => {
    setVariantDefinitions([
      makeVariant({
        key: "mat__banner__papier-250g",
        categoryId: "banner",
        subcategoryPrefix: "__material__",
        subgroupLabel: "",
        label: "Papier 250g mat",
      }),
    ]);
    setPrice("defaultPrices", { "banner-papier-250g-1-9": 10 });

    expect(getRenderableProducts("banner")).toEqual([]);
  });

  it("excludes variants with visibleInCalculator set to false (plakaty-a4-a3)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-prefix5-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix5-",
        visibleInCalculator: false,
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-prefix5-": "Grupa" } });
    setPrice("defaultPrices", { "plakaty-prefix5-10": 10 });

    expect(getRenderableProducts("plakaty-a4-a3")).toEqual([]);
  });

  it("excludes variants with no resolvable label (plakaty-a4-a3 — only calcType where an empty label is structurally possible)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-prefix6-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix6-",
        subgroupLabel: "",
      }),
    ]);
    setPriceSubgroups({});
    setPrice("defaultPrices", { "plakaty-prefix6-10": 10 });

    expect(getRenderableProducts("plakaty-a4-a3")).toEqual([]);
  });

  it("prefers the getPriceSubgroups() label over a stale variant.subgroupLabel (plakaty-a4-a3 — for flat-per-unit, product.label always wins over subgroupLabel, so this is only observable for interpolated)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-prefix7-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix7-",
        subgroupLabel: "Stara",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-prefix7-": "Nowa" } });
    setPrice("defaultPrices", { "plakaty-prefix7-10": 10 });

    const products = getRenderableProducts("plakaty-a4-a3");

    expect(products[0].label).toBe("Nowa");
  });

  it("excludes a variant whose key does not start with its own subcategoryPrefix (needs-review, not rendered)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "unrelated-key",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix8-",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-prefix8-": "Grupa" } });
    setPrice("defaultPrices", { "unrelated-key": 10 });

    expect(getRenderableProducts("plakaty-a4-a3")).toEqual([]);
  });

  it("in an interpolated category (plakaty-a4-a3), a cluster mixing numeric and text suffixes under one prefix is needs-review and never rendered", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-prefix9-0",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix9-",
      }),
      makeVariant({
        key: "plakaty-prefix9-abc",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix9-",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-prefix9-": "Grupa" } });
    setPrice("defaultPrices", { "plakaty-prefix9-0": 10, "plakaty-prefix9-abc": 20 });

    expect(getRenderableProducts("plakaty-a4-a3")).toEqual([]);
  });

  it("BEHAVIOR CHANGE vs Etap 2: in artykuly, the SAME mixed-suffix pattern is NOT an ambiguity — renders as two independent flat-per-unit cards, not needs-review", () => {
    setVariantDefinitions([
      makeVariant({
        key: "artykuly-prefix9-0",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-prefix9-",
      }),
      makeVariant({
        key: "artykuly-prefix9-abc",
        categoryId: "artykuly",
        subcategoryPrefix: "artykuly-prefix9-",
      }),
    ]);
    setPriceSubgroups({ artykuly: { "artykuly-prefix9-": "Grupa" } });
    setPrice("defaultPrices", { "artykuly-prefix9-0": 10, "artykuly-prefix9-abc": 20 });

    const products = getRenderableProducts("artykuly");

    expect(products).toHaveLength(2);
    expect(products.every((p) => p.calcType === "flat-per-unit")).toBe(true);
  });

  it("excludes an interpolated tier with qty <= 0, dropping the product if nothing valid remains (plakaty-a4-a3)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-prefix13-0",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix13-",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-prefix13-": "Grupa" } });
    setPrice("defaultPrices", { "plakaty-prefix13-0": 10 });

    expect(getRenderableProducts("plakaty-a4-a3")).toEqual([]);
  });

  it("omits a prefix entirely when every one of its variants gets filtered out (plakaty-a4-a3, no price)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-prefix10-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix10-",
      }),
      makeVariant({
        key: "plakaty-prefix10-20",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-prefix10-",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-prefix10-": "Grupa" } });
    setPrice("defaultPrices", {});

    expect(getRenderableProducts("plakaty-a4-a3")).toEqual([]);
  });
});

describe("safeInterpolate", () => {
  const tiers: DynamicSubgroupTier[] = [
    { key: "k5", qty: 5, price: 10 },
    { key: "k10", qty: 10, price: 20 },
  ];

  it("clamps to the lowest tier price when qty is below the lowest tier", () => {
    expect(safeInterpolate(3, tiers)).toBe(10);
  });

  it("returns the lowest tier price when qty equals the lowest tier exactly", () => {
    expect(safeInterpolate(5, tiers)).toBe(10);
  });

  it("extrapoluje per-unit powyżej najwyższego punktu (D-110), nie clampuje do flat", () => {
    // najwyższy punkt {10,20} → cena/szt = 20/10 = 2; qty 50 → 50×2 = 100
    expect(safeInterpolate(50, tiers)).toBe(100);
  });

  it("interpoluje liniowo dla qty ściśle między dwoma punktami (bez zmian)", () => {
    // ratio = (7-5)/(10-5) = 0.4; price = 10 + 0.4 * (20-10) = 14
    expect(safeInterpolate(7, tiers)).toBe(14);
  });

  it("produces the same result regardless of input tier order", () => {
    const unsorted: DynamicSubgroupTier[] = [
      { key: "k10", qty: 10, price: 20 },
      { key: "k5", qty: 5, price: 10 },
    ];
    expect(safeInterpolate(7, unsorted)).toBe(safeInterpolate(7, tiers));
  });
});

describe("safeInterpolate — reguła D-110 (powyżej/poniżej progów, wartości liczbowe)", () => {
  // Najwyższy punkt 1500 → T=300, cena/szt = 300/1500 = 0,2.
  const tiers: DynamicSubgroupTier[] = [
    { key: "k100", qty: 100, price: 30 },
    { key: "k1500", qty: 1500, price: 300 },
  ];

  it("ciągłość na granicy: qty = najwyższy punkt = cena najwyższego punktu", () => {
    expect(safeInterpolate(1500, tiers)).toBe(300);
  });

  it("last+1: 1501 × (300/1500) = 300,20", () => {
    expect(safeInterpolate(1501, tiers)).toBe(300.2);
  });

  it("2×last: 3000 × (300/1500) = 600", () => {
    expect(safeInterpolate(3000, tiers)).toBe(600);
  });

  it("poniżej pierwszego punktu: {0, 1, first-1} → skończone i = cena pierwszego punktu (fix Z-10)", () => {
    for (const qty of [0, 1, 99]) {
      const v = safeInterpolate(qty, tiers);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBe(30);
    }
  });

  it("wewnątrz progów bez zmian: 800 interpoluje między 100 i 1500", () => {
    // 30 + ((800-100)/(1500-100)) × (300-30) = 30 + 0,5 × 270 = 165
    expect(safeInterpolate(800, tiers)).toBe(165);
  });

  it("dynamiczna kotwica: po dodaniu punktu 2000 ekstrapolacja liczy wg 2000", () => {
    const withHigher: DynamicSubgroupTier[] = [...tiers, { key: "k2000", qty: 2000, price: 500 }];
    // nowy najwyższy 2000 → cena/szt = 500/2000 = 0,25; qty 4000 → 1000
    expect(safeInterpolate(4000, withHigher)).toBe(1000);
    // granica: qty = 2000 → 500 (ciągłość na nowej kotwicy)
    expect(safeInterpolate(2000, withHigher)).toBe(500);
  });
});

describe("hasDefinedPriceForQty — zasada jednego progu (Plakaty ekonomiczne A4 / B)", () => {
  const singleTier: DynamicSubgroupTier[] = [{ key: "b-10", qty: 10, price: 49 }];
  const twoTiers: DynamicSubgroupTier[] = [
    { key: "b-10", qty: 10, price: 49 },
    { key: "b-20", qty: 20, price: 90 },
  ];

  it("interpolated + jeden potwierdzony próg: qty równe progowi ma zdefiniowaną cenę", () => {
    expect(hasDefinedPriceForQty("interpolated", 10, singleTier)).toBe(true);
  });

  it("interpolated + jeden potwierdzony próg: żadna INNA ilość nie ma zdefiniowanej ceny", () => {
    expect(hasDefinedPriceForQty("interpolated", 5, singleTier)).toBe(false);
    expect(hasDefinedPriceForQty("interpolated", 15, singleTier)).toBe(false);
    expect(hasDefinedPriceForQty("interpolated", 25, singleTier)).toBe(false);
  });

  it("interpolated + dwa progi: normalna interpolacja/klamrowanie jest dozwolone dla każdej ilości", () => {
    expect(hasDefinedPriceForQty("interpolated", 10, twoTiers)).toBe(true);
    expect(hasDefinedPriceForQty("interpolated", 20, twoTiers)).toBe(true);
    expect(hasDefinedPriceForQty("interpolated", 15, twoTiers)).toBe(true);
    expect(hasDefinedPriceForQty("interpolated", 1, twoTiers)).toBe(true);
    expect(hasDefinedPriceForQty("interpolated", 1000, twoTiers)).toBe(true);
  });

  it("flat-per-unit i flat-rate nie są objęte zasadą jednego progu, nawet z jednym progiem", () => {
    expect(hasDefinedPriceForQty("flat-per-unit", 5, singleTier)).toBe(true);
    expect(hasDefinedPriceForQty("flat-rate", 999, singleTier)).toBe(true);
  });
});

/** Minimalny kształt localStorage czytany/pisany przez priceService.ts. */
type StorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

describe("hasDefinedPriceForQty — regresja: brak wpływu na inne kategorie/warianty", () => {
  const mockStorage: Record<string, string> = {};

  beforeEach(() => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
    (globalThis as unknown as { localStorage: StorageLike }).localStorage = {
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
    delete (globalThis as { localStorage?: unknown }).localStorage;
    resetPrices();
  });

  /**
   * hasDefinedPriceForQty() ma dokładnie JEDNO miejsce wywołania w całej
   * bazie kodu: recalc() wewnątrz mountDynamicSubgroupContainers()
   * (src/ui/dynamicSubgroups.ts). Ta funkcja renderuje WYŁĄCZNIE produkty
   * zwrócone przez getRenderableProducts(), a te z kolei pochodzą wyłącznie
   * z getVariantDefinitions() (admin-created VariantDefinition[]) —
   * przefiltrowane przez classifyVariantsIntoProducts(). Mały Canon i Duży
   * Canon (plakaty-a4-a3) są renderowane przez WŁASNY, sprzętowy (hardcoded)
   * kalkulator w src/ui/views/plakaty-a4-a3.ts, sterowany statycznym
   * config/prices.json — nigdy nie przechodzą przez VariantDefinition[] ani
   * przez getRenderableProducts(). Potwierdzone również wizualnie w e2e
   * (Mały/Duży Canon renderują się jako natywne <select>/<input type=number>
   * bez żadnej klasy `.dyn-*`), więc zmiana w tym pliku nie ma i nie może
   * mieć na nie żadnego wpływu.
   */
  it("kategoria bez ŻADNYCH VariantDefinition (odpowiednik Małego/Dużego Canona) nigdy nie trafia do getRenderableProducts", () => {
    setVariantDefinitions([]);
    setPriceSubgroups({});
    expect(getRenderableProducts("plakaty-a4-a3")).toEqual([]);
  });

  it("istniejacy produkt z co najmniej dwoma progami liczy identycznie jak przed zmianą (bez ograniczenia)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-multi-5",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-multi-",
      }),
      makeVariant({
        key: "plakaty-multi-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-multi-",
      }),
      makeVariant({
        key: "plakaty-multi-20",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-multi-",
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-multi-": "Grupa wieloprogowa" } });
    setPrice("defaultPrices", {
      "plakaty-multi-5": 60,
      "plakaty-multi-10": 100,
      "plakaty-multi-20": 150,
    });

    const [product] = getRenderableProducts("plakaty-a4-a3");
    expect(product.tiers).toHaveLength(3);

    // Zasada jednego progu dotyczy WYŁĄCZNIE calcType "interpolated" z
    // dokładnie jednym progiem — tu jest ich trzy, więc każda ilość
    // (w tym te spoza progów) ma zdefiniowaną cenę tak jak dotychczas.
    for (const qty of [1, 5, 7, 10, 15, 20, 1000]) {
      expect(hasDefinedPriceForQty(product.calcType, qty, product.tiers)).toBe(true);
    }
  });

  it("produkt jednoprogowy juz istniejacy w bazie (wzorzec sprzed zmiany) jest teraz poprawnie ograniczony, bez zmiany ceny dla potwierdzonej ilosci", () => {
    setVariantDefinitions([
      makeVariant({
        key: "plakaty-eko-10",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-eko-",
        materialSizeOptions: [{ material: "130g", size: "A4" }],
      }),
    ]);
    setPriceSubgroups({ "plakaty-a4-a3": { "plakaty-eko-": "Plakaty ekonomiczne A4" } });
    setPrice("defaultPrices", { "plakaty-eko-10": 10 });

    const [product] = getRenderableProducts("plakaty-a4-a3");
    expect(product.tiers).toHaveLength(1);

    // Cena za potwierdzoną ilość jest niezmieniona.
    expect(hasDefinedPriceForQty(product.calcType, 10, product.tiers)).toBe(true);
    expect(computeSubgroupPrice(product.calcType, 10, product.tiers)).toBe(10);
    // Inne ilości nie dostają już zgadywanej ceny — to jest zamierzona zmiana zachowania,
    // ograniczona wyłącznie do tego jednego wzorca (interpolated + 1 próg).
    expect(hasDefinedPriceForQty(product.calcType, 5, product.tiers)).toBe(false);
  });
});

describe("computeSubgroupPrice", () => {
  const tiers: DynamicSubgroupTier[] = [
    { key: "k5", qty: 5, price: 10 },
    { key: "k10", qty: 10, price: 20 },
  ];

  it("dispatches 'interpolated' to the exact same result as safeInterpolate", () => {
    expect(computeSubgroupPrice("interpolated", 7, tiers)).toBe(safeInterpolate(7, tiers));
    expect(computeSubgroupPrice("interpolated", 3, tiers)).toBe(safeInterpolate(3, tiers));
    expect(computeSubgroupPrice("interpolated", 50, tiers)).toBe(safeInterpolate(50, tiers));
  });

  it("'flat-per-unit' multiplies the single tier's price by qty", () => {
    const flatTiers: DynamicSubgroupTier[] = [{ key: "unit", qty: 1, price: 12.5 }];
    expect(computeSubgroupPrice("flat-per-unit", 1, flatTiers)).toBe(12.5);
    expect(computeSubgroupPrice("flat-per-unit", 4, flatTiers)).toBe(50);
    expect(computeSubgroupPrice("flat-per-unit", 100, flatTiers)).toBe(1250);
  });

  it("'flat-rate' returns the single tier's price regardless of qty", () => {
    const flatTiers: DynamicSubgroupTier[] = [{ key: "rate", qty: 1, price: 30 }];
    expect(computeSubgroupPrice("flat-rate", 1, flatTiers)).toBe(30);
    expect(computeSubgroupPrice("flat-rate", 4, flatTiers)).toBe(30);
    expect(computeSubgroupPrice("flat-rate", 100, flatTiers)).toBe(30);
  });
});

function makeProduct(overrides: Partial<RenderableProduct>): RenderableProduct {
  return {
    productId: "cat::prefix",
    subgroupId: "cat::prefix",
    subcategoryPrefix: "prefix-",
    subgroupLabel: "Grupa",
    label: "Produkt",
    legend: "",
    calcType: "flat-per-unit",
    tiers: [{ key: "prefix-item", qty: 1, price: 5 }],
    ...overrides,
  };
}

describe("computeCartResult", () => {
  it("flat-per-unit: totalPrice = unitPrice * qty, quantity preserved as requested", () => {
    const product = makeProduct({
      calcType: "flat-per-unit",
      tiers: [{ key: "k", qty: 1, price: 5 }],
    });

    const result = computeCartResult(product, 3, false);

    expect(result).toEqual({ quantity: 3, unitPrice: 5, totalPrice: 15 });
  });

  it("flat-rate: quantity is forced to 1 regardless of the requested qty, price unaffected by qty", () => {
    const product = makeProduct({
      calcType: "flat-rate",
      tiers: [{ key: "k", qty: 1, price: 30 }],
    });

    expect(computeCartResult(product, 5, false)).toEqual({
      quantity: 1,
      unitPrice: 30,
      totalPrice: 30,
    });
    expect(computeCartResult(product, 1, false)).toEqual({
      quantity: 1,
      unitPrice: 30,
      totalPrice: 30,
    });
  });

  it("interpolated: uses computeSubgroupPrice/safeInterpolate for the base price", () => {
    const product = makeProduct({
      calcType: "interpolated",
      tiers: [
        { key: "k5", qty: 5, price: 10 },
        { key: "k10", qty: 10, price: 20 },
      ],
    });

    const result = computeCartResult(product, 7, false);

    expect(result?.totalPrice).toBe(14); // same interpolation as safeInterpolate(7, tiers) tested above
    expect(result?.quantity).toBe(7);
  });

  it("applies the express surcharge (default 20%) to totalPrice/unitPrice when isExpressMode is true", () => {
    const product = makeProduct({
      calcType: "flat-per-unit",
      tiers: [{ key: "k", qty: 1, price: 10 }],
    });

    const normal = computeCartResult(product, 2, false);
    const express = computeCartResult(product, 2, true);

    expect(normal).toEqual({ quantity: 2, unitPrice: 10, totalPrice: 20 });
    expect(express).toEqual({ quantity: 2, unitPrice: 12, totalPrice: 24 }); // 20 * 1.2
  });

  it("returns null for a non-positive or non-finite requested qty on qty-dependent calcTypes", () => {
    const product = makeProduct({ calcType: "flat-per-unit" });

    expect(computeCartResult(product, 0, false)).toBeNull();
    expect(computeCartResult(product, -1, false)).toBeNull();
    expect(computeCartResult(product, NaN, false)).toBeNull();
  });

  it("flat-rate ignores an invalid requested qty too — quantity is always forced to 1, not the invalid input", () => {
    const product = makeProduct({
      calcType: "flat-rate",
      tiers: [{ key: "k", qty: 1, price: 30 }],
    });

    expect(computeCartResult(product, NaN, false)).toEqual({
      quantity: 1,
      unitPrice: 30,
      totalPrice: 30,
    });
  });

  // D-102: gdy admin nie uzupełnił ceny podgrupy (priceFor zwraca 0 na
  // niesformułowanym kluczu, patrz productModel.priceFor), computeCartResult
  // NIE zeruje się do null — zwraca totalPrice 0. To właśnie ta wartość ≤ 0
  // wpada do recalc() i wyzwala w renderPriceResult placeholder
  // „— (do uzupełnienia)" oraz blokadę przycisku (patrz
  // tests/renderPriceResult.test.ts). Bez tego guardu karta pokazywałaby
  // „0,00 zł" z aktywnym Dodaj.
  it("flat-rate z ceną 0 (brak uzupełnienia): totalPrice 0, nie null — wejście guardu D-102", () => {
    const product = makeProduct({
      calcType: "flat-rate",
      tiers: [{ key: "k", qty: 1, price: 0 }],
    });

    expect(computeCartResult(product, 1, false)).toEqual({
      quantity: 1,
      unitPrice: 0,
      totalPrice: 0,
    });
  });

  it("flat-per-unit z ceną 0: totalPrice 0 niezależnie od qty — ta sama ścieżka guardu D-102", () => {
    const product = makeProduct({
      calcType: "flat-per-unit",
      tiers: [{ key: "k", qty: 1, price: 0 }],
    });

    expect(computeCartResult(product, 5, false)?.totalPrice).toBe(0);
  });

  it("cena > 0 nie jest ruszona — totalPrice dodatni karmi gałąź valid guardu D-102", () => {
    const product = makeProduct({
      calcType: "flat-rate",
      tiers: [{ key: "k", qty: 1, price: 50 }],
    });

    expect(computeCartResult(product, 1, false)?.totalPrice).toBe(50);
  });
});

describe("buildCartItem", () => {
  it("flat-per-unit: builds a CartItem with correct quantity/unitPrice/totalPrice", () => {
    const product = makeProduct({
      productId: "artykuly::artykuly-teczka-niebieska",
      subgroupId: "artykuly::artykuly-teczka-",
      label: "Teczka niebieska",
      calcType: "flat-per-unit",
      tiers: [{ key: "artykuly-teczka-niebieska", qty: 1, price: 3.5 }],
    });

    const item = buildCartItem(product, "Artykuły biurowe", 4, false);

    expect(item).not.toBeNull();
    expect(item?.quantity).toBe(4);
    expect(item?.unitPrice).toBe(3.5);
    expect(item?.totalPrice).toBe(14);
    expect(item?.name).toBe("Teczka niebieska");
    expect(item?.category).toBe("Artykuły biurowe");
    expect(item?.unit).toBe("szt");
    expect(item?.isExpress).toBe(false);
    expect(item?.payload).toEqual({
      product: "artykuly::artykuly-teczka-niebieska",
      subgroup: "artykuly::artykuly-teczka-",
      qty: 4,
    });
  });

  it("flat-rate: builds a CartItem with quantity 1 regardless of the requested qty", () => {
    const product = makeProduct({
      calcType: "flat-rate",
      tiers: [{ key: "k", qty: 1, price: 30 }],
    });

    const item = buildCartItem(product, "Kategoria", 7, false);

    expect(item?.quantity).toBe(1);
    expect(item?.unitPrice).toBe(30);
    expect(item?.totalPrice).toBe(30);
  });

  it("returns null when the requested qty is invalid (nothing to add to cart)", () => {
    const product = makeProduct({ calcType: "flat-per-unit" });

    expect(buildCartItem(product, "Kategoria", 0, false)).toBeNull();
  });

  it("selectedMaterialSize is informational only — appends to optionsHint/payload, never touches price", () => {
    const product = makeProduct({
      calcType: "flat-per-unit",
      tiers: [{ key: "k", qty: 1, price: 10 }],
    });

    const withoutOption = buildCartItem(product, "Kategoria", 3, false);
    const withOption = buildCartItem(product, "Kategoria", 3, false, {
      material: "130g",
      size: "A4",
    });

    expect(withOption?.totalPrice).toBe(withoutOption?.totalPrice);
    expect(withOption?.unitPrice).toBe(withoutOption?.unitPrice);
    expect(withOption?.optionsHint).toBe("3 szt, Materiał: 130g, Rozmiar: A4");
    expect(withOption?.payload).toEqual({
      product: product.productId,
      subgroup: product.subgroupId,
      qty: 3,
      materialSize: { material: "130g", size: "A4" },
    });
    expect(withoutOption?.optionsHint).toBe("3 szt");
    expect(withoutOption?.payload).not.toHaveProperty("materialSize");
  });
});

describe("formatMaterialSizeOption", () => {
  it("both material and size present: 'Materiał: X, Rozmiar: Y'", () => {
    expect(formatMaterialSizeOption({ material: "130g", size: "A4" })).toBe(
      "Materiał: 130g, Rozmiar: A4"
    );
  });

  it("only size present: 'Rozmiar: Y'", () => {
    expect(formatMaterialSizeOption({ material: "", size: "A4" })).toBe("Rozmiar: A4");
  });

  it("only material present: 'Materiał: X'", () => {
    expect(formatMaterialSizeOption({ material: "130g", size: "" })).toBe("Materiał: 130g");
  });

  it("both empty: returns empty string (caller decides not to render)", () => {
    expect(formatMaterialSizeOption({ material: "", size: "" })).toBe("");
  });

  it("trims whitespace-only values as empty, does not invent a label", () => {
    expect(formatMaterialSizeOption({ material: "  ", size: "  " })).toBe("");
  });
});

describe("resolveProductCardTitle", () => {
  it("returns null when the product label equals the subgroup label (typical interpolated case) — never duplicates the h2", () => {
    expect(resolveProductCardTitle("Plakaty ekonomiczne A4", "Plakaty ekonomiczne A4")).toBeNull();
  });

  it("returns null for a blank/whitespace-only label", () => {
    expect(resolveProductCardTitle("", "Grupa")).toBeNull();
    expect(resolveProductCardTitle("   ", "Grupa")).toBeNull();
  });

  it("returns null when labels match only after trimming whitespace — still counts as duplicating the h2", () => {
    expect(resolveProductCardTitle("  Grupa  ", "Grupa")).toBeNull();
    expect(resolveProductCardTitle("Grupa", "  Grupa  ")).toBeNull();
  });

  it("two flat-per-unit siblings sharing one subgroup: both get their own distinct title", () => {
    expect(resolveProductCardTitle("Teczka niebieska", "Teczki")).toBe("Teczka niebieska");
    expect(resolveProductCardTitle("Teczka czerwona", "Teczki")).toBe("Teczka czerwona");
  });

  it("a product label that meaningfully differs from the subgroup label always gets a title, even alone in its subgroup", () => {
    expect(resolveProductCardTitle("Wariant premium", "Grupa")).toBe("Wariant premium");
  });
});

describe("getRenderableProducts — Zaproszenia za sztukę nie wyciekają jako karta", () => {
  beforeEach(() => {
    const storage: Record<string, string> = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = v;
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    };
    resetPrices();
  });

  afterEach(() => {
    setVariantDefinitions([]);
    delete (globalThis as any).localStorage;
    resetPrices();
  });

  it("prefiks zaproszenia-szt- pomijany, zwykła podgrupa zaproszeń renderowana (kontrola)", () => {
    setVariantDefinitions([
      makeVariant({
        key: "zaproszenia-szt-kreda350-a5-single-1",
        categoryId: "zaproszenia",
        subcategoryPrefix: "zaproszenia-szt-kreda350-a5-single-",
        calcScheme: "interpolated",
      }),
      makeVariant({
        key: "zaproszenia-wlasna-10",
        categoryId: "zaproszenia",
        subcategoryPrefix: "zaproszenia-wlasna-",
        calcScheme: "interpolated",
      }),
    ]);
    setPrice("defaultPrices", {
      "zaproszenia-szt-kreda350-a5-single-1": 3,
      "zaproszenia-wlasna-10": 30,
    });
    const prefixes = getRenderableProducts("zaproszenia").map((p) => p.subcategoryPrefix);
    expect(prefixes).toEqual(["zaproszenia-wlasna-"]);
  });
});

describe("getRenderableProducts — grupy cen Voucherów (D-221)", () => {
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

  it("grupa format x papier (A6) scalona z formularzem — NIE jest kartą; grupa z rozmiarem A3 zostaje kartą", () => {
    setVariantDefinitions([
      makeVariant({
        key: "vouchery-a6-kreda350-10",
        categoryId: "vouchery",
        subcategoryPrefix: "vouchery-a6-kreda350-",
        subgroupLabel: "Voucher 350g (A6)",
        calcScheme: "interpolated",
        materialSizeOptions: [{ material: "350g", size: "a6" }],
      }),
      makeVariant({
        key: "vouchery-a3-kreda350-10",
        categoryId: "vouchery",
        subcategoryPrefix: "vouchery-a3-kreda350-",
        subgroupLabel: "Voucher 350g (A3)",
        calcScheme: "interpolated",
        materialSizeOptions: [{ material: "350g", size: "a3" }],
      }),
    ]);
    setPrice("defaultPrices", {
      "vouchery-a6-kreda350-10": 43,
      "vouchery-a3-kreda350-10": 99,
    });
    const prefixes = getRenderableProducts("vouchery").map((p) => p.subcategoryPrefix);
    expect(prefixes).toEqual(["vouchery-a3-kreda350-"]);
  });
});
