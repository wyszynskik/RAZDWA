import { describe, it, expect, afterEach, vi } from "vitest";
import { calculateCanvas } from "../src/categories/canvas";
import { buildMaterialAssignmentKey, materialTierKeyPrefix } from "../src/core/dynamicMaterials";
import { MATERIAL_ASSIGNMENT_PREFIX } from "../src/core/variantKeys";
import {
  setVariantDefinitions,
  setPrice,
  resetPrices,
  type VariantDefinition,
} from "../src/services/priceService";

/**
 * Strażnik „zero zmian kwot": snapshot wyliczony na origin/main PRZED zmianą
 * etykiet/widoczności rozmiarów Canvas — gałąź musi dać identyczne liczby.
 */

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

const STATIC_SIZES = ["50x30", "50x40", "70x50", "100x70", "120x80"];

describe("Canvas — regresja kwot (snapshot z origin/main)", () => {
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("formaty statyczne framed/unframed × qty {1,3} + m² 0,5 + dynamiczny 80x50 bez oprawy (150 zł)", () => {
    stubStorage();
    const row: VariantDefinition = {
      key: buildMaterialAssignmentKey("canvasUnframed", "80x50"),
      categoryId: "canvasUnframed",
      subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
      subgroupLabel: "",
      label: "80x50",
      legend: "",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    setVariantDefinitions([row]);
    setPrice(`defaultPrices.${materialTierKeyPrefix("canvasUnframed", "80x50")}1+`, 150);

    const out: Record<string, unknown> = {};
    for (const modeId of ["framed", "unframed"] as const) {
      for (const formatId of [...STATIC_SIZES, "80x50"]) {
        if (modeId === "framed" && formatId === "80x50") continue;
        for (const quantity of [1, 3]) {
          const r = calculateCanvas({ modeId, formatId, quantity, express: false });
          out[`${modeId}-${formatId}-q${quantity}`] = [r.totalPrice, r.formatLabel];
        }
      }
    }
    for (const quantity of [1, 3]) {
      const r = calculateCanvas({
        modeId: "m2-unframed",
        quantity,
        widthMm: 1000,
        heightMm: 500,
        express: false,
      });
      out[`m2-0.5-q${quantity}`] = [r.totalPrice, r.formatLabel];
    }
    expect(out).toMatchInlineSnapshot(`
      {
        "framed-100x70-q1": [
          210,
          "70x100",
        ],
        "framed-100x70-q3": [
          630,
          "70x100",
        ],
        "framed-120x80-q1": [
          250,
          "80x120",
        ],
        "framed-120x80-q3": [
          750,
          "80x120",
        ],
        "framed-50x30-q1": [
          69,
          "30x50",
        ],
        "framed-50x30-q3": [
          207,
          "30x50",
        ],
        "framed-50x40-q1": [
          78,
          "50x40",
        ],
        "framed-50x40-q3": [
          234,
          "50x40",
        ],
        "framed-70x50-q1": [
          120,
          "50x70",
        ],
        "framed-70x50-q3": [
          360,
          "50x70",
        ],
        "m2-0.5-q1": [
          90,
          "Sam wydruk (m2)",
        ],
        "m2-0.5-q3": [
          270,
          "Sam wydruk (m2)",
        ],
        "unframed-100x70-q1": [
          130,
          "70x100",
        ],
        "unframed-100x70-q3": [
          390,
          "70x100",
        ],
        "unframed-120x80-q1": [
          172,
          "80x120",
        ],
        "unframed-120x80-q3": [
          516,
          "80x120",
        ],
        "unframed-50x30-q1": [
          32,
          "30x50",
        ],
        "unframed-50x30-q3": [
          96,
          "30x50",
        ],
        "unframed-50x40-q1": [
          36,
          "50x40",
        ],
        "unframed-50x40-q3": [
          108,
          "50x40",
        ],
        "unframed-70x50-q1": [
          63,
          "50x70",
        ],
        "unframed-70x50-q3": [
          189,
          "50x70",
        ],
        "unframed-80x50-q1": [
          150,
          "80x50",
        ],
        "unframed-80x50-q3": [
          450,
          "80x50",
        ],
      }
    `);
  });
});
