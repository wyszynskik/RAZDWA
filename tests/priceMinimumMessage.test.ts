import { describe, expect, it } from "vitest";
import {
  PRICE_MINIMUM_DEFAULT_HINT,
  composePriceMinimumMessage,
  formatPriceMinimumMessage,
  previewPriceMinimumSentence,
  priceMinimumHintHasBraces,
  priceMinimumHintMax,
  splitPriceMinimumMessage,
} from "../src/core/priceMinimum";
import {
  PRICE_MINIMUM_MESSAGE_MAX,
  normalizePriceMinimumMessage,
} from "../src/core/dynamicSurcharges";
import { formatPLN } from "../src/core/money";

const M30 = formatPLN(30);
const M40 = formatPLN(40);

describe("komunikat minimum — program układa zdanie (D-242)", () => {
  it("znaczniki {kwota}, {liczba}, {30}, {30 zł} = aktualna kwota reguły, bez „zł zł”", () => {
    for (const t of ["{kwota}", "{liczba}", "{30}", "{30 zł}", "{liczba zł}", "{kwota} zł"]) {
      const out = formatPriceMinimumMessage(`Min to ${t}.`, 40);
      expect(out).toBe(`Min to ${M40}.`);
      expect(out).not.toMatch(/zł zł/);
      expect(out).not.toMatch(/[{}]/);
    }
  });
  it("pusta treść → samo pierwsze zdanie; własny tekst bez znaczników bez zmian", () => {
    expect(formatPriceMinimumMessage("", 30)).toBe(`Minimalna cena tej usługi to ${M30}.`);
    expect(formatPriceMinimumMessage("Cena od 30 zł wzwyż", 30)).toBe("Cena od 30 zł wzwyż");
  });
  it("zapis = pełne zdanie ze znacznikiem {kwota}; pusta podpowiedź = samo zdanie", () => {
    expect(composePriceMinimumMessage(PRICE_MINIMUM_DEFAULT_HINT)).toBe(
      "Minimalna cena tej usługi to {kwota}. Zwiększ ilość lub rozmiar."
    );
    expect(composePriceMinimumMessage("   ")).toBe("Minimalna cena tej usługi to {kwota}.");
  });
  it("zmiana kwoty 30 → 40 zmienia zdanie od razu (podgląd = komunikat)", () => {
    expect(previewPriceMinimumSentence(PRICE_MINIMUM_DEFAULT_HINT, 30)).toBe(
      `Minimalna cena tej usługi to ${M30}. Zwiększ ilość lub rozmiar.`
    );
    expect(previewPriceMinimumSentence(PRICE_MINIMUM_DEFAULT_HINT, 40)).toContain(M40);
    expect(previewPriceMinimumSentence("", 30)).toBe(`Minimalna cena tej usługi to ${M30}.`);
  });
  it("klamry w podpowiedzi są wykrywane", () => {
    expect(priceMinimumHintHasBraces("Dopisz {30}")).toBe(true);
    expect(priceMinimumHintHasBraces("Zwiększ ilość.")).toBe(false);
  });
  it("edycja: stara domyślna treść (z przecinkiem) → podpowiedź bez prefiksu i separatora", () => {
    const old = "Minimalna cena tej usługi to {kwota}, zwiększ rozmiar obszaru wycinania.";
    expect(splitPriceMinimumMessage(old, 30)).toBe("zwiększ rozmiar obszaru wycinania.");
  });
  it("edycja: zapis ze znacznikiem {30} / {30 zł} → reszta zdania", () => {
    expect(splitPriceMinimumMessage("Minimalna cena tej usługi to {30}. Zwiększ.", 30)).toBe(
      "Zwiększ."
    );
    expect(splitPriceMinimumMessage("Minimalna cena tej usługi to {30 zł}. Zwiększ.", 30)).toBe(
      "Zwiększ."
    );
  });
  it("edycja: własny tekst o innej budowie trafia w całości do podpowiedzi, bez klamer", () => {
    const hint = splitPriceMinimumMessage("Poniżej {kwota} nie realizujemy.", 30);
    expect(hint).toBe(`Poniżej ${M30} nie realizujemy.`);
    expect(priceMinimumHintHasBraces(hint)).toBe(false);
  });
  it("odczyt → edycja → zapis → odczyt nie podwaja zdania", () => {
    const stored = composePriceMinimumMessage(PRICE_MINIMUM_DEFAULT_HINT);
    const again = composePriceMinimumMessage(splitPriceMinimumMessage(stored, 30));
    expect(again).toBe(stored);
    const old = "Minimalna cena tej usługi to {kwota}, zwiększ rozmiar obszaru wycinania.";
    const once = composePriceMinimumMessage(splitPriceMinimumMessage(old, 30));
    expect(composePriceMinimumMessage(splitPriceMinimumMessage(once, 30))).toBe(once);
    expect(formatPriceMinimumMessage(once, 30)).toBe(
      `Minimalna cena tej usługi to ${M30}. zwiększ rozmiar obszaru wycinania.`
    );
  });
  it("limit znaków dotyczy całości: najdłuższa podpowiedź mieści się w zapisie", () => {
    const hint = "x".repeat(priceMinimumHintMax());
    const stored = composePriceMinimumMessage(hint);
    expect(normalizePriceMinimumMessage(stored)).toBe(stored);
    expect(Array.from(stored).length).toBeLessThanOrEqual(PRICE_MINIMUM_MESSAGE_MAX);
  });
});
