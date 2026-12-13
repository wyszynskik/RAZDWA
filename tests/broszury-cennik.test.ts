import { describe, it, expect } from "vitest";
import {
  BROSZURY_DEFAULT_PAGES,
  buildBroszuryKey,
  buildBroszuryPagesPrefix,
  buildBroszuryPrefix,
  formatBroszuryPages,
  getBroszuryPoints,
  isBroszuryKeyTaken,
  listBroszuryCombinations,
  listBroszuryPageCounts,
  parseBroszuryKey,
  parseBroszuryPagesPrefix,
  parseBroszuryPrefix,
  quoteBroszury,
  type BroszuryQuoteInput,
} from "../src/core/broszuryCennik";
import { buildTombstoneKey } from "../src/core/tombstones";

const K = (pages: number, qty: number) => buildBroszuryKey("kreda170", "a4", pages, qty);

const base: BroszuryQuoteInput = {
  paper: "kreda170",
  format: "a4",
  pages: 12,
  qty: 50,
  surchargeIds: [],
  express: false,
};

const noSurcharges = (b: number) => b;

describe("broszuryCennik — klucze", () => {
  it("buduje klucz z papierem przed formatem", () => {
    expect(buildBroszuryPrefix("satyna120", "dl")).toBe("broszury-katalogi-satyna120-dl-");
    expect(buildBroszuryPagesPrefix("kreda250", "a5", 16)).toBe(
      "broszury-katalogi-kreda250-a5-16str-"
    );
    expect(K(12, 100)).toBe("broszury-katalogi-kreda170-a4-12str-100");
  });

  it("parse ↔ build", () => {
    expect(parseBroszuryKey("broszury-katalogi-kreda170-a4-12str-100")).toEqual({
      paper: "kreda170",
      format: "a4",
      pages: 12,
      qty: 100,
    });
    expect(parseBroszuryPrefix("broszury-katalogi-satyna120-a5-")).toEqual({
      paper: "satyna120",
      format: "a5",
    });
    expect(parseBroszuryPagesPrefix("broszury-katalogi-satyna120-a5-8str-")).toEqual({
      paper: "satyna120",
      format: "a5",
      pages: 8,
    });
  });

  it("odrzuca stary schemat, zły papier/format, 0 i liczbę stron > 500", () => {
    for (const key of [
      "broszury-katalogi-a4-1-50",
      "broszury-katalogi-a4-201-500",
      "broszury-katalogi-a4-7777",
      "broszury-katalogi-kreda350-a4-12str-100",
      "broszury-katalogi-kreda170-a3-12str-100",
      "broszury-katalogi-kreda170-a4-0str-100",
      "broszury-katalogi-kreda170-a4-12str-0",
      "broszury-katalogi-kreda170-a4-501str-100",
      "broszury-katalogi-kreda170-a4-12-100",
      "broszury-katalogi-kreda350g-100",
      "broszury-katalogi-kreda170-a4-012str-100",
      "broszury-katalogi-kreda170-a4-12str-0100",
    ]) {
      expect(parseBroszuryKey(key), key).toBeNull();
    }
    expect(parseBroszuryPrefix("broszury-katalogi-a4-")).toBeNull();
    expect(parseBroszuryPagesPrefix("broszury-katalogi-kreda170-a4-")).toBeNull();
  });

  it("9 kombinacji papier · format w kolejności papier → format", () => {
    const combos = listBroszuryCombinations().map((c) => buildBroszuryPrefix(c.paper, c.format));
    expect(combos).toHaveLength(9);
    expect(combos[0]).toBe("broszury-katalogi-satyna120-a4-");
    expect(combos[8]).toBe("broszury-katalogi-kreda250-dl-");
  });

  it("odmiana liczby stron", () => {
    expect(formatBroszuryPages(1)).toBe("1 strona");
    expect(formatBroszuryPages(24)).toBe("24 strony");
    expect(formatBroszuryPages(12)).toBe("12 stron");
    expect(formatBroszuryPages(64)).toBe("64 strony");
    expect(formatBroszuryPages(112)).toBe("112 stron");
    expect(BROSZURY_DEFAULT_PAGES.map(formatBroszuryPages)).toEqual([
      "8 stron",
      "12 stron",
      "16 stron",
      "20 stron",
      "24 strony",
      "32 strony",
      "48 stron",
      "64 strony",
    ]);
  });

  it("listBroszuryPageCounts: unia rosnąco, bez nagrobków i obcych kluczy", () => {
    const prices = {
      [K(36, 50)]: 1,
      [K(12, 50)]: 1,
      [buildBroszuryKey("satyna120", "dl", 12, 10)]: 1,
      [buildBroszuryKey("kreda250", "a5", 100, 10)]: 1,
      [buildTombstoneKey(buildBroszuryKey("kreda250", "a5", 100, 10))]: 1,
      "broszury-katalogi-a4-1-50": 1,
    };
    expect(listBroszuryPageCounts(prices)).toEqual([12, 36]);
    expect(listBroszuryPageCounts(prices, { paper: "satyna120", format: "dl" })).toEqual([12]);
  });

  it("isBroszuryKeyTaken: zajęty tylko bez nagrobka", () => {
    expect(isBroszuryKeyTaken({ [K(12, 50)]: 1 }, K(12, 50))).toBe(true);
    expect(isBroszuryKeyTaken({}, K(12, 50))).toBe(false);
    expect(
      isBroszuryKeyTaken({ [K(12, 50)]: 1, [buildTombstoneKey(K(12, 50))]: 1 }, K(12, 50))
    ).toBe(false);
  });
});

