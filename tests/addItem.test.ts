import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  collectFieldChanges,
  describeNeighbourWarning,
  describeExistingPriceRefusal,
  describePlacement,
  evaluateExistingPrice,
  formatUnitPriceLine,
  mergeEffectiveDefinitions,
  parseQuantityInput,
  priceFieldLabel,
  unitPriceFromTotal,
} from "../src/core/addItem";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";

describe("parseQuantityInput (D-246)", () => {
  it.each([
    ["1000", 1000],
    ["1 000", 1000],
    ["1000 szt", 1000],
    ["1000 szt.", 1000],
    ["1\u00a0000", 1000],
    ["1\u00a0000\u00a0szt.", 1000],
    ["  250 ", 250],
    ["12 345 szt", 12345],
  ])("przyjmuje %j", (raw, qty) => {
    expect(parseQuantityInput(raw)).toEqual({ ok: true, qty });
  });

  it.each(["", "   ", "1.000", "1,5", "-5", "0", "10-20", "abc", "10 20", "szt", "1 00"])(
    "odrzuca %j czytelnym komunikatem",
    (raw) => {
      const r = parseQuantityInput(raw);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.message.length).toBeGreaterThan(5);
        expect(r.message).not.toMatch(/klucz|prefiks/i);
      }
    }
  );
});

describe("unitPriceFromTotal / formatUnitPriceLine", () => {
  it("liczy cenę sztuki", () => {
    expect(unitPriceFromTotal(500, 1000)).toBe(0.5);
    expect(unitPriceFromTotal(500, 0)).toBeNull();
    expect(unitPriceFromTotal(-1, 10)).toBeNull();
    expect(formatUnitPriceLine(500, 1000)).toBe("= 0,50 zł za sztukę");
    expect(formatUnitPriceLine(10, 300)).toBe("= 0,0333 zł za sztukę");
    expect(formatUnitPriceLine(0, 10)).toBeNull();
  });
});

describe("priceFieldLabel", () => {
  it("mówi, za co jest cena, bez „opcjonalnie” i „cały nakład”", () => {
    expect(priceFieldLabel("total-qty")).toBe("Cena za wpisaną ilość sztuk (zł)");
    expect(priceFieldLabel("per-unit")).toBe("Cena za sztukę (zł)");
    expect(priceFieldLabel("per-m2")).toBe("Cena za m² (zł)");
    expect(priceFieldLabel("per-page")).toBe("Cena za stronę (zł)");
    expect(priceFieldLabel("fixed")).toBe("Cena stała (zł)");
  });
});

describe("describeNeighbourWarning", () => {
  const tiers = [
    { qty: 500, price: 450 },
    { qty: 1000, price: 400 },
  ];
  it("ostrzega o tańszym większym nakładzie", () => {
    expect(describeNeighbourWarning(tiers, 1000)).toBe(
      "Sprawdź: 1000 szt. kosztuje mniej (400,00 zł) niż 500 szt. (450,00 zł)."
    );
  });
  it("ostrzega o droższym mniejszym nakładzie", () => {
    expect(describeNeighbourWarning(tiers, 500)).toBe(
      "Sprawdź: 500 szt. kosztuje więcej (450,00 zł) niż 1000 szt. (400,00 zł)."
    );
  });
  it("pomija progi bez ceny > 0 i spójne ceny", () => {
    expect(describeNeighbourWarning([{ qty: 500, price: 0 }, tiers[1]], 1000)).toBeNull();
    expect(
      describeNeighbourWarning(
        [
          { qty: 500, price: 300 },
          { qty: 1000, price: 400 },
        ],
        1000
      )
    ).toBeNull();
    expect(describeNeighbourWarning(tiers, 777)).toBeNull();
  });
});

describe("describePlacement", () => {
  it("formularz, karta, nikt nie czyta, nie wiadomo", () => {
    expect(describePlacement({ kind: "form", formName: "Ulotki" })).toEqual({
      text: "Pojawi się w formularzu Ulotki.",
      blocks: false,
    });
    expect(describePlacement({ kind: "card" }).text).toBe(
      "Pojawi się jako osobna karta pod formularzem."
    );
    const none = describePlacement({ kind: "none", hint: "Zmień cenę w tabeli." });
    expect(none).toEqual({
      text: "Kalkulator nie użyje tej ceny. Zmień cenę w tabeli.",
      blocks: true,
    });
    expect(describePlacement({ kind: "unknown" })).toEqual({
      text: "Dodano do cennika. Sprawdź wynik w kalkulatorze.",
      blocks: false,
    });
  });
});

