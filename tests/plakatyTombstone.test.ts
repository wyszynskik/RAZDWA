/**
 * Trwałe usunięcie (tombstone) progu Plakatów A4-A3 — Duży Canon (kreda +
 * satyna 200g). Rozszerzenie generalizacji z Zaproszeń/Ulotek/Dyplomów
 * (core/tombstones.ts, tombstonedQuantities z core/compat.ts) na kategorię
 * "plakaty-a4-a3". Solwent m2/format (inny baseId) poza zakresem.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  getDuzyCanonEffectiveTiers,
  calculatePlakatyDuzyCanon,
  getDuzyCanonSatynaResolvedTiers,
  isDuzyCanonSatynaPriceable,
  calculatePlakatySatyna200,
} from "../src/categories/plakaty";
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

const A4_170_QTYS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150, 175, 200];

describe("Plakaty A4-A3 — Duży Canon kreda — trwałe usunięcie progu", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("bez znaczników próg 50 szt jest obecny (baseline)", () => {
    const tier = getDuzyCanonEffectiveTiers("a4-170-kreda-130-170").find((t) => t.qty === 50);
    expect(tier?.price).toBe(95);
  });

  it("usuń fabryczny: próg znika z effectiveTiers (nie wraca jako cena domyślna), sąsiedzi nietknięci", () => {
    tombstone("plakaty-duzy-canon-a4-170-kreda-130-170-50");
    const tiers = getDuzyCanonEffectiveTiers("a4-170-kreda-130-170");
    expect(tiers.find((t) => t.qty === 50)).toBeUndefined();
    expect(tiers.find((t) => t.qty === 40)?.price).toBe(83);
    expect(tiers.find((t) => t.qty === 60)?.price).toBe(108);
  });

  it("izolacja między wariantami: usunięcie w A4 170g nie wpływa na A3 170g", () => {
    tombstone("plakaty-duzy-canon-a4-170-kreda-130-170-50");
    const a3Tiers = getDuzyCanonEffectiveTiers("a3-170-kreda-130-170");
    expect(a3Tiers.find((t) => t.qty === 50)?.price).toBe(145);
  });

  it("dodaj ponownie: zdjęcie znacznika (lift) przywraca fabryczny próg", () => {
    tombstone("plakaty-duzy-canon-a4-170-kreda-130-170-50");
    expect(
      getDuzyCanonEffectiveTiers("a4-170-kreda-130-170").find((t) => t.qty === 50)
    ).toBeUndefined();

    lift("plakaty-duzy-canon-a4-170-kreda-130-170-50");
    expect(
      getDuzyCanonEffectiveTiers("a4-170-kreda-130-170").find((t) => t.qty === 50)?.price
    ).toBe(95);
  });

  it("D-102: wszystkie progi wariantu usunięte → calculatePlakatyDuzyCanon rzuca (widok pokazuje „—”), nigdy 0 zł", () => {
    for (const qty of A4_170_QTYS) {
      tombstone(`plakaty-duzy-canon-a4-170-kreda-130-170-${qty}`);
    }
    expect(getDuzyCanonEffectiveTiers("a4-170-kreda-130-170")).toEqual([]);
    expect(() =>
      calculatePlakatyDuzyCanon({ variantId: "a4-170-kreda-130-170", qty: 50 })
    ).toThrow();
  });
});

describe("Plakaty A4-A3 — Duży Canon satyna 200g — trwałe usunięcie progu", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("bez znaczników A4 ma komplet 11 progów, priceable", () => {
    expect(getDuzyCanonSatynaResolvedTiers("a4")).toHaveLength(11);
    expect(isDuzyCanonSatynaPriceable("a4")).toBe(true);
  });

  it("usuń jeden próg A4: znika z listy, pozostałe 10 dalej kompletne → priceable (D-102 na POZOSTAŁYM zbiorze)", () => {
    tombstone("plakaty-duzy-canon-a4-200-satyna-200-100");
    const tiers = getDuzyCanonSatynaResolvedTiers("a4");
    expect(tiers.find((t) => t.qty === 100)).toBeUndefined();
    expect(tiers).toHaveLength(10);
    expect(isDuzyCanonSatynaPriceable("a4")).toBe(true);
  });

  it("A3 bez domyślnych cen: dopisanie 10 z 11 progów + usunięcie brakującego = komplet → priceable", () => {
    const current = getPrice("defaultPrices") as Record<string, number | null>;
    const overrides: Record<string, number> = {};
    for (const qty of [10, 20, 30, 40, 50, 100, 150, 200, 250, 300]) {
      overrides[`plakaty-duzy-canon-a3-200-satyna-200-${qty}`] = 50;
    }
    setPrice("defaultPrices", { ...current, ...overrides });
    expect(isDuzyCanonSatynaPriceable("a3")).toBe(false);

    tombstone("plakaty-duzy-canon-a3-200-satyna-200-500");
    expect(isDuzyCanonSatynaPriceable("a3")).toBe(true);
    expect(getDuzyCanonSatynaResolvedTiers("a3")).toHaveLength(10);
  });

  it("D-102: wszystkie progi formatu usunięte → niepriceable (nie fałszywy komplet pustej listy)", () => {
    for (const qty of [10, 20, 30, 40, 50, 100, 150, 200, 250, 300, 500]) {
      tombstone(`plakaty-duzy-canon-a4-200-satyna-200-${qty}`);
    }
    expect(isDuzyCanonSatynaPriceable("a4")).toBe(false);
    const res = calculatePlakatySatyna200({ format: "a4", qty: 100 });
    expect(res.priceable).toBe(false);
    expect(res.totalPrice).toBe(0);
  });
});

describe("Plakaty A4-A3 jest teraz dozwolona kategoria (TOMBSTONE_ALLOWED_CATEGORIES)", () => {
  it("isTombstoneAllowedForCategory", () => {
    expect(isTombstoneAllowedForCategory("plakaty-a4-a3")).toBe(true);
  });
});