describe("broszuryCennik — punkty i interpolacja (D-110)", () => {
  const prices = { [K(12, 50)]: 100, [K(12, 100)]: 160 };
  const q = (over: Partial<BroszuryQuoteInput>, p: Record<string, unknown> = prices) =>
    quoteBroszury({ ...base, ...over }, { prices: p, applySurcharges: noSurcharges });

  it("w punkcie", () => {
    expect(q({ qty: 50 }).totalPrice).toBe(100);
    expect(q({ qty: 100 }).totalPrice).toBe(160);
  });

  it("między punktami liniowo", () => {
    expect(q({ qty: 75 }).totalPrice).toBe(130);
  });

  it("poniżej pierwszego punktu = cena pierwszego punktu", () => {
    expect(q({ qty: 10 }).totalPrice).toBe(100);
  });

  it("powyżej ostatniego = cena/szt ostatniego × nakład", () => {
    expect(q({ qty: 200 }).totalPrice).toBe(320);
    expect(q({ qty: 200 }).unitPrice).toBe(1.6);
  });

  it("nagrobek i 0 wycięte przed interpolacją", () => {
    const tomb = { ...prices, [buildTombstoneKey(K(12, 100))]: 1 };
    expect(getBroszuryPoints(tomb, "kreda170", "a4", 12)).toEqual([{ qty: 50, price: 100 }]);
    expect(q({ qty: 200 }, tomb).totalPrice).toBe(400);
    const zero = { ...prices, [K(12, 100)]: 0 };
    expect(q({ qty: 200 }, zero).totalPrice).toBe(400);
    const nul = { ...prices, [K(12, 100)]: null };
    expect(q({ qty: 200 }, nul).totalPrice).toBe(400);
  });

  it("brak punktów → null (D-102)", () => {
    const r = q({}, {});
    expect(r.basePrice).toBeNull();
    expect(r.totalPrice).toBeNull();
    expect(r.unitPrice).toBeNull();
    expect(q({}, { [K(12, 50)]: 0, [K(12, 100)]: -5 }).totalPrice).toBeNull();
  });

  it("inna liczba stron / papier / format → null, bez fallbacku", () => {
    expect(q({ pages: 16 }).totalPrice).toBeNull();
    expect(q({ paper: "satyna120" }).totalPrice).toBeNull();
    expect(q({ format: "a5" }).totalPrice).toBeNull();
  });

  it("nieprawidłowy nakład → null", () => {
    expect(q({ qty: 0 }).totalPrice).toBeNull();
    expect(q({ qty: 2.5 }).totalPrice).toBeNull();
  });
});

describe("broszuryCennik — kolejność baza → dopłaty → EXPRESS (D-113)", () => {
  const prices = { [K(12, 50)]: 100, [K(12, 100)]: 160 };

  it("dopłaty od bazy, EXPRESS od ceny po dopłatach", () => {
    // baza 130,00 (75 szt.) → +10% dopłat = 143,00 → EXPRESS 20% × 143,00 = 28,60 → 171,60
    const r = quoteBroszury(
      { ...base, qty: 75, surchargeIds: ["x"], express: true },
      { prices, expressRate: 0.2, applySurcharges: (b, ids) => (ids.length ? b * 1.1 : b) }
    );
    expect(r.basePrice).toBe(130);
    expect(r.afterSurcharges).toBe(143);
    expect(r.expressCost).toBe(28.6);
    expect(r.expressRate).toBe(0.2);
    expect(r.totalPrice).toBe(171.6);
    expect(r.unitPrice).toBe(2.29);
  });

  it("jedno zaokrąglenie na krok", () => {
    // baza 100,00 → +7,5% = 107,50 → EXPRESS 33% × 107,50 = 35,475 → 35,48 → 142,98
    const r = quoteBroszury(
      { ...base, surchargeIds: ["x"], express: true },
      { prices, expressRate: 0.33, applySurcharges: (b) => b * 1.075 }
    );
    expect(r.afterSurcharges).toBe(107.5);
    expect(r.expressCost).toBe(35.48);
    expect(r.totalPrice).toBe(142.98);
  });

  it("bez EXPRESS: expressCost 0, razem = po dopłatach", () => {
    const r = quoteBroszury(base, { prices, expressRate: 0.2, applySurcharges: noSurcharges });
    expect(r.expressCost).toBe(0);
    expect(r.expressRate).toBe(0);
    expect(r.totalPrice).toBe(100);
  });
});
