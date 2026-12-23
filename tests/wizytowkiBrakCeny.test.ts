/**
 * D-238: Wizytówki — walidacja ilości w silniku, rozpoznawalny błąd „brak ceny
 * rodzaju” (Foliowane/SoftTouch/DELUXE bez cen w cenniku) i procent EXPRESS w
 * opisie koszyka brany z aktualnej stawki.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  calculateBusinessCards,
  isWizytowkiNoPriceError,
  WizytowkiNoPriceError,
} from "../src/core/compat-logic";
import { quoteWizytowki } from "../src/categories/wizytowki-druk-cyfrowy";
import { resetPrices } from "../src/services/priceService";
import {
  buildDeluxeOptionsHint,
  buildStandardOptionsHint,
} from "../src/ui/views/wizytowki-druk-cyfrowy";

afterEach(() => {
  resetPrices();
  vi.unstubAllGlobals();
});

const std = (qty: number) =>
  calculateBusinessCards({ family: "standard", size: "85x55", lam: "noLam", qty });

describe("calculateBusinessCards — walidacja ilości (A)", () => {
  for (const bad of [Number.NaN, 0, -5, 33.5, Number.POSITIVE_INFINITY]) {
    it(`qty=${bad} → czytelny błąd, nie cena progu`, () => {
      expect(() => std(bad)).toThrow("Ilość musi być liczbą całkowitą co najmniej 1.");
    });
  }

  it("poprawne ilości liczą się bez zmian (clamp, interpolacja, cena/szt nad progiem)", () => {
    expect(std(1).total).toBe(65);
    expect(std(50).total).toBe(65);
    expect(std(75).total).toBe(70);
    expect(std(1000).total).toBe(290);
    expect(std(2000).total).toBe(580);
  });
});

describe("calculateBusinessCards — brak ceny rodzaju (A)", () => {
  it("Foliowane 85×55 bez cen → WizytowkiNoPriceError z nazwą rodzaju i rozmiaru", () => {
    let err: unknown;
    try {
      calculateBusinessCards({ family: "standard", size: "85x55", lam: "lam", qty: 50 });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(WizytowkiNoPriceError);
    expect(isWizytowkiNoPriceError(err)).toBe(true);
    expect((err as Error).message).toBe("Brak ceny dla rodzaju Foliowane (85×55) w cenniku.");
  });

  it("SoftTouch 90×50 bez cen", () => {
    expect(() =>
      calculateBusinessCards({
        family: "standard",
        finish: "softtouch",
        size: "90x50",
        lam: "lam",
        qty: 50,
      })
    ).toThrow("Brak ceny dla rodzaju SoftTouch (90×50) w cenniku.");
  });

  it("DELUXE bez cen: nazwa opcji, bez rozmiaru", () => {
    expect(() =>
      calculateBusinessCards({ family: "deluxe", deluxeOpt: "uv3d_softtouch", qty: 50 })
    ).toThrow("Brak ceny dla rodzaju DELUXE – UV 3D + SOFTTOUCH w cenniku.");
    expect(() =>
      calculateBusinessCards({ family: "deluxe", deluxeOpt: "uv3d_gold_softtouch", qty: 50 })
    ).toThrow("Brak ceny dla rodzaju DELUXE – UV 3D + ZŁOCENIE + SOFTTOUCH w cenniku.");
  });

  it("Foliowane nie bierze ceny ze Standard ani z innego rozmiaru", () => {
    expect(() =>
      quoteWizytowki({ format: "90x50", folia: "matt_gloss", qty: 50, express: false })
    ).toThrow(WizytowkiNoPriceError);
  });

  it("inne błędy (brak opcji DELUXE) nie są błędem braku ceny", () => {
    let err: unknown;
    try {
      calculateBusinessCards({ family: "deluxe", qty: 50 });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(Error);
    expect(isWizytowkiNoPriceError(err)).toBe(false);
  });
});

describe("opis koszyka — procent EXPRESS z aktualnej stawki (C)", () => {
  it("DELUXE: domyślnie +20%, przy 0.3 → +30%", () => {
    const base = { qty: 100, size: "85x55", express: true };
    expect(buildDeluxeOptionsHint(base)).toBe("100 szt, 85x55 mm, EXPRESS (+20%)");
    expect(buildDeluxeOptionsHint({ ...base, expressRate: 0.3 })).toBe(
      "100 szt, 85x55 mm, EXPRESS (+30%)"
    );
  });

  it("standard: ten sam format procentu; bez EXPRESS brak członu", () => {
    const base = { qty: 100, size: "90x50", paperLabel: "Kreda 350g", express: true };
    expect(buildStandardOptionsHint({ ...base, expressRate: 0.3 })).toBe(
      "100 szt, 90x50 mm, Kreda 350g, EXPRESS (+30%)"
    );
    expect(buildStandardOptionsHint(base)).toBe("100 szt, 90x50 mm, Kreda 350g, EXPRESS (+20%)");
    expect(buildStandardOptionsHint({ ...base, express: false })).toBe(
      "100 szt, 90x50 mm, Kreda 350g"
    );
  });

  it("foliowane: „folia mat/błysk” po papierze, przed EXPRESS i dopłatami (D-247)", () => {
    const base = { qty: 100, size: "85x55", paperLabel: "Kreda 350g", express: true };
    expect(buildStandardOptionsHint({ ...base, folia: "mat" })).toBe(
      "100 szt, 85x55 mm, Kreda 350g, folia mat, EXPRESS (+20%)"
    );
    expect(
      buildStandardOptionsHint({
        ...base,
        express: false,
        folia: "blysk",
        surchargeNames: "Dwustronne",
      })
    ).toBe("100 szt, 85x55 mm, Kreda 350g, folia błysk, Dwustronne");
  });

  it("bez folii opis identyczny jak dotąd (Standard, SoftTouch)", () => {
    const base = { qty: 100, size: "85x55", paperLabel: "Kreda 350g", express: false };
    expect(buildStandardOptionsHint(base)).toBe("100 szt, 85x55 mm, Kreda 350g");
    expect(buildStandardOptionsHint({ ...base, folia: undefined })).toBe(
      "100 szt, 85x55 mm, Kreda 350g"
    );
  });
});
