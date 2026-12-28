import { describe, expect, it } from "vitest";
import {
  countText,
  choicePriceLabel,
  describeChange,
  describePlanCounts,
  describeTierWarnings,
  findProductByName,
  formatExactPrice,
  listExistingProducts,
  looksLikeTable,
  overlayPlan,
  parsePastedTable,
  parsePriceText,
  planAddItem,
  planFingerprint,
  validateDraft,
  type AddItemCatalog,
  type AddItemCategoryDescription,
  type AddItemDraft,
  type AddItemRules,
} from "../src/core/addItem";
import { ADD_ITEM_CATEGORIES } from "../src/config/addItemCategories";
import { getCalculatorCategoryIds } from "../src/core/calculatorCategories";
import { surchargeCategoryIdFor } from "../src/core/surchargeCategories";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import { variantSchema } from "../src/core/variantSchema";

/** Wymyślona drukarnia: inne id, początek klucza, jednostka i układ klucza. */
const STAMPS: AddItemCategoryDescription = {
  categoryId: "pieczatki",
  unit: "kpl.",
  namePlaceholder: "np. Datownik",
  choices: [
    {
      id: "a",
      calcScheme: "interpolated",
      title: "Z progami",
      help: "Test.",
      priceBasis: "total-qty",
      priceLabel: "Cena za podaną liczbę kompletów (zł)",
    },
    { id: "b", calcScheme: "flat-rate", title: "Stała", help: "Test.", priceBasis: "fixed" },
  ],
  extend: { title: "Dopisz", help: "Test." },
  extraFields: { material: "Tworzywo" },
};

const rules: AddItemRules = {
  categoryId: STAMPS.categoryId,
  keyPrefix: "stempel-",
  defaultScheme: "interpolated",
  keyForQty: (prefix, qty) => `${prefix}${qty}kpl`,
  createSubgroup: (_prefix, name) => ({ label: name, sortOrder: 7 }),
  nextSortOrder: (prefix, defs) => defs.filter((d) => d.subcategoryPrefix === prefix).length,
  tierLabel: (qty) => `${qty} kpl.`,
  fallbackLabel: (key) => key,
  materialSizeOptions: (material, size) => (material || size ? [{ material, size }] : undefined),
};

const NOW = "2026-01-02T00:00:00.000Z";
const empty: AddItemCatalog = { prices: {}, definitions: [], subgroups: {} };

function draft(over: Partial<AddItemDraft> = {}): AddItemDraft {
  return {
    scheme: "interpolated",
    existingPrefix: null,
    name: "Datownik mały",
    material: "",
    size: "",
    rows: [],
    price: "",
    ...over,
  };
}

function plan(d: AddItemDraft, catalog: AddItemCatalog = empty) {
  const checked = validateDraft(d, { unit: STAMPS.unit, nameProblem: () => null });
  expect(checked).toMatchObject({ ok: true });
  return planAddItem(d, checked.values, catalog, rules, NOW);
}

const twoTiers = [
  { qty: "10 kpl.", price: "100" },
  { qty: "50", price: "400,50 zł" },
];

function saved(): AddItemCatalog {
  const overlay = overlayPlan(empty, plan(draft({ rows: twoTiers, material: "guma" })));
  return overlay;
}

describe("opis kategorii (D-248)", () => {
  it("to same dane i dotyczy istniejących kategorii z kalkulatorem", () => {
    for (const c of [...ADD_ITEM_CATEGORIES, STAMPS]) {
      expect(JSON.parse(JSON.stringify(c))).toEqual(c);
      expect(new Set(c.choices.map((x) => x.id)).size).toBe(c.choices.length);
    }
    for (const c of ADD_ITEM_CATEGORIES) {
      if (c.cardsPanel !== false)
        expect(getCalculatorCategoryIds()).toContain(surchargeCategoryIdFor(c.categoryId));
      expect(BASE_PRICE_CATEGORIES.some((b) => b.id === c.categoryId)).toBe(true);
    }
  });
  it("nazwa pola ceny: z opisu albo ze sposobu liczenia", () => {
    expect(choicePriceLabel(STAMPS.choices[0])).toBe("Cena za podaną liczbę kompletów (zł)");
    expect(choicePriceLabel(ADD_ITEM_CATEGORIES[0].choices[0])).toBe(
      "Cena za wpisaną ilość sztuk (zł)"
    );
  });
});

describe("parsePriceText", () => {
  it.each([
    ["100", 100],
    ["12,5", 12.5],
    ["12.50 zł", 12.5],
    ["1 000", 1000],
    ["1\u00a0000,50\u00a0zł", 1000.5],
    ["0,125", 0.125],
    ["12 345,6", 12345.6],
  ])("czyta %j", (raw, price) => {
    expect(parsePriceText(raw)).toEqual({ ok: true, price });
  });
  it.each(["", "abc", "1.000", "1,000", "1.000,50", "12 34", "-5", "0", "0,00", "1e3", "12zł5"])(
    "nie zgaduje %j",
    (raw) => {
      expect(parsePriceText(raw).ok).toBe(false);
    }
  );
});

