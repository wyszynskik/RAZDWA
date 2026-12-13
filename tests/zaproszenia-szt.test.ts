import { describe, it, expect, vi, afterEach } from "vitest";
import {
  calculateZaproszeniaKreda,
  resolveZaproszeniaSztDiscountRate,
  type ZaproszeniaKredaOptions,
} from "../src/categories/zaproszenia-kreda";
import {
  getPrice,
  resetPrices,
  setPrice,
  setVariantDefinitions,
} from "../src/services/priceService";
import { buildSurchargeVariant, surchargeRateKey } from "../src/core/dynamicSurcharges";
import { buildTombstoneKey } from "../src/core/tombstones";
import {
  ZAPROSZENIA_SZT_DISCOUNT_KEY,
  ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD,
  ZAPROSZENIA_SZT_MIN_QTY,
  buildZaproszeniaSztKey,
  isZaproszeniaSztCombinationAllowed,
  listZaproszeniaSztCombinations,
  normalizeZaproszeniaSztDiscountRate,
  parseZaproszeniaSztKey,
  parseZaproszeniaSztPrefix,
  buildZaproszeniaSztLegendRows,
  formatZaproszeniaSztDiscountLabel,
  formatZaproszeniaSztMinimumMessage,
  resolveZaproszeniaPaper,
  resolveZaproszeniaPaperOptions,
} from "../src/core/zaproszeniaSzt";
import pricesJson from "../src/config/prices.json";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";

// Wartości wyłącznie testowe — nie są cenami z cennika.
const TEST_UNIT = 3;

function setKey(key: string, value: number | null): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [key]: value });
}

function tombstone(key: string): void {
  setKey(buildTombstoneKey(key), 1);
}

const opts = (over: Partial<ZaproszeniaKredaOptions> = {}): ZaproszeniaKredaOptions => ({
  format: "A5",
  qty: 50,
  sides: 1,
  isFolded: false,
  isSatin: false,
  isModigliani: false,
  express: false,
  material: "kreda350",
  ...over,
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetPrices();
  setVariantDefinitions([]);
});

describe("Zaproszenia za sztukę — schemat kluczy i kombinacje", () => {
  it("buduje i parsuje klucz -1", () => {
    expect(buildZaproszeniaSztKey("kreda350", "a5", "single")).toBe(
      "zaproszenia-szt-kreda350-a5-single-1"
    );
    expect(parseZaproszeniaSztKey("zaproszenia-szt-modigliani260-winietka-single-1")).toEqual({
      material: "modigliani260",
      format: "winietka",
      sides: "single",
    });
    expect(parseZaproszeniaSztKey("zaproszenia-a5-single-normal-1")).toBeNull();
    expect(parseZaproszeniaSztPrefix("zaproszenia-szt-satyna350-15x15-double-")).not.toBeNull();
  });

  it("winietka: brak dwustronnych i Kredy 200g", () => {
    expect(isZaproszeniaSztCombinationAllowed("kreda350", "winietka", "single")).toBe(true);
    expect(isZaproszeniaSztCombinationAllowed("kreda350", "winietka", "double")).toBe(false);
    expect(isZaproszeniaSztCombinationAllowed("kreda200", "winietka", "single")).toBe(false);
    expect(parseZaproszeniaSztKey("zaproszenia-szt-kreda200-winietka-single-1")).toBeNull();
    expect(parseZaproszeniaSztKey("zaproszenia-szt-satyna350-winietka-double-1")).toBeNull();
    const combos = listZaproszeniaSztCombinations();
    expect(combos).toHaveLength(35);
    expect(combos.some((c) => c.format === "winietka" && c.sides === "double")).toBe(false);
    expect(combos.some((c) => c.format === "winietka" && c.material === "kreda200")).toBe(false);
  });

  it("nieznany materiał / format → niedozwolone", () => {
    expect(isZaproszeniaSztCombinationAllowed("kreda_200", "a5", "single")).toBe(false);
    expect(isZaproszeniaSztCombinationAllowed("kreda350", "a4", "single")).toBe(false);
  });

  it("prices.json: jedyna nowa wartość to stawka rabatu 0.1, zero cen za sztukę", () => {
    const defaults = (pricesJson as { defaultPrices: Record<string, unknown> }).defaultPrices;
    expect(defaults[ZAPROSZENIA_SZT_DISCOUNT_KEY]).toBe(0.1);
    expect(Object.keys(defaults).some((k) => k.startsWith("zaproszenia-szt-"))).toBe(false);
  });
});