describe("src/core/addItem jest niezależny od drukarni", () => {
  const dir = join(__dirname, "..", "src", "core", "addItem");
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
  it("nie zawiera id kategorii ani nazw z rejestru", () => {
    const forbidden = BASE_PRICE_CATEGORIES.flatMap((c) => [c.id, c.label ?? ""]).filter(
      (s) => s.length >= 4
    );
    for (const f of files) {
      const text = readFileSync(join(dir, f), "utf-8").toLowerCase();
      for (const word of forbidden) {
        expect(text.includes(word.toLowerCase()), `${f} zawiera „${word}”`).toBe(false);
      }
      expect(text).not.toMatch(/categoryid\s*===/);
      expect(text).not.toMatch(/raz\s*dwa|razdwa/);
    }
  });
  it("działa na wymyślonej kategorii", () => {
    const made = { kind: "form", formName: "Pieczątki" } as const;
    expect(describePlacement(made).text).toContain("Pieczątki");
    expect(
      describeNeighbourWarning(
        [
          { qty: 5, price: 20 },
          { qty: 10, price: 10 },
        ],
        10
      )
    ).toContain("10 szt.");
  });
});

describe("mergeEffectiveDefinitions (D-246 A2)", () => {
  it("szkic ma pierwszeństwo przed zapisaną wersją o tym samym kluczu", () => {
    const saved = [
      { key: "a-10", material: "stary" },
      { key: "b-10", material: "inny" },
    ];
    const drafts = [{ key: "a-10", material: "nowy" }];
    const merged = mergeEffectiveDefinitions(saved, drafts);
    expect(merged.filter((v) => v.key === "a-10")).toEqual([{ key: "a-10", material: "nowy" }]);
    expect(merged).toHaveLength(2);
  });
});

describe("evaluateExistingPrice (D-246 B)", () => {
  const base = { itemText: "1000 szt.", subgroupLabel: "Teczki A4" };
  it("pyta o zmianę istniejącej ceny", () => {
    expect(evaluateExistingPrice({ ...base, oldPrice: 500, newPrice: 650 })).toEqual({
      kind: "ask",
      confirmLabel: "Zmień",
      message: "1000 szt. w „Teczki A4” ma już cenę 500,00 zł. Zmienić na 650,00 zł?",
    });
  });
  it("pozycja bez ceny", () => {
    expect(evaluateExistingPrice({ ...base, oldPrice: null, newPrice: 650 })).toEqual({
      kind: "ask",
      confirmLabel: "Zmień",
      message: "1000 szt. w „Teczki A4” nie ma jeszcze ceny. Ustawić 650,00 zł?",
    });
  });
  it("ta sama cena nie zapisuje", () => {
    expect(evaluateExistingPrice({ ...base, oldPrice: 500, newPrice: 500 }).kind).toBe("same");
  });
  it("pusta nowa cena nie zeruje istniejącej", () => {
    expect(evaluateExistingPrice({ ...base, oldPrice: 500, newPrice: null }).kind).toBe(
      "blocked-empty"
    );
  });
  it("odmowa z kwotą", () => {
    expect(describeExistingPriceRefusal(5)).toBe(
      "Ta cena już istnieje: 5,00 zł. Zmień ją w tabeli cennika."
    );
  });
});

describe("describePlacement — stan ceny (D-246 P1)", () => {
  it("pusta cena nie obiecuje karty ani miejsca w formularzu", () => {
    expect(describePlacement({ kind: "card" }, "empty")).toEqual({
      text: "Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny pojawi się jako osobna karta pod formularzem.",
      blocks: false,
    });
    expect(describePlacement({ kind: "form", formName: "Ulotki" }, "empty").text).toBe(
      "Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny pojawi się w formularzu Ulotki."
    );
  });
  it("wpisane 0 to brak ceny", () => {
    expect(describePlacement({ kind: "card" }, "zero").text).toBe(
      "Cena 0 to brak ceny: klient zobaczy „—” i nie doda do koszyka."
    );
  });
  it("„nie wiadomo” i blokada bez zmian", () => {
    for (const price of ["empty", "zero"] as const) {
      expect(describePlacement({ kind: "unknown" }, price)).toEqual(
        describePlacement({ kind: "unknown" })
      );
      expect(describePlacement({ kind: "none", hint: "X." }, price)).toEqual(
        describePlacement({ kind: "none", hint: "X." })
      );
    }
  });
});

