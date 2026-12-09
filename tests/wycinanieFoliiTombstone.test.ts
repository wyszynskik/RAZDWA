/**
 * Trwałe usunięcie (tombstone) ceny Wycinania z folii. Jak Canvas: progi to
 * płaskie klucze przez resolveStoredPriceOrNull, nie tablica tiers — ✕ daje
 * `null` zamiast ceny z kodu, kalkulator pokazuje "—" i blokuje koszyk
 * (D-102). Tabela ma regułę `minimum 30 zł/zamówienie` — calculateWycinanieFolii
 * musi ją pominąć (early return), inaczej brak ceny wyglądałby jak 30 zł.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { calculateWycinanieFolii } from "../src/categories/wycinanie-folii";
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

describe("Wycinanie z folii — trwałe usunięcie ceny (tombstone)", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("usuń fabryczny (bez wcześniejszego nadpisania), stawka ≥1m²: brak ceny, koszyk blokowany", () => {
    tombstone("wycinanie-folii-kolorowa");

    const result = calculateWycinanieFolii({
      variantId: "kolorowa",
      widthMm: 1000,
      heightMm: 1000,
      express: false,
    });
    expect(result.tierPrice).toBe(0);
    expect(result.totalPrice).toBe(0);
  });

  it("usuń dodany lokalnie, stawka ≥1m²: znacznik ignoruje nadpisanie, NIE wraca do 125 zł", () => {
    setOverride("wycinanie-folii-kolorowa", 999);
    tombstone("wycinanie-folii-kolorowa");

    const result = calculateWycinanieFolii({
      variantId: "kolorowa",
      widthMm: 1000,
      heightMm: 1000,
      express: false,
    });
    expect(result.tierPrice).toBe(0);
    expect(result.totalPrice).toBe(0);
  });

  it("usuń: znacznik na stawce <1m² daje brak ceny (nie 200 zł)", () => {
    setOverride("wycinanie-folii-kolorowa-ponizej", 999);
    tombstone("wycinanie-folii-kolorowa-ponizej");

    const result = calculateWycinanieFolii({
      variantId: "kolorowa",
      widthMm: 500,
      heightMm: 1000,
      express: false,
    });
    expect(result.tierPrice).toBe(0);
    expect(result.totalPrice).toBe(0);
  });

  it("brak ceny NIE jest maskowany regułą minimum 30 zł/zamówienie", () => {
    tombstone("wycinanie-folii-zloto-srebro");
    const result = calculateWycinanieFolii({
      variantId: "zloto-srebro",
      widthMm: 1000,
      heightMm: 1000,
      express: false,
    });
    // Bez fixu totalPrice wskakiwałoby na 30 (reguła minimum pln), mimo że
    // stawka bazowa jest nieznana — to właśnie maskowałoby usunięcie.
    expect(result.totalPrice).toBe(0);
  });

  it("dodaj ponownie: lift przywraca nadpisanie admina", () => {
    setOverride("wycinanie-folii-zloto-srebro", 777);
    tombstone("wycinanie-folii-zloto-srebro");
    expect(
      calculateWycinanieFolii({
        variantId: "zloto-srebro",
        widthMm: 1000,
        heightMm: 1000,
        express: false,
      }).tierPrice
    ).toBe(0);

    lift("wycinanie-folii-zloto-srebro");
    expect(
      calculateWycinanieFolii({
        variantId: "zloto-srebro",
        widthMm: 1000,
        heightMm: 1000,
        express: false,
      }).tierPrice
    ).toBe(777);
  });

  it("znacznik jednego wariantu nie wpływa na drugi", () => {
    tombstone("wycinanie-folii-kolorowa");
    const result = calculateWycinanieFolii({
      variantId: "zloto-srebro",
      widthMm: 1000,
      heightMm: 1000,
      express: false,
    });
    expect(result.tierPrice).toBe(150);
  });
});

describe("Wycinanie z folii — tombstone jest dozwolony (TOMBSTONE_ALLOWED_CATEGORIES)", () => {
  it("isTombstoneAllowedForCategory('wycinanie-folii') === true", () => {
    expect(isTombstoneAllowedForCategory("wycinanie-folii")).toBe(true);
  });
});
