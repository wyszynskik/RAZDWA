/**
 * D-253: okno „Dodaj nową rzecz” w każdej kategorii z opcją „Nowa, niezależna podkategoria…”.
 * Ceny zmyślone.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ADD_ITEM_CATEGORIES } from "../src/config/addItemCategories";
import { getRenderedArtykulyBiuroweCategories } from "../src/categories/artykuly-biurowe";
import { calculateDyplomy } from "../src/categories/dyplomy";
import { getRenderedUslugiCategories } from "../src/categories/uslugi";
import { quoteVouchery } from "../src/categories/vouchery";
import {
  listExistingProducts,
  overlayPlan,
  planAddItem,
  validateDraft,
  type AddItemCatalog,
  type AddItemDraft,
  type AddItemRules,
} from "../src/core/addItem";
import { buildCardLines, moveCard } from "../src/core/cardsPanel";
import {
  findPaperFormProblem,
  previewPaperFormPrice,
  resolvePaperFormTarget,
} from "../src/core/paperFormTarget";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import { buildQuantityKey, hasNativeSubgroupRenderer } from "../src/core/variantKeys";
import {
  setPrice,
  setPriceSubgroups,
  setVariantDefinitions,
  type VariantDefinition,
} from "../src/services/priceService";
import {
  computeCartResult,
  getRenderableProducts,
  isCalculatorCardGroup,
} from "../src/ui/dynamicSubgroups";
import {
  categorySupportsCustomSubgroups,
  resolveNewSubgroupBasePrefix,
} from "../src/ui/views/ustawienia";

const NOW = "2026-01-02T00:00:00.000Z";
const EMPTY: AddItemCatalog = { prices: {}, definitions: [], subgroups: {} };

const rulesFor = (categoryId: string): AddItemRules => ({
  categoryId,
  keyPrefix: resolveNewSubgroupBasePrefix(categoryId),
  defaultScheme: hasNativeSubgroupRenderer(categoryId) ? "named-items" : "interpolated",
  keyForQty: (prefix, qty) => buildQuantityKey(categoryId, prefix, qty),
  createSubgroup: (_prefix, name) => ({ label: name, sortOrder: 3 }),
  nextSortOrder: (prefix, defs) => defs.filter((d) => d.subcategoryPrefix === prefix).length,
  tierLabel: (qty) => `${qty} szt.`,
  fallbackLabel: (key) => key,
  materialSizeOptions: (material, size) => (material || size ? [{ material, size }] : undefined),
});

function add(categoryId: string, over: Partial<AddItemDraft>, catalog = EMPTY) {
  const draft: AddItemDraft = {
    scheme: "interpolated",
    existingPrefix: null,
    name: "Próba",
    material: "",
    size: "",
    rows: [
      { qty: "50", price: "50" },
      { qty: "100", price: "80" },
    ],
    price: "5",
    ...over,
  };
  const checked = validateDraft(draft, { unit: "szt.", nameProblem: () => null });
  expect(checked).toMatchObject({ ok: true });
  const plan = planAddItem(draft, checked.values, catalog, rulesFor(categoryId), NOW);
  return { plan, overlay: overlayPlan(catalog, plan) };
}

function persist(categoryId: string, overlay: ReturnType<typeof overlayPlan>): void {
  setPrice("defaultPrices", overlay.prices);
  setVariantDefinitions(overlay.definitions);
  setPriceSubgroups({ [categoryId]: overlay.subgroups });
}

beforeEach(() => {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };
  setPrice("defaultPrices", {});
  setVariantDefinitions([]);
});

afterEach(() => {
  delete (globalThis as any).localStorage;
});

describe("zakres okna", () => {
  it("okno jest dokładnie tam, gdzie kreator ma „Nowa, niezależna podkategoria…”", () => {
    const withOption = BASE_PRICE_CATEGORIES.map((c) => c.id).filter(
      categorySupportsCustomSubgroups
    );
    expect(ADD_ITEM_CATEGORIES.map((c) => c.categoryId).sort()).toEqual(withOption.sort());
  });
  it("nowe kategorie mają te same sposoby liczenia co OFFSET", () => {
    for (const c of ADD_ITEM_CATEGORIES) {
      if (hasNativeSubgroupRenderer(c.categoryId)) expect(c.cardsPanel).toBe(false);
      else expect(c.choices).toEqual(ADD_ITEM_CATEGORIES[0].choices);
    }
  });
});

describe.each(ADD_ITEM_CATEGORIES.filter((c) => c.cardsPanel !== false).map((c) => c.categoryId))(
  "karta w kategorii %s",
  (categoryId) => {
    it.each([
      ["interpolated", 75, 65],
      ["flat-per-unit", 75, 375],
      ["flat-rate", 75, 5],
    ] as const)("%s liczy tak, jak pokazało okno", (scheme, qty, total) => {
      const { plan, overlay } = add(categoryId, { scheme });
      const find = (source?: Parameters<typeof getRenderableProducts>[1]) =>
        getRenderableProducts(categoryId, source).find((p) => p.subcategoryPrefix === plan.prefix)!;
      const shown = find({
        prices: overlay.prices,
        variants: overlay.definitions,
        subgroups: { [categoryId]: overlay.subgroups },
      });
      expect(computeCartResult(shown, qty, false)?.totalPrice).toBe(total);
      persist(categoryId, overlay);
      expect(find()).toEqual(shown);
      expect(isCalculatorCardGroup(categoryId, overlay.definitions)).toBe(true);
    });
  }
);

describe("papier × format zasila formularz", () => {
  it("Dyplomy: próba w oknie = kwota formularza", () => {
    const { plan, overlay } = add("dyplomy", { material: "250g", size: "A4" });
    const target = resolvePaperFormTarget({
      categoryId: "dyplomy",
      scheme: plan.scheme,
      name: plan.productName,
      materials: overlay.definitions[0].materialSizeOptions!,
    })!;
    const source = { prices: overlay.prices, variants: overlay.definitions };
    const shown = [50, 75, 100, 150].map((qty) => previewPaperFormPrice(target, qty, source));
    persist("dyplomy", overlay);
    const form = [50, 75, 100, 150].map(
      (qty) =>
        calculateDyplomy({
          format: "A4",
          gramatura: 250,
          qty,
          isSatin: false,
          express: false,
        }).totalPrice
    );
    expect(shown).toEqual([50, 65, 80, 120]);
    expect(form).toEqual(shown);
    expect(getRenderableProducts("dyplomy")).toEqual([]);
    expect(isCalculatorCardGroup("dyplomy", overlay.definitions)).toBe(false);
  });
  it("Vouchery: próba w oknie = kwota formularza", () => {
    const { plan, overlay } = add("vouchery", { material: "satyna 250g", size: "A6" });
    const target = resolvePaperFormTarget({
      categoryId: "vouchery",
      scheme: plan.scheme,
      name: plan.productName,
      materials: overlay.definitions[0].materialSizeOptions!,
    })!;
    const source = { prices: overlay.prices, variants: overlay.definitions };
    const shown = [50, 75, 100].map((qty) => previewPaperFormPrice(target, qty, source));
    persist("vouchery", overlay);
    const form = [50, 75, 100].map(
      (qty) =>
        quoteVouchery({
          qty,
          sides: "single",
          satin: false,
          modigliani: false,
          express: false,
          format: "A6",
          paper: "satyna_250",
        }).totalPrice
    );
    expect(shown).toEqual([50, 65, 80]);
    expect(form).toEqual(shown);
    expect(isCalculatorCardGroup("vouchery", overlay.definitions)).toBe(false);
  });
  const paper = (categoryId: string, material: string, size: string, name = "Próba") => ({
    categoryId,
    scheme: "interpolated" as const,
    name,
    materials: material || size ? [{ material, size }] : [],
  });
  it("Dyplomy: gramatura spoza formularza jest odrzucona, a karta i znana gramatura nie", () => {
    expect(findPaperFormProblem(paper("dyplomy", "kreda 280g", "A4"), [])).toMatchObject({
      field: "material",
      message: expect.stringContaining("nie ma kredy 280g"),
    });
    expect(findPaperFormProblem(paper("dyplomy", "250g", "A4"), [])).toBeNull();
    expect(findPaperFormProblem(paper("dyplomy", "papier ozdobny 280g", "A4"), [])).toBeNull();
    expect(findPaperFormProblem(paper("ulotki", "kreda 280g", "A4"), [])).toBeNull();
  });
  it("ten sam papier i format drugi raz jest odrzucony z nazwą istniejącego produktu", () => {
    const { overlay } = add("vouchery", { name: "Kreda 250g A6" });
    const existing = listExistingProducts(overlay, rulesFor("vouchery"));
    expect(findPaperFormProblem(paper("vouchery", "250g", "A6"), existing)).toMatchObject({
      field: "material",
      message: expect.stringContaining("„Kreda 250g A6”"),
    });
    expect(
      findPaperFormProblem(paper("vouchery", "", "", "Voucher 250g A6"), existing)
    ).toMatchObject({ field: "name" });
    expect(findPaperFormProblem(paper("vouchery", "250g", "A5"), existing)).toBeNull();
  });
});

describe("Artykuły i Usługi: grupa z listą nazwa + cena", () => {
  const rows = [
    { qty: "Pakiet mały", price: "12,50" },
    { qty: "Pakiet duży", price: "20" },
  ];
  it.each([
    ["uslugi", getRenderedUslugiCategories],
    ["artykuly", getRenderedArtykulyBiuroweCategories],
  ] as const)("%s: kalkulator pokazuje grupę i ceny", (categoryId, rendered) => {
    const { plan, overlay } = add(categoryId, { scheme: "named-items", name: "Zestawy", rows });
    expect(plan.changes.map((c) => c.key)).toEqual([
      `${categoryId}-zestawy-pakiet-maly`,
      `${categoryId}-zestawy-pakiet-duzy`,
    ]);
    expect(overlay.definitions.every((d) => d.calcScheme === undefined)).toBe(true);
    persist(categoryId, overlay);
    const group = rendered().find((g: { name: string }) => g.name === "Zestawy")!;
    expect(group.items.map((i: any) => [i.name, i.price])).toEqual([
      ["Pakiet mały", 12.5],
      ["Pakiet duży", 20],
    ]);
  });
  it("nazwa powtórzona albo bez ceny to błąd przy polu", () => {
    const checked = validateDraft(
      {
        scheme: "named-items",
        existingPrefix: null,
        name: "Zestawy",
        material: "",
        size: "",
        rows: [rows[0], { qty: "pakiet MAŁY", price: "3" }, { qty: "Inny", price: "" }],
        price: "",
      },
      { unit: "szt.", nameProblem: () => null }
    );
    expect(checked.ok ? [] : checked.errors.map((e) => e.field)).toEqual(["qty-1", "price-2"]);
  });
  it("klucz zajęty przez inną pozycję cennika nie jest nadpisywany", () => {
    const catalog = { ...EMPTY, prices: { "uslugi-zestawy-pakiet-maly": 99 } };
    const { plan } = add("uslugi", { scheme: "named-items", name: "Zestawy", rows }, catalog);
    expect(plan.taken.map((t) => t.key)).toEqual(["uslugi-zestawy-pakiet-maly"]);
  });
});

describe("panel kart poza OFFSET", () => {
  it("grupa zasilająca formularz jest poza listą, a przesuwanie nie zmienia jej numeru", () => {
    const def = (prefix: string, order: number, material?: string): VariantDefinition =>
      ({
        key: `${prefix}100`,
        categoryId: "vouchery",
        subcategoryPrefix: prefix,
        subgroupLabel: prefix,
        label: "100 szt.",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        subgroupSortOrder: order,
        calcScheme: "interpolated",
        materialSizeOptions: material ? [{ material, size: "A6" }] : undefined,
        createdAt: NOW,
        updatedAt: NOW,
      }) as VariantDefinition;
    const variants = [def("vouchery-a-", 0), def("vouchery-f-", 1, "250g"), def("vouchery-b-", 2)];
    const registry = {
      vouchery: Object.fromEntries(
        variants.map((v) => [
          v.subcategoryPrefix,
          { label: v.subcategoryPrefix, sortOrder: v.subgroupSortOrder! },
        ])
      ),
    };
    const isCard = (_prefix: string, group: readonly VariantDefinition[]) =>
      isCalculatorCardGroup("vouchery", group);
    const names = (s: { variants: VariantDefinition[]; registry: typeof registry }) =>
      buildCardLines("vouchery", s.variants, s.registry, isCard).map((l) => l.groupPrefix);
    expect(names({ variants, registry })).toEqual(["vouchery-a-", "vouchery-b-"]);
    const next = moveCard("vouchery", { variants, registry }, "vouchery-a-", "down", NOW, isCard);
    expect(names(next as any)).toEqual(["vouchery-b-", "vouchery-a-"]);
    expect(next.variants[1]).toBe(variants[1]);
    expect(next.registry.vouchery["vouchery-f-"]).toEqual(registry.vouchery["vouchery-f-"]);
  });
});