describe("evaluateExistingPrice — cena 0 i zmienione pola (D-246 P2, P3)", () => {
  const base = { itemText: "1000 szt.", subgroupLabel: "Teczki A4" };
  const material = { name: "materiał", shared: true };
  const legend = { name: "opis legendy" };

  it("stara cena 0 = brak ceny", () => {
    expect(evaluateExistingPrice({ ...base, oldPrice: 0, newPrice: 650 }).message).toBe(
      "1000 szt. w „Teczki A4” nie ma jeszcze ceny. Ustawić 650,00 zł?"
    );
    for (const oldPrice of [0, null])
      for (const newPrice of [0, null])
        expect(evaluateExistingPrice({ ...base, oldPrice, newPrice })).toEqual({
          kind: "same",
          message: "Ta pozycja już jest w cenniku (bez ceny).",
        });
    expect(describeExistingPriceRefusal(0)).toBe(
      "Ta pozycja już istnieje. Zmień jej cenę w tabeli cennika."
    );
  });
  it("nowa cena 0 przy istniejącej cenie mówi o „—”", () => {
    expect(evaluateExistingPrice({ ...base, oldPrice: 500, newPrice: 0 })).toEqual({
      kind: "ask",
      confirmLabel: "Zmień",
      message:
        "1000 szt. w „Teczki A4” ma już cenę 500,00 zł. Wpisano 0, więc klient zobaczy „—”. Zmienić?",
    });
  });
  it("ta sama cena + zmienione pola: pytanie o zapis pól", () => {
    expect(
      evaluateExistingPrice({
        ...base,
        oldPrice: 500,
        newPrice: 500,
        changedFields: [material, legend],
      })
    ).toEqual({
      kind: "ask",
      confirmLabel: "Zapisz zmiany",
      message:
        "Cena bez zmian (500,00 zł). Zapisać zmienione pola: materiał, opis legendy? Materiał i rozmiar zmienią się dla wszystkich nakładów w „Teczki A4”.",
    });
    expect(
      evaluateExistingPrice({ ...base, oldPrice: 500, newPrice: 500, changedFields: [legend] })
        .message
    ).toBe("Cena bez zmian (500,00 zł). Zapisać zmienione pola: opis legendy?");
    expect(
      evaluateExistingPrice({
        ...base,
        oldPrice: 500,
        newPrice: 500,
        changedFields: [{ ...material, removed: true }],
      }).message
    ).toContain("materiał: usunięty");
  });
  it("inna cena i pusta cena mówią, co stanie się z polami", () => {
    expect(
      evaluateExistingPrice({
        ...base,
        oldPrice: 500,
        newPrice: 650,
        changedFields: [material, legend],
      }).message
    ).toBe(
      "1000 szt. w „Teczki A4” ma już cenę 500,00 zł. Zmienić na 650,00 zł? Zapiszą się też: materiał, opis legendy."
    );
    const empty = evaluateExistingPrice({
      ...base,
      oldPrice: 500,
      newPrice: null,
      changedFields: [material],
    });
    expect(empty.kind).toBe("blocked-empty");
    expect(empty.message).toMatch(/Zmienione pola nie zostały zapisane: materiał\.$/);
  });
  it("puste opisy = bez zmian, wyczyszczony materiał = usunięty", () => {
    expect(
      collectFieldChanges([
        { name: "materiał", saved: "kreda", typed: " ", showsSaved: true },
        { name: "rozmiar", saved: "A4", typed: "A4", showsSaved: true },
        { name: "opis wariantu", saved: "Teczka", typed: "" },
        { name: "opis legendy", saved: "stary", typed: "nowy" },
      ])
    ).toEqual([{ name: "materiał", removed: true, shared: true }, { name: "opis legendy" }]);
  });
});
