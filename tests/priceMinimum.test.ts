import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { calculateWycinanieFolii } from "../src/categories/wycinanie-folii";
import {
  PRICE_MINIMUM_ENFORCING_CATEGORY_IDS,
  evaluatePriceMinimum,
  formatPriceMinimumMessage,
  getPriceMinimumRule,
} from "../src/core/priceMinimum";
import {
  applySurcharges,
  buildPriceMinimumVariant,
  buildSurchargeVariant,
  buildUpdatedSurchargeVariant,
  decodeSurchargeLegend,
  encodeSurchargeLegend,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
  getSurchargeDefinitions,
  getSurchargesForCategory,
  isChargeableSurcharge,
  priceMinimumRuleId,
  renderSurchargeCheckboxesHtml,
  surchargeRateKey,
} from "../src/core/dynamicSurcharges";
import { SURCHARGE_APPLYING_CATEGORY_IDS } from "../src/core/surchargeCategories";
import { resetPrices, setPrice, setVariantDefinitions } from "../src/services/priceService";
import { formatPLN } from "../src/core/money";
import { getCalculatorCategoryIds } from "../src/core/calculatorCategories";

const CAT = "wycinanie-folii";
const MSG = "Minimalna cena tej usługi to {kwota}, zwiększ rozmiar obszaru wycinania.";

function stubStorage(): void {
  const storage: Record<string, string> = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage[k] ?? null,
    setItem: (k: string, v: string) => {
      storage[k] = String(v);
    },
    removeItem: (k: string) => {
      delete storage[k];
    },
  });
}

function setRule(amount: number, message = MSG, categoryId = CAT): void {
  setVariantDefinitions([buildPriceMinimumVariant(categoryId, message)]);
  setPrice(`defaultPrices.${surchargeRateKey(priceMinimumRuleId(categoryId))}`, amount);
}

beforeEach(() => {
  stubStorage();
  // Stawka „poniżej 1 m²” ustawiona w teście, nie z prices.json.
  setPrice("defaultPrices.wycinanie-folii-kolorowa-ponizej", 200);
});

afterEach(() => {
  resetPrices();
  setVariantDefinitions([]);
  vi.unstubAllGlobals();
});

const calc = (widthMm: number, heightMm: number, extra: { ids?: string[] } = {}) =>
  calculateWycinanieFolii({
    variantId: "kolorowa",
    widthMm,
    heightMm,
    express: false,
    checkedSurchargeIds: extra.ids ?? [],
  });

describe("priceMinimum — logika czysta (D-236)", () => {
  it("zbiór kategorii wymuszających = lista kalkulatorów z rejestru (D-242)", () => {
    expect([...PRICE_MINIMUM_ENFORCING_CATEGORY_IDS]).toEqual(getCalculatorCategoryIds());
    expect(PRICE_MINIMUM_ENFORCING_CATEGORY_IDS.has(CAT)).toBe(true);
  });

  it("brak reguły → null", () => {
    expect(getPriceMinimumRule(CAT)).toBeNull();
    expect(evaluatePriceMinimum(CAT, 1.2)).toBeNull();
  });

  it("reguła 30: 1,20 i 29,99 naruszają; 30,00 i 40 nie; 0 i NaN → null", () => {
    setRule(30);
    expect(evaluatePriceMinimum(CAT, 1.2)?.amount).toBe(30);
    expect(evaluatePriceMinimum(CAT, 29.99)).not.toBeNull();
    expect(evaluatePriceMinimum(CAT, 30)).toBeNull();
    expect(evaluatePriceMinimum(CAT, 40)).toBeNull();
    expect(evaluatePriceMinimum(CAT, 0)).toBeNull();
    expect(evaluatePriceMinimum(CAT, Number.NaN)).toBeNull();
  });

  it("porównanie po zaokrągleniu do groszy (29,996 → 30,00 nie narusza)", () => {
    setRule(30);
    expect(evaluatePriceMinimum(CAT, 29.996)).toBeNull();
  });

  it("kategoria spoza zbioru → null nawet przy regule", () => {
    setRule(30, MSG, "koperty");
    expect(evaluatePriceMinimum("koperty", 1)).toBeNull();
  });

  it("reguła z kwotą ≤ 0 (np. edycja tabeli cen na 0) jest brakiem reguły", () => {
    setRule(0);
    expect(getPriceMinimumRule(CAT)).toBeNull();
    expect(evaluatePriceMinimum(CAT, 1)).toBeNull();
  });

  it("{kwota} → „30,00 zł”, pusty komunikat → treść domyślna krótka", () => {
    expect(formatPriceMinimumMessage(MSG, 30)).toBe(
      `Minimalna cena tej usługi to ${formatPLN(30)}, zwiększ rozmiar obszaru wycinania.`
    );
    expect(formatPriceMinimumMessage(MSG, 30)).toContain(formatPLN(30));
    expect(formatPriceMinimumMessage("", 30)).toBe(
      `Minimalna cena tej usługi to ${formatPLN(30)}.`
    );
    setRule(30, "");
    expect(evaluatePriceMinimum(CAT, 1)?.message).toBe(
      `Minimalna cena tej usługi to ${formatPLN(30)}.`
    );
  });
});

