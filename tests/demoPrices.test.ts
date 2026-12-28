import { readFileSync, readdirSync } from "node:fs";
import { describe, it, expect } from "vitest";
import raw from "../src/config/prices.json";
import {
  demoData,
  demoHtml,
  demoPrice,
  priceKeyAt,
  // @ts-expect-error — skrypt builda bez deklaracji typów
} from "../scripts/demo-prices.mjs";

type Prices = Record<string, number | null>;
const prices = raw.defaultPrices as Prices;
const demo = demoData(raw).defaultPrices as Prices;
const pricedKeys = Object.keys(prices).filter((key) => prices[key] && !/modifier-/.test(key));

describe("fikcyjny cennik demo", () => {
  it("nie zależy od prawdziwych kwot", () => {
    const changed = demoData(raw, "", (path: string, value: number) => value && value * 7 + 3);
    expect(demoData(changed).defaultPrices["druk-email"]).toBe(demo["druk-email"]);
    for (const key of pricedKeys)
      expect(demoData(changed.defaultPrices, "defaultPrices")[key]).toBe(demo[key]);
  });

  it("nie zachowuje stałej proporcji do prawdziwego cennika", () => {
    const ratios = pricedKeys.map((key) => demo[key]! / prices[key]!);
    expect(Math.max(...ratios) / Math.min(...ratios)).toBeGreaterThan(2);
    // Pojedyncze trafienia w tę samą kwotę są przypadkiem, nie regułą.
    const equal = pricedKeys.filter((key) => demo[key] === prices[key]);
    expect(equal.length / pricedKeys.length).toBeLessThan(0.05);
  });

  it("ta sama pozycja ma tę samą cenę w każdym miejscu danych", () => {
    const wrong: string[] = [];
    demoData(raw, "", (path: string, value: number) => {
      const key = priceKeyAt(path);
      // satynaFormats to osobny cennik papieru bez własnych kluczy.
      if (key && key in prices && !path.includes("satynaFormats") && value !== prices[key])
        wrong.push(`${path} → ${key}`);
      return value;
    });
    expect(wrong).toEqual([]);
  });

  it("brak ceny zostaje brakiem, a nieznana kwota nie wycieka", () => {
    expect(
      demoData({ defaultPrices: { "druk-email": null, "cad-skanowanie": 0, nowy: 12.34 } })
    ).toEqual({
      defaultPrices: { "druk-email": null, "cad-skanowanie": 0, nowy: null },
    });
  });

  it("cena za sztukę nie rośnie z ilością", () => {
    for (const family of ["ulotki-jed-a6", "wizytowki-85x55-none", "dyplomy-qty"]) {
      const suffix = family.startsWith("wizytowki") ? "szt" : "";
      const units = [50, 100].map((qty) => demoPrice(`${family}-${qty}${suffix}`) / qty);
      expect(units[1]).toBeLessThan(units[0]);
    }
  });

  it("w szablonach nie zostaje żadna kwota spoza demo", () => {
    expect(demoHtml("x.html", "<td>0,90 zł</td><td>1-5 str.</td><b>0,00 zł</b>")).toBe(
      "<td>—</td><td>1-5 str.</td><b>0,00 zł</b>"
    );
    for (const file of readdirSync("docs/categories"))
      expect(() => demoHtml(file, readFileSync(`docs/categories/${file}`, "utf8"))).not.toThrow();
  });
});
