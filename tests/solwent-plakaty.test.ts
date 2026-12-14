import { describe, it, expect, afterEach, vi } from "vitest";
import { calculateSolwentPlakaty } from "../src/categories/solwent-plakaty";
import {
  buildMaterialAssignmentKey,
  materialTierKeyPrefix,
  getCombinedMaterials,
} from "../src/core/dynamicMaterials";
import { getPrice } from "../src/services/priceService";
import { MATERIAL_ASSIGNMENT_PREFIX } from "../src/core/variantKeys";
import {
  setVariantDefinitions,
  setPrice,
  resetPrices,
  PRICES_STORAGE_KEY,
} from "../src/services/priceService";
import { buildSurchargeVariant, surchargeRateKey } from "../src/core/dynamicSurcharges";

describe("Solwent Plakaty Category E2E", () => {
  const material = "Papier 150g półmat";

  it("should handle minimalka (0.5m2 -> 1m2@65zł)", () => {
    const result = calculateSolwentPlakaty({ areaM2: 0.5, material });
    expect(result.effectiveQuantity).toBe(1);
    expect(result.tierPrice).toBe(65);
    expect(result.totalPrice).toBe(65);
  });

  it("should handle 3m2 -> 3@65zł", () => {
    const result = calculateSolwentPlakaty({ areaM2: 3, material });
    expect(result.effectiveQuantity).toBe(3);
    expect(result.tierPrice).toBe(65);
    expect(result.totalPrice).toBe(195);
  });

  it("should handle 4m2 -> 4@60zł", () => {
    const result = calculateSolwentPlakaty({ areaM2: 4, material });
    expect(result.effectiveQuantity).toBe(4);
    expect(result.tierPrice).toBe(60);
    expect(result.totalPrice).toBe(240);
  });

  it("should apply express modifier (+20%)", () => {
    const result = calculateSolwentPlakaty({ areaM2: 1, material, express: true });
    expect(result.totalPrice).toBe(78); // 65 * 1.2
  });

  it("should calculate blockout 200g satyna from CSV-backed runtime data", () => {
    const result = calculateSolwentPlakaty({ areaM2: 4, material: "Papier BLOCKOUT 200g satyna" });
    expect(result.effectiveQuantity).toBe(4);
    expect(result.tierPrice).toBe(75);
    expect(result.totalPrice).toBe(300);
  });
});

describe("Solwent Plakaty — materiał dodany dynamicznie (dynamicMaterials.ts)", () => {
  let storage: Record<string, string> = {};

  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("calculateSolwentPlakaty liczy nowy materiał dodany przez panel 'Dodaj materiał'", () => {
    storage = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });

    const materialId = "nowy-material-testowy";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("solwentPlakaty", materialId),
        categoryId: "solwentPlakaty",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "Nowy materiał testowy",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    const prefix = materialTierKeyPrefix("solwentPlakaty", materialId);
    setPrice(`defaultPrices.${prefix}1-3`, 40);

    const result = calculateSolwentPlakaty({ areaM2: 2, material: materialId });

    expect(result.tierPrice).toBe(40);
    expect(result.totalPrice).toBe(80);
  });

  it("materiał relatywny do '150g' mirroruje cenę NADPISANĄ przez panel ustawień, nie surową z prices.json", () => {
    storage = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });
    storage[PRICES_STORAGE_KEY] = JSON.stringify({ "solwent-150g-1-3": 999 });

    const derivedId = "pochodny-od-150g";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("solwentPlakaty", derivedId),
        categoryId: "solwentPlakaty",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "Pochodny",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        materialPriceFormula: { baseMaterialId: "150g", op: "percent", value: 10 },
      },
    ]);

    const result = calculateSolwentPlakaty({ areaM2: 1, material: derivedId });

    expect(result.tierPrice).toBe(Math.round(999 * 1.1 * 100) / 100);
  });

  it("dopłata globalna (Dwustronne +40%) dolicza się do totalPrice", () => {
    storage = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });

    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["solwent"])]);
    setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);

    const material = "Papier 150g półmat";
    const base = calculateSolwentPlakaty({ areaM2: 1, material });
    const withSurcharge = calculateSolwentPlakaty({
      areaM2: 1,
      material,
      checkedSurchargeIds: ["dwustronne"],
    });
    expect(withSurcharge.totalPrice).toBeCloseTo(base.totalPrice * 1.4, 2);
  });
});

describe("solwent-plakaty — źródło stawki EXPRESS (D-105/PR-5)", () => {
  afterEach(() => {
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("stawka EXPRESS pochodzi z globalnego modifier-express (0.3 → +30%)", () => {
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

    const result = calculateSolwentPlakaty({
      areaM2: 1,
      material: "Papier 150g półmat",
      express: true,
    });
    // 65 * 1.3 = 84.5
    expect(result.totalPrice).toBe(84.5);
  });
});

describe("solwent-plakaty — polskie znaki w etykietach (bez mojibake)", () => {
  // Sekwencje-sygnatury mojibake UTF-8-jako-CP1250/Latin1 (zapisane jako \u,
  // żeby plik testu był odporny na kodowanie). NIE zawiera poprawnych liter
  // polskich (ł=ł, ó=ó itd.), tylko znaki, które w poprawnym PL
  // nie występują: Ã Ä Å Â Ă Ĺ oraz ‚ (dolny cudzysłów z rozbicia ł).
  const MOJIBAKE = /[ÃÄÅÂĂĹ‚]/;

  it("nazwy materiałów solwentu są poprawne i wolne od mojibake", () => {
    const names = (getPrice("solwentPlakaty")?.materials ?? []).map((m: any) => m.name);
    expect(names).toContain("Papier 150g półmat");
    expect(names).toContain("Papier 200g połysk");
    for (const n of names) {
      expect(n, `mojibake w nazwie: ${JSON.stringify(n)}`).not.toMatch(MOJIBAKE);
    }
  });

  it("legenda (getCombinedMaterials) nie zawiera sekwencji mojibake", () => {
    const mats = getCombinedMaterials("solwentPlakaty");
    for (const m of mats) {
      expect(m.name, `mojibake w legendzie: ${JSON.stringify(m.name)}`).not.toMatch(MOJIBAKE);
    }
  });

  it("kwoty bez zmian: cena po id == cena po poprawnej nazwie (1/3/10 m²)", () => {
    for (const areaM2 of [1, 3, 10]) {
      const byId = calculateSolwentPlakaty({ areaM2, material: "150g" });
      const byName = calculateSolwentPlakaty({ areaM2, material: "Papier 150g półmat" });
      expect(byName.totalPrice).toBe(byId.totalPrice);
      expect(byName.totalPrice).toBeGreaterThan(0);
    }
  });
});
