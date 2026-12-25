/**
 * Odczyt ilości wpisanej w kreatorze „Nowy wariant / produkt”. Jedna funkcja
 * dla podglądu, blokady, zapisu i Broszur (D-246). Czysta, bez DOM.
 */

export type QuantityParseResult = { ok: true; qty: number } | { ok: false; message: string };

const PLAIN = /^\d+$/;
const GROUPED = /^\d{1,3}(?:[ \u00a0\u202f\u2009]\d{3})+$/;
const UNIT_SUFFIX = /[ \u00a0\u202f\u2009]*szt\.?$/i;
const RANGE = /^\d+[ \u00a0\u202f\u2009]*[-–—][ \u00a0\u202f\u2009]*\d+$/;
const DECIMAL = /^\d+[.,]\d+$/;
const NEGATIVE = /^[-–−]\s*\d/;

export function parseQuantityInput(raw: string): QuantityParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, message: "Wpisz ilość." };
  const text = trimmed.replace(UNIT_SUFFIX, "").trim();
  if (!text) return { ok: false, message: "Wpisz poprawną ilość (np. 100)." };
  if (NEGATIVE.test(text)) return { ok: false, message: "Ilość musi być większa od zera." };
  if (RANGE.test(text)) {
    return { ok: false, message: "Wpisz jedną ilość, a nie zakres (np. 100)." };
  }
  if (DECIMAL.test(text)) {
    return {
      ok: false,
      message: "Ilość musi być liczbą całkowitą, bez kropki i przecinka (np. 1000).",
    };
  }
  if (!PLAIN.test(text) && !GROUPED.test(text)) {
    return { ok: false, message: "Wpisz poprawną ilość (np. 100)." };
  }
  const qty = Number(text.replace(/[    ]/g, ""));
  if (!Number.isSafeInteger(qty)) {
    return { ok: false, message: "Wpisz poprawną ilość (np. 100)." };
  }
  if (qty <= 0) return { ok: false, message: "Ilość musi być większa od zera." };
  return { ok: true, qty };
}
