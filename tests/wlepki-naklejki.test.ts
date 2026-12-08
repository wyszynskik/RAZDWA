import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  calculateWlepki,
  calculateWlepkiSzt,
  resolveDynamicWlepkiM2UnitPrice,
} from "../src/categories/wlepki-naklejki";
import { buildMaterialAssignmentKey, materialTierKeyPrefix } from "../src/core/dynamicMaterials";
import { MATERIAL_ASSIGNMENT_PREFIX, buildTierSuffix } from "../src/core/variantKeys";
import {
  setVariantDefinitions,
  resetPrices,
  setPrice,
  PRICES_STORAGE_KEY,
  type VariantDefinition,
} from "../src/services/priceService";
import { buildSurchargeVariant, surchargeRateKey } from "../src/core/dynamicSurcharges";

describe("Wlepki / Naklejki Category", () => {
  it("should calculate Folia biała po obrysie 1-5m2 at 67zł/m2", () => {
    const result = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 2,
      modifiers: [],
    });
    expect(result.tierPrice).toBe(67);
    expect(result.totalPrice).toBe(134);
  });

  it("should apply mocny klej +12%", () => {
    const result = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 1,
      modifiers: ["mocny_klej"],
    });
    // 67 * 1.12 = 75.04
    expect(result.totalPrice).toBeCloseTo(75.04);
  });

  it("should handle express +20%", () => {
    const result = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 1,
      modifiers: [],
      express: true,
    });
    // 67 * 1.20 = 80.40
    expect(result.totalPrice).toBeCloseTo(80.4);
  });

  it("should apply fixed modifiers (arkusze +2zł/m2)", () => {
    const result = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 1,
      modifiers: ["arkusze"],
    });
    // 67 + 2 = 69
    expect(result.totalPrice).toBe(69);
  });

  it("should apply both percent and fixed modifiers correctly", () => {
    const result = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 1,
      modifiers: ["mocny_klej", "pojedyncze"],
    });
    // (67 * 1.12) + 10 = 75.04 + 10 = 85.04
    expect(result.totalPrice).toBeCloseTo(85.04);
  });

  it("should enforce minimalka 1m2", () => {
    const result = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 0.5,
      modifiers: [],
    });
    // 1m2 * 67 = 67
    expect(result.totalPrice).toBe(67);
  });

  it("should handle Polipropylen tiers", () => {
    const result = calculateWlepki({
      groupId: "wlepki_polipropylen",
      area: 12,
      modifiers: [],
    });
    // 12m2 * 42 = 504
    expect(result.tierPrice).toBe(42);
    expect(result.totalPrice).toBe(504);
  });

  it("should calculate sztukowe papier SRA3", () => {
    const result = calculateWlepkiSzt({ tableId: "papier-sra3", qty: 3 });
    expect(result.unitPrice).toBe(29);
    expect(result.totalPrice).toBe(29);
  });

  it("should calculate sztukowe with nearest higher threshold", () => {
    const result = calculateWlepkiSzt({ tableId: "folia-sra3", qty: 11 });
    // next threshold is 15
    expect(result.chargedQty).toBe(15);
    expect(result.totalPrice).toBe(295);
  });

  it("should apply express in sztukowe mode", () => {
    const result = calculateWlepkiSzt({ tableId: "plotowane-folia", qty: 1, express: true });
    // 50 * 1.2 = 60
    expect(result.totalPrice).toBe(60);
  });
});

