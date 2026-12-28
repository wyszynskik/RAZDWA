import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { setStoredPrices, stubStorage } from "./helpers/previewEnv";
import { getPrice, setPrice } from "../src/services/priceService";
import { buildTombstoneKey } from "../src/core/tombstones";
import {
  wlepkiAdapter,
  WLEPKI_FOIL_FINISH_VALUES,
  WLEPKI_FOIL_VALUES,
  WLEPKI_MODIFIER_VALUES,
  WLEPKI_PAPER_FINISH_VALUES,
} from "../src/core/priceOverview/wlepki";
import { canvasAdapter, CANVAS_MODE_VALUES } from "../src/core/priceOverview/canvas";
import { plakatyAdapter, solwentPlakatyAdapter } from "../src/core/priceOverview/plakaty";
import {
  plakatyA4A3Adapter,
  PLAKATY_A4A3_FINISH_VALUES,
} from "../src/core/priceOverview/plakatyA4A3";
import { calculateWlepki, calculateWlepkiSzt } from "../src/categories/wlepki-naklejki";
import { calculateCanvas } from "../src/categories/canvas";
import {
  calculatePlakatyDuzyCanon,
  calculatePlakatyFormat,
  calculatePlakatySatyna200,
} from "../src/categories/plakaty";
import { calculateSolwentPlakaty } from "../src/categories/solwent-plakaty";
import type { CategoryAdapter, OverviewRow } from "../src/core/priceOverview/types";

function htmlValues(file: string, selector: RegExp): string[] {
  const html = readFileSync(`docs/categories/${file}.html`, "utf8");
  return [...html.matchAll(selector)].map((m) => m[1]);
}

function group(adapter: CategoryAdapter, titlePart: string) {
  const g = adapter().groups.find((x) => x.title.includes(titlePart));
  if (!g) throw new Error(`Brak grupy: ${titlePart}`);
  return g;
}
function row(adapter: CategoryAdapter, titlePart: string, label: string): OverviewRow {
  const r = group(adapter, titlePart).rows.find((x) => x.label.includes(label));
  if (!r) throw new Error(`Brak wiersza: ${label}`);
  return r;
}
const amountOf = (r: OverviewRow, qty: string): number | null =>
  r.cells.find((c) => c.qty === qty)!.amount;

function tombstone(key: string): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [buildTombstoneKey(key)]: 1 });
}

function expectNoZeroAmounts(adapters: CategoryAdapter[]): void {
  for (const a of adapters)
    for (const g of a().groups)
      for (const r of g.rows)
        for (const c of r.cells) expect(c.amount === null || c.amount > 0).toBe(true);
}

const checkbox = (cls: string): RegExp =>
  new RegExp(`<input type="checkbox" value="([^"]+)" class="${cls} `, "g");

describe("podgląd cennika: Wlepki (D-254)", () => {
  beforeEach(() => stubStorage());

  it("listy opcji z formularza HTML = stałe adaptera", () => {
    const f = "wlepki-naklejki";
    expect(WLEPKI_MODIFIER_VALUES).toEqual(htmlValues(f, checkbox("wlepki-mod")));
    expect(WLEPKI_PAPER_FINISH_VALUES).toEqual(htmlValues(f, checkbox("wlepki-piece-paper")));
    expect(WLEPKI_FOIL_VALUES).toEqual(htmlValues(f, checkbox("wlepki-piece-foil")));
    expect(WLEPKI_FOIL_VALUES).toEqual(htmlValues(f, checkbox("wlepki-area-foil")));
    expect(WLEPKI_FOIL_FINISH_VALUES).toEqual(htmlValues(f, checkbox("wlepki-area-foil-finish")));
  });

  it("kwoty = calculateWlepki / calculateWlepkiSzt", () => {
    const m2 = row(wlepkiAdapter, "m²", "standard");
    expect(amountOf(m2, "6–25 m²")).toBe(
      (calculateWlepki({
        groupId: "wlepki_standard_folia",
        area: 6,
        modifiers: [],
        express: false,
      }).totalPrice as number) / 6
    );
    const szt = row(wlepkiAdapter, "arkusze", "Papier SRA3");
    expect(amountOf(szt, "3 szt.")).toBe(
      calculateWlepkiSzt({ tableId: "papier-sra3", qty: 3, express: false }).totalPrice
    );
    const klej = row(wlepkiAdapter, "Opcje", "Mocny klej");
    expect(klej.source).toBe("percent");
    const withKlej = calculateWlepki({
      groupId: "wlepki_obrys_folia",
      area: 1,
      modifiers: ["mocny_klej"],
      express: false,
    }).totalPrice as number;
    expect(klej.cells[0].amount).toBe(Math.round((withKlej - 67) * 100) / 100);
  });

  it("zmiana ceny zmienia kwotę; ✕ i pusta cena = null, nigdy 0", () => {
    const before = amountOf(row(wlepkiAdapter, "m²", "standard"), "6–25 m²");
    setStoredPrices({ "wlepki-standard-folia-6-25": 99 });
    expect(amountOf(row(wlepkiAdapter, "m²", "standard"), "6–25 m²")).toBe(99);
    expect(before).not.toBe(99);
    stubStorage();
    tombstone("wlepki-modifier-mocny-klej");
    expect(row(wlepkiAdapter, "Opcje", "Mocny klej").source).toBe("none");
    expectNoZeroAmounts([wlepkiAdapter]);
  });
});

