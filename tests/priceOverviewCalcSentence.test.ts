import { describe, expect, it } from "vitest";
import { calcSentence } from "../src/core/priceOverview/cards";

describe("podgląd cennika: opis sposobu liczenia produktu", () => {
  it("stała cena", () => {
    expect(calcSentence("flat-rate")).toBe("Stała cena, bez względu na ilość.");
  });

  it("produkt za sztukę (flat-per-unit) dostaje opis „za sztukę”, nie „z tabeli nakładów”", () => {
    expect(calcSentence("flat-per-unit")).toBe("Cena za sztukę razy ilość.");
  });

  it("tabela z interpolacją", () => {
    expect(calcSentence("interpolated")).toBe(
      "Cena z tabeli nakładów; ilości pomiędzy są wyliczane."
    );
  });
});
