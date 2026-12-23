/**
 * Duży Canon (kreda): progi dopisane w Ustawieniach liczą się w wycenie i legendzie,
 * a ilość powyżej najwyższego progu nie jest obcinana (D-245). Ceny zmyślone.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  calculatePlakatyDuzyCanon,
  calculatePlakatySatyna200,
  getDuzyCanonEffectiveTiers,
} from "../src/categories/plakaty";
import { resetPrices, PRICES_STORAGE_KEY } from "../src/services/priceService";
import { buildTombstoneKey } from "../src/core/tombstones";

const V = "a4-170-kreda-130-170";
const K = (qty: number | string) => `plakaty-duzy-canon-${V}-${qty}`;

function stubStored(entries: Record<string, number | null>): void {
  const storage: Record<string, string> = { [PRICES_STORAGE_KEY]: JSON.stringify(entries) };
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage[k] ?? null,
    setItem: (k: string, v: string) => {
      storage[k] = String(v);
    },
    removeItem: (k: string) => {
      delete storage[k];
    },
  });
}

const calc = (qty: number, variantId = V) => calculatePlakatyDuzyCanon({ variantId, qty });

describe("Duży Canon kreda — dopisane progi z cennika (D-245)", () => {
  afterEach(() => {
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("progi 250/300/500 liczą dokładnie wpisaną cenę, wynik.qty = wpisana ilość", () => {
    stubStored({ [K(250)]: 290, [K(300)]: 340, [K(500)]: 520 });
    for (const [qty, price] of [
      [250, 290],
      [300, 340],
      [500, 520],
    ]) {
      const res = calc(qty);
      expect(res.qty).toBe(qty);
      expect(res.totalPrice).toBe(price);
      expect(res.isExact).toBe(true);
    }
  });

  it("400 = interpolacja między 300 i 500; 600 = cena sztuki z 500 × 600", () => {
    stubStored({ [K(250)]: 290, [K(300)]: 340, [K(500)]: 520 });
    expect(calc(400).totalPrice).toBe(430);
    const r600 = calc(600);
    expect(r600.qty).toBe(600);
    expect(r600.totalPrice).toBe(624);
  });

  it("bez dopisanych progów 300 = cena sztuki z 200 × 300 (D-110), qty niezacięte", () => {
    stubStored({});
    const res = calc(300);
    expect(res.qty).toBe(300);
    expect(res.totalPrice).toBe(375);
  });

  it("dopisany próg poniżej 200 (75) działa", () => {
    stubStored({ [K(75)]: 100 });
    expect(calc(75).totalPrice).toBe(100);
    expect(getDuzyCanonEffectiveTiers(V).some((t) => t.qty === 75)).toBe(true);
  });

  it("próg z ceną 0 / null / tekstem jest pominięty", () => {
    stubStored({ [K(250)]: 0, [K(300)]: null, [K(500)]: "abc" as unknown as number });
    const qtys = getDuzyCanonEffectiveTiers(V).map((t) => t.qty);
    expect(qtys).not.toContain(250);
    expect(qtys).not.toContain(300);
    expect(qtys).not.toContain(500);
  });

  it("klucz z niecałkowitą ilością jest ignorowany", () => {
    stubStored({ [K("2x")]: 100, [K("1.5")]: 100, [K("0")]: 100, [K("-5")]: 100 });
    expect(getDuzyCanonEffectiveTiers(V)).toHaveLength(14);
  });

  it("próg usunięty trwale jest pominięty (też dopisany)", () => {
    stubStored({ [K(250)]: 290, [buildTombstoneKey(K(250))]: 1 });
    expect(getDuzyCanonEffectiveTiers(V).map((t) => t.qty)).not.toContain(250);
  });

  it("legenda i kalkulator: ta sama cena dopisanego progu", () => {
    stubStored({ [K(500)]: 520 });
    const tier = getDuzyCanonEffectiveTiers(V).find((t) => t.qty === 500);
    expect(tier?.price).toBe(calc(500).totalPrice);
  });

  it("kreda: dopisane progi nie wpływają na satynę", () => {
    stubStored({ [K(500)]: 520 });
    expect(calculatePlakatySatyna200({ format: "a4", qty: 500 }).totalPrice).toBe(720);
  });
});

describe("Duży Canon satyna — brak obcinania powyżej 500 (D-245)", () => {
  afterEach(() => {
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("A4 600 = cena sztuki z 500 × 600, qty = 600", () => {
    stubStored({});
    const res = calculatePlakatySatyna200({ format: "a4", qty: 600 });
    expect(res.priceable).toBe(true);
    expect(res.qty).toBe(600);
    expect(res.totalPrice).toBe(864);
  });

  it("A3 niewycenialne: wynik niesie wpisaną ilość, nie 500", () => {
    stubStored({});
    const res = calculatePlakatySatyna200({ format: "a3", qty: 700 });
    expect(res.priceable).toBe(false);
    expect(res.qty).toBe(700);
  });
});
