/**
 * D-252 K: nowy produkt o zajętej nazwie dostaje początek klucza z „-” na końcu
 * („…-2-”), a ilość nigdy nie trafia pod klucz innego produktu.
 */
import { describe, expect, it } from "vitest";
import {
  describeTakenKey,
  listExistingProducts,
  overlayPlan,
  planAddItem,
  validateDraft,
  type AddItemCatalog,
  type AddItemDraft,
  type AddItemRules,
} from "../src/core/addItem";
import { buildQuantityKey, buildUniqueSubgroupPrefix } from "../src/core/variantKeys";
import type { VariantDefinition } from "../src/services/priceService";

const NOW = "2026-01-02T00:00:00.000Z";

/** Klucz nakładu jak w OFFSET: początek klucza + ilość (bez separatora). */
const rules: AddItemRules = {
  categoryId: "offset",
  keyPrefix: "offset-",
  defaultScheme: "interpolated",
  keyForQty: (prefix, qty) => buildQuantityKey("offset", prefix, qty),
  createSubgroup: (_prefix, name) => ({ label: name, sortOrder: 3 }),
  nextSortOrder: (prefix, defs) => defs.filter((d) => d.subcategoryPrefix === prefix).length,
  tierLabel: (qty) => `${qty} szt.`,
  fallbackLabel: (key) => key,
  materialSizeOptions: () => undefined,
};

function def(key: string, prefix: string, name: string): VariantDefinition {
  return {
    key,
    categoryId: "offset",
    subcategoryPrefix: prefix,
    subgroupLabel: name,
    label: key,
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: NOW,
    updatedAt: NOW,
    calcScheme: "interpolated",
  };
}

function draft(over: Partial<AddItemDraft> = {}): AddItemDraft {
  return {
    scheme: "interpolated",
    existingPrefix: null,
    name: "Teczki",
    material: "",
    size: "",
    rows: [{ qty: "100", price: "50" }],
    price: "",
    ...over,
  };
}

function plan(d: AddItemDraft, catalog: AddItemCatalog) {
  const checked = validateDraft(d, { unit: "szt.", nameProblem: () => null });
  expect(checked).toMatchObject({ ok: true });
  return planAddItem(d, checked.values, catalog, rules, NOW);
}

/** „Teczki” z nakładem 2100 + wolne miejsce na kolejne produkty. */
const withTeczki: AddItemCatalog = {
  prices: { "offset-teczki-2100": 900 },
  definitions: [def("offset-teczki-2100", "offset-teczki-", "Teczki")],
  subgroups: { "offset-teczki-": { label: "Teczki", sortOrder: 0 } },
};

/** Stare dane: produkt „Teczki stare” z początkiem „…-2” (bez kreski), nakład 200. */
const withOldDashless: AddItemCatalog = {
  prices: { "offset-teczki-2100": 900, "offset-teczki-2200": 40 },
  definitions: [
    def("offset-teczki-2100", "offset-teczki-", "Teczki"),
    def("offset-teczki-2200", "offset-teczki-2", "Teczki stare"),
  ],
  subgroups: {
    "offset-teczki-": { label: "Teczki", sortOrder: 0 },
    "offset-teczki-2": { label: "Teczki stare", sortOrder: 1 },
  },
};

describe("buildUniqueSubgroupPrefix: zawsze z „-” na końcu (D-252)", () => {
  it("wolna nazwa: klucz jak dotąd", () => {
    expect(buildUniqueSubgroupPrefix("offset-", "Teczki", {}, {})).toBe("offset-teczki-");
  });
  it("zajęta nazwa: „…-2-”, nie „…-2”", () => {
    expect(
      buildUniqueSubgroupPrefix("offset-", "Teczki", {}, { "offset-teczki-": { label: "Teczki" } })
    ).toBe("offset-teczki-2-");
  });
  it("istnieje stary „…-2” bez kreski: następna nazwa to „…-3-”", () => {
    expect(
      buildUniqueSubgroupPrefix(
        "offset-",
        "Teczki",
        {},
        { "offset-teczki-": 1, "offset-teczki-2": 1 }
      )
    ).toBe("offset-teczki-3-");
  });
  it("zajęte jest też „…-2-” w nowej postaci", () => {
    expect(
      buildUniqueSubgroupPrefix(
        "offset-",
        "Teczki",
        {},
        { "offset-teczki-": 1, "offset-teczki-2-": 1 }
      )
    ).toBe("offset-teczki-3-");
  });
  it("nakład 100 nowego produktu nie jest nakładem 2100 starego", () => {
    const prefix = buildUniqueSubgroupPrefix(
      "offset-",
      "Teczki",
      withTeczki.prices,
      withTeczki.subgroups
    );
    expect(buildQuantityKey("offset", prefix, "100")).not.toBe("offset-teczki-2100");
  });
});

