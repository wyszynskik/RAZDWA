import { describe, it, expect } from "vitest";
import { getRenderedCategories, getCategoryKeys } from "../src/ui/views/ustawienia";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import type { PriceCategory } from "../src/core/productCat";
import type { VariantDefinition } from "../src/services/priceService";
import { calculatePlakatyFormat } from "../src/categories/plakaty";
import pricesJson from "../src/config/prices.json";

const defaultPrices = (pricesJson as { defaultPrices: Record<string, number | null> })
  .defaultPrices;

function categoryById(id: string): PriceCategory {
  const found = BASE_PRICE_CATEGORIES.find((c) => c.id === id);
  if (!found) throw new Error(`Brak kategorii ${id} w BASE_PRICE_CATEGORIES`);
  return found;
}

const PLAKATY_WF_PREFIXES = ["plakaty-format-", "plakaty-blockout200g-"] as const;
const isPlakatyWfKey = (key: string): boolean => PLAKATY_WF_PREFIXES.some((p) => key.startsWith(p));
const isSolwentKey = (key: string): boolean => key.startsWith("solwent-");

describe("Ustawienia — rozdzielenie zakładek Plakaty A3-A0 i Solwent - Plakaty", () => {
  const plakatyWfKeys = Object.keys(defaultPrices).filter(isPlakatyWfKey);
  const solwentKeys = Object.keys(defaultPrices).filter(isSolwentKey);

  it("w prices.json są realne klucze plakaty-format-* i solwent-* do pokrycia", () => {
    expect(plakatyWfKeys.length).toBeGreaterThan(0);
    expect(solwentKeys.length).toBeGreaterThan(0);
  });

  it("każdy klucz plakaty-format-* / plakaty-blockout200g-* trafia do zakładki Plakaty A3-A0, nie do Solwent", () => {
    const prices = Object.fromEntries(plakatyWfKeys.map((k) => [k, 1]));
    const plakatyWf = new Set(getCategoryKeys(prices, categoryById("plakaty-wf")));
    const solwent = new Set(getCategoryKeys(prices, categoryById("solwent")));

    for (const key of plakatyWfKeys) {
      expect(plakatyWf.has(key), `${key} powinien być w Plakaty A3-A0`).toBe(true);
      expect(solwent.has(key), `${key} NIE powinien być w Solwent`).toBe(false);
    }
  });

  it("każdy klucz solwent-* trafia do zakładki Solwent - Plakaty, nie do Plakaty A3-A0", () => {
    const prices = Object.fromEntries(solwentKeys.map((k) => [k, 1]));
    const solwent = new Set(getCategoryKeys(prices, categoryById("solwent")));
    const plakatyWf = new Set(getCategoryKeys(prices, categoryById("plakaty-wf")));

    for (const key of solwentKeys) {
      expect(solwent.has(key), `${key} powinien być w Solwent`).toBe(true);
      expect(plakatyWf.has(key), `${key} NIE powinien być w Plakaty A3-A0`).toBe(false);
    }
  });

  it("żaden klucz plakaty-format-* / solwent-* nie wpada do 'Pozostałe' ani nie jest nierenderowany", () => {
    const prices = Object.fromEntries([...plakatyWfKeys, ...solwentKeys].map((k) => [k, 1]));
    const categories = getRenderedCategories(prices);
    expect(categories.some((c) => c.id === "inne")).toBe(false);

    const rendered = new Set<string>();
    for (const cat of categories) {
      for (const key of getCategoryKeys(prices, cat)) rendered.add(key);
    }
    for (const key of [...plakatyWfKeys, ...solwentKeys]) {
      expect(rendered.has(key), `${key} musi renderować się w jakiejś zakładce`).toBe(true);
    }
  });

  it("wariant ze starym categoryId 'solwent' i kluczem plakaty-format-* klasyfikuje się do Plakaty A3-A0 (po prefiksie klucza, nie po categoryId)", () => {
    const key = "plakaty-format-120g-formatowe-297x420";
    // Dane sprzed rozdzielenia: VariantDefinition nadal trzyma categoryId
    // "solwent". Klasyfikacja w Ustawieniach idzie wyłącznie po prefiksie
    // klucza, więc stary categoryId jest ignorowany przy odczycie.
    const legacyVariant: VariantDefinition = {
      key,
      categoryId: "solwent",
      label: "Plakaty 120g formatowe – A3",
    } as VariantDefinition;
    expect(legacyVariant.categoryId).toBe("solwent");

    const prices = { [key]: 54 };
    const plakatyWf = new Set(getCategoryKeys(prices, categoryById("plakaty-wf")));
    const solwent = new Set(getCategoryKeys(prices, categoryById("solwent")));

    expect(plakatyWf.has(key)).toBe(true);
    expect(solwent.has(key)).toBe(false);
  });

  it("liczenie calculatePlakatyFormat jest niezmienione (wartości jak przed rozdzieleniem)", () => {
    const res = calculatePlakatyFormat({
      materialId: "120g-formatowe",
      formatKey: "841x1189",
      qty: 1,
    });
    expect(res.unitPrice).toBe(54);
    expect(res.discountFactor).toBe(1.0);
    expect(res.pricePerPiece).toBe(54);
    expect(res.totalPrice).toBe(54);

    const discounted = calculatePlakatyFormat({
      materialId: "120g-formatowe",
      formatKey: "841x1189",
      qty: 3,
    });
    expect(discounted.discountFactor).toBe(0.95);
    expect(discounted.pricePerPiece).toBe(51.3);
    expect(discounted.totalPrice).toBe(parseFloat((51.3 * 3).toFixed(2)));
  });
});
