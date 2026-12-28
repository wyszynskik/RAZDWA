/** Odczyt ceny wpisanej lub wklejonej w oknie „Dodaj nową rzecz” (D-248). Czysta, bez DOM. */

export type PriceParseResult = { ok: true; price: number } | { ok: false; message: string };

const SPACES = "[ \\u00a0\\u202f\\u2009]";
const CURRENCY = new RegExp(`${SPACES}*(?:zł|zl|pln)\\.?$`, "i");
const NUMBER = new RegExp(`^(\\d+|\\d{1,3}(?:${SPACES}\\d{3})+)(?:[.,](\\d{1,6}))?$`);
/** „1.000” i „1,000” mogą znaczyć tysiąc albo jeden — nie zgadujemy. */
const AMBIGUOUS = /^[1-9]\d{0,2}[.,]\d{3}$/;
const INVALID = "Wpisz cenę jako liczbę, np. 120,50.";

export function parsePriceText(raw: string): PriceParseResult {
  const text = raw.trim().replace(CURRENCY, "").trim();
  if (!text) return { ok: false, message: "Wpisz cenę." };
  if (AMBIGUOUS.test(text)) {
    const plain = text.replace(/[.,]/, "");
    return {
      ok: false,
      message: `Nie wiadomo, czy „${text}” to ${plain}, czy ${text.replace(/[.,]\d+$/, "")}. Wpisz tysiące bez kropki i przecinka.`,
    };
  }
  const m = text.match(NUMBER);
  if (!m) return { ok: false, message: INVALID };
  const price = Number(`${m[1].replace(new RegExp(SPACES, "g"), "")}${m[2] ? `.${m[2]}` : ""}`);
  if (!Number.isFinite(price) || price > Number.MAX_SAFE_INTEGER) {
    return { ok: false, message: INVALID };
  }
  if (price <= 0) return { ok: false, message: "Cena musi być większa od zera." };
  return { ok: true, price };
}
