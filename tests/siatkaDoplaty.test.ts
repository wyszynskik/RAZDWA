/**
 * Siatka regresji D-232: kwoty BEZ ✕ w obszarach dotkniętych zmianą (Druk A4/A3
 * z zadrukiem, Wlepki m² i szt. z opcjami dodatkowymi, Zaproszenia za sztukę z
 * rabatem i bez, Dyplomy, Vouchery, Ulotki, Wizytówki, Duży Canon z satyną/
 * Modigliani) w stanie fabrycznym i z nadpisaniami stawek. Uruchamiana tylko z
 * SIATKA_DOPLATY_OUT=<plik>; ten sam test odpalamy na origin/main i na gałęzi,
 * wynik porównujemy diffem JSON (oczekiwane: 0 różnic).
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

const OVERRIDES: Record<string, number> = {
  "modifier-druk-zadruk25": 0.65,
  "wlepki-modifier-mocny-klej": 0.17,
  "wlepki-modifier-arkusze": 3.5,
  "wlepki-modifier-pojedyncze": 12.5,
  "modifier-zaproszenia-rabat": 0.15,
  "modifier-satyna": 0.14,
  "modifier-modigliani": 0.23,
  "modifier-satyna-eko": 0.09,
  "modifier-express": 0.25,
  "druk-email": 1.4,
};

async function snapshot(withOverrides: boolean): Promise<Grid> {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  if (withOverrides) {
    const next = { ...(ps.getPrice("defaultPrices") as Record<string, number | null>) };
    Object.assign(next, OVERRIDES);
    ps.setPrice("defaultPrices", next);
  }
  const out: Grid = {};
  const put = (k: string, fn: () => unknown): void => {
    try {
      const v = fn();
      out[k] = typeof v === "number" || typeof v === "string" ? v : JSON.stringify(v);
    } catch (e) {
      // Brak ceny rodzaju (D-102/D-238) to stan oczekiwany, nie błąd silnika.
      out[k] = isWizytowkiNoPriceError(e) ? "BRAK_CENY" : `ERR:${(e as Error).message}`;
    }
  };

  const logic = await import("../src/core/compat-logic");
  const { isWizytowkiNoPriceError } = logic;
  const skan = await import("../src/categories/druk-a4-a3-skan");
  const wl = await import("../src/categories/wlepki-naklejki");
  const zap = await import("../src/categories/zaproszenia-kreda");
  const dyp = await import("../src/categories/dyplomy");
  const vou = await import("../src/categories/vouchery");
  const ulo = await import("../src/categories/ulotki-cyfrowe-jednostronne");
  // Produkcyjny quoteWizytowki (ten, którego używa widok), nie stara funkcja
  // categories/wizytowki.ts — ta nie czyta kluczy z Ustawień.
  const wiz = await import("../src/categories/wizytowki-druk-cyfrowy");
  const plak = await import("../src/categories/plakaty");

  // Druk A4/A3: zadruk >25% w pełnej siatce stron × trybów × formatów
  for (const pages of [1, 5, 10, 20, 50, 80, 100, 300, 2000])
    for (const mode of ["bw", "color"] as const)
      for (const format of ["A4", "A3"] as const)
        for (const surchargeQty of [0, 1, 5, 10, 100])
          for (const email of [false, true])
            put(`print|${mode}|${format}|${pages}|${surchargeQty}|${email}`, () =>
              logic.calculateSimplePrint({
                mode,
                format,
                pages,
                email,
                ink25: surchargeQty > 0,
                ink25Qty: surchargeQty,
              })
            );
  for (const printQty of [1, 10, 50, 200])
    for (const surchargeQty of [0, 3, 40])
      for (const express of [false, true])
        put(`druk|${printQty}|${surchargeQty}|${express}`, () =>
          skan.calculateDrukA4A3Skan({
            mode: "color",
            format: "A3",
            printQty,
            email: true,
            surcharge: surchargeQty > 0,
            surchargeQty,
            scanType: "none",
            scanQty: 0,
            express,
          } as never)
        );

  // Wlepki m²: wszystkie grupy × powierzchnie × kombinacje opcji dodatkowych
  const mods = ["mocny_klej", "arkusze", "pojedyncze"];
  const combos: string[][] = [[]];
  for (const m of mods) combos.push(...combos.map((c) => [...c, m]));
  for (const g of wl.getWlepkiM2Groups())
    for (const area of [0.5, 1, 2, 4.5, 9, 20, 80, 300])
      for (const modifiers of combos)
        for (const express of [false, true])
          put(`wl|${g.id}|${area}|${modifiers.join("+")}|${express}`, () =>
            wl.calculateWlepki({ groupId: g.id, area, modifiers, express })
          );
  for (const t of wl.getWlepkiSztTables())
    for (const qty of [1, 5, 20, 100, 500, 2500])
      for (const express of [false, true])
        put(`wlszt|${t.id}|${qty}|${express}`, () =>
          wl.calculateWlepkiSzt({ tableId: t.id, qty, express } as never)
        );

  // Zaproszenia: rabat za sztukę (qty > 100) z rabatem i bez; cennik klasyczny
  put("zapRate", () => zap.resolveZaproszeniaSztDiscountRate());
  for (const material of ["kreda350", "kreda200", "satyna350", "modigliani260"])
    for (const format of ["a6", "a5", "dl"])
      for (const qty of [30, 50, 100, 101, 150, 500])
        for (const express of [false, true])
          put(`zap|${material}|${format}|${qty}|${express}`, () =>
            zap.calculateZaproszeniaKreda({
              format,
              qty,
              sides: 1,
              isFolded: false,
              isSatin: false,
              isModigliani: false,
              express,
              material,
            })
          );
  for (const qty of [10, 50, 100, 500])
    for (const [isSatin, isModigliani] of [
      [false, false],
      [true, false],
      [false, true],
    ] as const)
      for (const sides of [1, 2])
        put(`zapk|${qty}|${isSatin}|${isModigliani}|${sides}`, () =>
          zap.calculateZaproszeniaKreda({
            format: "A6",
            qty,
            sides,
            isFolded: false,
            isSatin,
            isModigliani,
            express: true,
          })
        );

  // Dyplomy, Vouchery, Ulotki, Wizytówki, Duży Canon (satyna/Modigliani/EXPRESS)
  for (const format of ["A4", "A5", "A3"] as const)
    for (const qty of [1, 5, 10, 50, 100, 500])
      for (const [isSatin, isModigliani] of [
        [false, false],
        [true, false],
        [false, true],
      ] as const)
        for (const express of [false, true])
          put(`dyp|${format}|${qty}|${isSatin}|${isModigliani}|${express}`, () =>
            dyp.calculateDyplomy({ format, qty, isSatin, isModigliani, express })
          );
  for (const qty of [10, 50, 100, 500])
    for (const express of [false, true])
      put(`dypeko|${qty}|${express}`, () =>
        dyp.calculateDyplomyEko({ qty, isSatin: true, express } as never)
      );
  for (const qty of [10, 50, 100, 300])
    for (const sides of ["single", "double"] as const)
      for (const [satin, modigliani] of [
        [false, false],
        [true, false],
        [false, true],
      ] as const)
        for (const express of [false, true])
          put(`vou|${qty}|${sides}|${satin}|${modigliani}|${express}`, () =>
            vou.quoteVouchery({ qty, sides, satin, modigliani, express })
          );
  for (const format of ["A6", "A5", "DL", "A4"])
    for (const qty of [50, 100, 500, 1000])
      for (const isSatin of [false, true])
        for (const express of [false, true])
          put(`ulo|${format}|${qty}|${isSatin}|${express}`, () =>
            ulo.quoteJednostronne({ qty, format, express, isSatin })
          );
  for (const kind of ["standard", "foliowane", "softtouch"] as const)
    for (const format of ["85x55", "90x50"] as const)
      for (const qty of [1, 50, 75, 100, 150, 200, 500, 1000, 2000])
        for (const isSatin of [false, true])
          for (const express of [false, true])
            put(
              `wiz|${kind}|${format}|${qty}|${isSatin}|${express}`,
              () =>
                wiz.quoteWizytowki({
                  family: "standard",
                  format,
                  folia: kind === "standard" ? "none" : "matt_gloss",
                  finish: kind === "softtouch" ? "softtouch" : undefined,
                  qty,
                  express,
                  isSatin,
                }).totalPrice
            );
  for (const deluxeOpt of ["uv3d_softtouch", "uv3d_gold_softtouch"] as const)
    for (const qty of [1, 100, 500, 1000])
      for (const express of [false, true])
        put(
          `wizdeluxe|${deluxeOpt}|${qty}|${express}`,
          () => wiz.quoteWizytowki({ family: "deluxe", deluxeOpt, qty, express }).totalPrice
        );
  for (const variantId of [
    "a4-170-kreda-130-170",
    "a3-170-kreda-130-170",
    "a4-200-kreda-200",
    "a3-200-kreda-200",
  ])
    for (const qty of [1, 2, 5, 10, 30, 100])
      for (const express of [false, true])
        put(`canon|${variantId}|${qty}|${express}`, () =>
          plak.calculatePlakatyDuzyCanon({ variantId, qty, express })
        );

  for (const format of ["a4", "a3"] as const)
    for (const qty of [1, 2, 5, 10, 30, 100])
      for (const express of [false, true])
        put(`canonsat|${format}|${qty}|${express}`, () =>
          plak.calculatePlakatySatyna200({ format, qty, express })
        );

  return out;
}

describe.skipIf(!process.env.SIATKA_DOPLATY_OUT)("Siatka regresji D-232 — kwoty bez ✕", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("zrzut kwot (fabryczne + nadpisania stawek)", async () => {
    const factory = await snapshot(false);
    storage = {};
    const overrides = await snapshot(true);
    writeFileSync(
      process.env.SIATKA_DOPLATY_OUT as string,
      JSON.stringify({ factory, overrides }, null, 1)
    );
  }, 180000);
});
