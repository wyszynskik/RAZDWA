/**
 * D-224 — przypadki brzegowe ✕: usunięcie WSZYSTKICH progów wariantu daje brak ceny
 * (D-102), pierwszy/ostatni próg, oraz brak wpływu na modifier-* i inne warianty.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let storage: Record<string, string> = {};

beforeEach(() => {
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
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

type PriceMap = Record<string, number | null>;

/** ✕ na każdym kluczu z `keys` (jak handler: nagrobek + zapis mapy), potem „przeładowanie". */
async function deleteKeys(keys: (factory: string[]) => string[]): Promise<void> {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  const ts = await import("../src/core/tombstones");
  const op = await import("../src/core/orphanedPriceKeys");
  const factory = Object.keys(op.getFactoryDefaultPricesMap() as PriceMap);
  const prices: PriceMap = { ...(ps.getPrice("defaultPrices") as PriceMap) };
  for (const key of keys(factory)) {
    delete prices[key];
    prices[ts.buildTombstoneKey(key)] = 1;
  }
  ps.setPrice("defaultPrices", prices);
  vi.resetModules();
  await import("../src/services/priceService");
}

describe("✕ — brzegi", () => {
  it("Wycinanie folii: oba zakresy usunięte → brak ceny (0), jeden usunięty → cena drugiego", async () => {
    await deleteKeys((f) => f.filter((k) => /^wycinanie-folii-kolorowa(-ponizej)?$/.test(k)));
    const m = await import("../src/categories/wycinanie-folii");
    const calc = (area: number, variantId = "kolorowa") =>
      m.calculateWycinanieFolii({
        variantId,
        widthMm: 1000,
        heightMm: area * 1000,
        express: false,
      });
    expect(calc(2).totalPrice).toBe(0);
    expect(calc(0.5).totalPrice).toBe(0);
    // Drugi materiał nietknięty.
    expect(calc(2, "zloto-srebro").totalPrice).toBeGreaterThan(0);
  });

  it("Wycinanie folii: usunięty tylko próg ≥1 m² → 2 m² liczy się ceną zakresu <1 m²", async () => {
    await deleteKeys((f) => f.filter((k) => k === "wycinanie-folii-kolorowa"));
    const m = await import("../src/categories/wycinanie-folii");
    const mat = (await import("../src/core/dynamicMaterials"))
      .getCombinedMaterials("wycinanieFolii", undefined, m.resolveStaticFoilTiers)
      .find((x) => x.id === "kolorowa")!;
    const { below } = m.resolveVariantRates(mat);
    expect(below).toBeGreaterThan(0);
    expect(m.resolveActiveRate(mat, 2)).toBe(below);
  });

  it("Vouchery: wszystkie progi jednostronne usunięte → brak ceny, dwustronne bez zmian", async () => {
    await deleteKeys((f) => f.filter((k) => /^vouchery-\d+-jed$/.test(k)));
    const m = await import("../src/categories/vouchery");
    expect(m.getVoucheryPriceForQuantity(15, true)).toBeNull();
    expect(m.getVoucheryPriceForQuantity(15, false)).toBeGreaterThan(0);
  });

  it("Vouchery: usunięty pierwszy i ostatni próg → interpolacja/ekstrapolacja z pozostałych", async () => {
    await deleteKeys((f) => f.filter((k) => k === "vouchery-1-jed" || k === "vouchery-30-jed"));
    const m = await import("../src/categories/vouchery");
    expect(m.getVoucheryPriceForQuantity(1, true)).toBeGreaterThan(0);
    expect(m.getVoucheryPriceForQuantity(30, true)).toBeGreaterThan(0);
  });

  it("Druk A4/A3: wszystkie zakresy BW A4 usunięte → wyjątek (brak ceny), kolor A4 bez zmian", async () => {
    await deleteKeys((f) => f.filter((k) => /^druk-bw-a4-/.test(k)));
    const m = await import("../src/core/compat-logic");
    const base = { format: "A4" as const, pages: 10, email: false, ink25: false, ink25Qty: 0 };
    expect(() => m.calculateSimplePrint({ ...base, mode: "bw" })).toThrow();
    expect(m.calculateSimplePrint({ ...base, mode: "color" }).unitPrice).toBeGreaterThan(0);
  });

  it("Druk A4/A3: usunięty ostatni zakres (5000+) → ilość powyżej liczy ostatnim niższym", async () => {
    await deleteKeys((f) => f.filter((k) => k === "druk-bw-a4-5000+"));
    const m = await import("../src/core/compat-logic");
    const unit = (pages: number) =>
      m.calculateSimplePrint({
        mode: "bw",
        format: "A4",
        pages,
        email: false,
        ink25: false,
        ink25Qty: 0,
      }).unitPrice;
    expect(unit(6000)).toBe(unit(2000));
  });

  it("Dopłaty modifier-* nie są objęte bramką nagrobka", async () => {
    const ts = await import("../src/core/tombstones");
    for (const cat of ts.TOMBSTONE_ALLOWED_CATEGORIES) {
      expect(ts.isTombstoneSuppressedKey(cat, "modifier-express")).toBe(false);
      expect(ts.isTombstoneSuppressedKey(cat, "modifier-druk-zadruk25")).toBe(false);
    }
  });
});
