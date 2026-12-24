/**
 * D-249 pkt 9: ostrzeżenie o progu tańszym od mniejszej / droższym od większej ilości.
 */
import { describe, expect, it } from "vitest";
import {
  changedPriceKeys,
  describeThresholdWarning,
  parseThresholdKey,
} from "../src/core/thresholdWarning";

const base = {
  "ulotki-jed-a6-40": 45,
  "ulotki-jed-a6-50": 73,
  "ulotki-jed-a6-60": 61,
  "ulotki-jed-a6-70": 90,
};

describe("describeThresholdWarning", () => {
  it("próg tańszy od mniejszej ilości → komunikat z kwotami", () => {
    expect(describeThresholdWarning(base, ["ulotki-jed-a6-60"])).toBe(
      "Sprawdź: 60 szt. kosztuje mniej (61,00 zł) niż 50 szt. (73,00 zł)."
    );
  });

  it("próg droższy od większej ilości", () => {
    const prices = { ...base, "ulotki-jed-a6-60": 99 };
    expect(describeThresholdWarning(prices, ["ulotki-jed-a6-60"])).toBe(
      "Sprawdź: 60 szt. kosztuje więcej (99,00 zł) niż 70 szt. (90,00 zł)."
    );
  });

  it("kilka przypadków = pierwszy i „oraz N innych”", () => {
    const msg = describeThresholdWarning(base, ["ulotki-jed-a6-60", "ulotki-jed-a6-50"]);
    expect(msg).toBe(
      "Sprawdź: 60 szt. kosztuje mniej (61,00 zł) niż 50 szt. (73,00 zł) oraz 1 innych."
    );
  });

  it("bez zmian albo poprawne progi → null; nie liczy kluczy, które się nie zmieniły", () => {
    expect(describeThresholdWarning(base, [])).toBeNull();
    expect(describeThresholdWarning(base, ["ulotki-jed-a6-40"])).toBeNull();
    expect(
      describeThresholdWarning({ ...base, "ulotki-jed-a6-60": 80 }, ["ulotki-jed-a6-60"])
    ).toBeNull();
  });

  it("tylko kategorie z progami kwot za nakład (nie ceny za m²/stron)", () => {
    const prices = { "druk-bw-a4-1-5": 1, "druk-bw-a4-6-20": 0.5 };
    expect(describeThresholdWarning(prices, ["druk-bw-a4-6-20"])).toBeNull();
    expect(parseThresholdKey("zaproszenia-a6-single-normal-1")).toBeNull();
    expect(parseThresholdKey("zaproszenia-a6-single-normal-50")).toEqual({
      group: "zaproszenia-a6-single-normal",
      qty: 50,
    });
    expect(parseThresholdKey("vouchery-10-jed")).toEqual({ group: "vouchery-jed", qty: 10 });
  });

  it("changedPriceKeys: zapis bez zmian = brak kluczy", () => {
    expect(changedPriceKeys(base, { ...base })).toEqual([]);
    expect(changedPriceKeys(base, { ...base, "ulotki-jed-a6-60": 62 })).toEqual([
      "ulotki-jed-a6-60",
    ]);
  });

  it("D-246 D: podgrupa własna liczona za całą ilość (prefiks z parametru)", () => {
    const prices = { "offset-teczki-500": 450, "offset-teczki-1000": 400, "offset-inne-1000": 10 };
    expect(describeThresholdWarning(prices, ["offset-teczki-1000"])).toBeNull();
    expect(describeThresholdWarning(prices, ["offset-teczki-1000"], ["offset-teczki-"])).toBe(
      "Sprawdź: 1000 szt. kosztuje mniej (400,00 zł) niż 500 szt. (450,00 zł)."
    );
  });
});
