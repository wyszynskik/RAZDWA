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
    ["kreda 250g", "A3", 250],
    ["Kreda 350g", "A3", 350],
    ["300g", "A3", 300],
  ])("'%s' + size → {format: '%s', gramatura: %i}", (material, format, gramatura) => {
    const size = (format as string).toLowerCase();
    expect(parseDyplomyPaperOption({ material, size })).toEqual({ format, gramatura });
  });

  it.each([["satyna 250g"], ["modigliani"], ["kreda"], ["kreda250g"]])(
    "'%s' → null (nie jest tabelą papieru)",
    (material) => {
      expect(parseDyplomyPaperOption({ material, size: "a4" })).toBeNull();
    }
  );

  it.each([["satyna 250g"], ["modigliani"], ["kreda"], ["kreda250g"]])(
    "a3 z innym prefiksem materiału '%s' → null",
    (material) => {
      expect(parseDyplomyPaperOption({ material, size: "a3" })).toBeNull();
    }
  );

  it("rozmiar inny niż a3/a4/a5 → null", () => {
    expect(parseDyplomyPaperOption({ material: "kreda 250g", size: "dl" })).toBeNull();
    expect(parseDyplomyPaperOption({ material: "kreda 250g", size: "a2" })).toBeNull();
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
