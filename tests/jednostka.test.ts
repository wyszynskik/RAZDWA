/**
 * D-252 F: jednostka jest cechą kategorii (opis w addItemCategories.ts). OFFSET zostaje
 * „szt.” i jego teksty oraz pozycja koszyka są identyczne jak przed zmianą; wymyślona
 * kategoria z „kpl.” ma tę jednostkę wszędzie.
 */
import { describe, expect, it } from "vitest";
import {
  cardUnitTexts,
  choicePriceLabel,
  DEFAULT_UNIT_FORMS,
  formatUnitPriceLine,
  priceFieldLabel,
  unitForms,
} from "../src/core/addItem";
import { ADD_ITEM_CATEGORIES, getCategoryUnitForms } from "../src/config/addItemCategories";
import { describeSubgroupProblem } from "../src/core/subgroupWarnings";
import {
  buildCartItem,
  renderPriceInfoHtml,
  type RenderableProduct,
} from "../src/ui/dynamicSubgroups";

const product = (calcType: RenderableProduct["calcType"]): RenderableProduct => ({
  productId: "offset::p",
  subgroupId: "offset::p-",
  subcategoryPrefix: "p-",
  subgroupLabel: "Teczki",
  label: "Teczki",
  legend: "",
  calcType,
  tiers: [
    { qty: 100, price: 50, key: "p-100" },
    { qty: 500, price: 150, key: "p-500" },
  ] as RenderableProduct["tiers"],
});

const SZT = getCategoryUnitForms("offset");
const KPL = unitForms("kpl.", {
  unitPerOne: "komplet",
  unitOneOf: "kompletu",
  unitMany: "kompletów",
});

describe("OFFSET: teksty jak dziś, znak w znak (D-252 F)", () => {
  it("opis kategorii nadal ma „szt.” i formy zgodne z domyślnymi", () => {
    expect(ADD_ITEM_CATEGORIES[0].unit).toBe("szt.");
    expect(SZT).toEqual(DEFAULT_UNIT_FORMS);
    expect(getCategoryUnitForms("kategoria-bez-opisu")).toEqual(DEFAULT_UNIT_FORMS);
  });
  it("etykiety pola ceny i linia ceny sztuki", () => {
    expect(priceFieldLabel("total-qty", SZT)).toBe("Cena za wpisaną ilość sztuk (zł)");
    expect(priceFieldLabel("per-unit", SZT)).toBe("Cena za sztukę (zł)");
    expect(choicePriceLabel(ADD_ITEM_CATEGORIES[0].choices[0], SZT)).toBe(
      "Cena za wpisaną ilość sztuk (zł)"
    );
    expect(formatUnitPriceLine(50, 100, SZT)).toBe("= 0,5 zł za sztukę".replace("0,5", "0,50"));
    expect(formatUnitPriceLine(50, 100)).toBe(formatUnitPriceLine(50, 100, SZT));
  });
  it("karta: pole ilości, cena za sztukę, cennik", () => {
    const t = cardUnitTexts(SZT);
    expect(t.qtyLabel).toBe("Ilość (szt):");
    expect(t.unitPriceLabel).toBe("Cena za szt.:");
    expect(t.perUnitSuffix).toBe("/ szt.");
    expect(t.tierQty(100)).toBe("100 szt.");
    expect(renderPriceInfoHtml(product("interpolated"), SZT)).toContain("100 szt.</td>");
    expect(renderPriceInfoHtml(product("flat-per-unit"), SZT)).toContain("/ szt.");
  });
  it("pozycja koszyka: unit „szt” i opis „100 szt” bez kropki", () => {
    const item = buildCartItem(product("interpolated"), "Offset", 100, false, undefined, SZT);
    expect(item?.unit).toBe("szt");
    expect(item?.optionsHint).toBe("100 szt");
    const same = buildCartItem(product("interpolated"), "Offset", 100, false);
    expect(same?.unit).toBe("szt");
    expect(same?.optionsHint).toBe("100 szt");
  });
  it("ostrzeżenie o progach bez liczby", () => {
    expect(describeSubgroupProblem("needs-review", "pure-integer key suffix", []).problem).toBe(
      "Część progów nie kończy się liczbą sztuk, więc kalkulator jej nie pokazuje."
    );
  });
});

describe("wymyślona kategoria z „kpl.” (D-252 F)", () => {
  it("opis i etykiety używają kompletów", () => {
    expect(priceFieldLabel("total-qty", KPL)).toBe("Cena za wpisaną ilość kompletów (zł)");
    expect(priceFieldLabel("per-unit", KPL)).toBe("Cena za komplet (zł)");
    expect(formatUnitPriceLine(50, 100, KPL)).toBe("= 0,50 zł za komplet");
  });
  it("karta i koszyk", () => {
    const t = cardUnitTexts(KPL);
    expect(t.qtyLabel).toBe("Ilość (kpl):");
    expect(t.unitPriceLabel).toBe("Cena za kpl.:");
    expect(renderPriceInfoHtml(product("interpolated"), KPL)).toContain("100 kpl.</td>");
    expect(renderPriceInfoHtml(product("flat-per-unit"), KPL)).toContain("/ kpl.");
    expect(renderPriceInfoHtml(product("interpolated"), KPL)).not.toContain("szt");
    const item = buildCartItem(product("interpolated"), "Pieczątki", 100, false, undefined, KPL);
    expect(item?.unit).toBe("kpl");
    expect(item?.optionsHint).toBe("100 kpl");
  });
  it("bez dodatkowych form: „1 kpl.” zamiast zgadywania odmiany", () => {
    const bare = unitForms("kpl.");
    expect(priceFieldLabel("per-unit", bare)).toBe("Cena za 1 kpl. (zł)");
    expect(priceFieldLabel("total-qty", bare)).toBe("Cena za wpisaną ilość kpl. (zł)");
  });
});
