import { beforeEach, afterEach, describe, it, expect } from "vitest";
import { getCategoryKeys, getCategorySectionTitle } from "../src/ui/views/ustawienia";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import type { PriceCategory } from "../src/core/productCat";
import { setVariantDefinitions, type VariantDefinition } from "../src/services/priceService";

// Środowisko testowe (vitest environment: "node") nie ma działającego
// globalnego localStorage (patrz tests/priceService.test.ts, describe
// "setVariantDefinitions") — getVariantDefinitions()/setVariantDefinitions()
// wymagają jego mocka, inaczej czytają/piszą w nicość bez błędu.
const mockStorage: Record<string, string> = {};

function categoryById(id: string): PriceCategory {
  const found = BASE_PRICE_CATEGORIES.find((c) => c.id === id);
  if (!found) throw new Error(`Brak kategorii ${id} w BASE_PRICE_CATEGORIES`);
  return found;
}

function variant(partial: Partial<VariantDefinition> & { key: string }): VariantDefinition {
  const now = "2026-12-01T00:00:00.000Z";
  return {
    categoryId: "vouchery",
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

/** Grupuje `keys` w nieprzerwane bloki po nagłówku i zwraca kolejność tytułów
 * z pierwszym wystąpieniem — jeśli tytuł wystąpił w 2 różnych blokach, zwraca
 * go dwukrotnie (łatwo wychwycić powtórzenie w asercji). */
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

describe("Vouchery — grupowanie po materiale (ustawienia.ts)", () => {
  it("bazowe (kreda) + Satyna 300g (jed/dwu) + Modigliani (tylko materialSizeOptions) + brak materiału → 4 nagłówki, każdy raz; obie satyny pod jednym", () => {
    const satynaJed = "vouchery-satyna-300g-jednostronna-";
    const satynaDwu = "vouchery-satyna-300g-dwustronna-";
    const modigliani = "vouchery-specjalne-";
    const inne = "vouchery-cos-tam-";

    setVariantDefinitions([
      variant({
        key: `${satynaJed}5`,
        subcategoryPrefix: satynaJed,
        subgroupLabel: "Satyna 300g jednostronna",
      }),
      variant({
        key: `${satynaJed}20`,
        subcategoryPrefix: satynaJed,
        subgroupLabel: "Satyna 300g jednostronna",
      }),
      variant({
        key: `${satynaJed}10`,
        subcategoryPrefix: satynaJed,
        subgroupLabel: "Satyna 300g jednostronna",
      }),
      variant({
        key: `${satynaDwu}5`,
        subcategoryPrefix: satynaDwu,
        subgroupLabel: "Satyna 300g dwustronna",
      }),
      variant({
        key: `${satynaDwu}10`,
        subcategoryPrefix: satynaDwu,
        subgroupLabel: "Satyna 300g dwustronna",
      }),
      variant({
        key: `${satynaDwu}20`,
        subcategoryPrefix: satynaDwu,
        subgroupLabel: "Satyna 300g dwustronna",
      }),
      variant({
        key: `${modigliani}10`,
        subcategoryPrefix: modigliani,
        subgroupLabel: "Modigliani",
        materialSizeOptions: [{ material: "Modigliani", size: "" }],
      }),
      variant({ key: `${inne}10`, subcategoryPrefix: inne, subgroupLabel: "Coś tam" }),
    ]);

    const prices: Record<string, number> = {
      "vouchery-10-jed": 20,
      "vouchery-20-jed": 30,
      [`${satynaJed}5`]: 6,
      [`${satynaJed}10`]: 10,
      [`${satynaJed}20`]: 18,
      [`${satynaDwu}5`]: 7,
      [`${satynaDwu}10`]: 11,
      [`${satynaDwu}20`]: 19,
      [`${modigliani}10`]: 25,
      [`${inne}10`]: 9,
    };

    const category = categoryById("vouchery");
    const keys = getCategoryKeys(prices, category);
    const titleOf = (key: string) => getCategorySectionTitle(category, key);
    const sequence = headerSequence(keys, titleOf);

    // Każdy nagłówek wystąpił dokładnie raz (brak duplikatów w sekwencji).
    expect(new Set(sequence).size).toBe(sequence.length);
    expect(sequence).toHaveLength(4);

    const [kredaTitle, , satynaTitle, modiglianiOrInne] = sequence;
    expect(kredaTitle).toContain("KREDA");
    expect(sequence.some((t) => t.includes("SATYNA 300G"))).toBe(true);
    expect(sequence.some((t) => t === "MODIGLIANI – WŁASNA TABELA CEN")).toBe(true);
    expect(sequence.some((t) => t === "INNE MATERIAŁY")).toBe(true);
    // Wymagany porządek: KREDA najpierw, INNE MATERIAŁY na końcu.
    expect(sequence[0]).toContain("KREDA");
    expect(sequence[sequence.length - 1]).toBe("INNE MATERIAŁY");
    void satynaTitle;
    void modiglianiOrInne;

    // Obie podgrupy satyny (jed/dwu) muszą mieć ten sam nagłówek materiału.
    expect(titleOf(`${satynaJed}5`)).toBe(titleOf(`${satynaDwu}5`));

    // Progi rosną numerycznie wewnątrz każdej podgrupy.
    const satynaJedKeys = keys.filter((k) => k.startsWith(satynaJed));
    expect(satynaJedKeys).toEqual([`${satynaJed}5`, `${satynaJed}10`, `${satynaJed}20`]);
    const satynaDwuKeys = keys.filter((k) => k.startsWith(satynaDwu));
    expect(satynaDwuKeys).toEqual([`${satynaDwu}5`, `${satynaDwu}10`, `${satynaDwu}20`]);
  });
});
