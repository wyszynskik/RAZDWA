import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PRICE_MINIMUM_ENFORCING_CATEGORY_IDS } from "../src/core/priceMinimum";

// Test kompletności (D-101/D-242): każda kategoria z listy minimum MUSI mieć
// widok, który woła applyPriceMinimumGuard ze swoim id i przekazuje do koszyka
// { categoryId, servicePrice }. Nowa kategoria w rejestrze bez wpisu tutaj
// wywala test — picker w Ustawieniach nie może pozwolić ustawić reguły, której
// nikt nie czyta.
const VIEW_FILES: Record<string, string[]> = {
  "druk-a4-a3": ["druk-a4-a3-skan-view"],
  "druk-cad": ["druk-cad", "cad-upload"],
  laminowanie: ["laminowanie"],
  solwent: ["solwent-plakaty"],
  "plakaty-a4-a3": ["plakaty-a4-a3"],
  vouchery: ["vouchery"],
  banner: ["banner"],
  rollup: ["roll-up"],
  folia: ["folia-szroniona"],
  "wycinanie-folii": ["wycinanie-folii"],
  canvas: ["canvas-fixed"],
  wlepki: ["wlepki-naklejki"],
  wizytowki: ["wizytowki-druk-cyfrowy"],
  zaproszenia: ["zaproszenia-kreda"],
  ulotki: ["ulotki-cyfrowe"],
  dyplomy: ["dyplomy"],
  "dyplomy-eko": ["dyplomy"],
  "broszury-katalogi": ["broszury-katalogi"],
  // Offset i karty podgrup wszystkich kategorii: wspólny renderer.
  offset: ["../dynamicSubgroups"],
};

describe("kompletność kategorii minimum (D-242)", () => {
  for (const id of PRICE_MINIMUM_ENFORCING_CATEGORY_IDS) {
    it(`kategoria ${id} ma widok z applyPriceMinimumGuard i kontekstem koszyka`, () => {
      const files = VIEW_FILES[id];
      expect(files, `brak wpisu widoku dla kategorii ${id}`).toBeDefined();
      for (const f of files) {
        const src = readFileSync(`src/ui/views/${f}.ts`, "utf-8");
        expect(src).toContain("applyPriceMinimumGuard(");
        expect(src).toMatch(/servicePrice/);
      }
    });
  }

  it("karty podgrup (dynamicSubgroups) też pilnują minimum", () => {
    const src = readFileSync("src/ui/dynamicSubgroups.ts", "utf-8");
    expect(src).toContain("applyPriceMinimumGuard(");
    expect(src).toContain("servicePrice");
  });
});
