/**
 * D-249 pkt 2: EXPRESS mnoży też dopłaty „kwota wpisywana” i „zł × ilość”, w każdej
 * kategorii tak samo. Formularz z EXPRESS = włączenie EXPRESS w koszyku, a
 * wyłączenie w koszyku = kwota bez EXPRESS.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let storage: Record<string, string> = {};

// 25 zł (kwota wpisywana) + 3 × 5 zł (zł × ilość) = 40 zł stałych, plus 10 %.
const TOKENS = ["napis*25", "rozl*3", "pct"];

describe("D-249 pkt 2: EXPRESS a dopłaty stałe", () => {
  beforeEach(() => {
    storage = {};
    const mem = {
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
    };
    vi.stubGlobal("localStorage", mem);
    vi.stubGlobal("sessionStorage", mem);
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("przykład z zakresu: 250 zł + 25 zł → z EXPRESS 330, po wyłączeniu 275", async () => {
    const ps = await import("../src/services/priceService");
    const ds = await import("../src/core/dynamicSurcharges");
    ps.setVariantDefinitions([
      ds.buildSurchargeVariant("napis", "Napis", ["wycinanie-folii"], "amount", undefined, {
        min: 10,
        max: 50,
      }),
    ]);
    ps.setPrice(`defaultPrices.${ds.surchargeRateKey("napis")}`, 25);
    // formularz: baza 250 × 1,2 = 300, dopłata 25 × 1,2 = 30
    expect(ds.applySurcharges("wycinanie-folii", 300, ["napis*25"], true)).toBe(330);
    expect(ds.applySurcharges("wycinanie-folii", 250, ["napis*25"], false)).toBe(275);

    const { Cart } = await import("../src/core/cart");
    const item = (over: object) => ({
      id: "t",
      category: "Wycinanie",
      name: "x",
      quantity: 1,
      unit: "szt",
      unitPrice: 275,
      totalPrice: 275,
      optionsHint: "",
      payload: {},
      ...over,
    });
    // koszyk: pozycja bez EXPRESS (275) → EXPRESS 330 → z powrotem 275
    const cart = new Cart();
    cart.clear();
    cart.addItem(item({ baseUnitPrice: 275, baseTotalPrice: 275, isExpress: false }));
    cart.setExpressForAll(true);
    expect(cart.getItems()[0].totalPrice).toBe(330);
    cart.setExpressForAll(false);
    expect(cart.getItems()[0].totalPrice).toBe(275);
    // pozycja dodana już z EXPRESS (330) → wyłączenie = 275 (nie 270,83)
    const cart2 = new Cart();
    cart2.clear();
    cart2.addItem(item({ unitPrice: 330, totalPrice: 330, isExpress: true, expressRate: 0.2 }));
    cart2.setExpressForAll(false);
    expect(cart2.getItems()[0].totalPrice).toBe(275);
  });

  it("każda kategoria z dopłatami: EXPRESS z formularza = (kwota bez EXPRESS) × 1,2", async () => {
    const ps = await import("../src/services/priceService");
    const ds = await import("../src/core/dynamicSurcharges");
    const cats = await import("../src/core/calculatorCategories");
    const ids = [...cats.getCalculatorCategoryIds(), "plakaty-wf"];
    ps.setVariantDefinitions([
      ds.buildSurchargeVariant("napis", "Napis", ids, "amount", undefined, { min: 10, max: 50 }),
      ds.buildSurchargeVariant("rozl", "Rozłożenie", ids, "perQty", "Projekty"),
      ds.buildSurchargeVariant("pct", "Procent", ids),
    ]);
    ps.setPrice(`defaultPrices.${ds.surchargeRateKey("napis")}`, 25);
    ps.setPrice(`defaultPrices.${ds.surchargeRateKey("rozl")}`, 5);
    ps.setPrice(`defaultPrices.${ds.surchargeRateKey("pct")}`, 0.1);
    const checked = TOKENS;

    const zk = await import("../src/categories/zaproszenia-kreda");
    const wl = await import("../src/categories/wlepki-naklejki");
    const pl = await import("../src/categories/plakaty");
    const ba = await import("../src/categories/banner");
    const ca = await import("../src/categories/canvas");
    const fo = await import("../src/categories/folia-szroniona");
    const wy = await import("../src/categories/wycinanie-folii");
    const ru = await import("../src/categories/roll-up");
    const la = await import("../src/categories/laminowanie");
    const sk = await import("../src/categories/druk-a4-a3-skan");
    const dc = await import("../src/categories/druk-cad");
    const dy = await import("../src/categories/dyplomy");
    const vo = await import("../src/categories/vouchery");
    const sp = await import("../src/categories/solwent-plakaty");
    const uj = await import("../src/categories/ulotki-cyfrowe-jednostronne");
    const wz = await import("../src/categories/wizytowki-druk-cyfrowy");
    const group = wl.getWlepkiM2Groups()[0].id;
    const table = wl.getWlepkiSztTables()[0].id;

    const cases: Array<[string, (express: boolean) => number | null]> = [
      [
        "zaproszenia",
        (e) =>
          zk.calculateZaproszeniaKreda({
            format: "A6",
            qty: 50,
            sides: 1,
            isFolded: false,
            isSatin: false,
            isModigliani: false,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "wlepki-m2",
        (e) =>
          wl.calculateWlepki({
            groupId: group,
            area: 2,
            modifiers: [],
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "wlepki-szt",
        (e) =>
          wl.calculateWlepkiSzt({
            tableId: table,
            qty: 10,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "plakaty-wf",
        (e) =>
          pl.calculatePlakatyFormat({
            materialId: "120g-formatowe",
            formatKey: "297x420",
            qty: 5,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "plakaty-a4-a3",
        (e) =>
          pl.calculatePlakatyDuzyCanon({
            variantId: "a4-170-kreda-130-170",
            qty: 20,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "solwent",
        (e) =>
          sp.calculateSolwentPlakaty({
            areaM2: 3,
            material: "150g",
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "banner",
        (e) =>
          ba.calculateBanner({
            material: "powlekany",
            areaM2: 5,
            oczkowanie: false,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "canvas",
        (e) =>
          ca.calculateCanvas({
            modeId: "framed",
            formatId: "50x30",
            quantity: 2,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "folia",
        (e) =>
          fo.calculateFoliaSzroniona({
            widthMm: 1000,
            heightMm: 3000,
            serviceId: "material-only",
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "wycinanie-folii",
        (e) =>
          wy.calculateWycinanieFolii({
            variantId: "kolorowa",
            widthMm: 1000,
            heightMm: 2000,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "rollup",
        (e) =>
          ru.calculateRollUp({
            format: "85x200",
            qty: 2,
            isReplacement: false,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "laminowanie",
        (e) =>
          la.quoteLaminowanie({ qty: 10, format: "A4", express: e, checkedSurchargeIds: checked })
            .totalPrice,
      ],
      [
        "druk-a4-a3",
        (e) =>
          sk.calculateDrukA4A3Skan({
            mode: "color",
            format: "A4",
            printQty: 30,
            email: false,
            surcharge: false,
            surchargeQty: 0,
            scanType: "none",
            scanQty: 0,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "druk-cad",
        (e) =>
          dc.calculateDrukCAD({
            mode: "bw",
            format: "A1",
            lengthMm: 841,
            qty: 2,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "dyplomy",
        (e) =>
          dy.calculateDyplomy({
            format: "A4",
            qty: 10,
            isSatin: false,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "vouchery",
        (e) =>
          vo.quoteVouchery({
            qty: 10,
            sides: "single",
            satin: false,
            modigliani: false,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
      [
        "ulotki",
        (e) =>
          uj.quoteJednostronne({ qty: 50, format: "A6", express: e, checkedSurchargeIds: checked })
            .totalPrice,
      ],
      [
        "wizytowki",
        (e) =>
          wz.quoteWizytowki({
            family: "standard",
            format: "85x55",
            folia: "none",
            qty: 100,
            express: e,
            checkedSurchargeIds: checked,
          }).totalPrice,
      ],
    ];
    const bad: string[] = [];
    for (const [name, calc] of cases) {
      let off: number | null;
      let on: number | null;
      try {
        off = calc(false);
        on = calc(true);
      } catch (e) {
        bad.push(`${name}: wyjątek ${(e as Error).message}`);
        continue;
      }
      if (off === null || on === null) {
        bad.push(`${name}: brak ceny (${off}/${on})`);
        continue;
      }
      const want = Math.round(off * 1.2 * 100) / 100;
      if (Math.abs(on - want) > 0.011)
        bad.push(`${name}: bez EXPRESS ${off}, z EXPRESS ${on}, oczekiwano ${want}`);
    }
    expect(bad).toEqual([]);
  });
});
