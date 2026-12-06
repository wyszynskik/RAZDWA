/**
 * Trwałe usunięcie (tombstone) progu Dyplomów i Dyplomów Eko — rozszerzenie
 * generalizacji z Zaproszeń/Ulotek (core/tombstones.ts, tombstonedQuantities
 * z core/compat.ts) na dwie kolejne kategorie. Macierz: usuń fabryczny, usuń
 * dodany, dodaj ponownie, izolacja między drabinami (A4 vs A5 w dyplomy-eko).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getResolvedDyplomyTiers, getResolvedDyplomyEkoTiers } from "../src/categories/dyplomy";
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

function dyplomyPriceAt(qty: number): number | undefined {
  return getResolvedDyplomyTiers().find((t) => t.qty === qty)?.price;
}

function dyplomyEkoPriceAt(format: "A5" | "A4" | "A3", qty: number): number | undefined {
  return getResolvedDyplomyEkoTiers(format).find((t) => t.qty === qty)?.price;
}

describe("Dyplomy — trwałe usunięcie progu (tombstone)", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("bez znaczników próg 30szt jest obecny (baseline)", () => {
    expect(dyplomyPriceAt(30)).toBe(58);
  });

  it("usuń fabryczny: próg znika, sąsiednie progi nietknięte", () => {
    tombstone("dyplomy-qty-30");
    expect(dyplomyPriceAt(30)).toBeUndefined();
    expect(dyplomyPriceAt(20)).toBe(49);
    expect(dyplomyPriceAt(40)).toBe(65);
  });

  it("usuń dodany: próg dodany przez admina (poza fabryczną tablicą) też znika po oznaczeniu", () => {
    const current = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", { ...current, "dyplomy-qty-35": 62 });
    expect(dyplomyPriceAt(35)).toBe(62);

    tombstone("dyplomy-qty-35");
    expect(dyplomyPriceAt(35)).toBeUndefined();
  });

  it("dodaj ponownie: zdjęcie znacznika (lift) przywraca fabryczny próg", () => {
    tombstone("dyplomy-qty-30");
    expect(dyplomyPriceAt(30)).toBeUndefined();

    lift("dyplomy-qty-30");
    expect(dyplomyPriceAt(30)).toBe(58);
  });
});

describe("Dyplomy Eko — trwałe usunięcie progu (tombstone, per format)", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("bez znaczników próg A4/30szt jest obecny (baseline)", () => {
    expect(dyplomyEkoPriceAt("A4", 30)).toBe(99);
  });

  it("usuń fabryczny A4/30szt: znika tylko dla A4, A5 nietknięte", () => {
    tombstone("dyplomy-eko-A4-qty-30");
    expect(dyplomyEkoPriceAt("A4", 30)).toBeUndefined();
    expect(dyplomyEkoPriceAt("A4", 20)).toBe(65);
    // Inna drabina (A5) nie dzieli prefiksu z A4 — nietknięta.
    expect(dyplomyEkoPriceAt("A5", 30)).not.toBeUndefined();
  });

  it("dodaj ponownie: zdjęcie znacznika przywraca fabryczny próg", () => {
    tombstone("dyplomy-eko-A4-qty-30");
    expect(dyplomyEkoPriceAt("A4", 30)).toBeUndefined();

    lift("dyplomy-eko-A4-qty-30");
    expect(dyplomyEkoPriceAt("A4", 30)).toBe(99);
  });
});

describe("Dyplomy/Dyplomy Eko są teraz dozwolone (TOMBSTONE_ALLOWED_CATEGORIES)", () => {
  it("isTombstoneAllowedForCategory", () => {
    expect(isTombstoneAllowedForCategory("dyplomy")).toBe(true);
    expect(isTombstoneAllowedForCategory("dyplomy-eko")).toBe(true);
  });
});