describe("Wlepki/Naklejki — materiał relatywny do bazy STATYCZNEJ z nadpisaną ceną", () => {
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

  it("grupa m²: mirroruje cenę NADPISANĄ dla 'wlepki_obrys_folia' (1-5 m²), nie surową z prices.json", () => {
    stubStorage({ "wlepki-obrys-folia-1-5": 999 });

    const derivedId = "pochodny-od-obrys-folia";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("wlepkiM2", derivedId),
        categoryId: "wlepkiM2",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "Pochodny",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        materialPriceFormula: { baseMaterialId: "wlepki_obrys_folia", op: "percent", value: 10 },
      },
    ]);

    const result = calculateWlepki({ groupId: derivedId, area: 2, modifiers: [] });

    expect(result.tierPrice).toBe(Math.round(999 * 1.1 * 100) / 100);
  });

  it("tabela szt: mirroruje cenę NADPISANĄ dla 'papier-sra3' (qty 3), nie surową z prices.json", () => {
    stubStorage({ "wlepki-szt-papier-sra3-3": 999 });

    const derivedId = "pochodny-od-papier-sra3";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("wlepkiSzt", derivedId),
        categoryId: "wlepkiSzt",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "Pochodny",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        materialPriceFormula: { baseMaterialId: "papier-sra3", op: "percent", value: 10 },
      },
    ]);

    const result = calculateWlepkiSzt({ tableId: derivedId, qty: 3 });

    expect(result.unitPrice).toBe(Math.round(999 * 1.1 * 100) / 100);
  });
});

describe("Wlepki — dopłaty globalne (core/dynamicSurcharges.ts)", () => {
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

  it("m²: dopłata +40% dolicza się do totalPrice (grupa statyczna)", () => {
    stubStorage();
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["wlepki"])]);
    setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);

    const base = calculateWlepki({ groupId: "wlepki_obrys_folia", area: 2, modifiers: [] });
    const withSurcharge = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 2,
      modifiers: [],
      checkedSurchargeIds: ["dwustronne"],
    });
    expect(base.totalPrice).not.toBeNull();
    expect(withSurcharge.totalPrice).toBeCloseTo((base.totalPrice as number) * 1.4, 2);
  });

  it("szt: dopłata +10% (Łatwo usuwalny klej, przykładowa) dolicza się do totalPrice", () => {
    stubStorage();
    setVariantDefinitions([buildSurchargeVariant("latwy-klej", "Łatwo usuwalny klej", ["wlepki"])]);
    setPrice("defaultPrices." + surchargeRateKey("latwy-klej"), 0.1);

    const base = calculateWlepkiSzt({ tableId: "papier-sra3", qty: 3 });
    const withSurcharge = calculateWlepkiSzt({
      tableId: "papier-sra3",
      qty: 3,
      checkedSurchargeIds: ["latwy-klej"],
    });
    expect(withSurcharge.totalPrice).toBeCloseTo((base.totalPrice as number) * 1.1, 2);
  });

  it("dopłata nieprzypisana do wlepki jest ignorowana", () => {
    stubStorage();
    setVariantDefinitions([buildSurchargeVariant("inna", "Inna", ["dyplomy"])]);
    setPrice("defaultPrices." + surchargeRateKey("inna"), 0.5);

    const base = calculateWlepki({ groupId: "wlepki_obrys_folia", area: 2, modifiers: [] });
    const result = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 2,
      modifiers: [],
      checkedSurchargeIds: ["inna"],
    });
    expect(result.totalPrice).toBe(base.totalPrice);
  });
});

describe("Wlepki m² — źródło stawki EXPRESS (D-105/PR-5)", () => {
  afterEach(() => {
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("stawka EXPRESS z globalnego modifier-express, nie wlepki-modifier-express (0.3 → +30%)", () => {
    const storage: Record<string, string> = {
      [PRICES_STORAGE_KEY]: JSON.stringify({ "modifier-express": 0.3 }),
    };
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });

    const result = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 1,
      modifiers: [],
      express: true,
    });
    // 67 * 1.3 = 87.1
    expect(result.totalPrice).toBeCloseTo(87.1);
  });
});

