/**
 * D-252: logika panelu „Karty w kalkulatorze” — kolejność, ukrywanie, opis, materiały.
 * Czyste funkcje; nazwy kategorii i produktów są wymyślone.
 */
import { describe, expect, it } from "vitest";
import {
  buildCardLines,
  canMove,
  describeCardPosition,
  moveCard,
  setCardHidden,
  setCardLegend,
  setGroupMaterialOptions,
  validateMaterialRows,
  type CardsState,
} from "../src/core/cardsPanel";
import type { PriceSubgroupsMap, VariantDefinition } from "../src/services/priceService";

const NOW = "2026-01-02T00:00:00.000Z";
const CAT = "kat";

function v(
  key: string,
  prefix: string,
  group: string,
  groupOrder: number | undefined,
  over: Partial<VariantDefinition> = {}
): VariantDefinition {
  return {
    key,
    categoryId: CAT,
    subcategoryPrefix: prefix,
    subgroupLabel: group,
    label: key,
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: NOW,
    updatedAt: NOW,
    calcScheme: "interpolated",
    subgroupSortOrder: groupOrder,
    ...over,
  };
}

/** Trzy grupy: A (nakłady), B (nakłady), C (jedna pozycja za sztukę). */
function base(): CardsState {
  const variants = [
    v("a-100", "a-", "Alfa", 0),
    v("a-500", "a-", "Alfa", 0, { sortOrder: 1 }),
    v("b-100", "b-", "Beta", 1),
    v("c-x", "c-", "Gamma", 2, { calcScheme: "flat-per-unit", label: "Gamma szt." }),
  ];
  const registry: PriceSubgroupsMap = {
    [CAT]: {
      "a-": { label: "Alfa", sortOrder: 0 },
      "b-": { label: "Beta", sortOrder: 1 },
      "c-": { label: "Gamma", sortOrder: 2 },
    },
  };
  return { variants, registry };
}

const names = (s: CardsState) => buildCardLines(CAT, s.variants, s.registry).map((l) => l.name);

describe("lista kart", () => {
  it("kolejność kalkulatora, po jednej linii na produkt", () => {
    expect(names(base())).toEqual(["Alfa", "Beta", "Gamma szt."]);
  });
  it("pusta kategoria: brak linii", () => {
    expect(buildCardLines(CAT, [], { [CAT]: {} })).toEqual([]);
    expect(buildCardLines("inna", base().variants, base().registry)).toEqual([]);
  });
  it("ukryty produkt jest na liście, z oznaczeniem", () => {
    const s = base();
    const variants = setCardHidden(s.variants, { keys: ["b-100"] }, true, NOW);
    const line = buildCardLines(CAT, variants, s.registry).find((l) => l.groupPrefix === "b-");
    expect(line?.hidden).toBe(true);
  });
  it("progi o różnej widoczności: linia jest, z oznaczeniem niespójności", () => {
    const s = base();
    s.variants[0] = { ...s.variants[0], visibleInCalculator: false };
    const line = buildCardLines(CAT, s.variants, s.registry)[0];
    expect(line.mixedVisibility).toBe(true);
    expect(line.hidden).toBe(false);
    const fixed = setCardHidden(s.variants, line, false, NOW);
    expect(fixed.every((x) => x.visibleInCalculator)).toBe(true);
  });
  it("opis jest odczytany z produktu", () => {
    const s = base();
    s.variants[1] = { ...s.variants[1], legend: "Z drugiego progu" };
    const line = buildCardLines(CAT, s.variants, s.registry)[0];
    expect(line.legend).toBe("Z drugiego progu");
  });
});

