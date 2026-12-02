import { describe, it, expect, afterEach, vi } from "vitest";
import {
  quoteLaminowanie,
  quoteIntroligatornia,
  quoteFoliowanie,
  getFoliowanieTiers,
} from "../src/categories/laminowanie";
import { buildMaterialAssignmentKey } from "../src/core/dynamicMaterials";
import { MATERIAL_ASSIGNMENT_PREFIX } from "../src/core/variantKeys";
import {
  setVariantDefinitions,
  resetPrices,
  setPrice,
  PRICES_STORAGE_KEY,
} from "../src/services/priceService";
import { buildSurchargeVariant, surchargeRateKey } from "../src/core/dynamicSurcharges";

describe("Laminowanie", () => {
  it("should calculate price for A3 (1-50szt) = 7 PLN/szt", () => {
    const result = quoteLaminowanie({
      format: "A3",
      qty: 10,
      express: false,
    });
    // 10 * 7 = 70
    expect(result.totalPrice).toBe(70);
  });

  it("should calculate price for A3 (51-100szt) = 6 PLN/szt", () => {
    const result = quoteLaminowanie({
      format: "A3",
      qty: 60,
      express: false,
    });
    // 60 * 6 = 360
    expect(result.totalPrice).toBe(360);
  });

  it("should calculate price for A4 (101-200szt) = 4 PLN/szt", () => {
    const result = quoteLaminowanie({
      format: "A4",
      qty: 150,
      express: false,
    });
    // 150 * 4 = 600
    expect(result.totalPrice).toBe(600);
  });

  it("should calculate price for A6 (1-50szt) = 3 PLN/szt", () => {
    const result = quoteLaminowanie({
      format: "A6",
      qty: 1,
      express: false,
    });
    expect(result.totalPrice).toBe(3);
  });

  it("should apply express surcharge (+20%)", () => {
    const result = quoteLaminowanie({
      format: "A3",
      qty: 10,
      express: true,
    });
    // 70 * 1.2 = 84
    expect(result.totalPrice).toBe(84);
  });

  it("should throw error for invalid format", () => {
    expect(() =>
      quoteLaminowanie({
        format: "INVALID",
        qty: 10,
        express: false,
      })
    ).toThrow("Invalid format: INVALID");
  });

  it("should calculate introligatornia: gilotyna", () => {
    const result = quoteIntroligatornia({
      serviceId: "gilotyna",
      qty: 10,
      express: false,
    });
    expect(result.totalPrice).toBe(0.7);
  });

  it("should ignore express for introligatornia", () => {
    const result = quoteIntroligatornia({
      serviceId: "bigowanie",
      qty: 2,
      express: true,
    });
    // 2 * 0.5 = 1.0 (bez dopłaty express)
    expect(result.totalPrice).toBe(1.0);
  });

  it("should throw for invalid introligatornia service", () => {
    expect(() =>
      quoteIntroligatornia({
        serviceId: "invalid",
        qty: 1,
        express: false,
      })
    ).toThrow();
  });

  it("should calculate introligatornia: dziurkowanie powyzej 20 kartek", () => {
    const result = quoteIntroligatornia({
      serviceId: "dziurkowanie-powyzej-20",
      qty: 10,
      express: false,
    });
    expect(result.totalPrice).toBe(0.5);
  });

  it("should support legacy id for dziurkowanie service", () => {
    const result = quoteIntroligatornia({
      serviceId: "druk-powyzej-20",
      qty: 10,
      express: false,
    });
    expect(result.serviceId).toBe("dziurkowanie-powyzej-20");
    expect(result.totalPrice).toBe(0.5);
  });
});

describe("Laminowanie — materiał relatywny do bazy STATYCZNEJ z nadpisaną ceną", () => {
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  function stubStorage(seed: Record<string, number>) {
    const stored: Record<string, string> = { [PRICES_STORAGE_KEY]: JSON.stringify(seed) };
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored[k] ?? null,
      setItem: (k: string, v: string) => {
        stored[k] = String(v);
      },
      removeItem: (k: string) => {
        delete stored[k];
      },
    });
  }

  it("format: mirroruje cenę NADPISANĄ dla A3 (1-50 szt), nie surową z prices.json", () => {
    stubStorage({ "laminowanie-a3-1-50": 999 });

    const derivedId = "pochodny-od-a3";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("laminowanieFormat", derivedId),
        categoryId: "laminowanieFormat",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "Pochodny",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        materialPriceFormula: { baseMaterialId: "a3", op: "percent", value: 10 },
      },
    ]);

    const result = quoteLaminowanie({ format: derivedId, qty: 1, express: false });

    expect(result.tierPrice).toBe(Math.round(999 * 1.1 * 100) / 100);
  });

  it("introligatornia: mirroruje cenę NADPISANĄ dla 'gilotyna', nie surową z prices.json", () => {
    stubStorage({ "laminowanie-intro-gilotyna": 999 });

    const derivedId = "pochodny-od-gilotyna";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("laminowanieIntro", derivedId),
        categoryId: "laminowanieIntro",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "Pochodny",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        materialPriceFormula: { baseMaterialId: "gilotyna", op: "percent", value: 10 },
      },
    ]);

    const result = quoteIntroligatornia({ serviceId: derivedId, qty: 1, express: false });

    expect(result.unitPrice).toBe(Math.round(999 * 1.1 * 100) / 100);
  });
});

