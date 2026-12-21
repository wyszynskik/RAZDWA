/**
 * Siatka regresji D-235: dopłaty % i kategorie BEZ dopłaty zł × ilość liczą i
 * renderują się tak samo jak przed zmianą. Uruchamiana tylko z
 * SIATKA_DOPLATY_KWOTA_OUT=<plik>; ten sam test odpalamy na origin/main i na
 * gałęzi, wyniki porównujemy diffem JSON (oczekiwane: 0 różnic). Używa wyłącznie
 * API sprzed zmiany (3-argumentowe buildSurchargeVariant, applySurcharges,
 * renderSurchargeCheckboxesHtml, formatChecked*), żeby działał na obu gałęziach.
 */
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { writeFileSync } from "node:fs";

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

type Grid = Record<string, number | string | null>;

async function snapshot(): Promise<Grid> {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  const ds = await import("../src/core/dynamicSurcharges");
  const cats = await import("../src/core/surchargeCategories");
  const out: Grid = {};
  const put = (k: string, fn: () => unknown): void => {
    try {
      const v = fn();
      out[k] = typeof v === "number" || typeof v === "string" ? v : JSON.stringify(v);
    } catch (e) {
      out[k] = `ERR:${(e as Error).message}`;
    }
  };

  const categoryIds = Array.from(cats.SURCHARGE_APPLYING_CATEGORY_IDS).sort();
  const bases = [0.01, 1, 10, 99.99, 1234.56, 100000];

  // Stan fabryczny: brak dopłat globalnych → cena bez zmian, HTML pusty.
  for (const id of categoryIds) {
    for (const base of bases) put(`factory|${id}|${base}`, () => ds.applySurcharges(id, base, []));
    put(`factoryHtml|${id}`, () => ds.renderSurchargeCheckboxesHtml(id));
    put(`factoryHtmlPfx|${id}`, () => ds.renderSurchargeCheckboxesHtml(id, "eko-"));
  }

  // Z dopłatami % (dwie, różne stawki) przypisanymi do KAŻDEJ kategorii.
  ps.setVariantDefinitions([
    ds.buildSurchargeVariant("dwustronne", "Dwustronne", categoryIds),
    ds.buildSurchargeVariant("klej-<x>", 'Klej "mocny"', categoryIds),
  ]);
  ps.setPrice(`defaultPrices.${ds.surchargeRateKey("dwustronne")}`, 0.4);
  ps.setPrice(`defaultPrices.${ds.surchargeRateKey("klej-<x>")}`, 0.125);
  for (const id of categoryIds) {
    for (const base of bases) {
      for (const ids of [["dwustronne"], ["klej-<x>"], ["dwustronne", "klej-<x>"], ["nieznane"]]) {
        put(`pct|${id}|${base}|${ids.join("+")}`, () => ds.applySurcharges(id, base, ids));
      }
    }
    const ids = ["dwustronne", "klej-<x>"];
    put(`pctHtml|${id}`, () => ds.renderSurchargeCheckboxesHtml(id, "p-"));
    put(`pctNames|${id}`, () => ds.formatCheckedSurchargeNames(id, ids));
    put(`pctSummary|${id}`, () => ds.formatCheckedSurchargeSummary(id, ids));
  }
  put("defs", () =>
    ds.getSurchargeDefinitions().map((d) => ({
      id: d.id,
      label: d.label,
      percent: d.percent,
      categoryIds: d.categoryIds,
    }))
  );
  put("legend", () => ds.buildSurchargeVariant("a", "A", ["wlepki", "ulotki"]).legend);

  // Z dopłatą zł × ilość (D-234) przypisaną do KAŻDEJ kategorii: kwoty, HTML, nazwy, podsumowanie.
  ps.setVariantDefinitions([
    ds.buildSurchargeVariant("dwustronne", "Dwustronne", categoryIds),
    ds.buildSurchargeVariant(
      "rozlozenie",
      "Rozłożenie <b>",
      categoryIds,
      "perQty",
      "Liczba projektów"
    ),
  ]);
  ps.setPrice(`defaultPrices.${ds.surchargeRateKey("dwustronne")}`, 0.4);
  ps.setPrice(`defaultPrices.${ds.surchargeRateKey("rozlozenie")}`, 5);
  for (const id of categoryIds) {
    for (const base of bases) {
      for (const ids of [
        ["rozlozenie*3"],
        ["rozlozenie*0"],
        ["dwustronne", "rozlozenie*3"],
        ["rozlozenie"],
      ]) {
        put(`qty|${id}|${base}|${ids.join("+")}`, () => ds.applySurcharges(id, base, ids));
      }
    }
    const ids = ["dwustronne", "rozlozenie*3"];
    put(`qtyHtml|${id}`, () => ds.renderSurchargeCheckboxesHtml(id, "q-"));
    put(`qtyNames|${id}`, () => ds.formatCheckedSurchargeNames(id, ids));
    put(`qtySummary|${id}`, () => ds.formatCheckedSurchargeSummary(id, ids));
  }
  put("qtyDefs", () => JSON.stringify(ds.getSurchargeDefinitions()));
  put("qtyLegend", () => ds.buildSurchargeVariant("a", "A", ["wlepki"], "perQty", "Ilość").legend);

  // Realne kalkulatory z zaznaczoną dopłatą %.
  ps.setVariantDefinitions([
    ds.buildSurchargeVariant("dwustronne", "Dwustronne", categoryIds),
    ds.buildSurchargeVariant("klej-<x>", 'Klej "mocny"', categoryIds),
  ]);
  ps.setPrice(`defaultPrices.${ds.surchargeRateKey("klej-<x>")}`, 0.125);
  const wl = await import("../src/categories/wlepki-naklejki");
  for (const g of wl.getWlepkiM2Groups())
    for (const area of [0.5, 2, 9])
      for (const checked of [[], ["dwustronne"], ["dwustronne", "klej-<x>"]])
        put(`wl|${g.id}|${area}|${checked.join("+")}`, () =>
          wl.calculateWlepki({
            groupId: g.id,
            area,
            modifiers: [],
            express: false,
            checkedSurchargeIds: checked,
          } as never)
        );
  const dyp = await import("../src/categories/dyplomy");
  for (const checked of [[], ["dwustronne"], ["dwustronne", "klej-<x>"]])
    put(`dyp|${checked.join("+")}`, () =>
      dyp.calculateDyplomy({
        format: "A4",
        qty: 10,
        isSatin: false,
        express: false,
        checkedSurchargeIds: checked,
      } as never)
    );
  return out;
}

describe("siatka dopłat D-235 (dopłaty % i zł × ilość bez zmian)", () => {
  beforeEach(stubStorage);
  afterEach(() => vi.unstubAllGlobals());
  const outFile = process.env.SIATKA_DOPLATY_KWOTA_OUT;
  (outFile ? it : it.skip)("zapisuje siatkę do pliku", async () => {
    const grid = await snapshot();
    writeFileSync(outFile as string, JSON.stringify(grid, null, 1), "utf8");
  });
});
