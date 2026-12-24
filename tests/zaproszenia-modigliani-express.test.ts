/**
 * D-250 (część B): Zaproszenia, stare progi, papier Modigliani + EXPRESS.
 * Reguła D-113: cena pozycji = baza × (1 + Modigliani) zaokrąglona do grosza,
 * dopiero potem × (1 + EXPRESS) — tak jak w koszyku (Cart.setExpressForAll).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateZaproszeniaKreda } from "../src/categories/zaproszenia-kreda";
import { Cart } from "../src/core/cart";

beforeEach(() => {
  const storage: Record<string, string> = {};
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
  vi.unstubAllGlobals();
});

function total(
  format: string,
  qty: number,
  sides: number,
  isFolded: boolean,
  express: boolean,
  isModigliani = true
): number | null {
  return calculateZaproszeniaKreda({
    format,
    qty,
    sides,
    isFolded,
    isSatin: false,
    isModigliani,
    express,
  }).totalPrice;
}

describe("Zaproszenia Modigliani + EXPRESS — przykłady (D-250)", () => {
  it.each([
    ["A6", 100, 1, false, 105.0, 108.0],
    ["A5", 50, 2, false, 126.0, 129.6],
    ["DL", 24, 1, false, 70.0, 72.0],
    ["A6", 100, 1, true, 162.4, 167.04],
  ])("%s %i szt., strony %i, składane %s: %f → %f", (format, qty, sides, folded, before, after) => {
    expect(total(format, qty, sides, folded, false)).toBeCloseTo((before / 1.4) * 1.2, 2);
    expect(total(format, qty, sides, folded, true)).toBe(after);
  });
});

describe("Zaproszenia Modigliani + EXPRESS — bez zmian poza zakresem", () => {
  it("Modigliani bez EXPRESS: baza × 1,2", () => {
    expect(total("A6", 100, 1, false, false)).toBe(90);
  });
  it("kreda i satyna z EXPRESS = baza × 1,2 (dotychczas)", () => {
    const kreda = calculateZaproszeniaKreda({
      format: "A6",
      qty: 100,
      sides: 1,
      isFolded: false,
      isSatin: false,
      isModigliani: false,
      express: true,
    });
    expect(kreda.totalPrice).toBe(parseFloat((kreda.basePrice! * 1.2).toFixed(2)));
  });
});

describe("Zaproszenia Modigliani: formularz z EXPRESS = koszyk z EXPRESS", () => {
  const formats = ["A6", "A5", "DL"];
  const qtys = [1, 10, 24, 25, 33, 50, 77, 100, 150, 250, 500, 1000];

  it("równość co do grosza dla każdego formatu, stron, składania i ilości", () => {
    let checked = 0;
    for (const format of formats)
      for (const sides of [1, 2])
        for (const folded of [false, true])
          for (const qty of qtys) {
            const plain = total(format, qty, sides, folded, false);
            const express = total(format, qty, sides, folded, true);
            if (plain === null || express === null) continue;
            const cart = new Cart();
            cart.clear();
            cart.addItem({
              id: "t",
              category: "Zaproszenia",
              name: "t",
              quantity: qty,
              unit: "szt",
              unitPrice: plain / qty,
              isExpress: false,
              totalPrice: plain,
              optionsHint: "",
            } as any);
            cart.setExpressForAll(true);
            expect(express, `${format} ${qty} szt. s${sides} składane=${folded}`).toBe(
              cart.getItems()[0].totalPrice
            );
            checked++;
          }
    expect(checked).toBeGreaterThan(40);
  });
});