describe("kolejność", () => {
  it("krańce: pierwszy bez ↑, ostatni bez ↓, jeden element bez obu", () => {
    const lines = buildCardLines(CAT, base().variants, base().registry);
    expect(canMove(lines[0], "up")).toBe(false);
    expect(canMove(lines[0], "down")).toBe(true);
    expect(canMove(lines[2], "down")).toBe(false);
    const one = base();
    const single = buildCardLines(
      CAT,
      one.variants.filter((x) => x.subcategoryPrefix === "a-"),
      { [CAT]: { "a-": one.registry[CAT]["a-"] } }
    )[0];
    expect(canMove(single, "up")).toBe(false);
    expect(canMove(single, "down")).toBe(false);
  });
  it("↓ zamienia grupy, numery trafiają do rejestru i na KAŻDY próg", () => {
    const next = moveCard(CAT, base(), "a-", "down", NOW);
    expect(names(next)).toEqual(["Beta", "Alfa", "Gamma szt."]);
    expect(next.registry[CAT]["a-"].sortOrder).toBe(1);
    expect(next.registry[CAT]["b-"].sortOrder).toBe(0);
    expect(
      next.variants.filter((x) => x.subcategoryPrefix === "a-").map((x) => x.subgroupSortOrder)
    ).toEqual([1, 1]);
    expect(next.variants.find((x) => x.key === "b-100")?.subgroupSortOrder).toBe(0);
  });
  it("kolejność progów w grupie się nie zmienia", () => {
    const next = moveCard(CAT, base(), "a-", "down", NOW);
    expect(
      next.variants.filter((x) => x.subcategoryPrefix === "a-").map((x) => x.sortOrder)
    ).toEqual([0, 1]);
  });
  it("↑ i ↓ są odwracalne", () => {
    const s = base();
    const back = moveCard(CAT, moveCard(CAT, s, "b-", "up", NOW), "b-", "down", NOW);
    expect(names(back)).toEqual(names(s));
  });
  it("na krawędzi nic się nie zmienia (ten sam obiekt)", () => {
    const s = base();
    expect(moveCard(CAT, s, "a-", "up", NOW)).toBe(s);
  });
  it("brakujące i powtórzone numery: przenumeruj tylko tę kategorię", () => {
    const s = base();
    s.registry[CAT]["a-"] = { label: "Alfa", sortOrder: 5 };
    s.registry[CAT]["b-"] = { label: "Beta", sortOrder: 5 };
    s.registry[CAT]["c-"] = { label: "Gamma", sortOrder: undefined as unknown as number };
    s.registry["inna"] = { "z-": { label: "Z", sortOrder: 9 } };
    const next = moveCard(CAT, s, "a-", "down", NOW);
    const orders = Object.values(next.registry[CAT])
      .map((e) => e.sortOrder)
      .sort();
    expect(orders).toEqual([0, 1, 2]);
    expect(next.registry["inna"]).toBe(s.registry["inna"]);
    expect(new Set(next.variants.map((x) => x.subgroupSortOrder)).size).toBe(3);
  });
  it("pusta grupa lokalna zostaje na miejscu, sąsiadem jest grupa z kartą", () => {
    const s = base();
    s.registry[CAT]["pusta-"] = { label: "Pusta", sortOrder: 1 };
    s.registry[CAT]["b-"] = { label: "Beta", sortOrder: 2 };
    s.registry[CAT]["c-"] = { label: "Gamma", sortOrder: 3 };
    const next = moveCard(CAT, s, "a-", "down", NOW);
    expect(names(next)).toEqual(["Beta", "Alfa", "Gamma szt."]);
  });
  it("opis pozycji dla czytnika", () => {
    const lines = buildCardLines(CAT, base().variants, base().registry);
    expect(describeCardPosition(lines[1])).toBe("Beta: pozycja 2 z 3");
  });
});