describe("Laminowanie — dopłaty globalne (core/dynamicSurcharges.ts)", () => {
  let storage: Record<string, string> = {};

  function stubStorage(): void {
    storage = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
      clear: () => {
        storage = {};
      },
    });
  }

  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("quoteLaminowanie: dopłata +40% dolicza się do totalPrice", () => {
    stubStorage();
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["laminowanie"])]);
    setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);

    const base = quoteLaminowanie({ format: "A3", qty: 10, express: false });
    const withSurcharge = quoteLaminowanie({
      format: "A3",
      qty: 10,
      express: false,
      checkedSurchargeIds: ["dwustronne"],
    });
    expect(withSurcharge.totalPrice).toBeCloseTo(base.totalPrice * 1.4, 2);
  });

  it("quoteIntroligatornia: dopłata +40% dolicza się do totalPrice", () => {
    stubStorage();
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["laminowanie"])]);
    setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);

    const services = quoteIntroligatornia;
    const base = services({ serviceId: "gilotyna", qty: 1, express: false });
    const withSurcharge = services({
      serviceId: "gilotyna",
      qty: 1,
      express: false,
      checkedSurchargeIds: ["dwustronne"],
    });
    expect(withSurcharge.totalPrice).toBeCloseTo(base.totalPrice * 1.4, 2);
  });
});

describe("Foliowanie — cena/szt wg przedziału skokowego (categories/laminowanie.ts)", () => {
  function stubStorage(seed: Record<string, number>) {
    const stored: Record<string, string> = { [PRICES_STORAGE_KEY]: JSON.stringify(seed) };
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored[k] ?? null,
      setItem: (k: string, v: string) => {
        stored[k] = String(v);
      },
      removeItem: (k: string) => {
        delete stored[k];
      },
      clear: () => {
        for (const k of Object.keys(stored)) delete stored[k];
      },
    });
  }

  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  // Progi: do 5 szt → 5,00/szt; do 10 szt → 4,50/szt.
  const TWO_TIERS = { "laminowanie-foliowanie-5": 5, "laminowanie-foliowanie-10": 4.5 };

  it("getFoliowanieTiers: sortuje rosnąco i pomija klucze spoza prefiksu", () => {
    stubStorage({
      "laminowanie-foliowanie-10": 4.5,
      "laminowanie-foliowanie-5": 5,
      "laminowanie-a3-1-50": 7,
      "laminowanie-foliowanie-abc": 3,
    });
    expect(getFoliowanieTiers()).toEqual([
      { qty: 5, unitPrice: 5 },
      { qty: 10, unitPrice: 4.5 },
    ]);
  });

  it("granica 5/6: qty=5 → próg do 5 (5,00/szt); qty=6 → próg do 10 (4,50/szt)", () => {
    stubStorage(TWO_TIERS);
    const q5 = quoteFoliowanie({ qty: 5 });
    const q6 = quoteFoliowanie({ qty: 6 });
    expect(q5).not.toBeNull();
    expect(q5!.unitPrice).toBe(5);
    expect(q5!.tierQty).toBe(5);
    expect(q5!.totalPrice).toBe(25);
    expect(q6!.unitPrice).toBe(4.5);
    expect(q6!.tierQty).toBe(10);
    expect(q6!.totalPrice).toBe(27);
  });

  it("granica 10/11: qty=10 → ostatni próg; qty=11 → poza przedziałami = null", () => {
    stubStorage(TWO_TIERS);
    const q10 = quoteFoliowanie({ qty: 10 });
    expect(q10!.unitPrice).toBe(4.5);
    expect(q10!.totalPrice).toBe(45);
    expect(quoteFoliowanie({ qty: 11 })).toBeNull();
  });

  it("brak zdefiniowanych progów → null", () => {
    stubStorage({});
    expect(quoteFoliowanie({ qty: 5 })).toBeNull();
    expect(getFoliowanieTiers()).toEqual([]);
  });

  it("D-102: cena ≤ 0 pomija próg (nigdy 0,00 zł)", () => {
    stubStorage({ "laminowanie-foliowanie-5": 0, "laminowanie-foliowanie-10": 4.5 });
    expect(getFoliowanieTiers()).toEqual([{ qty: 10, unitPrice: 4.5 }]);
    // qty=5 wpada teraz w próg „do 10", bo próg „do 5" (cena 0) jest pominięty
    expect(quoteFoliowanie({ qty: 5 })!.unitPrice).toBe(4.5);
    // same zera → brak progów → null
    stubStorage({ "laminowanie-foliowanie-5": 0 });
    expect(quoteFoliowanie({ qty: 5 })).toBeNull();
  });

  it("ilość ≤ 0 → null", () => {
    stubStorage(TWO_TIERS);
    expect(quoteFoliowanie({ qty: 0 })).toBeNull();
    expect(quoteFoliowanie({ qty: -3 })).toBeNull();
  });

  it("dopłata globalna +40% dolicza się; brak EXPRESS", () => {
    stubStorage(TWO_TIERS);
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["laminowanie"])]);
    setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);

    const base = quoteFoliowanie({ qty: 5 });
    const withSurcharge = quoteFoliowanie({ qty: 5, checkedSurchargeIds: ["dwustronne"] });
    expect(withSurcharge!.totalPrice).toBeCloseTo(base!.totalPrice * 1.4, 2);
  });
});