describe("Wlepki — dodawanie progów do dynamicznych grup m²/tabel szt. (D-215)", () => {
  // getVariantDefinitions/setVariantDefinitions (services/priceService.ts) są
  // CZYSTO localStorage-owe (brak fallbacku w pamięci) — środowisko testów
  // jest "node" (vitest.config.ts), więc bez stuba localStorage rejestracja
  // materiału dynamicznego po cichu nic by nie zapisała.
  let storage: Record<string, string> = {};

  beforeEach(() => {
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
  });

  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  function registerDynamicMaterial(categoryId: "wlepkiM2" | "wlepkiSzt", materialId: string): void {
    const def: VariantDefinition = {
      key: buildMaterialAssignmentKey(categoryId, materialId),
      categoryId,
      subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
      subgroupLabel: "",
      label: materialId,
      legend: "",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    setVariantDefinitions([def]);
  }

  function setM2Tier(materialId: string, min: number, max: number | null, price: number): void {
    const key = `${materialTierKeyPrefix("wlepkiM2", materialId)}${buildTierSuffix(min, max)}`;
    setPrice(`defaultPrices.${key}`, price);
  }

  function setSztTier(materialId: string, qty: number, price: number): void {
    const key = `${materialTierKeyPrefix("wlepkiSzt", materialId)}${buildTierSuffix(qty, null)}`;
    setPrice(`defaultPrices.${key}`, price);
  }

  describe("resolveDynamicWlepkiM2UnitPrice (funkcja czysta)", () => {
    const tiers = [
      { min: 5, max: 10, price: 40 },
      { min: 15, max: 25, price: 80 },
    ];

    it("w luce między dwoma progami: interpolacja liniowa", () => {
      // 40 + (80-40) * (7-10... patrz wzór: od max_A=10 do min_B=15
      // cena = 40 + (80-40) * (12-10)/(15-10) = 40 + 40*2/5 = 56
      expect(resolveDynamicWlepkiM2UnitPrice(tiers, 12)).toBeCloseTo(56, 6);
    });

    it("przed pierwszym progiem: null", () => {
      expect(resolveDynamicWlepkiM2UnitPrice(tiers, 2)).toBeNull();
    });

    it("za ostatnim progiem (zamkniętym): null", () => {
      expect(resolveDynamicWlepkiM2UnitPrice(tiers, 30)).toBeNull();
    });

    it("w granicach istniejącego progu: zwraca jego flat cenę, bez interpolacji", () => {
      expect(resolveDynamicWlepkiM2UnitPrice(tiers, 8)).toBe(40);
    });

    it("ostatni próg otwarty ('+'): nie blokuje po przekroczeniu", () => {
      const openTiers = [
        { min: 5, max: 10, price: 40 },
        { min: 15, max: null, price: 80 },
      ];
      expect(resolveDynamicWlepkiM2UnitPrice(openTiers, 1000)).toBe(80);
    });

    it("pusta tablica progów: null", () => {
      expect(resolveDynamicWlepkiM2UnitPrice([], 5)).toBeNull();
    });
  });

  describe("calculateWlepki — dynamiczna grupa m² (integracja)", () => {
    it("nowy próg dopisany do dynamicznej grupy liczy się od razu (bez cache)", () => {
      registerDynamicMaterial("wlepkiM2", "test-grupa-m2");
      setM2Tier("test-grupa-m2", 0, 10, 50);

      const before = calculateWlepki({ groupId: "test-grupa-m2", area: 5, modifiers: [] });
      expect(before.totalPrice).toBe(250); // 5 * 50

      setM2Tier("test-grupa-m2", 10, 20, 90);
      const after = calculateWlepki({ groupId: "test-grupa-m2", area: 15, modifiers: [] });
      expect(after.tierPrice).toBe(90);
      expect(after.totalPrice).toBe(1350); // 15 * 90
    });

    it("luka między progami: cena interpolowana, totalPrice = pole × cena interpolowana", () => {
      registerDynamicMaterial("wlepkiM2", "test-grupa-luka");
      setM2Tier("test-grupa-luka", 5, 10, 40);
      setM2Tier("test-grupa-luka", 15, 25, 80);

      const result = calculateWlepki({ groupId: "test-grupa-luka", area: 12, modifiers: [] });
      expect(result.tierPrice).toBeCloseTo(56, 6);
      expect(result.totalPrice).toBeCloseTo(12 * 56, 2);
    });

    it("brak ceny przed pierwszym progiem: totalPrice/basePrice/tierPrice = null, nie 0", () => {
      registerDynamicMaterial("wlepkiM2", "test-grupa-brak");
      setM2Tier("test-grupa-brak", 5, 10, 40);
      setM2Tier("test-grupa-brak", 15, 25, 80);

      const result = calculateWlepki({ groupId: "test-grupa-brak", area: 2, modifiers: [] });
      expect(result.totalPrice).toBeNull();
      expect(result.basePrice).toBeNull();
      expect(result.tierPrice).toBeNull();
    });

    it("brak ceny za ostatnim progiem (zamkniętym): totalPrice = null, nie 0", () => {
      registerDynamicMaterial("wlepkiM2", "test-grupa-brak2");
      setM2Tier("test-grupa-brak2", 5, 10, 40);
      setM2Tier("test-grupa-brak2", 15, 25, 80);

      const result = calculateWlepki({ groupId: "test-grupa-brak2", area: 100, modifiers: [] });
      expect(result.totalPrice).toBeNull();
    });
  });

  describe("calculateWlepkiSzt — dynamiczna tabela szt. (D-110, integracja)", () => {
    it("luka między dwoma punktami: interpolacja liniowa", () => {
      registerDynamicMaterial("wlepkiSzt", "test-tabela-luka");
      setSztTier("test-tabela-luka", 10, 50);
      setSztTier("test-tabela-luka", 50, 200);

      // 50 + (30-10)/(50-10) * (200-50) = 50 + 0.5*150 = 125
      const result = calculateWlepkiSzt({ tableId: "test-tabela-luka", qty: 30 });
      expect(result.totalPrice).toBeCloseTo(125, 2);
      expect(result.chargedQty).toBe(30);
    });

    it("powyżej ostatniego punktu: ekstrapolacja per sztukę (D-110), nigdy blokada", () => {
      registerDynamicMaterial("wlepkiSzt", "test-tabela-extra");
      setSztTier("test-tabela-extra", 10, 50);
      setSztTier("test-tabela-extra", 50, 200);

      // 100 * (200/50) = 400
      const result = calculateWlepkiSzt({ tableId: "test-tabela-extra", qty: 100 });
      expect(result.totalPrice).toBeCloseTo(400, 2);
    });

    it("poniżej pierwszego punktu: cena pierwszego punktu (D-110 clamp)", () => {
      registerDynamicMaterial("wlepkiSzt", "test-tabela-clamp");
      setSztTier("test-tabela-clamp", 10, 50);
      setSztTier("test-tabela-clamp", 50, 200);

      const result = calculateWlepkiSzt({ tableId: "test-tabela-clamp", qty: 3 });
      expect(result.totalPrice).toBeCloseTo(50, 2);
    });
  });

  describe("Regresja — fabryczne grupy m² i tabele szt. liczą się jak dotychczas", () => {
    it("3 fabryczne grupy m² niezmienione", () => {
      expect(
        calculateWlepki({ groupId: "wlepki_obrys_folia", area: 2, modifiers: [] }).totalPrice
      ).toBe(134);
      expect(
        calculateWlepki({ groupId: "wlepki_polipropylen", area: 12, modifiers: [] }).totalPrice
      ).toBe(504);
    });

    it("4 fabryczne tabele szt. niezmienione (zaokrąglenie w górę, nie interpolacja)", () => {
      expect(calculateWlepkiSzt({ tableId: "papier-sra3", qty: 3 }).totalPrice).toBe(29);
      expect(calculateWlepkiSzt({ tableId: "folia-sra3", qty: 11 }).chargedQty).toBe(15);
      expect(calculateWlepkiSzt({ tableId: "folia-sra3", qty: 11 }).totalPrice).toBe(295);
    });
  });
});