describe("Wycinanie z folii — minimum ceny usługi", () => {
  it("BEZ reguły: 300×20 = 30,00 zł (literał), bez naruszenia", () => {
    const r = calc(300, 20);
    expect(r.totalPrice).toBe(30);
    expect(evaluatePriceMinimum(CAT, r.basePrice)).toBeNull();
  });

  it("Z regułą 30: 300×20 → 1,20 zł (bez podnoszenia) i naruszenie", () => {
    setRule(30);
    const r = calc(300, 20);
    expect(r.totalPrice).toBe(1.2);
    expect(evaluatePriceMinimum(CAT, r.basePrice)?.message).toContain(formatPLN(30));
  });

  it("Z regułą 30: 500×300 (30,00) i 1000×200 (40,00) → brak naruszenia", () => {
    setRule(30);
    expect(evaluatePriceMinimum(CAT, calc(500, 300).basePrice)).toBeNull();
    expect(calc(500, 300).totalPrice).toBe(30);
    expect(evaluatePriceMinimum(CAT, calc(1000, 200).basePrice)).toBeNull();
    expect(calc(1000, 200).totalPrice).toBe(40);
  });

  it("dopłata „kwota wpisywana” 20 zł: total 21,20 i NADAL naruszenie (przed dopłatami)", () => {
    setVariantDefinitions([
      buildPriceMinimumVariant(CAT, MSG),
      buildSurchargeVariant("projekt", "Projekt", [CAT], "amount", undefined, {
        min: 20,
        max: 50,
      }),
    ]);
    setPrice(`defaultPrices.${surchargeRateKey(priceMinimumRuleId(CAT))}`, 30);
    setPrice(`defaultPrices.${surchargeRateKey("projekt")}`, 20);
    const r = calc(300, 20, { ids: ["projekt*20"] });
    expect(r.totalPrice).toBe(21.2);
    expect(evaluatePriceMinimum(CAT, r.basePrice)).not.toBeNull();
  });

  it("stawka ✕ (D-224): early return → total 0, brak komunikatu minimum", () => {
    setRule(30);
    setPrice("defaultPrices.wycinanie-folii-kolorowa-ponizej", 0);
    setPrice("defaultPrices.wycinanie-folii-kolorowa", 0);
    const r = calc(300, 20);
    expect(r.totalPrice).toBe(0);
    expect(evaluatePriceMinimum(CAT, r.basePrice)).toBeNull();
  });
});

describe("reguła minimum nigdy nie jest dopłatą", () => {
  it("jest w rejestrze (kind minimum), ale poza getSurchargesForCategory / kartami / nazwami", () => {
    setRule(30);
    const def = getSurchargeDefinitions().find((s) => s.id === priceMinimumRuleId(CAT));
    expect(def?.kind).toBe("minimum");
    expect(def && isChargeableSurcharge(def)).toBe(false);
    for (const cat of SURCHARGE_APPLYING_CATEGORY_IDS) {
      expect(getSurchargesForCategory(cat)).toEqual([]);
      expect(renderSurchargeCheckboxesHtml(cat)).toBe("");
      expect(applySurcharges(cat, 100, [priceMinimumRuleId(CAT)])).toBe(100);
      expect(formatCheckedSurchargeNames(cat, [priceMinimumRuleId(CAT)])).toBe("");
      expect(formatCheckedSurchargeSummary(cat, [priceMinimumRuleId(CAT)])).toEqual([]);
    }
  });
});

describe("kodek legend — typ minimum", () => {
  it("round-trip komunikatu ze znakami specjalnymi", () => {
    const msg = 'Min. 30 zł; zwiększ: szerokość, wysokość „x” | amount: "a"';
    const legend = encodeSurchargeLegend([CAT], "minimum", undefined, undefined, msg);
    const meta = decodeSurchargeLegend(legend);
    expect(meta.kind).toBe("minimum");
    expect(meta.categoryIds).toEqual([CAT]);
    expect(meta.message).toBe(msg);
  });

  it("zapisy %, zł × ilość i kwota wpisywana bez zmian (bajt w bajt)", () => {
    expect(encodeSurchargeLegend(["wlepki", "ulotki"])).toBe("surcharge-cats:wlepki,ulotki");
    expect(encodeSurchargeLegend(["wlepki"], "perQty", "Ilość (szt.)")).toBe(
      "surcharge-cats:wlepki|perqty:Ilo%C5%9B%C4%87%20(szt.)"
    );
    expect(encodeSurchargeLegend(["wlepki"], "amount", undefined, { min: 20, max: 50 })).toBe(
      "surcharge-cats:wlepki|amount:20-50"
    );
    expect(decodeSurchargeLegend("surcharge-cats:wlepki").message).toBeUndefined();
  });

  it("buildUpdatedSurchargeVariant zachowuje typ i komunikat", () => {
    const v = buildPriceMinimumVariant(CAT, MSG);
    const updated = buildUpdatedSurchargeVariant(
      v,
      v.label,
      [CAT],
      undefined,
      undefined,
      "Nowa {kwota}"
    );
    expect(decodeSurchargeLegend(updated.legend).kind).toBe("minimum");
    expect(decodeSurchargeLegend(updated.legend).message).toBe("Nowa {kwota}");
  });
});