describe("Zaproszenia za sztukę — cena × ilość dla 4 materiałów", () => {
  it.each(["kreda350", "kreda200", "satyna350", "modigliani260"])("%s: cena × ilość", (m) => {
    setKey(`zaproszenia-szt-${m}-a5-single-1`, TEST_UNIT);
    const r = calculateZaproszeniaKreda(opts({ material: m, qty: 50 }));
    expect(r.mode).toBe("per-unit");
    expect(r.priceSource).toBe("szt");
    expect(r.unitPrice).toBe(TEST_UNIT);
    expect(r.basePrice).toBe(150);
    expect(r.totalPrice).toBe(150);
  });

  it("Modigliani: własna cena BEZ modifier-modigliani (brak podwójnego +20%)", () => {
    setKey("zaproszenia-szt-modigliani260-a5-single-1", TEST_UNIT);
    const r = calculateZaproszeniaKreda(opts({ material: "modigliani260", isModigliani: true }));
    expect(r.totalPrice).toBe(150);
  });

  it("15x15 i winietka z ceną liczą cena × ilość", () => {
    setKey("zaproszenia-szt-satyna350-15x15-double-1", TEST_UNIT);
    setKey("zaproszenia-szt-kreda350-winietka-single-1", 2);
    expect(
      calculateZaproszeniaKreda(opts({ material: "satyna350", format: "15x15", sides: 2 }))
        .totalPrice
    ).toBe(150);
    expect(
      calculateZaproszeniaKreda(opts({ material: "kreda350", format: "Winietka" })).totalPrice
    ).toBe(100);
  });
});

describe("Zaproszenia za sztukę — rabat, EXPRESS, dopłaty, minimum", () => {
  it("rabat: 100 szt. bez rabatu, 101 szt. −10% (domyślna stawka)", () => {
    setKey("zaproszenia-szt-kreda350-a5-single-1", TEST_UNIT);
    expect(ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD).toBe(100);
    const r100 = calculateZaproszeniaKreda(opts({ qty: 100 }));
    expect(r100.discountAmount).toBe(0);
    expect(r100.totalPrice).toBe(300);
    const r101 = calculateZaproszeniaKreda(opts({ qty: 101 }));
    expect(r101.basePrice).toBe(303);
    expect(r101.discountRate).toBe(0.1);
    expect(r101.discountAmount).toBe(30.3);
    expect(r101.discountedBasePrice).toBe(272.7);
    expect(r101.totalPrice).toBe(272.7);
  });

  it("stawka rabatu edytowalna kluczem; usunięta/pusta/spoza (0;1) = 0%", () => {
    setKey("zaproszenia-szt-kreda350-a5-single-1", TEST_UNIT);
    setKey(ZAPROSZENIA_SZT_DISCOUNT_KEY, 0.2);
    expect(calculateZaproszeniaKreda(opts({ qty: 200 })).totalPrice).toBe(480);
    for (const bad of [0, 1, 1.5, -0.1, null]) {
      setKey(ZAPROSZENIA_SZT_DISCOUNT_KEY, bad);
      const r = calculateZaproszeniaKreda(opts({ qty: 200 }));
      expect(r.discountRate).toBe(0);
      expect(r.discountAmount).toBe(0);
      expect(r.totalPrice).toBe(600);
    }
    setKey(ZAPROSZENIA_SZT_DISCOUNT_KEY, 0.2);
    tombstone(ZAPROSZENIA_SZT_DISCOUNT_KEY);
    expect(resolveZaproszeniaSztDiscountRate()).toBe(0);
    expect(normalizeZaproszeniaSztDiscountRate("0.1")).toBe(0);
  });

  it("EXPRESS liczony od ceny po rabacie", () => {
    setKey("zaproszenia-szt-kreda350-a5-single-1", TEST_UNIT);
    // 101 × 3 = 303 → −30,30 = 272,70 → × 1,2 = 327,24
    const r = calculateZaproszeniaKreda(opts({ qty: 101, express: true }));
    expect(r.totalPrice).toBe(327.24);
  });

  it("dopłata globalna liczona od ceny po rabacie", () => {
    const storage: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });
    setKey("zaproszenia-szt-kreda350-a5-single-1", TEST_UNIT);
    setVariantDefinitions([buildSurchargeVariant("skladanie", "Składanie", ["zaproszenia"])]);
    setPrice("defaultPrices." + surchargeRateKey("skladanie"), 0.5);
    const r = calculateZaproszeniaKreda(opts({ qty: 101, checkedSurchargeIds: ["skladanie"] }));
    // 272,70 × 1,5 = 409,05
    expect(r.totalPrice).toBe(409.05);
  });

  it("minimum: 29 szt. blokada (cena widoczna), 30 szt. OK", () => {
    setKey("zaproszenia-szt-kreda350-a5-single-1", TEST_UNIT);
    expect(ZAPROSZENIA_SZT_MIN_QTY).toBe(30);
    const r29 = calculateZaproszeniaKreda(opts({ qty: 29 }));
    expect(r29.belowMinimum).toBe(true);
    expect(r29.totalPrice).toBe(87);
    const r30 = calculateZaproszeniaKreda(opts({ qty: 30 }));
    expect(r30.belowMinimum).toBe(false);
    expect(r30.totalPrice).toBe(90);
  });
});

