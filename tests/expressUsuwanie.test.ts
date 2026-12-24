/**
 * D-239: EXPRESS usuwalny ✕ (tryb znika, nic się nie dolicza) i stawka z jednego
 * źródła. Satyna/Modigliani/satyna eko zostają bez ✕.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CartItem } from "../src/core/types";

let storage: Record<string, string> = {};

function stubStorage(): void {
  storage = {};
  const mem = {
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
  };
  vi.stubGlobal("localStorage", mem);
  vi.stubGlobal("sessionStorage", mem);
}

type PriceMap = Record<string, number | null>;

/** Ustawia stawkę EXPRESS (ułamek) i/lub nagrobek, jak po zapisie z Ustawień / pobraniu arkusza. */
async function configure(opts: { rate?: number; tombstone?: boolean }): Promise<void> {
  const ps = await import("../src/services/priceService");
  const ts = await import("../src/core/tombstones");
  const prices: PriceMap = { ...(ps.getPrice("defaultPrices") as PriceMap) };
  if (opts.rate !== undefined) prices["modifier-express"] = opts.rate;
  if (opts.tombstone) prices[ts.buildTombstoneKey("modifier-express")] = 1;
  ps.setPrice("defaultPrices", prices);
}

beforeEach(() => {
  stubStorage();
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("D-239 — jedno źródło stawki EXPRESS", () => {
  it("resolveExpressRate: fabryczne 0,2, zapisane 0,3, po ✕ 0", async () => {
    const m = await import("../src/core/modifiers");
    expect(m.resolveExpressRate()).toBeCloseTo(0.2);
    expect(m.isExpressAvailable()).toBe(true);
    await configure({ rate: 0.3 });
    expect(m.resolveExpressRate()).toBeCloseTo(0.3);
    expect(m.getExpressRate()).toBeCloseTo(0.3);
    await configure({ tombstone: true });
    expect(m.resolveExpressRate()).toBe(0);
    expect(m.getExpressRate()).toBe(0);
    expect(m.isExpressAvailable()).toBe(false);
  });
});

describe("D-239 — ✕ dozwolony tylko dla EXPRESS", () => {
  it("rodzina modifiers łapie modifier-express, papier nadal chroniony", async () => {
    const ts = await import("../src/core/tombstones");
    const fs = await import("../src/core/factorySurcharges");
    expect(ts.isTombstoneAllowedForCategory("modifiers")).toBe(true);
    expect(ts.isTombstoneSuppressedKey("modifiers", "modifier-express")).toBe(true);
    expect(fs.isProtectedRateKey("modifier-express")).toBe(false);
    for (const key of ["modifier-satyna", "modifier-modigliani", "modifier-satyna-eko"]) {
      expect(ts.isTombstoneSuppressedKey("modifiers", key), key).toBe(false);
      expect(fs.isProtectedRateKey(key), key).toBe(true);
    }
    const opt = fs.FACTORY_OPTIONS.find((o) => o.key === "modifier-express");
    expect(opt?.removable).toBe(true);
    expect(fs.protectedRateNote("modifier-satyna")).toMatch(/papieru/);
  });

  it("nagrobek z arkusza działa: klucz zbierany, stawka 0, lista przywracania go pokazuje", async () => {
    const ts = await import("../src/core/tombstones");
    const fs = await import("../src/core/factorySurcharges");
    const prices: PriceMap = {
      "modifier-express": 0.2,
      [ts.buildTombstoneKey("modifier-express")]: 1,
    };
    expect(ts.collectTombstonedKeys(prices).has("modifier-express")).toBe(true);
    expect(ts.stripTombstonedOriginals(prices)["modifier-express"]).toBeUndefined();
    expect(fs.listRestorableKeys(prices, () => true)).toContain("modifier-express");
  });

  it("nagrobki papieru z arkusza dalej ignorowane", async () => {
    const ts = await import("../src/core/tombstones");
    const prices: PriceMap = {};
    for (const k of ["modifier-satyna", "modifier-modigliani", "modifier-satyna-eko"]) {
      prices[k] = 0.33;
      prices[ts.buildTombstoneKey(k)] = 1;
    }
    const collected = ts.collectTombstonedKeys(prices);
    expect(collected.size).toBe(0);
  });
});

describe("D-239 — kalkulatory po ✕ liczą bez EXPRESS", () => {
  it("finalizeSatynaPrice, applySurcharges, withResolvedExpress, CAD Upload", async () => {
    await configure({ tombstone: true });
    const sp = await import("../src/core/satynaPricing");
    const base = { base: 100, isSatin: false, categoryId: "dyplomy", checkedSurchargeIds: [] };
    expect(sp.finalizeSatynaPrice({ ...base, express: true }).total).toBe(100);
    expect(sp.finalizeSatynaPrice({ ...base, express: true }).expressRate).toBe(0);
    const ds = await import("../src/core/dynamicSurcharges");
    expect(ds.applySurcharges("dyplomy", 100, [], true)).toBe(100);
    const m = await import("../src/core/modifiers");
    const mods = m.withResolvedExpress([{ id: "express", value: 0.2 }]);
    expect(mods?.[0].value).toBe(0);
    const cad = await import("../src/categories/cad-upload");
    expect(cad.applyCadUploadExpress(100, true)).toBe(100);
  });

  it("Banner, Druk CAD, Druk A4/A3: express: true = kwota jak bez express", async () => {
    await configure({ tombstone: true });
    const banner = await import("../src/categories/banner");
    const opts = { material: "powlekany", areaM2: 3, oczkowanie: false };
    const a = banner.calculateBanner({ ...opts, express: true });
    const b = banner.calculateBanner({ ...opts, express: false });
    expect(a.totalPrice).toBe(b.totalPrice);
    const cad = await import("../src/categories/druk-cad");
    const co = { mode: "bw", format: "A1", lengthMm: 1000, qty: 1 } as any;
    expect(cad.calculateDrukCAD({ ...co, express: true }).totalPrice).toBe(
      cad.calculateDrukCAD({ ...co, express: false }).totalPrice
    );
  });

  it("przy 0,3 kalkulator mnoży ×1,30", async () => {
    await configure({ rate: 0.3 });
    const sp = await import("../src/core/satynaPricing");
    expect(
      sp.finalizeSatynaPrice({
        base: 100,
        isSatin: false,
        categoryId: "dyplomy",
        checkedSurchargeIds: [],
        express: true,
      }).total
    ).toBe(130);
  });
});

describe("D-239 — koszyk po ✕", () => {
  const item = (over: Partial<CartItem>): CartItem => ({
    id: "t",
    category: "Test",
    name: "x",
    quantity: 1,
    unit: "szt",
    unitPrice: 100,
    totalPrice: 100,
    baseUnitPrice: 100,
    baseTotalPrice: 100,
    isExpress: false,
    optionsHint: "",
    payload: {},
    ...over,
  });
  const frozen = item({
    isExpress: true,
    expressRate: 0.2,
    unitPrice: 120,
    totalPrice: 120,
    optionsHint: "EXPRESS",
  });

  it("setExpressForAll(true) po ✕ nie zmienia żadnej pozycji", async () => {
    await configure({ tombstone: true });
    const { Cart } = await import("../src/core/cart");
    const cart = new Cart();
    cart.addItem(frozen);
    cart.addItem(item({ id: "u" }));
    cart.setExpressForAll(true);
    const items = cart.getItems();
    expect(items.map((i) => i.totalPrice)).toEqual([120, 100]);
    expect(items.map((i) => !!i.isExpress)).toEqual([true, false]);
    expect(items[0].expressRate).toBe(0.2);
    expect(items[0].baseTotalPrice).toBe(100);
  });

  it("zamrożona pozycja bez baseTotalPrice nie traci bazy po ✕ (gałąź uzupełniania)", async () => {
    await configure({ tombstone: true });
    const { Cart } = await import("../src/core/cart");
    const cart = new Cart();
    cart.addItem({ ...frozen, baseTotalPrice: undefined, baseUnitPrice: undefined });
    cart.setExpressForAll(true);
    const [i] = cart.getItems();
    expect(i.totalPrice).toBe(120);
    cart.setExpressForAll(false);
    expect(cart.getItems()[0].totalPrice).toBe(100);
  });

  it("wyłączenie po ✕ wraca do ceny bazowej", async () => {
    await configure({ tombstone: true });
    const { Cart } = await import("../src/core/cart");
    const cart = new Cart();
    cart.addItem(frozen);
    cart.setExpressForAll(false);
    expect(cart.getGrandTotal()).toBe(100);
  });

  it("zmiana stawki 0,2 → 0,3 nie rusza pozycji już w koszyku", async () => {
    const { Cart } = await import("../src/core/cart");
    const cart = new Cart();
    cart.addItem(frozen);
    await configure({ rate: 0.3 });
    expect(cart.getGrandTotal()).toBe(120);
    cart.setExpressForAll(false);
    expect(cart.getGrandTotal()).toBe(100);
  });

  it("expressSurchargeOf: suma (total − base) pozycji EXPRESS, nie stała stawka", async () => {
    const { sumExpressSurcharge } = await import("../src/core/modifiers");
    const mixed = [
      frozen,
      item({ isExpress: true, expressRate: 0.3, unitPrice: 130, totalPrice: 130 }),
      item({ id: "z" }),
    ];
    expect(sumExpressSurcharge(mixed)).toBeCloseTo(50);
  });
});

describe("D-239 — nowe pozycje po ✕", () => {
  it("resolveNewItemExpress: po ✕ zawsze false, także przy zaznaczonym przełączniku", async () => {
    const { resolveNewItemExpress } = await import("../src/core/modifiers");
    expect(resolveNewItemExpress(true)).toBe(true);
    expect(resolveNewItemExpress(false)).toBe(false);
    await configure({ tombstone: true });
    expect(resolveNewItemExpress(true)).toBe(false);
  });
});
