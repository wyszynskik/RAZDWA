import { describe, it, expect } from "vitest";
import { getAutoPriceLabel, resolvePriceLabelFor } from "../src/ui/views/ustawienia";

describe("getAutoPriceLabel — Canvas: rozmiar dodany kreatorem (dynamicMaterials)", () => {
  it("bez oprawy, próg 1+ → czytelna etykieta bez progu", () => {
    expect(getAutoPriceLabel("canvas-unframed-80x50-1+")).toBe("Canvas bez oprawy – 80×50");
  });

  it("z oprawą, próg 1+ → czytelna etykieta bez progu", () => {
    expect(getAutoPriceLabel("canvas-framed-60x90-1+")).toBe("Canvas z oprawą – 60×90");
  });

  it("próg otwarty inny niż 1+ → dopisany „od N szt.”", () => {
    expect(getAutoPriceLabel("canvas-unframed-80x50-10+")).toBe(
      "Canvas bez oprawy – 80×50 – od 10 szt."
    );
  });

  it("próg zamknięty → dopisany zakres", () => {
    expect(getAutoPriceLabel("canvas-framed-80x50-1-9")).toBe("Canvas z oprawą – 80×50 – 1–9 szt.");
  });

  it("klucze statyczne Canvas bez zmian", () => {
    expect(getAutoPriceLabel("canvas-framed-50x30")).toBe("Canvas z oprawą – 50×30");
    expect(getAutoPriceLabel("canvas-unframed-120x80")).toBe("Canvas bez oprawy – 120×80");
    expect(getAutoPriceLabel("canvas-m2-unframed")).toBe("Canvas bez oprawy – cena za m²");
    expect(getAutoPriceLabel("canvas-framed-custom-border")).toBe(
      "Canvas z oprawą – własny rozmiar – cena za cmb ramki"
    );
  });

  it("nieprawidłowy sufiks progu → generyczny fallback bez zmian", () => {
    expect(getAutoPriceLabel("canvas-unframed-80x50-abc")).toBe("canvas unframed 80x50 abc");
  });
});

describe("resolvePriceLabelFor — Canvas: zamrożony surowy fallback", () => {
  it("zapisany surowy fallback („canvas unframed 80x50 1+”) wraca do czytelnej etykiety", () => {
    expect(resolvePriceLabelFor("canvas-unframed-80x50-1+", "canvas unframed 80x50 1+")).toBe(
      "Canvas bez oprawy – 80×50"
    );
  });

  it("etykieta nadpisana przez klientkę zostaje nietknięta", () => {
    expect(resolvePriceLabelFor("canvas-unframed-80x50-1+", "Płótno 80 na 50")).toBe(
      "Płótno 80 na 50"
    );
  });
});