describe("Zaproszenia za sztukę — migracja (bez ceny -1 liczy po staremu)", () => {
  const legacy = (over: Partial<ZaproszeniaKredaOptions>) => {
    const { material: _m, ...rest } = opts(over);
    return calculateZaproszeniaKreda(rest);
  };

  const cases: Array<[string, Partial<ZaproszeniaKredaOptions>]> = [
    ["kreda350", {}],
    ["kreda200", {}],
    ["satyna350", { isSatin: true }],
    ["modigliani260", { isModigliani: true }],
  ];

  it.each(cases)("%s → stary wynik identyczny (format × strony × ilość × EXPRESS)", (m, flags) => {
    for (const format of ["A6", "A5", "DL"]) {
      for (const sides of [1, 2]) {
        for (const qty of [10, 29, 37, 101, 150, 300]) {
          for (const express of [false, true]) {
            const before = legacy({ format, sides, qty, express, ...flags });
            const after = calculateZaproszeniaKreda(
              opts({ material: m, format, sides, qty, express })
            );
            expect(after.priceSource).toBe("legacy");
            expect(after.totalPrice).toBe(before.totalPrice);
            expect(after.basePrice).toBe(before.basePrice);
            expect(after.discountAmount).toBeUndefined();
            expect(after.belowMinimum).toBeUndefined();
          }
        }
      }
    }
  });

  it("modigliani260 bez ceny = satyna × 1,2 (wariant normal)", () => {
    const satyna = calculateZaproszeniaKreda(opts({ material: "satyna350", qty: 50 }));
    const modi = calculateZaproszeniaKreda(opts({ material: "modigliani260", qty: 50 }));
    expect(modi.totalPrice).toBeCloseTo((satyna.totalPrice ?? 0) * 1.2, 2);
  });

  it("stary klucz -1 (D-212) dalej działa w fallbacku, bez rabatu i minimum", () => {
    setKey("zaproszenia-a5-single-normal-1", TEST_UNIT);
    const r = calculateZaproszeniaKreda(opts({ material: "kreda200", qty: 101 }));
    expect(r.priceSource).toBe("legacy");
    expect(r.mode).toBe("per-unit");
    expect(r.totalPrice).toBe(303);
  });

  it("✕ (tombstone) nowego klucza → wraca stara tabela kredy", () => {
    const before = calculateZaproszeniaKreda(opts({ qty: 50 }));
    setKey("zaproszenia-szt-kreda350-a5-single-1", TEST_UNIT);
    expect(calculateZaproszeniaKreda(opts({ qty: 50 })).priceSource).toBe("szt");
    tombstone("zaproszenia-szt-kreda350-a5-single-1");
    const after = calculateZaproszeniaKreda(opts({ qty: 50 }));
    expect(after.priceSource).toBe("legacy");
    expect(after.totalPrice).toBe(before.totalPrice);
  });

  it("cena 0 / null pod nowym kluczem → stara ścieżka", () => {
    for (const v of [0, null, -2]) {
      setKey("zaproszenia-szt-kreda350-a5-single-1", v);
      expect(calculateZaproszeniaKreda(opts()).priceSource).toBe("legacy");
    }
  });
});

