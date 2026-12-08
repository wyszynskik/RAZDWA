import { describe, it, expect } from "vitest";
import { getInterpolatedPrice } from "../src/core/compat";

describe("getInterpolatedPrice — D-102 (filtr ceny ≤0/NaN, null przy braku punktów)", () => {
  it("pusta tablica → null (nigdy 0 zł)", () => {
    expect(getInterpolatedPrice([], 10)).toBeNull();
    expect(getInterpolatedPrice([], 10, "per-unit")).toBeNull();
  });

  it("same zera → null", () => {
    const tiers = [
      { qty: 10, price: 0 },
      { qty: 50, price: 0 },
      { qty: 100, price: 0 },
    ];
    expect(getInterpolatedPrice(tiers, 50)).toBeNull();
    expect(getInterpolatedPrice(tiers, 50, "per-unit")).toBeNull();
  });

  it("same ceny ujemne/NaN → null (jak zero, nie uczestniczą w interpolacji)", () => {
    const tiers = [
      { qty: 10, price: -5 },
      { qty: 50, price: Number.NaN },
    ];
    expect(getInterpolatedPrice(tiers, 20)).toBeNull();
  });

  it("punkt 0 w środku pomijany — interpolacja liczona z dodatnich sąsiadów", () => {
    const tiers = [
      { qty: 10, price: 100 },
      { qty: 50, price: 0 }, // "do uzupełnienia" — nie uczestniczy
      { qty: 100, price: 200 },
    ];
    // Bez punktu 50/0 interpolacja idzie bezpośrednio 10→100 do 100→200.
    expect(getInterpolatedPrice(tiers, 55)).toBe(100 + ((55 - 10) / (100 - 10)) * (200 - 100));
  });

  it("punkt 0 na krawędzi (pierwszy/ostatni) też pomijany", () => {
    const tiers = [
      { qty: 10, price: 0 },
      { qty: 50, price: 100 },
      { qty: 100, price: 200 },
    ];
    // qty poniżej pierwszego DODATNIEGO punktu (50) klamruje do jego ceny.
    expect(getInterpolatedPrice(tiers, 5)).toBe(100);
  });

  it("regresja: tablica z samymi dodatnimi cenami — wynik identyczny jak przed zmianą (D-110)", () => {
    const tiers = [
      { qty: 100, price: 50 },
      { qty: 500, price: 200 },
      { qty: 1000, price: 300 },
    ];
    expect(getInterpolatedPrice(tiers, 100)).toBe(50);
    expect(getInterpolatedPrice(tiers, 50)).toBe(50); // poniżej min → klamrowanie
    expect(getInterpolatedPrice(tiers, 300)).toBe(50 + ((300 - 100) / (500 - 100)) * (200 - 50));
    expect(getInterpolatedPrice(tiers, 1000, "flat")).toBe(300);
    expect(getInterpolatedPrice(tiers, 2000, "flat")).toBe(300);
    expect(getInterpolatedPrice(tiers, 2000, "per-unit")).toBe(
      Math.round(2000 * (300 / 1000) * 100) / 100
    );
  });
});
