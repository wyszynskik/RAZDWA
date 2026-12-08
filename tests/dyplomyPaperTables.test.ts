import { describe, it, expect } from "vitest";
import {
  parseDyplomyPaperOption,
  isDyplomyPaperTableProduct,
} from "../src/core/dyplomyPaperTables";

describe("parseDyplomyPaperOption", () => {
  it.each([
    ["kreda 250g", "A4", 250],
    ["Kreda 350g", "A5", 350],
    ["250 g", "A4", 250],
    ["250g", "A5", 250],
  ])("'%s' + size → {format: '%s', gramatura: %i}", (material, format, gramatura) => {
    const size = format === "A4" ? "a4" : "a5";
    expect(parseDyplomyPaperOption({ material, size })).toEqual({ format, gramatura });
  });

  it.each([["satyna 250g"], ["modigliani"], ["kreda"], ["kreda250g"]])(
    "'%s' → null (nie jest tabelą papieru)",
    (material) => {
      expect(parseDyplomyPaperOption({ material, size: "a4" })).toBeNull();
    }
  );

  it("rozmiar inny niż a4/a5 → null", () => {
    expect(parseDyplomyPaperOption({ material: "kreda 250g", size: "dl" })).toBeNull();
  });
});

describe("isDyplomyPaperTableProduct", () => {
  const base = {
    categoryId: "dyplomy",
    calcType: "interpolated" as const,
  };

  it("materialSizeOptions z prefiksem 'kreda ' → tabela papieru", () => {
    expect(
      isDyplomyPaperTableProduct({
        ...base,
        materialSizeOptions: [{ material: "kreda 250g", size: "a4" }],
      })
    ).toBe(true);
  });

  it("materialSizeOptions bez prefiksu → tabela papieru (regresja)", () => {
    expect(
      isDyplomyPaperTableProduct({
        ...base,
        materialSizeOptions: [{ material: "350g", size: "a5" }],
      })
    ).toBe(true);
  });

  it("inna kategoria → false", () => {
    expect(
      isDyplomyPaperTableProduct({
        ...base,
        categoryId: "plakaty-a4-a3",
        materialSizeOptions: [{ material: "kreda 250g", size: "a4" }],
      })
    ).toBe(false);
  });

  it("calcType inny niż interpolated → false", () => {
    expect(
      isDyplomyPaperTableProduct({
        ...base,
        calcType: "flat-per-unit",
        materialSizeOptions: [{ material: "kreda 250g", size: "a4" }],
      })
    ).toBe(false);
  });

  it("brak materialSizeOptions → false", () => {
    expect(isDyplomyPaperTableProduct(base)).toBe(false);
  });
});
