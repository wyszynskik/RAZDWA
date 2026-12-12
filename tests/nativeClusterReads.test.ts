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
});