describe("kolejność produktów za sztukę w jednej grupie", () => {
  function multi(): CardsState {
    return {
      variants: [
        v("g-a", "g-", "Wspólna", 0, {
          calcScheme: "flat-per-unit",
          label: "Pierwszy",
          sortOrder: 0,
        }),
        v("g-b", "g-", "Wspólna", 0, { calcScheme: "flat-rate", label: "Drugi", sortOrder: 1 }),
        v("g-c", "g-", "Wspólna", 0, { calcScheme: "flat-rate", label: "Trzeci", sortOrder: 1 }),
      ],
      registry: { [CAT]: { "g-": { label: "Wspólna", sortOrder: 0 } } },
    };
  }
  it("linie pokazują też nazwę grupy, zakres to produkty grupy", () => {
    const lines = buildCardLines(CAT, multi().variants, multi().registry);
    expect(lines.map((l) => [l.name, l.showGroupName, l.position, l.scopeSize])).toEqual([
      ["Pierwszy", true, 1, 3],
      ["Drugi", true, 2, 3],
      ["Trzeci", true, 3, 3],
    ]);
  });
  it("↑ przesuwa produkt w grupie i przenumerowuje powtórzone numery", () => {
    const next = moveCard(CAT, multi(), "g-::g-c", "up", NOW);
    expect(names(next)).toEqual(["Pierwszy", "Trzeci", "Drugi"]);
    expect(next.variants.map((x) => x.sortOrder)).toEqual([0, 2, 1]);
  });
});

describe("ukrywanie, opis, materiały", () => {
  it("„Ukryj” na wszystkich progach, klucze (ceny) nietknięte", () => {
    const s = base();
    const line = buildCardLines(CAT, s.variants, s.registry)[0];
    const next = setCardHidden(s.variants, line, true, NOW);
    expect(
      next.filter((x) => x.subcategoryPrefix === "a-").every((x) => !x.visibleInCalculator)
    ).toBe(true);
    expect(next.map((x) => x.key)).toEqual(s.variants.map((x) => x.key));
    expect(next.find((x) => x.key === "b-100")).toBe(s.variants.find((x) => x.key === "b-100"));
  });
  it("opis trafia na wszystkie progi; pusty czyści", () => {
    const s = base();
    const line = buildCardLines(CAT, s.variants, s.registry)[0];
    const set = setCardLegend(s.variants, line, "  Opis  ", NOW);
    expect(set.filter((x) => x.subcategoryPrefix === "a-").map((x) => x.legend)).toEqual([
      "Opis",
      "Opis",
    ]);
    const cleared = setCardLegend(set, line, "", NOW);
    expect(cleared.every((x) => x.legend === "")).toBe(true);
  });
  it("lista materiałów: pusty wiersz pomijany, powtórzony to błąd przy polu", () => {
    expect(
      validateMaterialRows([
        { material: "Kreda", size: "A4" },
        { material: " ", size: "" },
        { material: "Offset", size: "" },
      ])
    ).toEqual({
      ok: true,
      options: [
        { material: "Kreda", size: "A4" },
        { material: "Offset", size: "" },
      ],
    });
    const dup = validateMaterialRows([
      { material: "Kreda", size: "A4" },
      { material: "kreda ", size: "a4" },
    ]);
    expect(dup).toMatchObject({ ok: false, errors: [{ index: 1, field: "material" }] });
  });
  it("najwyżej 20 materiałów", () => {
    const rows = Array.from({ length: 21 }, (_, i) => ({ material: `M${i}`, size: "" }));
    expect(validateMaterialRows(rows.slice(0, 20)).ok).toBe(true);
    expect(validateMaterialRows(rows).ok).toBe(false);
  });
  it("lista dotyczy całej grupy; pusta lista usuwa pole", () => {
    const s = base();
    const three = [
      { material: "A", size: "" },
      { material: "B", size: "" },
      { material: "C", size: "" },
    ];
    const next = setGroupMaterialOptions(s.variants, CAT, "a-", three, NOW);
    expect(
      next
        .filter((x) => x.subcategoryPrefix === "a-")
        .every((x) => x.materialSizeOptions?.length === 3)
    ).toBe(true);
    expect(next.find((x) => x.key === "b-100")?.materialSizeOptions).toBeUndefined();
    const cleared = setGroupMaterialOptions(next, CAT, "a-", [], NOW);
    expect(cleared.every((x) => x.materialSizeOptions === undefined)).toBe(true);
  });
});
