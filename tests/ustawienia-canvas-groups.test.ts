import { describe, it, expect } from "vitest";
import {
  getCategoryKeys,
  getCategorySectionTitle,
  parseCanvasWizardSize,
} from "../src/ui/views/ustawienia";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import type { PriceCategory } from "../src/core/productCat";

function categoryById(id: string): PriceCategory {
  const found = BASE_PRICE_CATEGORIES.find((c) => c.id === id);
  if (!found) throw new Error(`Brak kategorii ${id} w BASE_PRICE_CATEGORIES`);
  return found;
}

function headerSequence(keys: string[], titleOf: (key: string) => string): string[] {
  const sequence: string[] = [];
  let previous: string | null = null;
  for (const key of keys) {
    const title = titleOf(key);
    if (title !== previous) sequence.push(title);
    previous = title;
  }
  return sequence;
}

describe("parseCanvasWizardSize", () => {
  it("akceptuje x i ×, z lub bez spacji", () => {
    expect(parseCanvasWizardSize("60x40")).toEqual({ materialId: "60x40", w: 60, h: 40 });
    expect(parseCanvasWizardSize("60×40")).toEqual({ materialId: "60x40", w: 60, h: 40 });
    expect(parseCanvasWizardSize("60 x 40")).toEqual({ materialId: "60x40", w: 60, h: 40 });
    expect(parseCanvasWizardSize(" 60X40 ")).toEqual({ materialId: "60x40", w: 60, h: 40 });
  });

  it("odrzuca inne separatory i wartości niepoprawne", () => {
    expect(parseCanvasWizardSize("60-40")).toBeNull();
    expect(parseCanvasWizardSize("60")).toBeNull();
    expect(parseCanvasWizardSize("0x40")).toBeNull();
    expect(parseCanvasWizardSize("")).toBeNull();
  });
});

describe("Canvas — dwie grupy Z OPRAWĄ / BEZ OPRAWY (ustawienia.ts)", () => {
  it("statyczne + dynamiczny rozmiar (kreator) + własny rozmiar → dokładnie 2 nagłówki, rozmiary rosnąco, własny rozmiar na końcu grupy", () => {
    const prices: Record<string, number> = {
      "canvas-framed-50x30": 69,
      "canvas-framed-120x80": 250,
      // Dynamiczny rozmiar dodany przez kreator "Dodaj rozmiar" — sufiks progu
      // (buildTierSuffix) na końcu, powierzchnia 60*40=2400 mieści się między
      // 50x30 (1500) i 120x80 (9600).
      "canvas-framed-60x40-1+": 95,
      "canvas-framed-custom-m2": 180,
      "canvas-framed-custom-border": 0.22,
      "canvas-unframed-50x30": 32,
      "canvas-unframed-120x80": 172,
      "canvas-m2-unframed": 180,
    };

    const category = categoryById("canvas");
    const keys = getCategoryKeys(prices, category);
    const titleOf = (key: string) => getCategorySectionTitle(category, key);
    const sequence = headerSequence(keys, titleOf);

    expect(sequence).toEqual(["CANVAS Z OPRAWĄ", "CANVAS BEZ OPRAWY"]);

    const framedKeys = keys.filter((k) => k.startsWith("canvas-framed-"));
    expect(framedKeys).toEqual([
      "canvas-framed-50x30",
      "canvas-framed-60x40-1+",
      "canvas-framed-120x80",
      "canvas-framed-custom-border",
      "canvas-framed-custom-m2",
    ]);

    const unframedKeys = keys.filter(
      (k) => k.startsWith("canvas-unframed-") || k === "canvas-m2-unframed"
    );
    expect(unframedKeys).toEqual([
      "canvas-unframed-50x30",
      "canvas-unframed-120x80",
      "canvas-m2-unframed",
    ]);
  });
});
