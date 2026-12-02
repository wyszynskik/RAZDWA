import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  getAutoPriceLabel,
  resolvePriceLabelFor,
  isLegacyModifierDynLabel,
} from "../src/ui/views/ustawienia";
import { buildSurchargeVariant } from "../src/core/dynamicSurcharges";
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

describe("getAutoPriceLabel — dopłata globalna (modifier-dyn-*)", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("nowa etykieta: czyta nazwę z definicji dopłaty", () => {
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["dyplomy"])]);
    expect(getAutoPriceLabel("modifier-dyn-dwustronne")).toBe("Dopłata globalna: Dwustronne");
  });

  it("fallback bez definicji: id z myślnikami/podkreśleniami jako spacje", () => {
    setVariantDefinitions([]);
    expect(getAutoPriceLabel("modifier-dyn-super-dodatek")).toBe("Dopłata globalna: super dodatek");
    expect(getAutoPriceLabel("modifier-dyn-uv_3d")).toBe("Dopłata globalna: uv 3d");
  });
});

describe("resolvePriceLabelFor — stare auto vs ręczne", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  it("stara auto-etykieta w formacie modifier-dyn jest zastępowana nowym formatem", () => {
    setVariantDefinitions([]);
    // Dawny fallback getAutoPriceLabel = key.replace(/-/g," ")
    expect(resolvePriceLabelFor("modifier-dyn-foo", "modifier dyn foo")).toBe(
      "Dopłata globalna: foo"
    );
  });

  it("etykieta wpisana ręcznie NIE jest nadpisywana", () => {
    setVariantDefinitions([]);
    expect(resolvePriceLabelFor("modifier-dyn-foo", "Mój własny dodatek")).toBe(
      "Mój własny dodatek"
    );
  });

  it("isLegacyModifierDynLabel rozpoznaje dokładnie stary format", () => {
    expect(isLegacyModifierDynLabel("modifier-dyn-foo", "modifier dyn foo")).toBe(true);
    expect(isLegacyModifierDynLabel("modifier-dyn-foo", "Mój dodatek")).toBe(false);
    expect(
      isLegacyModifierDynLabel("zaproszenia-a6-single-normal-50", "zaproszenia a6 single normal 50")
    ).toBe(false);
  });
});
