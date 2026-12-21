/**
 * D-235: dopłata globalna „+zł kwota wpisywana (min–max)”. Legend (zgodność
 * wsteczna %/zł × ilość), jedna walidacja wpisu, liczenie, nazwy/podsumowanie
 * tylko dla stanu „valid”, render karty i stan błędu pola.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  applySurcharges,
  buildSurchargeVariant,
  buildUpdatedSurchargeVariant,
  decodeSurchargeLegend,
  encodeSurchargeLegend,
  evaluateSurchargeAmountEntry,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
  getSurchargeDefinitions,
  getSurchargesForCategory,
  renderSurchargeCheckboxesHtml,
  surchargeRateKey,
} from "../src/core/dynamicSurcharges";
import { setVariantDefinitions, setPrice, resetPrices } from "../src/services/priceService";

let storage: Record<string, string> = {};
function stubStorage(): void {
  storage = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage[k] ?? null,
    setItem: (k: string, v: string) => {
      storage[k] = String(v);
    },
    removeItem: (k: string) => {
      delete storage[k];
    },
    clear: () => {
      storage = {};
    },
  });
}

const RANGE = { min: 20, max: 50 };

function setupAmount(def = 20, range = RANGE, cats = ["wycinanie-folii"]): void {
  setVariantDefinitions([
    buildSurchargeVariant("napis", "Przygotowanie napisu", cats, "amount", undefined, range),
  ]);
  setPrice(`defaultPrices.${surchargeRateKey("napis")}`, def);
}

describe("legend: zgodność wsteczna i typ „amount”", () => {
  it("% i zł × ilość = bajty jak w D-234", () => {
    expect(encodeSurchargeLegend(["wlepki", "ulotki"])).toBe("surcharge-cats:wlepki,ulotki");
    expect(encodeSurchargeLegend(["wlepki"], "perQty", "Liczba projektów")).toBe(
      "surcharge-cats:wlepki|perqty:Liczba%20projekt%C3%B3w"
    );
  });

  it("amount 20/20/50: round-trip", () => {
    const legend = encodeSurchargeLegend(["wycinanie-folii"], "amount", undefined, RANGE);
    expect(legend).toBe("surcharge-cats:wycinanie-folii|amount:20-50");
    expect(decodeSurchargeLegend(legend)).toMatchObject({
      categoryIds: ["wycinanie-folii"],
      kind: "amount",
      range: RANGE,
    });
    const frac = encodeSurchargeLegend(["a"], "amount", undefined, { min: 20.5, max: 50.25 });
    expect(decodeSurchargeLegend(frac).range).toEqual({ min: 20.5, max: 50.25 });
  });

  it("brak/uszkodzony zakres = typ amount bez range, bez wyjątku", () => {
    for (const bad of [
      "surcharge-cats:a|amount:",
      "surcharge-cats:a|amount:20",
      "surcharge-cats:a|amount:50-20",
      "surcharge-cats:a|amount:0-5",
      "surcharge-cats:a|amount:1-100000",
      "surcharge-cats:a|amount:1.234-5",
      "surcharge-cats:a|amount:x-y",
    ]) {
      const d = decodeSurchargeLegend(bad);
      expect(d.kind).toBe("amount");
      expect(d.range).toBeUndefined();
      expect(d.categoryIds).toEqual(["a"]);
    }
    expect(encodeSurchargeLegend(["a"], "amount")).toBe("surcharge-cats:a|amount:");
  });

  it("edycja zachowuje typ i zakres, pozwala zmienić zakres", () => {
    const v = buildSurchargeVariant("n", "N", ["a"], "amount", undefined, RANGE);
    expect(buildUpdatedSurchargeVariant(v, "N2", ["a", "b"]).legend).toBe(
      "surcharge-cats:a,b|amount:20-50"
    );
    expect(
      buildUpdatedSurchargeVariant(v, "N", ["a"], undefined, { min: 20, max: 60 }).legend
    ).toBe("surcharge-cats:a|amount:20-60");
  });
});

describe("evaluateSurchargeAmountEntry", () => {
  const def = { range: RANGE };
  it("empty", () => {
    for (const raw of ["", "  ", "0", "0,00"]) {
      expect(evaluateSurchargeAmountEntry(def, raw).state).toBe("empty");
    }
  });
  it("valid", () => {
    expect(evaluateSurchargeAmountEntry(def, "20")).toEqual({ state: "valid", amount: 20 });
    expect(evaluateSurchargeAmountEntry(def, "50").state).toBe("valid");
    expect(evaluateSurchargeAmountEntry(def, "25,5")).toEqual({ state: "valid", amount: 25.5 });
  });
  it("out-of-range", () => {
    expect(evaluateSurchargeAmountEntry(def, "19,99").state).toBe("out-of-range");
    expect(evaluateSurchargeAmountEntry(def, "50,01").state).toBe("out-of-range");
    expect(evaluateSurchargeAmountEntry(def, "60").state).toBe("out-of-range");
  });
  it("invalid", () => {
    for (const raw of ["abc", "-5", "20,555"]) {
      expect(evaluateSurchargeAmountEntry(def, raw).state).toBe("invalid");
    }
  });
  it("min = max = 30: tylko 30", () => {
    const fixed = { range: { min: 30, max: 30 } };
    expect(evaluateSurchargeAmountEntry(fixed, "30").state).toBe("valid");
    expect(evaluateSurchargeAmountEntry(fixed, "29,99").state).toBe("out-of-range");
    expect(evaluateSurchargeAmountEntry(fixed, "30,01").state).toBe("out-of-range");
  });
});

describe("liczenie, nazwy i podsumowanie", () => {
  beforeEach(stubStorage);
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("baza 100 + 25 = 125, raz, nie × ilość", () => {
    setupAmount();
    expect(applySurcharges("wycinanie-folii", 100, ["napis*25"])).toBe(125);
  });

  it("% 20 + amount 25 = 145; zł × ilość 5×3 + amount 25 + % 20 = 160", () => {
    setVariantDefinitions([
      buildSurchargeVariant("napis", "Napis", ["wycinanie-folii"], "amount", undefined, RANGE),
      buildSurchargeVariant("p", "P", ["wycinanie-folii"]),
      buildSurchargeVariant("q", "Q", ["wycinanie-folii"], "perQty", "Liczba"),
    ]);
    setPrice(`defaultPrices.${surchargeRateKey("napis")}`, 20);
    setPrice(`defaultPrices.${surchargeRateKey("p")}`, 0.2);
    setPrice(`defaultPrices.${surchargeRateKey("q")}`, 5);
    expect(applySurcharges("wycinanie-folii", 100, ["p", "napis*25"])).toBeCloseTo(145, 6);
    expect(applySurcharges("wycinanie-folii", 100, ["p", "q*3", "napis*25"])).toBeCloseTo(160, 6);
  });

  it("poza zakresem / puste / 0 / invalid = bez dopłaty, nazwy i podsumowania", () => {
    setupAmount();
    for (const t of [
      "napis*60",
      "napis*19.99",
      "napis*",
      "napis*0",
      "napis*abc",
      "napis*20.555",
      "napis",
    ]) {
      expect(applySurcharges("wycinanie-folii", 100, [t])).toBe(100);
      expect(formatCheckedSurchargeNames("wycinanie-folii", [t])).toBe("");
      expect(formatCheckedSurchargeSummary("wycinanie-folii", [t])).toEqual([]);
    }
  });

  it("nazwa i podsumowanie dla valid; podwójny token liczy raz", () => {
    setupAmount();
    expect(formatCheckedSurchargeNames("wycinanie-folii", ["napis*35"])).toBe(
      "Przygotowanie napisu 35,00 zł"
    );
    expect(formatCheckedSurchargeSummary("wycinanie-folii", ["napis*25"])).toEqual([
      "+ Przygotowanie napisu (25,00 zł)",
    ]);
    expect(applySurcharges("wycinanie-folii", 100, ["napis*25", "napis*30"])).toBe(125);
  });

  it("definicja: amount = domyślna, percent=0; bez zakresu = niewidoczna", () => {
    setupAmount(20);
    expect(getSurchargeDefinitions()[0]).toMatchObject({
      kind: "amount",
      amount: 20,
      percent: 0,
      range: RANGE,
    });
    setVariantDefinitions([
      {
        ...buildSurchargeVariant("napis", "N", ["wycinanie-folii"], "amount"),
        legend: "surcharge-cats:wycinanie-folii|amount:",
      },
    ]);
    expect(getSurchargeDefinitions()).toHaveLength(1);
    expect(getSurchargesForCategory("wycinanie-folii")).toEqual([]);
    expect(renderSurchargeCheckboxesHtml("wycinanie-folii")).toBe("");
    expect(applySurcharges("wycinanie-folii", 100, ["napis*25"])).toBe(100);
  });

  it("inna kategoria = ignorowana", () => {
    setupAmount();
    expect(applySurcharges("dyplomy", 100, ["napis*25"])).toBe(100);
  });
});

describe("karta (HTML)", () => {
  beforeEach(stubStorage);
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("karta: w .surcharge-grid, etykieta z zakresem, pole = domyślna, podpowiedź, aria", () => {
    setupAmount(20);
    const html = renderSurchargeCheckboxesHtml("wycinanie-folii");
    expect(html.startsWith('<div class="surcharge-grid">')).toBe(true);
    expect(html).toContain("surcharge-amount-card");
    expect(html).toContain("Przygotowanie napisu <strong");
    expect(html).toContain("(20–50 zł)");
    expect(html).toContain('type="text"');
    expect(html).toContain('inputmode="decimal"');
    expect(html).toContain('value="20"');
    expect(html).toContain('data-surcharge-kind="amount"');
    expect(html).toContain("Kwota (zł):");
    expect(html).toContain("Zakres: 20–50 zł");
    const hintId = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(hintId).toBeTruthy();
    expect(html).toContain(`id="${hintId}"`);
    const amountId = /class="dyn-surcharge-amount"|id="([^"]+)" class="dyn-surcharge-amount"/.exec(
      html
    );
    expect(amountId).not.toBeNull();
  });

  it("zakres ułamkowy w podpowiedzi: „20,50–50 zł”, domyślna z przecinkiem", () => {
    setupAmount(25.5, { min: 20.5, max: 50 });
    const html = renderSurchargeCheckboxesHtml("wycinanie-folii");
    expect(html).toContain("Zakres: 20,50–50 zł");
    expect(html).toContain('value="25,5"');
  });

  it("XSS: nazwa i id są escapowane w tekście i atrybutach", () => {
    const evilId = 'x"><img src=x onerror=alert(1)>';
    setVariantDefinitions([
      buildSurchargeVariant(
        evilId,
        "<img src=x onerror=alert(1)>",
        ["wycinanie-folii"],
        "amount",
        undefined,
        RANGE
      ),
    ]);
    setPrice(`defaultPrices.${surchargeRateKey(evilId)}`, 20);
    const html = renderSurchargeCheckboxesHtml("wycinanie-folii");
    expect(html).not.toContain("<img");
  });

  it("karta % i zł × ilość bez zmian (brak elementów kwoty)", () => {
    setVariantDefinitions([buildSurchargeVariant("p", "P", ["wlepki"])]);
    setPrice(`defaultPrices.${surchargeRateKey("p")}`, 0.2);
    expect(renderSurchargeCheckboxesHtml("wlepki")).not.toContain("amount");
  });
});
