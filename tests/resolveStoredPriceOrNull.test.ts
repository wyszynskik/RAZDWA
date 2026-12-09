/**
 * resolveStoredPriceOrNull (src/core/compat.ts) — jak resolveStoredPrice, ale
 * klucz z nagrobkiem daje `null` zamiast defaultValue. Dla kategorii, gdzie
 * progi to płaskie klucze (Canvas, Wycinanie folii) — nie ma tablicy tiers,
 * z której ✕ mogłoby wyciąć pozycję, więc to jedyny mechanizm dający "—"
 * (D-102) zamiast powrotu do ceny z kodu.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { resolveStoredPrice, resolveStoredPriceOrNull } from "../src/core/compat";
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

function tombstone(originalKey: string): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [buildTombstoneKey(originalKey)]: 1 });
}

function setOverride(key: string, value: number): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [key]: value });
}

describe("resolveStoredPriceOrNull", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("klucz bez nagrobka i bez nadpisania → defaultValue (identycznie jak resolveStoredPrice)", () => {
    expect(resolveStoredPriceOrNull("test-key-never-touched", 42)).toBe(42);
    expect(resolveStoredPrice("test-key-never-touched", 42)).toBe(42);
  });

  it("klucz bez nagrobka, z nadpisaniem → nadpisanie (identycznie jak resolveStoredPrice)", () => {
    setOverride("test-key-overridden", 100);
    expect(resolveStoredPriceOrNull("test-key-overridden", 42)).toBe(100);
    expect(resolveStoredPrice("test-key-overridden", 42)).toBe(100);
  });

  it("klucz z nagrobkiem, bez wcześniejszego nadpisania → null", () => {
    tombstone("test-key-tombstoned");
    expect(resolveStoredPriceOrNull("test-key-tombstoned", 42)).toBeNull();
  });

  it("klucz z nagrobkiem, z wcześniejszym nadpisaniem → null (nie nadpisanie, nie defaultValue)", () => {
    setOverride("test-key-tombstoned-with-override", 999);
    tombstone("test-key-tombstoned-with-override");
    expect(resolveStoredPriceOrNull("test-key-tombstoned-with-override", 42)).toBeNull();
  });

  it("resolveStoredPrice NIE zmienia zachowania — nagrobek nadal daje defaultValue (zgodność dla kategorii poza zakresem tego PR)", () => {
    setOverride("test-key-legacy-behavior", 999);
    tombstone("test-key-legacy-behavior");
    expect(resolveStoredPrice("test-key-legacy-behavior", 42)).toBe(42);
  });
});