describe("podgląd cennika: Canvas (D-254)", () => {
  beforeEach(() => stubStorage());

  it("lista trybów z HTML = stała adaptera", () => {
    expect(CANVAS_MODE_VALUES).toEqual(
      htmlValues("canvas", /<option value="([^"]+)">/g).filter((v) => v !== "")
    );
  });

  it("kwoty = calculateCanvas; własny rozmiar = m² × stawka + obwód × stawka", () => {
    const r = row(canvasAdapter, "z oprawą", "70×100");
    expect(r.cells[0].amount).toBe(
      calculateCanvas({ modeId: "framed", formatId: "100x70", quantity: 1, express: false })
        .totalPrice
    );
    const custom = row(canvasAdapter, "z oprawą", "Własny rozmiar");
    expect(custom.cells.find((c) => c.qty.startsWith("przykład"))!.amount).toBe(
      calculateCanvas({
        modeId: "framed",
        formatId: "custom",
        quantity: 1,
        widthMm: 1000,
        heightMm: 700,
        express: false,
      }).totalPrice
    );
    expect(custom.cells[0].amount).toBe(180);
    expect(custom.cells[1].amount).toBe(0.22);
  });

  it("zmiana ceny zmienia kwotę; rozmiar po ✕ = brak ceny", () => {
    setStoredPrices({ "canvas-framed-100x70": 300 });
    expect(row(canvasAdapter, "z oprawą", "70×100").cells[0].amount).toBe(300);
    stubStorage();
    tombstone("canvas-framed-50x30");
    const gone = row(canvasAdapter, "z oprawą", "30×50");
    expect(gone.source).toBe("none");
    expect(gone.cells.every((c) => c.amount === null)).toBe(true);
    stubStorage();
    tombstone("canvas-unframed-custom-m2");
    expect(row(canvasAdapter, "bez oprawy", "Własny rozmiar").source).toBe("none");
    expectNoZeroAmounts([canvasAdapter]);
  });
});

