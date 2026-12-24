/**
 * D-250 (część A): Folia szroniona / OWV — brak ceny = null (nigdy 0, D-102),
 * a cena wpisana powyżej 20 m² (oklejanie) obowiązuje. Ceny w testach są wymyślone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateFoliaSzroniona } from "../src/categories/folia-szroniona";
import { PRICES_STORAGE_KEY, resetPrices } from "../src/services/priceService";

let storage: Record<string, string> = {};

function setStored(prices: Record<string, number>): void {
  storage[PRICES_STORAGE_KEY] = JSON.stringify(prices);
}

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
  });
});

afterEach(() => {
  resetPrices();
  vi.unstubAllGlobals();
});

function calc(serviceId: string, areaM2: number, express = false, widthMm = 1000) {
  return calculateFoliaSzroniona({
    widthMm,
    heightMm: Math.round((areaM2 * 1000000) / widthMm),
    serviceId,
    express,
  });
}

describe.each(["full-service", "owv-full-service"])(
  "%s — wycena indywidualna to null, nie 0",
  (id) => {
    it("25 m² bez wpisanej ceny: isCustom i null", () => {
      const r = calc(id, 25);
      expect(r.isCustom).toBe(true);
      expect(r.totalPrice).toBeNull();
      expect(r.basePrice).toBeNull();
      expect(r.tierPrice).toBeNull();
    });
    it("20 m² bez zmian: 2400, nie custom", () => {
      const r = calc(id, 20);
      expect(r.isCustom).toBe(false);
      expect(r.totalPrice).toBe(2400);
    });
    it("EXPRESS nie zamienia null w kwotę", () => {
      expect(calc(id, 25, true).totalPrice).toBeNull();
    });
  }
);

describe.each([
  ["full-service", "folia-szroniona-oklejanie-21-50"],
  ["owv-full-service", "folia-szroniona-owv-oklejanie-21-50"],
])("%s — wpisany zakres 21-50 (cena testowa 110)", (id, key) => {
  beforeEach(() => setStored({ [key]: 110 }));

  it("20 m² = 2400 (bez zmian)", () => {
    expect(calc(id, 20).totalPrice).toBe(2400);
  });
  it("20,5 m² (luka) = cena następnego zakresu: 2255", () => {
    const r = calc(id, 20.5);
    expect(r.totalPrice).toBe(2255);
    expect(r.isCustom).toBe(false);
  });
  it("25 m² = 2750, z EXPRESS 3300", () => {
    expect(calc(id, 25).totalPrice).toBe(2750);
    expect(calc(id, 25, true).totalPrice).toBe(3300);
  });
  it("60 m² (powyżej ostatniego zakresu) = wycena indywidualna", () => {
    const r = calc(id, 60);
    expect(r.isCustom).toBe(true);
    expect(r.totalPrice).toBeNull();
  });
});

describe("Folia — usunięte zakresy (✕) → null zamiast 0", () => {
  it("wszystkie zakresy do 20 m² usunięte: 5 m² = null, nie 0", () => {
    storage[PRICES_STORAGE_KEY] = JSON.stringify({
      "__deleted__folia-szroniona-oklejanie-1-5": 1,
      "__deleted__folia-szroniona-oklejanie-6-10": 1,
      "__deleted__folia-szroniona-oklejanie-11-20": 1,
    });
    const r = calc("full-service", 5);
    expect(r.isCustom).toBe(false);
    expect(r.totalPrice).toBeNull();
    expect(r.tierPrice).toBeNull();
  });
});

describe("Folia — zwykłe usługi bez zmian", () => {
  it("material-only 60 m² = 51 zł/m²", () => {
    expect(calc("material-only", 60).totalPrice).toBe(3060);
  });
});