describe("Zaproszenia za sztukę — Składane = stary mechanizm (decyzja 2026-12-13)", () => {
  const legacyFolded = (over: Partial<ZaproszeniaKredaOptions>) => {
    const { material: _m, ...rest } = opts({ ...over, isFolded: true });
    return calculateZaproszeniaKreda(rest);
  };

  const cases: Array<[string, Partial<ZaproszeniaKredaOptions>]> = [
    ["kreda350", {}],
    ["kreda200", {}],
    ["satyna350", { isSatin: true }],
    ["modigliani260", { isModigliani: true }],
  ];

  it.each(cases)("%s składane = stare progi składane (format × strony × ilość)", (m, flags) => {
    for (const format of ["A6", "A5", "DL"]) {
      for (const sides of [1, 2]) {
        for (const qty of [10, 29, 50, 101, 300]) {
          for (const express of [false, true]) {
            const before = legacyFolded({ format, sides, qty, express, ...flags });
            const after = calculateZaproszeniaKreda(
              opts({ material: m, format, sides, qty, express, isFolded: true })
            );
            expect(after.priceSource).toBe("legacy");
            expect(after.totalPrice).not.toBeNull();
            expect(after.totalPrice).toBe(before.totalPrice);
            expect(after.basePrice).toBe(before.basePrice);
            expect(after.discountAmount).toBeUndefined();
            expect(after.belowMinimum).toBeUndefined();
          }
        }
      }
    }
  });

  it("modigliani260 składane = satyna składana × 1,2", () => {
    const satyna = calculateZaproszeniaKreda(
      opts({ material: "satyna350", qty: 50, isFolded: true })
    );
    const modi = calculateZaproszeniaKreda(
      opts({ material: "modigliani260", qty: 50, isFolded: true })
    );
    expect(modi.totalPrice).toBeCloseTo((satyna.totalPrice ?? 0) * 1.2, 2);
  });

  it("składane różni się od nieskładanego (inne progi)", () => {
    const folded = calculateZaproszeniaKreda(opts({ qty: 50, isFolded: true }));
    const normal = calculateZaproszeniaKreda(opts({ qty: 50 }));
    expect(folded.totalPrice).not.toBe(normal.totalPrice);
  });

  it("istniejąca cena za sztukę jest ignorowana dla składanych", () => {
    for (const [m, flags] of cases) {
      setKey(`zaproszenia-szt-${m}-a5-single-1`, TEST_UNIT);
      const before = legacyFolded({ qty: 101, ...flags });
      const after = calculateZaproszeniaKreda(opts({ material: m, qty: 101, isFolded: true }));
      expect(after.priceSource).toBe("legacy");
      expect(after.unitPrice).toBeUndefined();
      expect(after.totalPrice).toBe(before.totalPrice);
      // Ta sama kombinacja bez składania dalej bierze cenę za sztukę.
      expect(calculateZaproszeniaKreda(opts({ material: m, qty: 50 })).totalPrice).toBe(150);
    }
  });

  it("15x15 i Winietka składane → null (missing), także z ceną za sztukę", () => {
    setKey("zaproszenia-szt-kreda350-15x15-single-1", TEST_UNIT);
    setKey("zaproszenia-szt-kreda350-winietka-single-1", TEST_UNIT);
    for (const format of ["15x15", "Winietka"]) {
      const r = calculateZaproszeniaKreda(opts({ format, isFolded: true }));
      expect(r.mode).toBe("missing");
      expect(r.totalPrice).toBeNull();
      expect(r.basePrice).toBeNull();
    }
  });
});

