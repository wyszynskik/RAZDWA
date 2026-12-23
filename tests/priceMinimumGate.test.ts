import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PRICE_MINIMUM_ENFORCING_CATEGORY_IDS,
  checkPriceMinimumGate,
} from "../src/core/priceMinimum";
import {
  buildPriceMinimumVariant,
  priceMinimumRuleId,
  surchargeRateKey,
} from "../src/core/dynamicSurcharges";
import { CATEGORY_REGISTRY } from "../src/core/categoryRegistry";
import {
  CALCULATOR_CATEGORY_EXCLUSIONS,
  getCalculatorCategoryIds,
} from "../src/core/calculatorCategories";
import { resetPrices, setPrice, setVariantDefinitions } from "../src/services/priceService";

function stubStorage(): void {
  const storage: Record<string, string> = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage[k] ?? null,
    setItem: (k: string, v: string) => void (storage[k] = String(v)),
    removeItem: (k: string) => void delete storage[k],
  });
}
function setRule(categoryId: string, amount: number): void {
  setVariantDefinitions([buildPriceMinimumVariant(categoryId, "")]);
  setPrice(`defaultPrices.${surchargeRateKey(priceMinimumRuleId(categoryId))}`, amount);
}

beforeEach(stubStorage);
afterEach(() => {
  resetPrices();
  setVariantDefinitions([]);
  vi.unstubAllGlobals();
});

describe("bramka koszyka — checkPriceMinimumGate (D-242)", () => {
  it("poniżej → odrzucone z komunikatem; równo i powyżej → OK (w groszach)", () => {
    setRule("laminowanie", 30);
    const below = checkPriceMinimumGate({ categoryId: "laminowanie", servicePrice: 29.99 });
    expect(below).toMatchObject({ ok: false, reason: "below-minimum" });
    expect(checkPriceMinimumGate({ categoryId: "laminowanie", servicePrice: 30 })).toEqual({
      ok: true,
    });
    expect(checkPriceMinimumGate({ categoryId: "laminowanie", servicePrice: 29.996 })).toEqual({
      ok: true,
    });
    expect(checkPriceMinimumGate({ categoryId: "laminowanie", servicePrice: 31 })).toEqual({
      ok: true,
    });
  });
  it("NaN, undefined, ≤ 0 przy istniejącej regule → odrzucone (fail-closed)", () => {
    setRule("banner", 30);
    for (const p of [NaN, Infinity, undefined, null, 0, -5, "40"]) {
      expect(
        checkPriceMinimumGate({ categoryId: "banner", servicePrice: p as unknown as number }).ok
      ).toBe(false);
    }
  });
  it("brak reguły → przepuszcza, także cenę 5 zł", () => {
    expect(checkPriceMinimumGate({ categoryId: "banner", servicePrice: 5 })).toEqual({ ok: true });
  });
  it("reguła dodana po obliczeniu a przed kliknięciem blokuje (czytana świeżo)", () => {
    expect(checkPriceMinimumGate({ categoryId: "rollup", servicePrice: 5 }).ok).toBe(true);
    setRule("rollup", 30);
    expect(checkPriceMinimumGate({ categoryId: "rollup", servicePrice: 5 }).ok).toBe(false);
  });
  it("nieznana kategoria / brak kontekstu → odrzucone", () => {
    expect(checkPriceMinimumGate({ categoryId: "nie-ma-takiej", servicePrice: 100 }).ok).toBe(
      false
    );
    expect(checkPriceMinimumGate(undefined).ok).toBe(false);
    expect(checkPriceMinimumGate({} as never).ok).toBe(false);
  });
  it("exempt: bez powodu → odrzucone; z kategorią mającą regułę → odrzucone; uslugi/artykuly → OK", () => {
    expect(checkPriceMinimumGate({ exempt: "" }).ok).toBe(false);
    expect(checkPriceMinimumGate({ exempt: "x", categoryId: "banner" }).ok).toBe(false);
    expect(checkPriceMinimumGate({ exempt: "gotowa pozycja", categoryId: "uslugi" }).ok).toBe(true);
    expect(checkPriceMinimumGate({ exempt: "gotowa pozycja", categoryId: "artykuly" }).ok).toBe(
      true
    );
  });
  it("dodatki CAD Upload są zwolnione z minimum druk-cad, ale tylko one", () => {
    setRule("druk-cad", 30);
    const exempt = "dodatek do usługi";
    for (const addonId of [
      "cad-klient-skladanie",
      "cad-nieformatowe-skladanie",
      "cad-paski-wzmacniajace",
    ]) {
      expect(checkPriceMinimumGate({ exempt, categoryId: "druk-cad", addonId })).toEqual({
        ok: true,
      });
      expect(checkPriceMinimumGate({ exempt: "", categoryId: "druk-cad", addonId }).ok).toBe(false);
      expect(checkPriceMinimumGate({ exempt, categoryId: "banner", addonId }).ok).toBe(false);
      expect(checkPriceMinimumGate({ exempt, addonId }).ok).toBe(false);
    }
    expect(checkPriceMinimumGate({ exempt, categoryId: "druk-cad" }).ok).toBe(false);
    expect(checkPriceMinimumGate({ exempt, categoryId: "druk-cad", addonId: "wydruk" }).ok).toBe(
      false
    );
    expect(checkPriceMinimumGate({ categoryId: "druk-cad", servicePrice: 4 })).toMatchObject({
      ok: false,
      reason: "below-minimum",
    });
  });
  it("plakaty-wf używa reguły solwent (alias), a nie jest „nieznana”", () => {
    setRule("solwent", 30);
    expect(checkPriceMinimumGate({ categoryId: "plakaty-wf", servicePrice: 5 }).ok).toBe(false);
    expect(checkPriceMinimumGate({ categoryId: "plakaty-wf", servicePrice: 50 }).ok).toBe(true);
  });
});

