import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PRICE_MINIMUM_ENFORCING_CATEGORY_IDS } from "../src/core/priceMinimum";

// Wzór testu kompletności D-101: kategoria w zbiorze MUSI mieć w swoim widoku wywołanie evaluatePriceMinimum z własnym id (inaczej picker pozwoliłby ustawić regułę, której nikt nie czyta).
describe("kompletność PRICE_MINIMUM_ENFORCING_CATEGORY_IDS (D-236)", () => {
  for (const id of PRICE_MINIMUM_ENFORCING_CATEGORY_IDS) {
    it(`widok ${id} woła evaluatePriceMinimum("${id}", …) i updatePriceMinimumNotice`, () => {
      const src = readFileSync(`src/ui/views/${id}.ts`, "utf-8");
      expect(src).toContain(`evaluatePriceMinimum("${id}",`);
      expect(src).toContain("updatePriceMinimumNotice(");
    });
  }
});
