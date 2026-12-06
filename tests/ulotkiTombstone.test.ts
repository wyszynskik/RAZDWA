/**
 * Trwałe usunięcie (tombstone) progu Ulotek — pilot generalizacji z Zaproszeń
 * (core/tombstones.ts + core/compat.ts: mergeStoredNumericTiers/
 * resolveStoredPrice). Macierz: usuń fabryczny, usuń dodany, dodaj ponownie.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getUlotkiJednostronneTable } from "../src/categories/ulotki-cyfrowe-jednostronne";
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

function priceAt(formatKey: string, qty: number): number | undefined {
  const table = getUlotkiJednostronneTable(formatKey);
  return (table.tiers as Array<{ min: number; max: number | null; price: number }>).find(
    (t) => t.min === qty
  )?.price;
}

describe("Ulotki — trwałe usunięcie progu (tombstone)", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    // Czyść storage PRZED resetPrices(): applyStorageOverrides() czyta
    // bieżący localStorage, więc odwrotna kolejność cofnęłaby reset.
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("bez znaczników próg A6/30szt jest obecny (baseline)", () => {
    expect(priceAt("A6", 30)).toBe(40.0);
  });

  it("usuń fabryczny: próg znika z tablicy progów po oznaczeniu", () => {
    tombstone("ulotki-jed-a6-30");
    expect(priceAt("A6", 30)).toBeUndefined();
    // Sąsiednie progi nietknięte.
    expect(priceAt("A6", 20)).toBe(35.0);
    expect(priceAt("A6", 40)).toBe(45.0);
  });

  it("usuń dodany: próg dodany przez admina (poza fabryczną tablicą) też znika po oznaczeniu", () => {
    const current = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", { ...current, "ulotki-jed-a6-35": 42 });
    expect(priceAt("A6", 35)).toBe(42);

    tombstone("ulotki-jed-a6-35");
    expect(priceAt("A6", 35)).toBeUndefined();
  });

  it("dodaj ponownie: zdjęcie znacznika (lift) przywraca fabryczny próg", () => {
    tombstone("ulotki-jed-a6-30");
    expect(priceAt("A6", 30)).toBeUndefined();

    lift("ulotki-jed-a6-30");
    expect(priceAt("A6", 30)).toBe(40.0);
  });

  it("dodaj ponownie z nową ceną: re-add po lift używa nowej wartości, nie fabrycznej", () => {
    tombstone("ulotki-jed-a6-30");
    const current = { ...(getPrice("defaultPrices") as Record<string, number | null>) };
    delete current[buildTombstoneKey("ulotki-jed-a6-30")];
    current["ulotki-jed-a6-30"] = 99;
    setPrice("defaultPrices", current);

    expect(priceAt("A6", 30)).toBe(99);
  });

  it("znacznik innej kategorii (zaproszenia) nie wpływa na progi Ulotek", () => {
    tombstone("zaproszenia-a6-single-normal-30");
    expect(priceAt("A6", 30)).toBe(40.0);
  });
});

describe("Ulotki — tombstone jest teraz dozwolony (TOMBSTONE_ALLOWED_CATEGORIES)", () => {
  it("isTombstoneAllowedForCategory('ulotki') === true", () => {
    expect(isTombstoneAllowedForCategory("ulotki")).toBe(true);
  });
});
