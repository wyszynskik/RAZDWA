import { describe, it, expect, beforeEach, vi } from "vitest";
import { Cart, withExpressTag } from "../src/core/cart";
import type { CartItem } from "../src/core/types";

// D-255: EXPRESS tylko w koszyku. Kwoty kontrolne = ceny fabryczne (stawka 20%).
function item(total: number, qty = 1, extra: Partial<CartItem> = {}): CartItem {
  return {
    id: `t-${total}`,
    category: "Test",
    name: "Pozycja",
    quantity: qty,
    unit: "szt",
    unitPrice: total / qty,
    isExpress: false,
    baseUnitPrice: total / qty,
    baseTotalPrice: total,
    totalPrice: total,
    optionsHint: `${qty} szt`,
    payload: {},
    ...extra,
  };
}

describe("Cart.setExpressForAll (D-255)", () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    });
  });

  const controls: Array<[string, number, number]> = [
    ["Banner 100x100 z oczkowaniem", 55.5, 66.6],
    ["Duży Canon A4 130g + trymer", 57, 68.4],
    ["Plakaty A3-A0 + trymer", 67, 80.4],
    ["Wlepki po obrysie 7 m²", 490, 588],
    ["Wycinanie folii 1000x100", 30, 36],
    ["Druk CAD A0+ + składanie", 75, 90],
    ["Introligatornia gilotyna", 7, 8.4],
  ];

  it.each(controls)("%s: włącz / wyłącz / włącz", (_n, base, express) => {
    const cart = new Cart();
    cart.addItem(item(base, 5));
    cart.setExpressForAll(true);
    expect(cart.getItems()[0].totalPrice).toBe(express);
    expect(cart.getItems()[0].optionsHint).toMatch(/EXPRESS/);
    cart.setExpressForAll(false);
    expect(cart.getItems()[0].totalPrice).toBe(base);
    expect(cart.getItems()[0].unitPrice).toBe(base / 5);
    expect(cart.getItems()[0].optionsHint).toBe("5 szt");
    cart.setExpressForAll(true);
    expect(cart.getItems()[0].totalPrice).toBe(express);
    expect(cart.getGrandTotal()).toBe(express);
  });

  it("koperty nie podlegają EXPRESS: 150 → 160 → 150", () => {
    const cart = new Cart();
    cart.addItem(item(150, 50, { expressExemptPrice: 100 }));
    cart.setExpressForAll(true);
    const [it1] = cart.getItems();
    expect(it1.totalPrice).toBe(160);
    expect(it1.unitPrice).toBe(3.2);
    cart.setExpressForAll(false);
    expect(cart.getItems()[0].totalPrice).toBe(150);
    expect(cart.getItems()[0].unitPrice).toBe(3);
  });

  it("dopisek EXPRESS znika też w starej postaci „EXPRESS (+20%)”", () => {
    expect(withExpressTag("5 szt, EXPRESS (+20%), folia", false)).toBe("5 szt, folia");
    expect(withExpressTag("EXPRESS, 5 szt", false)).toBe("5 szt");
    expect(withExpressTag("5 szt", true)).toBe("5 szt, EXPRESS");
    expect(withExpressTag("5 szt, EXPRESS", true)).toBe("5 szt, EXPRESS");
    expect(withExpressTag("Realizacja: Express", false)).toBe("Realizacja: Express");
  });
});
