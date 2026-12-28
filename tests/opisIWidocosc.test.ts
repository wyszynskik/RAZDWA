/**
 * D-252 C i D: jeden opis i jedna widoczność na produkt. Nowy nakład dziedziczy oba,
 * a odczyt starych danych bierze pierwszy niepusty opis od najmniejszego nakładu.
 */
import { describe, expect, it } from "vitest";
import {
  listExistingProducts,
  planAddItem,
  validateDraft,
  type AddItemCatalog,
  type AddItemDraft,
  type AddItemRules,
} from "../src/core/addItem";
import { classifyVariantsIntoProducts } from "../src/core/productModel";
import { inheritedVisibility, pickProductLegend } from "../src/core/productFields";
import type { VariantDefinition } from "../src/services/priceService";

const NOW = "2026-01-02T00:00:00.000Z";
const P = "offset-teczki-";

const rules: AddItemRules = {
  categoryId: "offset",
  keyPrefix: "offset-",
  defaultScheme: "interpolated",
  keyForQty: (prefix, qty) => `${prefix}${qty}`,
  createSubgroup: (_p, name) => ({ label: name, sortOrder: 0 }),
  nextSortOrder: (prefix, defs) => defs.filter((d) => d.subcategoryPrefix === prefix).length,
  tierLabel: (qty) => `${qty} szt.`,
  fallbackLabel: (key) => key,
  materialSizeOptions: () => undefined,
};

function tier(qty: number, over: Partial<VariantDefinition> = {}): VariantDefinition {
  return {
    key: `${P}${qty}`,
    categoryId: "offset",
    subcategoryPrefix: P,
    subgroupLabel: "Teczki",
    label: `${qty} szt.`,
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: qty,
    createdAt: NOW,
    updatedAt: NOW,
    calcScheme: "interpolated",
    ...over,
  };
}

function catalog(defs: VariantDefinition[]): AddItemCatalog {
  return {
    prices: Object.fromEntries(defs.map((d) => [d.key, 10])),
    definitions: defs,
    subgroups: { [P]: { label: "Teczki", sortOrder: 0 } },
  };
}

function plan(over: Partial<AddItemDraft>, c: AddItemCatalog) {
  const d: AddItemDraft = {
    scheme: "interpolated",
    existingPrefix: P,
    name: "",
    material: "",
    size: "",
    rows: [{ qty: "200", price: "30" }],
    price: "",
    ...over,
  };
  const checked = validateDraft(d, { unit: "szt.", nameProblem: () => null });
  expect(checked).toMatchObject({ ok: true });
  return planAddItem(d, checked.values, c, rules, NOW);
}

describe("opis produktu: odczyt (D-252 D)", () => {
  it("pierwszy niepusty od najmniejszego nakładu, nie alfabetycznie („1000” przed „500”)", () => {
    const defs = [tier(1000, { legend: "z tysiąca" }), tier(500, { legend: "z pięciuset" })];
    expect(pickProductLegend(defs, P)).toBe("z pięciuset");
  });
  it("pomija puste opisy", () => {
    expect(pickProductLegend([tier(100), tier(500, { legend: "tu" })], P)).toBe("tu");
    expect(pickProductLegend([tier(100)], P)).toBe("");
  });
  it("karta progowa bierze ten opis", () => {
    const defs = [tier(1000, { legend: "z tysiąca" }), tier(500, { legend: "z pięciuset" })];
    const { migrated } = classifyVariantsIntoProducts(defs, {
      "offset-teczki-1000": 90,
      "offset-teczki-500": 50,
    });
    expect(migrated[0].legend).toBe("z pięciuset");
  });
});

describe("dopisanie nakładu (D-252 C i D)", () => {
  it("nowy nakład dziedziczy opis produktu", () => {
    const p = plan({}, catalog([tier(100, { legend: "Okładka z kieszenią" })]));
    expect(p.changes[0].definition.legend).toBe("Okładka z kieszenią");
  });
  it("nowy nakład w ukrytym produkcie jest ukryty", () => {
    const p = plan({}, catalog([tier(100, { visibleInCalculator: false })]));
    expect(p.changes[0].definition.visibleInCalculator).toBe(false);
  });
  it("produkt widoczny: nowy nakład widoczny", () => {
    expect(plan({}, catalog([tier(100)])).changes[0].definition.visibleInCalculator).toBe(true);
    expect(inheritedVisibility([])).toBe(true);
  });
  it("wpisany opis obowiązuje cały produkt, także dotychczasowe nakłady", () => {
    const p = plan(
      { legend: "Nowy opis" },
      catalog([tier(100, { legend: "Stary" }), tier(500, { legend: "Inny" })])
    );
    expect(p.changes[0].definition.legend).toBe("Nowy opis");
    expect(p.siblings.map((d) => d.legend)).toEqual(["Nowy opis", "Nowy opis"]);
  });
  it("pusty opis = bez zmian: dotychczasowe nakłady nie są ruszane", () => {
    const p = plan({ legend: "  " }, catalog([tier(100, { legend: "Stary" })]));
    expect(p.siblings).toEqual([]);
    expect(p.changes[0].definition.legend).toBe("Stary");
  });
  it("nowy produkt: opis z pola trafia na pierwszy nakład", () => {
    const p = plan(
      { existingPrefix: null, name: "Nowe", legend: "Opis" },
      { prices: {}, definitions: [], subgroups: {} }
    );
    expect(p.changes[0].definition.legend).toBe("Opis");
  });
});

describe("lista materiałów przy dopisywaniu nakładu (D-252 E)", () => {
  const three = [
    { material: "Kreda", size: "A4" },
    { material: "Offset", size: "A4" },
    { material: "Biały", size: "A5" },
  ];
  it("okno nie skraca listy: nowy nakład dostaje całą, dotychczasowe bez zmian", () => {
    const c = catalog([
      tier(100, { materialSizeOptions: three }),
      tier(500, { materialSizeOptions: three }),
    ]);
    const p = plan({ material: "Inny", size: "A3" }, c);
    expect(p.changes[0].definition.materialSizeOptions).toEqual(three);
    expect(p.siblings).toEqual([]);
  });
  it("lista produktu jest dostępna w opisie istniejącego produktu", () => {
    const c = catalog([tier(100, { materialSizeOptions: three })]);
    expect(listExistingProducts(c, rules)[0].materials).toEqual(three);
  });
});