describe("podgląd cennika: Plakaty A3-A0 i Solwent (D-254)", () => {
  beforeEach(() => stubStorage());

  it("kwoty = calculatePlakatyFormat / calculateSolwentPlakaty", () => {
    const r = row(plakatyAdapter, "Formatowe", "120g Formatowe");
    expect(amountOf(r, "A0 (841×1189 mm)")).toBe(
      calculatePlakatyFormat({
        materialId: "120g-formatowe",
        formatKey: "841x1189",
        qty: 1,
        express: false,
      }).totalPrice
    );
    const nf = row(plakatyAdapter, "Nieformatowe", "120g Nieformatowe");
    expect(amountOf(nf, "297 mm × 1 m długości")).toBe(
      calculatePlakatyFormat({
        materialId: "120g-nieformatowe",
        formatKey: "297x420",
        qty: 1,
        customLengthMm: 1000,
        express: false,
      }).totalPrice
    );
    const rabat = row(plakatyAdapter, "Rabaty", "grupy 120g");
    expect(rabat.source).toBe("percent");
    expect(amountOf(rabat, "6–20 szt. (−8%)")).toBe(
      calculatePlakatyFormat({
        materialId: "120g-formatowe",
        formatKey: "297x420",
        qty: 6,
        express: false,
      }).pricePerPiece
    );
    const solwent = row(solwentPlakatyAdapter, "Solwent, materiały", "200g");
    expect(amountOf(solwent, "4–9 m²")).toBe(
      calculateSolwentPlakaty({ material: "200g", areaM2: 4, express: false }).totalPrice / 4
    );
  });

  it("zmiana ceny zmienia kwotę; ✕ = null, nigdy 0", () => {
    setStoredPrices({ "plakaty-format-120g-formatowe-841x1189": 77 });
    expect(amountOf(row(plakatyAdapter, "Formatowe", "120g Formatowe"), "A0 (841×1189 mm)")).toBe(
      77
    );
    stubStorage();
    setStoredPrices({ "solwent-200g-4-9": 99 });
    expect(amountOf(row(solwentPlakatyAdapter, "Solwent, materiały", "200g"), "4–9 m²")).toBe(99);
    stubStorage();
    tombstone("plakaty-format-120g-formatowe-297x420");
    expect(
      amountOf(row(plakatyAdapter, "Formatowe", "120g Formatowe"), "A3 (297×420 mm)")
    ).toBeNull();
    expectNoZeroAmounts([plakatyAdapter, solwentPlakatyAdapter]);
  });
});

describe("podgląd cennika: Plakaty A4-A3 (D-254)", () => {
  beforeEach(() => stubStorage());

  it("wykończenie z HTML = stała adaptera", () => {
    expect(PLAKATY_A4A3_FINISH_VALUES).toEqual(
      htmlValues("plakaty-a4-a3", /<option value="([^"]+)"[^>]*>(?:Mat|Błysk)<\/option>/g)
    );
  });

  it("kwoty = calculatePlakatyDuzyCanon / calculatePlakatySatyna200; 130g = 170g", () => {
    const k170 = row(plakatyA4A3Adapter, "A4", "Kreda 170g");
    const k130 = row(plakatyA4A3Adapter, "A4", "Kreda 130g");
    expect(k130.source).toBe("same");
    expect(k130.cells).toEqual(k170.cells);
    expect(amountOf(k170, "50 szt.")).toBe(
      calculatePlakatyDuzyCanon({ variantId: "a4-170-kreda-130-170", qty: 50, express: false })
        .totalPrice
    );
    expect(amountOf(row(plakatyA4A3Adapter, "A3", "Kreda 200g"), "100 szt.")).toBe(
      calculatePlakatyDuzyCanon({ variantId: "a3-200-kreda-200", qty: 100, express: false })
        .totalPrice
    );
    expect(amountOf(row(plakatyA4A3Adapter, "A4", "Satyna"), "100 szt.")).toBe(
      calculatePlakatySatyna200({ format: "a4", qty: 100, express: false }).totalPrice
    );
  });

  it("zmiana ceny zmienia kwotę; satyna A3 bez kompletu = null, z kompletem = kwoty", () => {
    setStoredPrices({ "plakaty-duzy-canon-a4-170-kreda-130-170-10": 50 });
    expect(amountOf(row(plakatyA4A3Adapter, "A4", "Kreda 170g"), "10 szt.")).toBe(50);
    stubStorage();
    const a3 = () => row(plakatyA4A3Adapter, "A3", "Satyna");
    expect(a3().source).toBe("none");
    expect(a3().cells.every((c) => c.amount === null)).toBe(true);
    setStoredPrices({ "plakaty-duzy-canon-a3-200-satyna-200-10": 90 });
    expect(a3().cells.every((c) => c.amount === null)).toBe(true);
    const full: Record<string, number> = {};
    for (const q of [10, 20, 30, 40, 50, 100, 150, 200, 250, 300, 500])
      full[`plakaty-duzy-canon-a3-200-satyna-200-${q}`] = 100 + q;
    setStoredPrices(full);
    expect(a3().source).toBe("own");
    expect(amountOf(a3(), "50 szt.")).toBe(
      calculatePlakatySatyna200({ format: "a3", qty: 50, express: false }).totalPrice
    );
    expectNoZeroAmounts([plakatyA4A3Adapter]);
  });
});
