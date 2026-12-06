/**
 * Trwałe usunięcie (tombstone) ceny Canvas. Różnica względem Ulotek/Dyplomów:
 * progi Canvas to płaskie klucze przez resolveStoredPrice (nie tablica
 * tiers), więc ✕ nigdy nie pustoszy niczego — tylko ignoruje nadpisanie
 * admina i wraca do ceny fabrycznej zapisanej w kodzie (brak stanu D-102
 * "bez ceny" do odtworzenia tutaj).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { calculateCanvas } from "../src/categories/canvas";
import { resetPrices, setPrice, getPrice } from "../src/services/priceService";
import { buildTombstoneKey, isTombstoneAllowedForCategory } from "../src/core/tombstones";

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

function tombstone(originalKey: string): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [buildTombstoneKey(originalKey)]: 1 });
}

function lift(originalKey: string): void {
  const current = { ...(getPrice("defaultPrices") as Record<string, number | null>) };
  delete current[buildTombstoneKey(originalKey)];
  setPrice("defaultPrices", current);
}

function setOverride(key: string, value: number): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [key]: value });
}

describe("Canvas — trwałe usunięcie ceny (tombstone)", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("bez znacznika baseline = cena fabryczna (69 zł, format 50x30 z oprawą)", () => {
    const result = calculateCanvas({
      modeId: "framed",
      formatId: "50x30",
      quantity: 1,
      express: false,
    });
    expect(result.tierPrice).toBe(69);
  });

  it("nadpisanie admina zmienia cenę (baseline mechanizmu, bez tombstone)", () => {
    setOverride("canvas-framed-50x30", 999);
    const result = calculateCanvas({
      modeId: "framed",
      formatId: "50x30",
      quantity: 1,
      express: false,
    });
    expect(result.tierPrice).toBe(999);
  });

  it("usuń: znacznik ignoruje nadpisanie i wraca do ceny fabrycznej", () => {
    setOverride("canvas-framed-50x30", 999);
    tombstone("canvas-framed-50x30");

    const result = calculateCanvas({
      modeId: "framed",
      formatId: "50x30",
      quantity: 1,
      express: false,
    });
    expect(result.tierPrice).toBe(69);
  });

  it("dodaj ponownie: zdjęcie znacznika (lift) przywraca nadpisanie admina", () => {
    setOverride("canvas-framed-50x30", 999);
    tombstone("canvas-framed-50x30");
    expect(
      calculateCanvas({ modeId: "framed", formatId: "50x30", quantity: 1, express: false })
        .tierPrice
    ).toBe(69);

    lift("canvas-framed-50x30");
    expect(
      calculateCanvas({ modeId: "framed", formatId: "50x30", quantity: 1, express: false })
        .tierPrice
    ).toBe(999);
  });

  it("tombstone na 'Sam wydruk' (m²) wraca do 180 zł/m²", () => {
    setOverride("canvas-m2-unframed", 500);
    tombstone("canvas-m2-unframed");

    const result = calculateCanvas({
      modeId: "m2-unframed",
      quantity: 1,
      widthMm: 1000,
      heightMm: 1000,
      express: false,
    });
    // 1 m2 * 180
    expect(result.totalPrice).toBe(180);
  });

  it("znacznik innego formatu nie wpływa na sąsiednie progi", () => {
    tombstone("canvas-framed-50x30");
    const result = calculateCanvas({
      modeId: "framed",
      formatId: "50x40",
      quantity: 1,
      express: false,
    });
    expect(result.tierPrice).toBe(78);
  });
});

describe("Canvas — tombstone jest dozwolony (TOMBSTONE_ALLOWED_CATEGORIES)", () => {
  it("isTombstoneAllowedForCategory('canvas') === true", () => {
    expect(isTombstoneAllowedForCategory("canvas")).toBe(true);
  });
});
