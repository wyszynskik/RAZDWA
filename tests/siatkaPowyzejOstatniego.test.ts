/**
 * D-249 pkt 1 i 7: powyżej ostatniego progu cena sztuki z ostatniego progu × ilość
 * (Zaproszenia stare progi, Wlepki szt.), próg z ceną 0 nie wchodzi do obliczeń
 * (Zaproszenia), próg dopisany dla jednej strony Voucherów nie tworzy progu drugiej.
 */
import { describe, it, expect } from "vitest";
import { calculateZaproszeniaKreda } from "../src/categories/zaproszenia-kreda";
import { calculateWlepkiSzt } from "../src/categories/wlepki-naklejki";
import { quoteVouchery } from "../src/categories/vouchery";
import { getPrice, resetPrices, setPrice } from "../src/services/priceService";

const zap = (qty: number, extra: Partial<Parameters<typeof calculateZaproszeniaKreda>[0]> = {}) =>
  calculateZaproszeniaKreda({
    format: "A6",
    qty,
    sides: 1,
    isFolded: true,
    isSatin: false,
    isModigliani: false,
    express: false,
    ...extra,
  }).totalPrice;

describe("D-249 pkt 1: powyżej ostatniego progu per sztuka", () => {
  it("Zaproszenia A6 jednostronne składane kreda: 150 szt. = 125,00, 500 szt. = 416,67", () => {
    expect(zap(150)).toBe(125);
    expect(zap(500)).toBe(416.67);
  });

  it("Wlepki folia SRA3: 30 szt. = 420, 100 szt. = 1400, między progami bez zmian", () => {
    const at = (qty: number) =>
      calculateWlepkiSzt({ tableId: "folia-sra3", qty, express: false }).totalPrice;
    expect(at(30)).toBe(420);
    expect(at(100)).toBe(1400);
    expect(at(29)).toBe(420);
  });
});

describe("D-249 pkt 7: błędy uśpione", () => {
  it("Vouchery: próg 250 tylko jednostronny nie zmienia ceny 250 dwustronnych", () => {
    resetPrices();
    const dbl = () =>
      quoteVouchery({ qty: 250, sides: "double", satin: false, modigliani: false, express: false })
        .totalPrice;
    const before = dbl();
    const prices = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", { ...prices, "vouchery-250-jed": 400 });
    expect(dbl()).toBe(before);
    expect(
      quoteVouchery({ qty: 250, sides: "single", satin: false, modigliani: false, express: false })
        .totalPrice
    ).toBe(400);
    resetPrices();
  });

  it("Zaproszenia: próg z ceną 0 nie wchodzi do obliczeń", () => {
    resetPrices();
    const before = zap(60);
    const prices = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", { ...prices, "zaproszenia-a6-single-skladane-60": 0 });
    expect(zap(60)).toBe(before);
    resetPrices();
  });
});