describe("Zaproszenia — pełny wybór papieru (13 opcji z 1cef14e6)", () => {
  // Kolejność i wartości `#zapPaper` z main 1cef14e6.
  const PAPERS_1CEF = [
    "kreda_130",
    "kreda_170",
    "kreda_200",
    "kreda_250",
    "kreda_300",
    "kreda_350",
    "satyna_130",
    "satyna_170",
    "satyna_200",
    "satyna_250",
    "satyna_300",
    "satyna_350",
    "modigliani",
  ];
  const LEGACY_PAPERS = PAPERS_1CEF.filter(
    (v) => !["kreda_200", "kreda_350", "satyna_350", "modigliani"].includes(v)
  );

  // Opcje liczenia dokładnie jak w widoku na 1cef14e6 (bez `material`).
  const options1cef = (paper: string, over: Partial<ZaproszeniaKredaOptions>) => {
    const { material: _m, ...rest } = opts({
      ...over,
      isSatin: paper.startsWith("satyna"),
      isModigliani: paper === "modigliani",
    });
    return rest;
  };
  // Opcje liczenia jak w obecnym widoku (mapowanie wartości papieru).
  const optionsNow = (paper: string, over: Partial<ZaproszeniaKredaOptions>) => {
    const { material: _m, ...rest } = opts(over);
    return { ...rest, ...resolveZaproszeniaPaperOptions(paper) };
  };

  it("HTML: 13 opcji w kolejności z 1cef14e6, bez duplikatów, domyślnie 200g Kreda", () => {
    const html = readFileSync(
      resolvePath(__dirname, "../docs/categories/zaproszenia-kreda.html"),
      "utf-8"
    );
    const select = html.slice(html.indexOf('<select id="zapPaper">'));
    const body = select.slice(0, select.indexOf("</select>"));
    const values = [...body.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
    const labels = [...body.matchAll(/<option[^>]*>([^<]+)</g)].map((m) => m[1].trim());
    expect(values).toEqual(PAPERS_1CEF);
    expect(new Set(labels).size).toBe(13);
    const grams = labels.map((l) =>
      l
        .match(/^(\d+)g (Kreda|Satyna)/)
        ?.slice(1)
        .join(" ")
    );
    expect(new Set(grams.filter(Boolean)).size).toBe(12);
    expect(body).toMatch(/<option value="kreda_200" selected>/);
    expect([...body.matchAll(/selected/g)]).toHaveLength(1);
  });

  it("mapowanie: 4 materiały (stare i nowe id), 9 papierów → stara ścieżka", () => {
    expect(resolveZaproszeniaPaper("kreda_200")).toEqual({ material: "kreda200" });
    expect(resolveZaproszeniaPaper("kreda_350")).toEqual({ material: "kreda350" });
    expect(resolveZaproszeniaPaper("satyna_350")).toEqual({ material: "satyna350" });
    expect(resolveZaproszeniaPaper("modigliani")).toEqual({ material: "modigliani260" });
    for (const id of ["kreda200", "kreda350", "satyna350", "modigliani260"]) {
      expect(resolveZaproszeniaPaper(id)).toEqual({ material: id });
    }
    for (const v of LEGACY_PAPERS) {
      expect(resolveZaproszeniaPaper(v)).toEqual({
        legacy: { isSatin: v.startsWith("satyna"), isModigliani: false },
      });
      expect(resolveZaproszeniaPaperOptions(v).material).toBeUndefined();
    }
  });

  it.each(PAPERS_1CEF)(
    "%s bez cen za sztukę = wynik z 1cef14e6 (format × strony × składane × ilość × EXPRESS)",
    (paper) => {
      for (const format of ["A6", "A5", "DL"]) {
        for (const sides of [1, 2]) {
          for (const isFolded of [false, true]) {
            for (const qty of [10, 29, 50, 101, 300]) {
              for (const express of [false, true]) {
                const over = { format, sides, isFolded, qty, express };
                const before = calculateZaproszeniaKreda(options1cef(paper, over));
                const after = calculateZaproszeniaKreda(optionsNow(paper, over));
                expect(after.totalPrice).not.toBeNull();
                expect(after.totalPrice).toBe(before.totalPrice);
                expect(after.basePrice).toBe(before.basePrice);
                expect(after.discountAmount).toBeUndefined();
                expect(after.belowMinimum).toBeUndefined();
              }
            }
          }
        }
      }
    }
  );

  it("9 starych papierów ignoruje ceny za sztukę (cena kreda350 nie zmienia 300g Kreda)", () => {
    for (const m of ["kreda350", "kreda200", "satyna350", "modigliani260"]) {
      for (const f of ["a6", "a5", "dl"]) {
        for (const sd of ["single", "double"]) {
          setKey(`zaproszenia-szt-${m}-${f}-${sd}-1`, TEST_UNIT);
        }
      }
    }
    for (const paper of LEGACY_PAPERS) {
      for (const qty of [10, 50, 101]) {
        const before = calculateZaproszeniaKreda(options1cef(paper, { qty }));
        const after = calculateZaproszeniaKreda(optionsNow(paper, { qty }));
        expect(after.priceSource).toBeUndefined();
        expect(after.totalPrice).toBe(before.totalPrice);
      }
    }
    // 350g Kreda z ceną za sztukę: zachowanie z #317 (cena × ilość, rabat od 101).
    const k350 = calculateZaproszeniaKreda(optionsNow("kreda_350", { qty: 50 }));
    expect(k350.priceSource).toBe("szt");
    expect(k350.totalPrice).toBe(150);
    const k350d = calculateZaproszeniaKreda(optionsNow("kreda_350", { qty: 101 }));
    expect(k350d.discountRate).toBe(0.1);
    expect(k350d.totalPrice).toBe(272.7);
    expect(calculateZaproszeniaKreda(optionsNow("kreda_350", { qty: 29 })).belowMinimum).toBe(true);
  });
});

describe("Zaproszenia za sztukę — brak ceny (D-102)", () => {
  it("15x15 i winietka bez ceny → null (missing), nigdy 0", () => {
    for (const format of ["15x15", "Winietka"]) {
      const r = calculateZaproszeniaKreda(opts({ format }));
      expect(r.mode).toBe("missing");
      expect(r.totalPrice).toBeNull();
      expect(r.basePrice).toBeNull();
    }
  });

  it("tombstone na kluczu 15x15 → null po scaleniu z fabryką", () => {
    setKey("zaproszenia-szt-kreda350-15x15-single-1", TEST_UNIT);
    tombstone("zaproszenia-szt-kreda350-15x15-single-1");
    expect(calculateZaproszeniaKreda(opts({ format: "15x15" })).totalPrice).toBeNull();
  });

  it("niedozwolona kombinacja nie bierze cudzej ceny", () => {
    setKey("zaproszenia-szt-kreda350-winietka-single-1", TEST_UNIT);
    expect(
      calculateZaproszeniaKreda(opts({ material: "kreda350", format: "Winietka", sides: 2 }))
        .totalPrice
    ).toBeNull();
    expect(
      calculateZaproszeniaKreda(opts({ material: "kreda200", format: "Winietka" })).totalPrice
    ).toBeNull();
    expect(calculateZaproszeniaKreda(opts({ material: "nieznany" })).totalPrice).toBeNull();
  });
});

describe("Zaproszenia za sztukę — legenda i wiersze podsumowania", () => {
  it("brak ceny → „—”, bez linii rabatu i minimum", () => {
    expect(buildZaproszeniaSztLegendRows(null, 0.1)).toEqual([["Cena za sztukę", "—"]]);
  });

  it("z ceną: cena / szt, od 101 szt. −X%, minimum 30 szt.", () => {
    const rows = buildZaproszeniaSztLegendRows(TEST_UNIT, 0.1);
    expect(rows[0][0]).toBe("Cena za sztukę");
    expect(rows[0][1]).toContain("/ szt");
    expect(rows[1]).toEqual(["od 101 szt.", "−10%"]);
    expect(rows[2]).toEqual(["minimum", "30 szt."]);
  });

  it("rabat 0% → brak linii rabatu; % bez zaokrąglania", () => {
    expect(buildZaproszeniaSztLegendRows(TEST_UNIT, 0).map((r) => r[0])).toEqual([
      "Cena za sztukę",
      "minimum",
    ]);
    expect(formatZaproszeniaSztDiscountLabel(0.125)).toBe("Rabat −12,5% (od 101 szt.)");
  });

  it("komunikat minimum: 29 → brakuje 1 szt., 30 → brak", () => {
    expect(formatZaproszeniaSztMinimumMessage(29)).toBe("Minimum 30 szt. — brakuje 1 szt.");
    expect(formatZaproszeniaSztMinimumMessage(30)).toBeNull();
  });
});
