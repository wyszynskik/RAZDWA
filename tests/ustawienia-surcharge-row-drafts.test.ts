import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getSurchargeRowCategoriesText } from "../src/ui/views/ustawienia";
import { buildSurchargeVariant } from "../src/core/dynamicSurcharges";
import { upsertSurchargeDraft, clearSurchargeDrafts } from "../src/core/surchargeDrafts";
import { setVariantDefinitions } from "../src/services/priceService";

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

describe("getSurchargeRowCategoriesText — uwzględnia niezapisane drafty", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    setVariantDefinitions([]);
    clearSurchargeDrafts();
    vi.unstubAllGlobals();
  });

  it("zwraca null dla kluczy, które nie są dopłatą", () => {
    expect(getSurchargeRowCategoriesText("druk-bw-a4-1")).toBeNull();
  });

  it("zsynchronizowana dopłata: czyta kategorie z getSurchargeDefinitions", () => {
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["dyplomy"])]);
    expect(getSurchargeRowCategoriesText("modifier-dyn-dwustronne")).toBe("Kategorie: Dyplomy");
  });

  it("świeżo dodana, niezapisana dopłata: czyta kategorie z draftu, nie 'brak'", () => {
    setVariantDefinitions([]);
    upsertSurchargeDraft({
      id: "nowa-doplata",
      percent: 0.1,
      variant: buildSurchargeVariant("nowa-doplata", "Nowa dopłata", ["dyplomy"]),
    });
    expect(getSurchargeRowCategoriesText("modifier-dyn-nowa-doplata")).toBe("Kategorie: Dyplomy");
  });

  it("dopłata bez przypisanej kategorii (ani w definicji, ani w drafcie) → 'brak'", () => {
    setVariantDefinitions([]);
    expect(getSurchargeRowCategoriesText("modifier-dyn-widmo")).toBe("brak przypisanej kategorii");
  });

  it("draft z pustą listą kategorii → 'brak', nie wyjątek", () => {
    setVariantDefinitions([]);
    upsertSurchargeDraft({
      id: "pusta",
      percent: 0.1,
      variant: buildSurchargeVariant("pusta", "Pusta", []),
    });
    expect(getSurchargeRowCategoriesText("modifier-dyn-pusta")).toBe("brak przypisanej kategorii");
  });
});
