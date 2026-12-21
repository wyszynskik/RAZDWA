/**
 * D-234: dopłata globalna „+zł × ilość”. Kodowanie legend (zgodność wsteczna %),
 * token „id*ilość”, liczenie (kwota stała nie podlega % innych dopłat),
 * nazwy/podsumowanie z ilością, render karty i zbieranie ilości z DOM.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  applySurcharges,
  buildSurchargeVariant,
  buildUpdatedSurchargeVariant,
  collectCheckedSurchargeIds,
  decodeSurchargeCategoriesLegend,
  decodeSurchargeLegend,
  encodeSurchargeCategoriesLegend,
  encodeSurchargeLegend,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
  getSurchargeDefinitions,
  parseSurchargeToken,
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

function setupQty(amount = 5, label = "Liczba projektów"): void {
  setVariantDefinitions([
    buildSurchargeVariant("rozlozenie", "Rozłożenie wielu projektów", ["wlepki"], "perQty", label),
  ]);
  setPrice(`defaultPrices.${surchargeRateKey("rozlozenie")}`, amount);
}

describe("legend: zgodność wsteczna i zł × ilość", () => {
  it("zapis % jest bajt w bajt taki jak dziś", () => {
    expect(encodeSurchargeCategoriesLegend(["wlepki", "ulotki"])).toBe(
      "surcharge-cats:wlepki,ulotki"
    );
    expect(encodeSurchargeLegend(["wlepki", "ulotki"], "percent")).toBe(
      "surcharge-cats:wlepki,ulotki"
    );
    expect(buildSurchargeVariant("a", "A", ["wlepki"]).legend).toBe("surcharge-cats:wlepki");
  });

  it("stary zapis % = te same kategorie, typ %", () => {
    expect(decodeSurchargeLegend("surcharge-cats:wlepki,ulotki")).toEqual({
      categoryIds: ["wlepki", "ulotki"],
      kind: "percent",
      qtyLabel: "Ilość (szt.)",
    });
    expect(decodeSurchargeCategoriesLegend("surcharge-cats:wlepki,ulotki")).toEqual([
      "wlepki",
      "ulotki",
    ]);
  });

  it("zł × ilość: round-trip etykiety z przecinkiem, średnikiem, dwukropkiem i polskimi znakami", () => {
    const label = "Liczba projektów, wzory: 1;2";
    const legend = encodeSurchargeLegend(["wlepki", "ulotki"], "perQty", label);
    expect(legend.startsWith("surcharge-cats:wlepki,ulotki|perqty:")).toBe(true);
    expect(legend.split("|perqty:")[1]).not.toMatch(/[ ,;:ó]/u);
    expect(decodeSurchargeLegend(legend)).toEqual({
      categoryIds: ["wlepki", "ulotki"],
      kind: "perQty",
      qtyLabel: label,
    });
    // kategorie czytane też starą funkcją (resolveSurchargeCategoryIds → fallback)
    expect(decodeSurchargeCategoriesLegend(legend)).toEqual(["wlepki", "ulotki"]);
  });

  it("pusta/za długa etykieta ilości: domyślna / obcięta do 40 znaków", () => {
    expect(decodeSurchargeLegend(encodeSurchargeLegend(["wlepki"], "perQty", "  ")).qtyLabel).toBe(
      "Ilość (szt.)"
    );
    const long = "x".repeat(60);
    expect(
      decodeSurchargeLegend(encodeSurchargeLegend(["wlepki"], "perQty", long)).qtyLabel
    ).toHaveLength(40);
  });

  it("uszkodzony legend = pusta lista, bez wyjątku", () => {
    for (const bad of [
      "",
      null,
      undefined,
      42,
      "śmieci",
      "surcharge-cats:",
      "surcharge-cats:|perqty:%E0%A4%A",
      "surcharge-cats:wl epki|perqty:%",
    ]) {
      expect(() => decodeSurchargeLegend(bad)).not.toThrow();
    }
    expect(decodeSurchargeLegend("śmieci").categoryIds).toEqual([]);
    expect(decodeSurchargeLegend("surcharge-cats:wlepki|perqty:%E0%A4%A")).toMatchObject({
      categoryIds: ["wlepki"],
      kind: "perQty",
      qtyLabel: "Ilość (szt.)",
    });
  });

  it("edycja zachowuje typ i pozwala zmienić etykietę ilości", () => {
    const v = buildSurchargeVariant("a", "A", ["wlepki"], "perQty", "Liczba projektów");
    const upd = buildUpdatedSurchargeVariant(v, "B", ["wlepki", "ulotki"], "Liczba wzorów");
    expect(decodeSurchargeLegend(upd.legend)).toEqual({
      categoryIds: ["wlepki", "ulotki"],
      kind: "perQty",
      qtyLabel: "Liczba wzorów",
    });
    const pct = buildUpdatedSurchargeVariant(buildSurchargeVariant("p", "P", ["wlepki"]), "P2", [
      "ulotki",
    ]);
    expect(pct.legend).toBe("surcharge-cats:ulotki");
  });
});

describe("token „id*ilość”", () => {
  it("parsuje id i ilość; nieprawidłowe ilości = null", () => {
    expect(parseSurchargeToken("abc")).toEqual({ id: "abc", hasQty: false, qty: null });
    expect(parseSurchargeToken("abc*3")).toEqual({ id: "abc", hasQty: true, qty: 3 });
    expect(parseSurchargeToken("abc*9999").qty).toBe(9999);
    for (const bad of ["abc*", "abc*0", "abc*-1", "abc*2,5", "abc*2.5", "abc*x", "abc*10000"]) {
      expect(parseSurchargeToken(bad)).toMatchObject({ id: "abc", hasQty: true, qty: null });
    }
  });
});

describe("applySurcharges z kwotą stałą", () => {
  beforeEach(stubStorage);
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("% bez zmian", () => {
    setVariantDefinitions([buildSurchargeVariant("p", "P", ["wlepki"])]);
    setPrice(`defaultPrices.${surchargeRateKey("p")}`, 0.2);
    expect(applySurcharges("wlepki", 100, ["p"])).toBe(120);
  });

  it("5 zł × 3 = +15", () => {
    setupQty();
    expect(applySurcharges("wlepki", 100, ["rozlozenie*3"])).toBe(115);
  });

  it("% i zł razem: baza × (1 + %) + 15; kwota stała nie podlega %", () => {
    setVariantDefinitions([
      buildSurchargeVariant("p", "P", ["wlepki"]),
      buildSurchargeVariant("rozlozenie", "R", ["wlepki"], "perQty", "Liczba projektów"),
    ]);
    setPrice(`defaultPrices.${surchargeRateKey("p")}`, 0.2);
    setPrice(`defaultPrices.${surchargeRateKey("rozlozenie")}`, 5);
    expect(applySurcharges("wlepki", 100, ["p", "rozlozenie*3"])).toBeCloseTo(135, 10);
  });

  it("ilość 0 / pusta / „2,5” / -1 / bez ilości = bez dopłaty", () => {
    setupQty();
    for (const t of [
      "rozlozenie*0",
      "rozlozenie*",
      "rozlozenie*2,5",
      "rozlozenie*-1",
      "rozlozenie",
    ]) {
      expect(applySurcharges("wlepki", 100, [t])).toBe(100);
    }
  });

  it("token z ilością dla dopłaty %, nieznane id i inna kategoria = ignorowane", () => {
    setVariantDefinitions([buildSurchargeVariant("p", "P", ["wlepki"])]);
    setPrice(`defaultPrices.${surchargeRateKey("p")}`, 0.2);
    expect(applySurcharges("wlepki", 100, ["p*3"])).toBe(100);
    setupQty();
    expect(applySurcharges("dyplomy", 100, ["rozlozenie*3"])).toBe(100);
    expect(applySurcharges("wlepki", 100, ["nieznane*3"])).toBe(100);
  });

  it("brak stawki (0) = brak dopłaty, nie 0,00 zł w opisie", () => {
    setupQty(0);
    expect(applySurcharges("wlepki", 100, ["rozlozenie*3"])).toBe(100);
    expect(formatCheckedSurchargeNames("wlepki", ["rozlozenie*3"])).toBe("");
    expect(formatCheckedSurchargeSummary("wlepki", ["rozlozenie*3"])).toEqual([]);
  });

  it("definicja: typ zł niesie kwotę w amount, percent=0", () => {
    setupQty(5);
    expect(getSurchargeDefinitions()[0]).toMatchObject({
      kind: "perQty",
      amount: 5,
      percent: 0,
      qtyLabel: "Liczba projektów",
    });
  });
});

describe("nazwy i podsumowanie z ilością", () => {
  beforeEach(stubStorage);
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("koszyk: nazwa + ' ×3'; podsumowanie: (3 × 5,00 zł = 15,00 zł)", () => {
    setupQty();
    expect(formatCheckedSurchargeNames("wlepki", ["rozlozenie*3"])).toBe(
      "Rozłożenie wielu projektów ×3"
    );
    expect(formatCheckedSurchargeSummary("wlepki", ["rozlozenie*3"])).toEqual([
      "+ Rozłożenie wielu projektów (3 × 5,00 zł = 15,00 zł)",
    ]);
  });

  it("nieprawidłowa ilość: ani nazwy, ani podsumowania", () => {
    setupQty();
    expect(formatCheckedSurchargeNames("wlepki", ["rozlozenie*0"])).toBe("");
    expect(formatCheckedSurchargeSummary("wlepki", ["rozlozenie*2,5"])).toEqual([]);
  });
});

describe("render karty (HTML jako tekst — zbieranie ilości z DOM sprawdza e2e)", () => {
  beforeEach(stubStorage);
  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("karta zł × ilość: pole ilości z label/for, atrybuty, escapeHtml na nazwie, id i etykiecie", () => {
    setVariantDefinitions([
      buildSurchargeVariant(
        "x",
        `<img src=x onerror=alert(1)>`,
        ["wlepki"],
        "perQty",
        `"><b>q</b>`
      ),
    ]);
    setPrice(`defaultPrices.${surchargeRateKey("x")}`, 5);
    const html = renderSurchargeCheckboxesHtml("wlepki", "p-");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain('class="surcharge-grid"');
    expect(html).toContain("surcharge-qty-card");
    expect(html).toContain('data-surcharge-kind="perqty"');
    expect(html).toContain('type="number"');
    expect(html).toContain('min="1"');
    expect(html).toContain('max="9999"');
    expect(html).toContain('step="1"');
    expect(html).toContain('inputmode="numeric"');
    expect(html).toContain('placeholder="np. 1"');
    expect(html).toContain("(5,00 zł/szt.)");
    const forId = /<label for="([^"]+)" class="surcharge-qty-label">/.exec(html)?.[1];
    expect(forId).toBeTruthy();
    expect(html).toContain(`id="${forId}"`);
    expect(html).toContain("&quot;&gt;&lt;b&gt;q&lt;/b&gt;:");
  });

  it("karta % bez zmian (snapshot)", () => {
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["wlepki"])]);
    setPrice(`defaultPrices.${surchargeRateKey("dwustronne")}`, 0.4);
    expect(renderSurchargeCheckboxesHtml("wlepki")).toBe(
      `<div class="surcharge-grid"><label for="dyn-surcharge-dwustronne" class="dyn-surcharge-row surcharge-option">
        <input type="checkbox" id="dyn-surcharge-dwustronne" class="dyn-surcharge-check surcharge-option-input" data-surcharge-id="dwustronne">
        <span class="surcharge-option-text">Dwustronne <strong class="surcharge-option-price">(+40%)</strong></span>
      </label></div>`
    );
  });
});
