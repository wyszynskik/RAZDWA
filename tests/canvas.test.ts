import { describe, it, expect, afterEach, vi } from "vitest";
import { calculateCanvas, getCanvasFormatOptions } from "../src/categories/canvas";
import { buildMaterialAssignmentKey } from "../src/core/dynamicMaterials";
import { MATERIAL_ASSIGNMENT_PREFIX, buildTierSuffix } from "../src/core/variantKeys";
import {
  resetPrices,
  setPrice,
  getPrice,
  setVariantDefinitions,
  PRICES_STORAGE_KEY,
} from "../src/services/priceService";
import { buildSurchargeVariant, surchargeRateKey } from "../src/core/dynamicSurcharges";

describe("Canvas / Płótno", () => {
  it("should calculate framed format by qty", () => {
    const result = calculateCanvas({
      modeId: "framed",
      formatId: "70x50",
      quantity: 2,
      express: false,
    });

    expect(result.totalPrice).toBe(240);
    expect(result.isCustom).toBe(false);
  });

  it("should calculate m2 unframed mode", () => {
    const result = calculateCanvas({
      modeId: "m2-unframed",
      quantity: 1,
      widthMm: 1000,
      heightMm: 500,
      express: false,
    });

    // 0.5 m2 * 180
    expect(result.totalPrice).toBe(90);
    expect(result.areaM2).toBe(0.5);
  });

  it("should return custom flag for custom format", () => {
    const result = calculateCanvas({
      modeId: "unframed",
      formatId: "custom",
      quantity: 1,
      express: false,
    });

    expect(result.isCustom).toBe(true);
    expect(result.totalPrice).toBe(0);
  });

  it("should apply express modifier", () => {
    const result = calculateCanvas({
      modeId: "unframed",
      formatId: "100x70",
      quantity: 1,
      express: true,
    });

    // 130 * 1.2
    expect(result.totalPrice).toBe(156);
  });

  it("should use the shared m2 rate for unframed custom size", () => {
    const stored: Record<string, string> = {};
    const previousLocalStorage = (globalThis as any).localStorage;
    const mockLocalStorage = {
      getItem: (key: string) => stored[key] ?? null,
      setItem: (key: string, value: string) => {
        stored[key] = value;
      },
      removeItem: (key: string) => {
        delete stored[key];
      },
    };

    (globalThis as any).localStorage = mockLocalStorage;
    try {
      setPrice("defaultPrices", { "canvas-m2-unframed": 222 });

      const result = calculateCanvas({
        modeId: "unframed",
        formatId: "custom",
        quantity: 1,
        widthMm: 1000,
        heightMm: 500,
        express: false,
      });

      expect(result.totalPrice).toBe(111);
      expect(result.tierPrice).toBe(111);
    } finally {
      if (previousLocalStorage === undefined) {
        delete (globalThis as any).localStorage;
      } else {
        (globalThis as any).localStorage = previousLocalStorage;
      }
      resetPrices();
    }
  });
});

describe("Canvas — materiał relatywny do formatu STATYCZNEGO z nadpisaną ceną", () => {
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("mirroruje cenę NADPISANĄ przez panel ustawień (format 70x50, framed), nie surową z prices.json", () => {
    const stored: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored[k] ?? null,
      setItem: (k: string, v: string) => {
        stored[k] = String(v);
      },
      removeItem: (k: string) => {
        delete stored[k];
      },
    });
    stored[PRICES_STORAGE_KEY] = JSON.stringify({ "canvas-framed-70x50": 999 });

    const derivedId = "pochodny-od-70x50";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("canvasFramed", derivedId),
        categoryId: "canvasFramed",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "Pochodny",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        materialPriceFormula: { baseMaterialId: "70x50", op: "percent", value: 10 },
      },
    ]);

    const result = calculateCanvas({
      modeId: "framed",
      formatId: derivedId,
      quantity: 1,
      express: false,
    });

    expect(result.totalPrice).toBe(Math.round(999 * 1.1 * 100) / 100);
  });

  it("dopłata globalna (Dwustronne +40%) dolicza się do totalPrice (format standardowy)", () => {
    const storage: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });

    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["canvas"])]);
    setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);

    const base = calculateCanvas({
      modeId: "framed",
      formatId: "70x50",
      quantity: 2,
      express: false,
    });
    const withSurcharge = calculateCanvas({
      modeId: "framed",
      formatId: "70x50",
      quantity: 2,
      express: false,
      checkedSurchargeIds: ["dwustronne"],
    });
    expect(withSurcharge.totalPrice).toBeCloseTo(base.totalPrice * 1.4, 2);
  });
});