describe("kompletność listy kategorii minimum (D-242)", () => {
  it("każda kategoria rejestru jest objęta albo ma powód wykluczenia", () => {
    const covered = new Set(PRICE_MINIMUM_ENFORCING_CATEGORY_IDS);
    for (const e of CATEGORY_REGISTRY) {
      const reason = CALCULATOR_CATEGORY_EXCLUSIONS[e.baseId];
      expect(covered.has(e.baseId) || (typeof reason === "string" && reason.length > 0)).toBe(true);
    }
    expect(covered.size).toBeGreaterThan(15);
  });
  it("sztuczna nowa kategoria trafia na listę bez zmian w kodzie produkcyjnym", () => {
    const fake = [
      ...CATEGORY_REGISTRY.map((e) => ({ baseId: e.baseId })),
      { baseId: "nowa-testowa" },
    ];
    expect(getCalculatorCategoryIds(fake)).toContain("nowa-testowa");
  });
});

describe("tabela cen: wiersz reguły minimum (D-242, F)", () => {
  const row = (key: string, raw: string) => ({
    key,
    label: key,
    raw,
    orig: "30.00",
    disabled: false,
  });
  it("kwota ≤ 0, więcej niż 2 miejsca lub > 99 999 → błąd; poprawna kwota → zapis", async () => {
    const { planPriceFlush } = await import("../src/ui/views/ustawienia");
    const key = "modifier-dyn-minimum-laminowanie";
    for (const raw of ["0", "", "-5", "12.345", "100000", "abc"]) {
      const plan = planPriceFlush([row(key, raw)]);
      expect(plan.errors.map((e) => e.key)).toEqual([key]);
      expect(plan.updates).toEqual([]);
    }
    expect(planPriceFlush([row(key, "45,50")]).updates).toEqual([{ key, value: 45.5 }]);
    // zwykła cena (nie reguła) nadal może zostać 0 — bez zmiany zachowania
    expect(planPriceFlush([row("laminowanie-a4", "0")]).errors).toEqual([]);
  });
});
