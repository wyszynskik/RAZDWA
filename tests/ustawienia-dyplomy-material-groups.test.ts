import { beforeEach, afterEach, describe, it, expect } from "vitest";
import {
  getCategoryKeys,
  getCategorySectionTitle,
  resolveDyplomyFormatGroup,
  resolveDyplomyPaperSubtitle,
} from "../src/ui/views/ustawienia";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import type { PriceCategory } from "../src/core/productCat";
import { setVariantDefinitions, type VariantDefinition } from "../src/services/priceService";

// Patrz tests/ustawienia-vouchery-material-groups.test.ts — ten sam mock,
// wymagany bo getVariantDefinitions()/setVariantDefinitions() czytają/piszą
// localStorage, który w środowisku "node" nie istnieje domyślnie.
const mockStorage: Record<string, string> = {};

function categoryById(id: string): PriceCategory {
  const found = BASE_PRICE_CATEGORIES.find((c) => c.id === id);
  if (!found) throw new Error(`Brak kategorii ${id} w BASE_PRICE_CATEGORIES`);
  return found;
}

function variant(
  partial: Partial<VariantDefinition> & { key: string; categoryId: string }
): VariantDefinition {
  const now = "2026-12-01T00:00:00.000Z";
  return {
    subcategoryPrefix: partial.key,
    subgroupLabel: "",
    label: "",
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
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
});

afterEach(() => {
  setVariantDefinitions([]);
  delete (globalThis as any).localStorage;
});

describe("resolveDyplomyFormatGroup / resolveDyplomyPaperSubtitle (jednostkowo)", () => {
  it("materialSizeOptions {250g, a4} (tabela papieru) → format A4, papier KREDA 250G", () => {
    const key = "dyplomy-cokolwiek-tabela-5";
    setVariantDefinitions([
      variant({
        key,
        categoryId: "dyplomy",
        materialSizeOptions: [{ material: "250g", size: "a4" }],
      }),
    ]);
    expect(resolveDyplomyFormatGroup("dyplomy", key)).toBe("A4");
    expect(resolveDyplomyPaperSubtitle("dyplomy", key)).toContain("KREDA 250G");
  });

  it("dyplomy-papier-a5-kreda-350-10+ (dynamicMaterials) → format A5, papier KREDA 350G", () => {
    const key = "dyplomy-papier-a5-kreda-350-10+";
    expect(resolveDyplomyFormatGroup("dyplomy", key)).toBe("A5");
    expect(resolveDyplomyPaperSubtitle("dyplomy", key)).toContain("KREDA 350G");
  });

  it("token A4 w etykiecie podgrupy custom bez materialSizeOptions → format A4", () => {
    const key = "dyplomy-recznie-a4-1";
    setVariantDefinitions([
      variant({
        key,
        categoryId: "dyplomy",
        subcategoryPrefix: "dyplomy-recznie-a4-",
        subgroupLabel: "Ręcznie A4 satyna",
      }),
    ]);
    expect(resolveDyplomyFormatGroup("dyplomy", key)).toBe("A4");
    expect(resolveDyplomyPaperSubtitle("dyplomy", key)).toContain("SATYNA");
  });

  it("dyplomy-qty-10 (stary płaski cennik) → FLAT", () => {
    expect(resolveDyplomyFormatGroup("dyplomy", "dyplomy-qty-10")).toBe("FLAT");
  });

  it("klucz bez żadnego rozpoznawalnego tokenu → OTHER", () => {
    expect(resolveDyplomyFormatGroup("dyplomy", "dyplomy-xyz-1")).toBe("OTHER");
  });
});

describe("Dyplomy — grupowanie po formacie i papierze w tabeli Ustawień (ustawienia.ts)", () => {
  it("stary płaski cennik + progi papieru A4/A5 (dynamicMaterials) → nagłówki A5, A4, STARY CENNIK PŁASKI, każdy raz; progi rosnąco", () => {
    const prices: Record<string, number> = {
      "dyplomy-qty-1": 20,
      "dyplomy-qty-10": 40,
      "dyplomy-papier-a4-kreda-250-10+": 2.2,
      "dyplomy-papier-a4-kreda-250-1-9": 22,
      "dyplomy-papier-a5-kreda-250-1-9": 15,
    };

    const category = categoryById("dyplomy");
    const keys = getCategoryKeys(prices, category);
    const titleOf = (key: string) => getCategorySectionTitle(category, key);
    const sequence = headerSequence(keys, titleOf);

    expect(new Set(sequence).size).toBe(sequence.length);
    expect(sequence).toEqual([
      "DYPLOMY A5",
      "DYPLOMY A4",
      expect.stringContaining("STARY CENNIK PŁASKI"),
    ]);

    const a4PapierKeys = keys.filter((k) => k.startsWith("dyplomy-papier-a4-kreda-250-"));
    expect(a4PapierKeys).toEqual([
      "dyplomy-papier-a4-kreda-250-1-9",
      "dyplomy-papier-a4-kreda-250-10+",
    ]);

    const flatKeys = keys.filter((k) => /^dyplomy-qty-\d+$/.test(k));
    expect(flatKeys).toEqual(["dyplomy-qty-1", "dyplomy-qty-10"]);
  });
});

describe("Dyplomy Ekonomiczne — grupowanie po formacie (ustawienia.ts)", () => {
  it("A3, A5, A4 wymieszane → 3 nagłówki w kolejności A5, A4, A3, każdy raz", () => {
    const prices: Record<string, number> = {
      "dyplomy-eko-A3-qty-10": 65,
      "dyplomy-eko-A5-qty-1": 10,
      "dyplomy-eko-A4-qty-1": 12,
      "dyplomy-eko-A3-qty-1": 15,
      "dyplomy-eko-A5-qty-10": 25,
      "dyplomy-eko-A4-qty-10": 35,
    };
    const category = categoryById("dyplomy-eko");
    const keys = getCategoryKeys(prices, category);
    const titleOf = (key: string) => getCategorySectionTitle(category, key);
    const sequence = headerSequence(keys, titleOf);

    expect(sequence).toEqual([
      "DYPLOMY EKONOMICZNE A5",
      "DYPLOMY EKONOMICZNE A4",
      "DYPLOMY EKONOMICZNE A3",
    ]);

    const a5Keys = keys.filter((k) => k.startsWith("dyplomy-eko-A5-"));
    expect(a5Keys).toEqual(["dyplomy-eko-A5-qty-1", "dyplomy-eko-A5-qty-10"]);
  });
});
