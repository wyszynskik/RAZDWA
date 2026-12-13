import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { buildSurchargeVariant, getSurchargeDefinitions } from "../src/core/dynamicSurcharges";
import { setVariantDefinitions, setPrice, resetPrices } from "../src/services/priceService";
import { calculateDyplomy } from "../src/categories/dyplomy";
import { quoteJednostronne } from "../src/categories/ulotki-cyfrowe-jednostronne";
import { quoteUlotkiDwustronne } from "../src/categories/ulotki-cyfrowe-dwustronne";
import { quoteWizytowki } from "../src/categories/wizytowki-druk-cyfrowy";
import { calculateZaproszeniaKreda } from "../src/categories/zaproszenia-kreda";
import { calculateWlepki } from "../src/categories/wlepki-naklejki";
import { calculateWycinanieFolii } from "../src/categories/wycinanie-folii";
import { quoteVouchery } from "../src/categories/vouchery";
import { calculateDyplomyEko } from "../src/categories/dyplomy";
import { buildBroszuryKey, quoteBroszury } from "../src/core/broszuryCennik";

// (d) Dowód „czytany przez natywny kalkulator": cena pod kluczem z klastra
// zmienia wynik wyceny. Seed w localStorage (stub) jak w testach kategorii.
describe("(d) natywny kalkulator czyta klucze klastrów pominiętych w ostrzeżeniu", () => {
  let storage: Record<string, string> = {};
  beforeEach(() => {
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
  });
  afterEach(() => {
    // resetPrices nakłada nadpisania z localStorage — najpierw czyścimy, żeby
    // cena z poprzedniego testu nie przeciekła do następnego.
    storage = {};
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  // Brak progu (np. Soft touch bez cen) kalkulator sygnalizuje wyjątkiem —
  // traktujemy to jako „brak ceny", żeby porównać z wyceną po dopisaniu klucza.
  function safeQuote(quote: () => number | null): number | null {
    try {
      return quote();
    } catch {
      return null;
    }
  }

  function differsWithKey(key: string, price: number, quote: () => number | null): void {
    const before = safeQuote(quote);
    setPrice(`defaultPrices.${key}`, price);
    const after = safeQuote(quote);
    expect(after, key).not.toBeNull();
    expect(after, key).not.toBe(before);
  }

  it("dyplomy/dyplomy-qty- (nowy próg)", () => {
    differsWithKey(
      "dyplomy-qty-7777",
      1234.56,
      () => calculateDyplomy({ qty: 7777, isSatin: false, express: false }).totalPrice
    );
  });

  it.each(["a5", "a6", "dl"])("ulotki-jed-%s- i ulotki-dwu-%s- (nowy próg)", (fmt) => {
    differsWithKey(
      `ulotki-jed-${fmt}-7777`,
      1234.56,
      () => quoteJednostronne({ qty: 7777, format: fmt.toUpperCase(), express: false }).totalPrice
    );
    differsWithKey(
      `ulotki-dwu-${fmt}-7777`,
      1234.56,
      () =>
        quoteUlotkiDwustronne({ qty: 7777, format: fmt.toUpperCase(), express: false }).totalPrice
    );
  });

  it("wizytowki-85x55-matt_gloss- i wizytowki-90x50-softtouch- (nowy próg)", () => {
    differsWithKey(
      "wizytowki-85x55-matt_gloss-7777szt",
      1234.56,
      () =>
        quoteWizytowki({ format: "85x55", folia: "matt_gloss", qty: 7777, express: false })
          .totalPrice
    );
    differsWithKey(
      "wizytowki-90x50-softtouch-7777szt",
      1234.56,
      () =>
        quoteWizytowki({ format: "90x50", finish: "softtouch", qty: 7777, express: false })
          .totalPrice
    );
  });

  it.each([
    ["single", "normal"],
    ["single", "skladane"],
    ["double", "normal"],
    ["double", "skladane"],
  ])("zaproszenia-a6-%s-%s- (nowy próg)", (sides, fold) => {
    differsWithKey(
      `zaproszenia-a6-${sides}-${fold}-7777`,
      1234.56,
      () =>
        calculateZaproszeniaKreda({
          format: "A6",
          qty: 7777,
          sides: sides === "single" ? 1 : 2,
          isFolded: fold === "skladane",
          isSatin: false,
          isModigliani: false,
          express: false,
        }).totalPrice
    );
  });

  it("wlepki/wlepki-standard-folia- (fabryczny próg)", () => {
    differsWithKey(
      "wlepki-standard-folia-1-5",
      999.99,
      () => calculateWlepki({ groupId: "wlepki_standard_folia", area: 2, modifiers: [] }).totalPrice
    );
  });

  it("wlepki: dopisany niefabryczny próg NIE jest czytany (martwy)", () => {
    const quote = () =>
      calculateWlepki({ groupId: "wlepki_standard_folia", area: 2, modifiers: [] }).totalPrice;
    const before = quote();
    setPrice("defaultPrices.wlepki-standard-folia-999", 999.99);
    expect(quote()).toBe(before);
  });

  it("dyplomy: klucz bez liczby NIE jest czytany (martwy)", () => {
    const quote = () => calculateDyplomy({ qty: 7777, isSatin: false, express: false }).totalPrice;
    const before = quote();
    setPrice("defaultPrices.dyplomy-qty-abc", 1234.56);
    expect(quote()).toBe(before);
  });

  it("wycinanie-folii/wycinanie-folii-kolorowa (oba klucze)", () => {
    differsWithKey(
      "wycinanie-folii-kolorowa",
      999.99,
      () =>
        calculateWycinanieFolii({
          variantId: "kolorowa",
          widthMm: 1000,
          heightMm: 1000,
          express: false,
        }).totalPrice
    );
    differsWithKey(
      "wycinanie-folii-kolorowa-ponizej",
      999.99,
      () =>
        calculateWycinanieFolii({
          variantId: "kolorowa",
          widthMm: 500,
          heightMm: 500,
          express: false,
        }).totalPrice
    );
  });

  it("vouchery/vouchery-jed- (klucz bazowy w odwróconym formacie)", () => {
    differsWithKey(
      "vouchery-7777-jed",
      1234.56,
      () =>
        quoteVouchery({
          qty: 7777,
          sides: "single",
          satin: false,
          modigliani: false,
          express: false,
        }).totalPrice
    );
  });

  it("modifiers/__surcharge__ (definicja dopłaty)", () => {
    expect(getSurchargeDefinitions().map((s) => s.id)).not.toContain("e2e-doplata");
    setVariantDefinitions([buildSurchargeVariant("e2e-doplata", "Dopłata", ["ulotki"])]);
    expect(getSurchargeDefinitions().map((s) => s.id)).toContain("e2e-doplata");
  });

  // Pozostałe natywne prefiksy kategorii z NATIVE_ANY_QTY_CONFIRMED_CATEGORIES
  // (subgroupWarnings.ts) — każdy musi czytać dowolną nową ilość.
  it.each(["A5", "A4", "A3"] as const)("dyplomy-eko-%s-qty- (nowy próg)", (format) => {
    differsWithKey(
      `dyplomy-eko-${format}-qty-7777`,
      1234.56,
      () => calculateDyplomyEko({ format, qty: 7777, isSatin: false, express: false }).totalPrice
    );
  });

  it.each(["a4", "a5", "dl"] as const)(
    "broszury-katalogi-kreda170-%s-12str- (nowy próg)",
    (format) => {
      differsWithKey(
        buildBroszuryKey("kreda170", format, 12, 7777),
        1234.56,
        () =>
          quoteBroszury({
            paper: "kreda170",
            format,
            pages: 12,
            qty: 7777,
            surchargeIds: [],
            express: false,
          }).totalPrice
      );
    }
  );

  it("ulotki-jed-a4- i ulotki-dwu-a4- (nowy próg)", () => {
    differsWithKey(
      "ulotki-jed-a4-7777",
      1234.56,
      () => quoteJednostronne({ qty: 7777, format: "A4", express: false }).totalPrice
    );
    differsWithKey(
      "ulotki-dwu-a4-7777",
      1234.56,
      () => quoteUlotkiDwustronne({ qty: 7777, format: "A4", express: false }).totalPrice
    );
  });

  it.each([
    ["85x55", "none"],
    ["85x55", "softtouch"],
    ["90x50", "none"],
    ["90x50", "matt_gloss"],
  ] as const)("wizytowki-%s-%s- (nowy próg)", (format, finish) => {
    differsWithKey(
      `wizytowki-${format}-${finish}-7777szt`,
      1234.56,
      () =>
        quoteWizytowki(
          finish === "softtouch"
            ? { format, finish: "softtouch", qty: 7777, express: false }
            : { format, folia: finish, qty: 7777, express: false }
        ).totalPrice
    );
  });

  it.each(["A6", "A5", "DL"])("zaproszenia kreda i satyna %s (nowy próg)", (format) => {
    for (const isSatin of [false, true]) {
      const prefix = isSatin ? "zaproszenia-satyna" : "zaproszenia";
      differsWithKey(
        `${prefix}-${format.toLowerCase()}-double-skladane-7777`,
        1234.56,
        () =>
          calculateZaproszeniaKreda({
            format,
            qty: 7777,
            sides: 2,
            isFolded: true,
            isSatin,
            isModigliani: false,
            express: false,
          }).totalPrice
      );
    }
  });
});
