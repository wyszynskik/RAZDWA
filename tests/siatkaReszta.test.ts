/**
 * Siatka regresji D-231: kwoty pozycji BEZ ✕ w całym zakresie (Plakaty WF, Druk
 * A4/A3 + skan, Druk CAD + CAD Upload, Laminowanie, Banner, Roll-up, Artykuły,
 * Usługi, Koperty) w dwóch stanach: fabrycznym i z nadpisaniami admina.
 * Uruchamiana tylko z SIATKA_RESZTA_OUT=<plik>; ten sam test odpalamy na
 * origin/main i na gałęzi i porównujemy diffem JSON (oczekiwane: 0 różnic).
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

const OVERRIDE_KEYS =
  /^(plakaty-format|skan-|druk-email|druk-label|druk-koszulka|druk-cad|cad-|laminowanie-(intro|oprawa|bindowanie)|banner-oczkowanie|rollup-wymiana|artykuly-|uslugi-)/;

async function snapshot(withOverrides: boolean): Promise<Grid> {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  const op = await import("../src/core/orphanedPriceKeys");
  if (withOverrides) {
    const factory = op.getFactoryDefaultPricesMap() as Record<string, number | null>;
    const next: Record<string, number | null> = {
      ...(ps.getPrice("defaultPrices") as Record<string, number | null>),
    };
    for (const [k, v] of Object.entries(factory)) {
      if (typeof v !== "number" || !OVERRIDE_KEYS.test(k)) continue;
      next[k] = parseFloat((v * 1.37 + 0.11).toFixed(2));
    }
    ps.setPrice("defaultPrices", next);
  }
  const out: Grid = {};
  const put = (k: string, fn: () => unknown): void => {
    try {
      const v = fn();
      out[k] = typeof v === "number" || typeof v === "string" ? v : JSON.stringify(v);
    } catch (e) {
      out[k] = `ERR:${(e as Error).message}`;
    }
  };

  const plak = await import("../src/categories/plakaty");
  const logic = await import("../src/core/compat-logic");
  const skan = await import("../src/categories/druk-a4-a3-skan");
  const cadUp = await import("../src/categories/cad-upload");
  const lam = await import("../src/categories/laminowanie");
  const lamView = (await import("../src/ui/views/laminowanie")) as Record<string, unknown>;
  const banner = await import("../src/categories/banner");
  const roll = await import("../src/categories/roll-up");
  const art = await import("../src/categories/artykuly-biurowe");
  const usl = await import("../src/categories/uslugi");
  const cadBase = await import("../src/core/dynamicCadFormats");

  // Plakaty WF
  for (const mat of [
    "120g-formatowe",
    "120g-nieformatowe",
    "260g-satyna-formatowe",
    "180g-pp-formatowe",
  ])
    for (const fmt of ["297x420", "420x594", "610x841", "841x1189", "914x1292", "rolka1067"])
      for (const qty of [1, 2, 5, 10, 50])
        for (const express of [false, true])
          put(
            `wf|${mat}|${fmt}|${qty}|${express}`,
            () =>
              plak.calculatePlakatyFormat({ materialId: mat, formatKey: fmt, qty, express })
                .totalPrice
          );

  // Druk A4/A3 + skan + dodatki
  for (let pages = 1; pages <= 120; pages++) {
    for (const type of ["auto", "manual"] as const)
      put(`scan|${type}|${pages}`, () => logic.calculateSimpleScan({ type, pages }).total);
  }
  for (const pages of [1, 5, 20, 80, 300, 2000])
    for (const mode of ["bw", "color"] as const)
      for (const format of ["A4", "A3"] as const)
        for (const email of [false, true])
          put(
            `print|${mode}|${format}|${pages}|${email}`,
            () =>
              logic.calculateSimplePrint({ mode, format, pages, email, ink25: false, ink25Qty: 0 })
                .grandTotal
          );
  for (const scanType of ["none", "auto", "manual"] as const)
    for (const sticker of [false, true])
      for (const sleeve of [false, true])
        put(
          `druk|${scanType}|${sticker}|${sleeve}`,
          () =>
            skan.calculateDrukA4A3Skan({
              mode: "color",
              format: "A3",
              printQty: 30,
              email: true,
              labelSticker: sticker,
              sleeve,
              sleeveQty: 4,
              surcharge: false,
              surchargeQty: 0,
              scanType,
              scanQty: 60,
              express: false,
            }).totalPrice
        );

  // Druk CAD (calculateCad) + CAD Upload + składanie + skan
  const base = cadBase.getCombinedCadBase();
  for (const mode of ["bw", "color"] as const)
    for (const format of Object.keys(base))
      for (const lengthMm of [base[format].l, 500, 1500, 5000])
        for (const qty of [1, 3])
          put(
            `cad|${mode}|${format}|${lengthMm}|${qty}`,
            () => logic.calculateCad({ mode, format, lengthMm, qty }).total
          );
  for (const format of ["A0p", "A0", "A1p", "A1", "A2", "A3", "A3L"])
    for (const qty of [1, 4])
      put(`fold|${format}|${qty}`, () => logic.calculateCadFold({ format, qty }).total);
  for (const lengthMm of [297, 1000, 2500])
    put(`wfscan|${lengthMm}`, () => logic.calculateWfScan({ lengthMm, qty: 2 }).total);
  const uploadCases: Array<[string, number, number, boolean]> = [
    ["A3", 297, 420, true],
    ["A2", 420, 594, true],
    ["A1", 594, 841, true],
    ["A0", 841, 1189, true],
    ["A1", 594, 2000, false],
    ["A0", 841, 3000, false],
  ];
  for (const mode of ["bw", "color"] as const)
    for (const [format, w, h, fmtw] of uploadCases)
      for (const folding of [false, true])
        for (const scanning of [false, true])
          put(`up|${mode}|${format}|${h}|${folding}|${scanning}`, () => {
            const e = cadUp.updateCadFileEntry(
              {
                format,
                widthMm: w,
                heightMm: h,
                isFormatowy: fmtw,
                pageCount: 2,
                folding,
                scanning,
                mode,
              } as never,
              mode
            );
            return [e.printPrice, e.foldingPrice, e.scanPrice, e.totalPrice].join("/");
          });

  // Laminowanie
  for (const id of [
    "gilotyna",
    "trymer",
    "dziurkowanie-powyzej-20",
    "zszywanie",
    "broszurowanie",
    "bigowanie",
  ])
    for (const qty of [1, 7, 100])
      put(
        `intro|${id}|${qty}`,
        () => lam.quoteIntroligatornia({ serviceId: id, qty, express: false }).totalPrice
      );
  const bindGetter = lamView.getBindingUnitPrice as
    | ((t: string, s: string, q: number, p: number) => number)
    | undefined;
  const oprGetter = lamView.getOprUnitPrice as
    | ((t: string, f: string, p: number, c: string) => number)
    | undefined;
  for (const type of ["plastik", "metal"])
    for (const subtype of ["spirala", "listwa"])
      for (const qty of [1, 60, 150])
        for (const pages of [10, 50, 90, 150])
          put(`bind|${type}|${subtype}|${qty}|${pages}`, () =>
            bindGetter!(type, subtype, qty, pages)
          );
  for (const type of [
    "grzbietowa",
    "kanałowa",
    "zaciskowa",
    "thermo",
    "skoroszyt",
    "zbijana",
    "skrecana",
  ])
    for (const format of ["A4", "A3"])
      for (const pages of [20, 50, 80, 120])
        for (const color of ["standard", "pozostale", "bezNapisu", "wkarta"])
          put(`opr|${type}|${format}|${pages}|${color}`, () =>
            oprGetter!(type, format, pages, color)
          );
  put("lamCd", () => (lamView.getCurrentOprawyCdPrice as () => number)());

  // Banner / Roll-up
  for (const material of ["powlekany", "blockout"])
    for (const area of [0.5, 1, 3, 10, 40])
      for (const oczkowanie of [false, true])
        for (const express of [false, true])
          put(
            `banner|${material}|${area}|${oczkowanie}|${express}`,
            () => banner.calculateBanner({ material, areaM2: area, oczkowanie, express }).totalPrice
          );
  for (const format of ["85x200", "100x200", "120x200", "150x200"])
    for (const isReplacement of [false, true])
      for (const qty of [1, 4, 12])
        put(
          `roll|${format}|${isReplacement}|${qty}`,
          () => roll.calculateRollUp({ format, qty, isReplacement, express: false }).totalPrice
        );

  // Artykuły / Usługi / Koperty (ceny pozycji)
  for (const c of art.getRenderedArtykulyBiuroweCategories())
    for (const i of c.items) put(`art|${c.name}|${i.id}`, () => i.price);
  for (const c of usl.getRenderedUslugiCategories())
    for (const i of c.items) put(`usl|${c.name}|${i.id}`, () => i.price);
  return out;
}

describe.skipIf(!process.env.SIATKA_RESZTA_OUT)("Siatka regresji D-231 — kwoty bez ✕", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("zrzut kwot (fabryczne + nadpisania)", async () => {
    const factory = await snapshot(false);
    storage = {};
    const overrides = await snapshot(true);
    writeFileSync(
      process.env.SIATKA_RESZTA_OUT as string,
      JSON.stringify({ factory, overrides }, null, 1)
    );
  }, 120000);
});