describe("wklejanie z arkusza", () => {
  it("dwie kolumny, nagłówek, puste linie, polskie liczby", () => {
    const r = parsePastedTable("Ilość\tCena\r\n100\t50,00 zł\r\n\r\n1 000\t1 200,50\t\r\n");
    expect(r).toEqual({
      headerSkipped: true,
      overLimit: 0,
      rows: [
        { qty: "100", price: "50,00 zł" },
        { qty: "1 000", price: "1 200,50" },
      ],
    });
    expect(plan(draft({ rows: r.rows })).changes.map((c) => [c.qty, c.price])).toEqual([
      [100, 50],
      [1000, 1200.5],
    ]);
  });
  it("linie nie do odczytania zostają jako błędne", () => {
    const { rows } = parsePastedTable("100\t50\n200 80\n300\t60\t70\n400\t1.000");
    const checked = validateDraft(draft({ rows }), { unit: "szt.", nameProblem: () => null });
    expect(checked.ok).toBe(false);
    if (!checked.ok) {
      expect(checked.errors.map((e) => e.field)).toEqual(["qty-1", "qty-2", "price-3"]);
    }
  });
  it("limit wierszy", () => {
    const text = Array.from({ length: 130 }, (_, i) => `${i + 1}\t5`).join("\n");
    expect(parsePastedTable(text)).toMatchObject({ overLimit: 30 });
    expect(parsePastedTable(text, 2).rows).toHaveLength(2);
    expect(looksLikeTable("100")).toBe(false);
    expect(looksLikeTable("100\t5")).toBe(true);
  });
});

describe("validateDraft", () => {
  const check = (d: AddItemDraft, nameProblem: (n: string) => string | null = () => null) => {
    const r = validateDraft(d, { unit: "szt.", nameProblem });
    return r.ok ? [] : r.errors.map((e) => e.field);
  };
  it("blokuje brak nazwy, ceny, złą i powtórzoną ilość", () => {
    expect(check(draft({ name: " ", rows: twoTiers.slice(1) }))).toEqual(["name"]);
    expect(check(draft({ rows: twoTiers.slice(1) }), () => "Zła nazwa.")).toEqual(["name"]);
    expect(check(draft({ rows: [{ qty: "", price: "" }] }))).toEqual(["qty-0"]);
    expect(
      check(
        draft({
          rows: [
            { qty: "100", price: "" },
            { qty: "", price: "" },
            { qty: "", price: "5" },
            { qty: "1,5", price: "5" },
            { qty: "100", price: "7" },
          ],
        })
      )
    ).toEqual(["price-0", "qty-2", "qty-3", "qty-4"]);
    expect(check(draft({ scheme: "flat-rate", price: "0" }))).toEqual(["price"]);
  });
  it("ostrzega bez blokady, także wobec istniejących nakładów", () => {
    expect(describeTierWarnings([], [{ qty: 100, price: 5 }], "szt.")).toEqual([
      "Cena zadziała tylko dla 100 szt. Dodaj drugi nakład, żeby liczyć ilości pomiędzy.",
    ]);
    expect(
      describeTierWarnings([{ qty: 500, price: 450 }], [{ qty: 1000, price: 400 }], "szt.")
    ).toEqual(["Sprawdź: 1000 szt. kosztuje mniej (400,00 zł) niż 500 szt. (450,00 zł)."]);
    expect(
      describeTierWarnings([{ qty: 1000, price: 400 }], [{ qty: 500, price: 450 }], "kpl.")
    ).toEqual(["Sprawdź: 500 kpl. kosztuje więcej (450,00 zł) niż 1000 kpl. (400,00 zł)."]);
  });
});

