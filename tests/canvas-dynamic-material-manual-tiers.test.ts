import { describe, it, expect, afterEach, vi } from "vitest";
import { getCanvasMaterials } from "../src/categories/canvas";
import { getPrice } from "../src/services/priceService";
import { buildMaterialAssignmentKey, materialTierKeyPrefix } from "../src/core/dynamicMaterials";
import { MATERIAL_ASSIGNMENT_PREFIX } from "../src/core/variantKeys";
import {
  setVariantDefinitions,
  setPrice,
  resetPrices,
  type VariantDefinition,
} from "../src/services/priceService";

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

describe("REPRO: manual (non-relative) dynamic material on canvasFramed via getCanvasMaterials", () => {
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("framed: newly added manual-tier material appears in getCanvasMaterials('framed', mode)", () => {
    stubStorage();
    const materialId = "nowy-rozmiar-80x60";
    const row: VariantDefinition = {
      key: buildMaterialAssignmentKey("canvasFramed", materialId),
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
    };
    setVariantDefinitions([row]);
    const prefix = materialTierKeyPrefix("canvasFramed", materialId);
    setPrice(`defaultPrices.${prefix}1+`, 350);

    const canvasData = getPrice("canvas") as any;
    const framedMode = canvasData.modes.find((m: any) => m.id === "framed");

    const materials = getCanvasMaterials("framed", framedMode);
    const found = materials.find((m) => m.id === materialId);

    expect(found).toBeDefined();
    expect(found!.tiers[0].price).toBe(350);
  });

  it("unframed: SAME flow for comparison (should behave identically)", () => {
    stubStorage();
    const materialId = "nowy-rozmiar-80x60-unf";
    const row: VariantDefinition = {
      key: buildMaterialAssignmentKey("canvasUnframed", materialId),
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
    };
    setVariantDefinitions([row]);
    const prefix = materialTierKeyPrefix("canvasUnframed", materialId);
    setPrice(`defaultPrices.${prefix}1+`, 300);

    const canvasData = getPrice("canvas") as any;
    const unframedMode = canvasData.modes.find((m: any) => m.id === "unframed");

    const materials = getCanvasMaterials("unframed", unframedMode);
    const found = materials.find((m) => m.id === materialId);

    expect(found).toBeDefined();
    expect(found!.tiers[0].price).toBe(300);
  });
});