describe("planAddItem: zajęta nazwa i ochrona cudzego klucza (D-252)", () => {
  it("nowy produkt o zajętej nazwie: początek „…-2-”, klucz nakładu 100 osobny", () => {
    const p = plan(draft(), withTeczki);
    expect(p.prefix).toBe("offset-teczki-2-");
    expect(p.changes.map((c) => c.key)).toEqual(["offset-teczki-2-100"]);
    expect(p.taken).toEqual([]);
  });
  it("kolejna nowa nazwa przy istniejącym „…-2” dostaje „…-3-”", () => {
    expect(plan(draft(), withOldDashless).prefix).toBe("offset-teczki-3-");
  });
  it("kreator i okno dają ten sam początek klucza", () => {
    const wizard = buildUniqueSubgroupPrefix(
      "offset-",
      "Teczki",
      withOldDashless.prices,
      Object.fromEntries(Object.keys(withOldDashless.subgroups).map((k) => [k, true]))
    );
    expect(plan(draft(), withOldDashless).prefix).toBe(wizard);
  });
  it("stary produkt „…-2” liczy tak samo: nakłady, klucze, dopisywanie", () => {
    const old: AddItemCatalog = {
      prices: { "offset-teczki-2100": 40, "offset-teczki-2200": 70 },
      definitions: [
        def("offset-teczki-2100", "offset-teczki-2", "Teczki stare"),
        def("offset-teczki-2200", "offset-teczki-2", "Teczki stare"),
      ],
      subgroups: { "offset-teczki-2": { label: "Teczki stare", sortOrder: 1 } },
    };
    const [product] = listExistingProducts(old, rules);
    expect(product.prefix).toBe("offset-teczki-2");
    expect(product.tiers.map((t) => t.qty)).toEqual([100, 200]);
    const p = plan(
      draft({ existingPrefix: "offset-teczki-2", rows: [{ qty: "300", price: "99" }] }),
      old
    );
    expect(p.changes.map((c) => c.key)).toEqual(["offset-teczki-2300"]);
    expect(p.changes[0].definition.subcategoryPrefix).toBe("offset-teczki-2");
  });
  it("ilość nowego produktu „Teczki” zajęta przez stary „…-2” → nic nie zapisuje", () => {
    const old: AddItemCatalog = {
      prices: { "offset-teczki-2100": 40 },
      definitions: [def("offset-teczki-2100", "offset-teczki-2", "Teczki stare")],
      subgroups: {
        "offset-teczki-": { label: "Teczki", sortOrder: 0 },
        "offset-teczki-2": { label: "Teczki stare", sortOrder: 1 },
      },
    };
    const p = plan(
      draft({ existingPrefix: "offset-teczki-", rows: [{ qty: "2100", price: "10" }] }),
      old
    );
    expect(p.changes).toEqual([]);
    expect(p.taken).toHaveLength(1);
    expect(describeTakenKey(p.taken[0], p.productName)).toBe(
      "Tej ilości nie da się dodać do „Teczki”, bo zajmuje ją produkt „Teczki stare”. Dodaj ten produkt od nowa."
    );
  });
  it("w drugą stronę: nakład 100 starego „…-2” zajęty przez „Teczki” (2100)", () => {
    const p = plan(
      draft({
        existingPrefix: "offset-teczki-2",
        rows: [{ qty: "100", price: "10" }],
      }),
      withOldDashless
    );
    expect(p.changes).toEqual([]);
    expect(p.taken.map((t) => t.ownerName)).toEqual(["Teczki"]);
  });
  it("ilość wolna obok zajętej: zapisuje wolną, zajętą zgłasza", () => {
    const p = plan(
      draft({
        existingPrefix: "offset-teczki-2",
        rows: [
          { qty: "100", price: "10" },
          { qty: "300", price: "20" },
        ],
      }),
      withOldDashless
    );
    expect(p.changes.map((c) => c.key)).toEqual(["offset-teczki-2300"]);
    expect(p.taken.map((t) => t.qty)).toEqual([100]);
  });
  it("własny klucz tego samego produktu nie jest „zajęty”", () => {
    const p = plan(
      draft({ existingPrefix: "offset-teczki-", rows: [{ qty: "2100", price: "10" }] }),
      withTeczki
    );
    expect(p.taken).toEqual([]);
    expect(p.changes[0].kind).toBe("change");
    expect(overlayPlan(withTeczki, p).prices["offset-teczki-2100"]).toBe(10);
  });
});
