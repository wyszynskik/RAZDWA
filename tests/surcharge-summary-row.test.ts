import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  applySurcharges,
  formatCheckedSurchargeSummary,
  buildSurchargeVariant,
  surchargeRateKey,
} from "../src/core/dynamicSurcharges";
import { setVariantDefinitions, setPrice, resetPrices } from "../src/services/priceService";

let storage: Record<string, string> = {};

function stubStorage(): void {
  storage = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage[k] ?? null,
    setItem: (k: string, v: string) => {
      storage[k] = String(v);
    },
    removeItem: (k: string) => {
      delete storage[k];
    },
    clear: () => {
      storage = {};
    },
  });
}

// categoryId, jakie KAŻDY widok z częścią B przekazuje do applySurcharges /
// formatCheckedSurchargeSummary. plakaty-wf.ts i solwent-plakaty.ts oba używają
// "solwent" (wspólna grupa dopłat), więc występuje tu raz.
const PART_B_SURCHARGE_CATEGORY_IDS = [
  "banner",
  "broszury-katalogi",
  "canvas",
  "druk-a4-a3",
  "druk-cad",
  "dyplomy",
  "dyplomy-eko",
  "folia",
  "laminowanie",
  "plakaty-a4-a3",
  "solwent",
  "rollup",
  "ulotki",
  "vouchery",
  "wizytowki",
  "wycinanie-folii",
  "zaproszenia",
] as const;

describe("wiersz dopłaty w podsumowaniu (część B) — parametrycznie po widokach", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  for (const categoryId of PART_B_SURCHARGE_CATEGORY_IDS) {
    it(`${categoryId}: zaznaczenie daje wiersz, odznaczenie usuwa, cena liczona osobno`, () => {
      setVariantDefinitions([
        buildSurchargeVariant("dwustronne", "Dwustronne", [categoryId]),
        buildSurchargeVariant("laminat", "Laminat", [categoryId]),
      ]);
      setPrice(`defaultPrices.${surchargeRateKey("dwustronne")}`, 0.4);
      setPrice(`defaultPrices.${surchargeRateKey("laminat")}`, 0.1);

      // jedna dopłata → jeden wiersz
      expect(formatCheckedSurchargeSummary(categoryId, ["dwustronne"])).toEqual([
        "+ Dwustronne (40%)",
      ]);
      // dwie dopłaty → dwa wiersze
      expect(formatCheckedSurchargeSummary(categoryId, ["dwustronne", "laminat"])).toEqual([
        "+ Dwustronne (40%)",
        "+ Laminat (10%)",
      ]);
      // odznaczenie wszystkiego → brak wiersza
      expect(formatCheckedSurchargeSummary(categoryId, [])).toEqual([]);

      // Wiersz jest tylko prezentacją — cenę liczy applySurcharges, niezależnie.
      expect(applySurcharges(categoryId, 100, ["dwustronne"])).toBeCloseTo(140, 5);
      expect(applySurcharges(categoryId, 100, ["dwustronne", "laminat"])).toBeCloseTo(150, 5);
      // brak zaznaczeń → cena bez zmian
      expect(applySurcharges(categoryId, 100, [])).toBeCloseTo(100, 5);
    });
  }

  it("dopłata przypisana do 'solwent' obsługuje zakładkę plakaty-wf przez wspólną grupę", () => {
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["solwent"])]);
    setPrice(`defaultPrices.${surchargeRateKey("dwustronne")}`, 0.4);

    // Widok plakaty-wf.ts woła formatCheckedSurchargeSummary("solwent", ...) —
    // dopłata przypisana do "solwent" jest tam widoczna i liczona.
    expect(formatCheckedSurchargeSummary("solwent", ["dwustronne"])).toEqual([
      "+ Dwustronne (40%)",
    ]);
    expect(applySurcharges("solwent", 100, ["dwustronne"])).toBeCloseTo(140, 5);
  });
});
