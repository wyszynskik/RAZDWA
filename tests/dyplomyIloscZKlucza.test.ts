/**
 * W-1 / D-223: ilość progu Dyplomów i Dyplomów Eko pochodzi WYŁĄCZNIE z klucza
 * ceny (`dyplomy-qty-{N}`, `dyplomy-eko-{A5|A4|A3}-qty-{N}`). Etykieta progu
 * (także z „N szt.”) jest tylko nazwą i nie może zmieniać ilości ani kwoty.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  calculateDyplomy,
  calculateDyplomyEko,
  getResolvedDyplomyTiers,
  getResolvedDyplomyEkoTiers,
} from "../src/categories/dyplomy";
import { resetPrices, setPrice, getPrice, setPriceLabels } from "../src/services/priceService";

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
  resetPrices();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function addPrice(key: string, value: number): void {
  const current = getPrice("defaultPrices") as Record<string, number>;
  setPrice("defaultPrices", { ...current, [key]: value });
}

describe("Dyplomy: ilość progu tylko z klucza (W-1)", () => {
  it("klucz z ilością 50 i etykieta „Dyplomy 10 szt.” daje punkt 50, nie 10", () => {
    addPrice("dyplomy-qty-50", 77);
    setPriceLabels({ "dyplomy-qty-50": "Dyplomy 10 szt." });

    const tiers = getResolvedDyplomyTiers();
    expect(tiers.find((t) => t.qty === 50)?.price).toBe(77);
    // Fabryczny punkt 10 zostaje fabryczny (etykieta go nie nadpisuje).
    expect(tiers.find((t) => t.qty === 10)?.price).toBe(40);
  });

  it("niefabryczny klucz qty-55 z etykietą „12 szt.” tworzy punkt 55, nie 12", () => {
    addPrice("dyplomy-qty-55", 80);
    setPriceLabels({ "dyplomy-qty-55": "Dyplomy (A4) 250g - 12 szt" });

    const qtys = getResolvedDyplomyTiers().map((t) => t.qty);
    expect(qtys).toContain(55);
    expect(qtys).not.toContain(12);
  });

  it("etykieta z inną liczbą szt. nie zmienia kwoty w kalkulatorze", () => {
    const quote = (qty: number) =>
      calculateDyplomy({ qty, isSatin: false, express: false }).totalPrice;
    const before = [5, 10, 12, 50, 75, 200].map(quote);
    setPriceLabels({
      "dyplomy-qty-50": "Dyplomy 10 szt.",
      "dyplomy-qty-100": "qty 12",
    });
    expect([5, 10, 12, 50, 75, 200].map(quote)).toEqual(before);
  });
});

describe("Dyplomy Eko: ilość progu tylko z klucza (W-1)", () => {
  it("etykieta „10 szt.” na kluczu A4 qty-50 nie tworzy punktu 10", () => {
    addPrice("dyplomy-eko-A4-qty-50", 66);
    setPriceLabels({ "dyplomy-eko-A4-qty-50": "Dyplomy Eko 10 szt." });

    const tiers = getResolvedDyplomyEkoTiers("A4");
    expect(tiers.find((t) => t.qty === 50)?.price).toBe(66);
    // Fabryczny punkt 10 (35 zł) nie dostaje ceny progu 50 przez etykietę.
    expect(tiers.find((t) => t.qty === 10)?.price).toBe(35);
    const factory = (getPrice("dyplomy-eko") as Record<string, { qty: number }[]>).A4.map(
      (t) => t.qty
    );
    expect(tiers.map((t) => t.qty)).toEqual(factory);
  });

  it("etykieta z inną liczbą szt. nie zmienia kwoty Eko", () => {
    const quote = (qty: number) =>
      calculateDyplomyEko({ format: "A5", qty, isSatin: false, express: false }).totalPrice;
    const qtys = [1, 7, 10, 30, 75, 300];
    const before = qtys.map(quote);
    const keys = Object.keys(getPrice("defaultPrices") as Record<string, number>).filter((k) =>
      k.startsWith("dyplomy-eko-A5-qty-")
    );
    setPriceLabels(Object.fromEntries(keys.map((k) => [k, "Dyplomy Eko 3 szt."])));
    expect(qtys.map(quote)).toEqual(before);
  });
});

describe("Regresja: kwoty z prices.json bez zmian", () => {
  const QTYS = [1, 2, 3, 5, 7, 10, 15, 20, 25, 40, 50, 75, 100, 150, 500];

  function grid(): (number | null)[] {
    const out: (number | null)[] = [];
    for (const qty of QTYS) {
      for (const isSatin of [false, true]) {
        out.push(calculateDyplomy({ qty, isSatin, express: false }).totalPrice);
        for (const format of ["A5", "A4", "A3"] as const) {
          out.push(calculateDyplomyEko({ format, qty, isSatin, express: false }).totalPrice);
        }
      }
    }
    return out;
  }

  it("progi fabryczne = ilości z kluczy prices.json (bez etykiet)", () => {
    const dp = getPrice("defaultPrices") as Record<string, number>;
    const keyQtys = Object.keys(dp)
      .map((k) => k.match(/^dyplomy-qty-(\d+)$/)?.[1])
      .filter((q): q is string => !!q)
      .map(Number);
    const tierQtys = getResolvedDyplomyTiers().map((t) => t.qty);
    for (const q of keyQtys) expect(tierQtys).toContain(q);
    for (const t of getResolvedDyplomyTiers()) {
      if (dp[`dyplomy-qty-${t.qty}`] !== undefined)
        expect(t.price).toBe(dp[`dyplomy-qty-${t.qty}`]);
    }
  });

  it("etykiety „N szt.” zgodne z kluczem nie zmieniają żadnej kwoty", () => {
    const before = grid();
    const dp = getPrice("defaultPrices") as Record<string, number>;
    const labels: Record<string, string> = {};
    for (const k of Object.keys(dp)) {
      const m = k.match(/^dyplomy-(?:eko-(A5|A4|A3)-)?qty-(\d+)$/);
      if (m) labels[k] = `Dyplomy ${m[1] ?? ""} – ${m[2]} szt.`;
    }
    setPriceLabels(labels);
    expect(grid()).toEqual(before);
  });
});