describe("Canvas — źródło stawki EXPRESS (D-105/PR-5)", () => {
  afterEach(() => {
    resetPrices();
    vi.unstubAllGlobals();
  });

  function stubExpress(rate: number): void {
    const storage: Record<string, string> = {
      [PRICES_STORAGE_KEY]: JSON.stringify({ "modifier-express": rate }),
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
  }

  it("format (non-custom): modifier-express 0.3 → 130 × 1.3 = 169 zł", () => {
    stubExpress(0.3);
    const result = calculateCanvas({
      modeId: "unframed",
      formatId: "100x70",
      quantity: 1,
      express: true,
    });
    expect(result.totalPrice).toBe(169);
  });

  it("custom (literał 1.2 zastąpiony): modifier-express 0.3 → 111 × 1.3 = 144.3 zł", () => {
    const stored: Record<string, string> = {
      [PRICES_STORAGE_KEY]: JSON.stringify({ "canvas-m2-unframed": 222, "modifier-express": 0.3 }),
    };
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored[k] ?? null,
      setItem: (k: string, v: string) => {
        stored[k] = String(v);
      },
      removeItem: (k: string) => {
        delete stored[k];
      },
    });

    const result = calculateCanvas({
      modeId: "unframed",
      formatId: "custom",
      quantity: 1,
      widthMm: 1000,
      heightMm: 500,
      express: true,
    });
    expect(result.isCustom).toBe(true);
    expect(result.totalPrice).toBe(144.3);
  });
});

describe("Canvas — nowy rozmiar w dwóch grupach (z oprawą / bez oprawy)", () => {
  function stubStorage(): Record<string, string> {
    const storage: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });
    return storage;
  }

  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("rozmiar dodany TYLKO do canvasFramed: available=true w framed, available=false w unframed", () => {
    stubStorage();
    const sizeId = "60x40";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("canvasFramed", sizeId),
        categoryId: "canvasFramed",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "60x40",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    setPrice("defaultPrices." + `canvas-framed-${sizeId}-${buildTierSuffix(1, null)}`, 150);

    const data = getPrice("canvas");
    const framedOptions = getCanvasFormatOptions("framed", data);
    const unframedOptions = getCanvasFormatOptions("unframed", data);

    const inFramed = framedOptions.find((o) => o.id === sizeId);
    const inUnframed = unframedOptions.find((o) => o.id === sizeId);

    expect(inFramed?.available).toBe(true);
    expect(inUnframed?.available).toBe(false);
    expect(inUnframed?.name).toBe("60x40");
  });

  it("blokada koszyka: rozmiar bez ceny w danym trybie nie da się wycenić (calculateCanvas rzuca)", () => {
    stubStorage();
    const sizeId = "60x40";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("canvasFramed", sizeId),
        categoryId: "canvasFramed",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "60x40",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    setPrice("defaultPrices." + `canvas-framed-${sizeId}-${buildTierSuffix(1, null)}`, 150);

    expect(() =>
      calculateCanvas({
        modeId: "unframed",
        formatId: sizeId,
        quantity: 1,
        express: false,
      })
    ).toThrow();
  });

  it("rozmiar dodany do OBU grup z różnymi cenami: każdy tryb liczy swoją cenę", () => {
    stubStorage();
    const sizeId = "80x60";
    setVariantDefinitions([
      {
        key: buildMaterialAssignmentKey("canvasFramed", sizeId),
        categoryId: "canvasFramed",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "80x60",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        key: buildMaterialAssignmentKey("canvasUnframed", sizeId),
        categoryId: "canvasUnframed",
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "80x60",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    setPrice("defaultPrices." + `canvas-framed-${sizeId}-${buildTierSuffix(1, null)}`, 200);
    setPrice("defaultPrices." + `canvas-unframed-${sizeId}-${buildTierSuffix(1, null)}`, 120);

    const data = getPrice("canvas");
    const framedOptions = getCanvasFormatOptions("framed", data);
    const unframedOptions = getCanvasFormatOptions("unframed", data);
    expect(framedOptions.find((o) => o.id === sizeId)?.available).toBe(true);
    expect(unframedOptions.find((o) => o.id === sizeId)?.available).toBe(true);

    const framedResult = calculateCanvas({
      modeId: "framed",
      formatId: sizeId,
      quantity: 1,
      express: false,
    });
    const unframedResult = calculateCanvas({
      modeId: "unframed",
      formatId: sizeId,
      quantity: 1,
      express: false,
    });

    expect(framedResult.totalPrice).toBe(200);
    expect(unframedResult.totalPrice).toBe(120);
  });

  it("regresja: 5 statycznych rozmiarów + canvas-m2-unframed bez zmian (brak nowych wariantów)", () => {
    stubStorage();
    const data = getPrice("canvas");
    const framedOptions = getCanvasFormatOptions("framed", data);
    const unframedOptions = getCanvasFormatOptions("unframed", data);

    const framedIds = framedOptions.map((o) => o.id).sort();
    const unframedIds = unframedOptions.map((o) => o.id).sort();

    expect(framedIds).toEqual(["100x70", "120x80", "50x30", "50x40", "70x50"]);
    expect(unframedIds).toEqual(["100x70", "120x80", "50x30", "50x40", "70x50"]);
    expect(framedOptions.every((o) => o.available)).toBe(true);
    expect(unframedOptions.every((o) => o.available)).toBe(true);

    // Statyczne formaty liczą się identycznie jak przed zmianą (brak nowych rozmiarów w drafcie).
    const framedResult = calculateCanvas({
      modeId: "framed",
      formatId: "70x50",
      quantity: 2,
      express: false,
    });
    expect(framedResult.totalPrice).toBe(240);
  });
});
