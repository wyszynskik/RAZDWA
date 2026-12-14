/**
 * Przeciek podgrupy Ulotek z papierem w nazwie (np. klucz
 * `ulotki-jed-a6-kreda-250g-100`) do progów bazowego formatu A6. Do tabeli
 * formatu trafia TYLKO klucz dokładnie w postaci `ulotki-{jed|dwu}-{fmt}-{ilość}`.
 * Parser ilości w ulotki-cyfrowe-{jednostronne,dwustronne}.ts jest zawężony,
 * więc klucz z dodatkowym segmentem (papier) nie jest rozpoznawany ani przez
 * nadpisanie progu, ani przez ścieżkę tombstone (ta sama lambda w compat.ts).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getUlotkiJednostronneTable } from "../src/categories/ulotki-cyfrowe-jednostronne";
import { getUlotkiDwustronneTable } from "../src/categories/ulotki-cyfrowe-dwustronne";
import { resetPrices, setPrice, getPrice } from "../src/services/priceService";
import { buildTombstoneKey } from "../src/core/tombstones";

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

function addDefaultPrice(key: string, value: number): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [key]: value });
}

function tombstone(originalKey: string): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [buildTombstoneKey(originalKey)]: 1 });
}

function priceAtJed(formatKey: string, qty: number): number | undefined {
  const table = getUlotkiJednostronneTable(formatKey);
  return (table.tiers as Array<{ min: number; max: number | null; price: number }>).find(
    (t) => t.min === qty
  )?.price;
}

function priceAtDwu(formatKey: string, qty: number): number | undefined {
  const table = getUlotkiDwustronneTable(formatKey);
  return (table.tiers as Array<{ min: number; max: number | null; price: number }>).find(
    (t) => t.min === qty
  )?.price;
}

describe("Ulotki — podgrupa z papierem nie nadpisuje progu formatu", () => {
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

  it("jed: klucz z papierem (a6-kreda-250g-100)=999 nie zmienia progu A6/100", () => {
    const baseline = priceAtJed("A6", 100);
    expect(baseline).toBeTypeOf("number");

    addDefaultPrice("ulotki-jed-a6-kreda-250g-100", 999);

    expect(priceAtJed("A6", 100)).toBe(baseline);
    expect(priceAtJed("A6", 100)).not.toBe(999);
  });

  it("dwu: klucz z papierem (a6-kreda-250g-100)=999 nie zmienia progu A6/100", () => {
    const baseline = priceAtDwu("A6", 100);
    expect(baseline).toBeTypeOf("number");

    addDefaultPrice("ulotki-dwu-a6-kreda-250g-100", 999);

    expect(priceAtDwu("A6", 100)).toBe(baseline);
    expect(priceAtDwu("A6", 100)).not.toBe(999);
  });

  it("jed: tombstone klucza z papierem nie usuwa bazowego progu A6/100", () => {
    const baseline = priceAtJed("A6", 100);
    expect(baseline).toBeTypeOf("number");

    tombstone("ulotki-jed-a6-kreda-250g-100");

    expect(priceAtJed("A6", 100)).toBe(baseline);
  });

  it("jed (regresja): czysty dodany klucz a6-35=42 nadal daje próg 35=42", () => {
    addDefaultPrice("ulotki-jed-a6-35", 42);
    expect(priceAtJed("A6", 35)).toBe(42);
  });
});