describe("planAddItem — inna drukarnia", () => {
  it("nowy produkt: klucze, etykiety, kolejność, schemat danych", () => {
    const p = plan(draft({ rows: twoTiers, material: "guma" }));
    expect(p.prefix).toBe("stempel-datownik-maly-");
    expect(p.newSubgroup).toEqual({ label: "Datownik mały", sortOrder: 7 });
    expect(p.changes.map((c) => [c.kind, c.key, c.price])).toEqual([
      ["add", "stempel-datownik-maly-10kpl", 100],
      ["add", "stempel-datownik-maly-50kpl", 400.5],
    ]);
    expect(p.changes.map((c) => c.definition.label)).toEqual(["10 kpl.", "50 kpl."]);
    expect(p.changes.map((c) => c.definition.sortOrder)).toEqual([0, 1]);
    for (const c of p.changes) expect(variantSchema.safeParse(c.definition).success).toBe(true);
  });
  it("stała kwota: jedna pozycja z nazwą produktu", () => {
    const p = plan(draft({ scheme: "flat-rate", price: "35" }));
    expect(p.changes).toHaveLength(1);
    expect(p.changes[0]).toMatchObject({
      key: "stempel-datownik-maly-datownik-maly",
      qty: null,
      priceLabel: "Datownik mały",
    });
  });
  it("dopisanie: nowa, zmieniona, taka sama; cena 0 liczy się jako dodawana", () => {
    const catalog = saved();
    catalog.prices = { ...catalog.prices, "stempel-datownik-maly-20kpl": 0 };
    const p = plan(
      draft({
        existingPrefix: "stempel-datownik-maly-",
        rows: [
          { qty: "10", price: "100" },
          { qty: "20", price: "180" },
          { qty: "50", price: "420" },
          { qty: "70", price: "500" },
        ],
      }),
      catalog
    );
    expect(p.newSubgroup).toBeNull();
    expect(p.unchanged).toEqual([{ qty: 10, price: 100 }]);
    expect(p.changes.map((c) => [c.kind, c.qty, c.oldPrice])).toEqual([
      ["add", 20, null],
      ["change", 50, 400.5],
      ["add", 70, null],
    ]);
    expect(p.changes[1].definition.materialSizeOptions).toEqual([{ material: "guma", size: "" }]);
    expect(describePlanCounts(p)).toBe("Dodajesz 2 ceny. Zmieniasz 1 istniejącą.");
    expect(describeChange(p.changes[1])).toBe("teraz 400,50 zł → będzie 420,00 zł");
  });
  it("usunięty nakład: dodanie zdejmuje znacznik usunięcia", () => {
    const catalog = saved();
    const key = "stempel-datownik-maly-50kpl";
    catalog.prices = { ...catalog.prices, [`__deleted__${key}`]: 1 };
    const [product] = listExistingProducts(catalog, rules);
    expect(product.tiers).toEqual([{ qty: 10, price: 100 }]);
    const p = plan(
      draft({ existingPrefix: product.prefix, rows: [{ qty: "50", price: "9" }] }),
      catalog
    );
    expect(p.changes[0].kind).toBe("add");
    expect(overlayPlan(catalog, p).prices).not.toHaveProperty(`__deleted__${key}`);
  });
  it("nie zmienia danych wejściowych, a odcisk zależy od cen", () => {
    const catalog = saved();
    const before = JSON.stringify(catalog);
    const d = (price: string) =>
      draft({ existingPrefix: "stempel-datownik-maly-", rows: [{ qty: "50", price }] });
    const a = plan(d("1"), catalog);
    overlayPlan(catalog, a);
    expect(JSON.stringify(catalog)).toBe(before);
    expect(planFingerprint(a)).not.toBe(planFingerprint(plan(d("2"), catalog)));
    expect(planFingerprint(a)).toBe(planFingerprint(plan(d("1"), catalog)));
  });
  it("nazwa zajęta przez produkt o zmienionej nazwie nie trafia w cudze nakłady", () => {
    const base = saved();
    const old: AddItemCatalog = {
      ...base,
      prices: { ...base.prices, "stempel-datownik-maly-210kpl": 900 },
      subgroups: { "stempel-datownik-maly-": { label: "Datownik premium", sortOrder: 7 } },
    };
    const p = plan(draft({ rows: twoTiers }), old);
    expect(p.changes.map((c) => [c.kind, c.key])).toEqual([
      ["add", "stempel-datownik-maly-2-10kpl"],
      ["add", "stempel-datownik-maly-2-50kpl"],
    ]);
    const third = overlayPlan(old, p);
    third.subgroups["stempel-datownik-maly-2-"].label = "Datownik drugi";
    expect(plan(draft({ rows: twoTiers }), third).prefix).toBe("stempel-datownik-maly-3-");
  });

  it("produkt o tej samej nazwie jest rozpoznany mimo zapisu", () => {
    const products = listExistingProducts(saved(), rules);
    expect(findProductByName(products, "datownik  MALY")?.prefix).toBe("stempel-datownik-maly-");
    expect(findProductByName(products, "Datownik")).toBeNull();
  });
});

describe("teksty podsumowania", () => {
  it("odmiana i ułamki grosza", () => {
    expect([1, 2, 5, 12, 22, 25].map((n) => countText(n, "cena", "ceny", "cen"))).toEqual([
      "1 cena",
      "2 ceny",
      "5 cen",
      "12 cen",
      "22 ceny",
      "25 cen",
    ]);
    expect(formatExactPrice(0.085)).toBe("0,085 zł");
    expect(formatExactPrice(1200.5)).toBe("1 200,50 zł");
  });
});
