import { describe, it, expect } from "vitest";
import raw from "../src/config/prices.json";
// @ts-expect-error — skrypt builda bez deklaracji typów
import { demoData, demoPrice, demoText } from "../scripts/demo-prices.mjs";

const prices = raw.defaultPrices as Record<string, number | null>;

describe("fikcyjny cennik demo", () => {
  it("zmienia każdą cenę poza procentami i dopłatami stałymi", () => {
    const demo = demoData(raw).defaultPrices as Record<string, number | null>;
    const unchanged = Object.keys(prices).filter((key) => prices[key] && demo[key] === prices[key]);
    expect(unchanged.every((key) => key.includes("modifier-") || key === "banner-oczkowanie")).toBe(
      true
    );
  });

  it("zachowuje brak ceny (null i 0), żeby demo pokazywało „—” jak oryginał", () => {
    expect(demoData({ a: null, b: 0 })).toEqual({ a: null, b: 0 });
  });

  it("nie odwraca kolejności cen", () => {
    const sorted = [...new Set(Object.values(prices).filter((v): v is number => !!v))].sort(
      (a, b) => a - b
    );
    const demo = sorted.map((v) => demoPrice(v) as number);
    expect(demo).toEqual([...demo].sort((a, b) => a - b));
  });

  it("w tekstach daje tę samą kwotę co w danych i nie rusza 0,00 zł", () => {
    expect(demoText("Email (+1 zł), 0,90 zł, 0,00 zł")).toBe("Email (+1,20 zł), 1,10 zł, 0,00 zł");
  });
});
