import { describe, it, expect } from "vitest";
import { getAutoPriceLabel, isQuantityTieredPickerPrefix } from "../src/ui/views/ustawienia";

describe("getAutoPriceLabel — Foliowanie (próg ilościowy)", () => {
  it("etykieta wiersza: qty to GÓRNA granica przedziału → „Foliowanie do {qty} szt.”", () => {
    expect(getAutoPriceLabel("laminowanie-foliowanie-5")).toBe("Foliowanie do 5 szt.");
    expect(getAutoPriceLabel("laminowanie-foliowanie-10")).toBe("Foliowanie do 10 szt.");
  });

  it("klucz spoza wzorca nie dopasowuje się do reguły Foliowania", () => {
    expect(getAutoPriceLabel("laminowanie-foliowanie-abc")).not.toBe("Foliowanie do abc szt.");
  });
});

describe("isQuantityTieredPickerPrefix", () => {
  it("rozpoznaje tylko prefiks Foliowania", () => {
    expect(isQuantityTieredPickerPrefix("laminowanie-foliowanie-")).toBe(true);
    expect(isQuantityTieredPickerPrefix("laminowanie-bindowanie-")).toBe(false);
    expect(isQuantityTieredPickerPrefix(undefined)).toBe(false);
  });
});
