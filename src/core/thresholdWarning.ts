/**
 * D-249 pkt 9: ostrzeżenie w Ustawieniach po zapisie / dodaniu progu. Jeśli WŁAŚNIE
 * zmieniony próg jest tańszy od mniejszej ilości albo droższy od większej w tej
 * samej grupie, zwraca zdanie „Sprawdź: …”. Dotyczy tylko kategorii z progami
 * KWOT ZA NAKŁAD (cena za całą ilość), nie cen za sztukę zależnych od zakresu.
 *
 * Czysta funkcja: nie czyta localStorage/GAS, nic nie zapisuje ani nie blokuje.
 */
import { formatPriceAlternative } from "./money";

interface ThresholdKey {
  group: string;
  qty: number;
}

/** Wzorce kluczy z progami kwot za nakład: [regex, indeks grupy, indeks ilości]. */
const THRESHOLD_KEY_PATTERNS: ReadonlyArray<{
  re: RegExp;
  group: (m: RegExpMatchArray) => string;
  qty: (m: RegExpMatchArray) => number;
  /** Ilość 1 w tej kategorii oznacza cenę ZA SZTUKĘ, nie kwotę za nakład. */
  skipQty1?: boolean;
}> = [
  {
    re: /^(zaproszenia(?:-satyna)?-[a-z0-9]+-(?:single|double)-(?:normal|skladane))-(\d+)$/,
    group: (m) => m[1],
    qty: (m) => Number(m[2]),
    skipQty1: true,
  },
  { re: /^(ulotki-(?:jed|dwu)-[a-z0-9]+)-(\d+)$/, group: (m) => m[1], qty: (m) => Number(m[2]) },
  { re: /^vouchery-(\d+)-(jed|dwu)$/, group: (m) => `vouchery-${m[2]}`, qty: (m) => Number(m[1]) },
  { re: /^(wlepki-szt-.+)-(\d+)$/, group: (m) => m[1], qty: (m) => Number(m[2]) },
  { re: /^dyplomy-qty-(\d+)$/, group: () => "dyplomy", qty: (m) => Number(m[1]) },
  {
    re: /^(dyplomy-eko-[A-Za-z0-9]+)-qty-(\d+)$/,
    group: (m) => m[1],
    qty: (m) => Number(m[2]),
  },
  { re: /^(plakaty-duzy-canon-.+)-(\d+)$/, group: (m) => m[1], qty: (m) => Number(m[2]) },
  { re: /^(wizytowki-.+)-(\d+)szt$/, group: (m) => m[1], qty: (m) => Number(m[2]) },
  {
    re: /^(broszury-katalogi-[a-z0-9]+-[a-z0-9]+-\d+str)-(\d+)$/,
    group: (m) => m[1],
    qty: (m) => Number(m[2]),
  },
];

export function parseThresholdKey(key: string): ThresholdKey | null {
  for (const p of THRESHOLD_KEY_PATTERNS) {
    const m = key.match(p.re);
    if (!m) continue;
    const qty = p.qty(m);
    if (!Number.isFinite(qty) || qty <= 0) return null;
    if (p.skipQty1 && qty === 1) return null;
    return { group: p.group(m), qty };
  }
  return null;
}

/**
 * @param prices   ceny PO zmianie (klucz → kwota)
 * @param changedKeys klucze, które WŁAŚNIE się zmieniły (nie cały stan)
 * @returns zdanie „Sprawdź: …” albo null, gdy nic do zgłoszenia
 */
export function describeThresholdWarning(
  prices: Readonly<Record<string, number | null | undefined>>,
  changedKeys: readonly string[]
): string | null {
  const byGroup = new Map<string, Array<{ qty: number; price: number }>>();
  for (const [key, value] of Object.entries(prices)) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    const parsed = parseThresholdKey(key);
    if (!parsed) continue;
    const list = byGroup.get(parsed.group) ?? [];
    list.push({ qty: parsed.qty, price: value });
    byGroup.set(parsed.group, list);
  }
  for (const list of byGroup.values()) list.sort((a, b) => a.qty - b.qty);

  const issues: string[] = [];
  const seen = new Set<string>();
  for (const key of changedKeys) {
    const parsed = parseThresholdKey(key);
    const value = prices[key];
    if (!parsed || typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    const list = byGroup.get(parsed.group) ?? [];
    const lower = [...list].reverse().find((t) => t.qty < parsed.qty);
    const higher = list.find((t) => t.qty > parsed.qty);
    const mark = (text: string): void => {
      if (!seen.has(text)) {
        seen.add(text);
        issues.push(text);
      }
    };
    if (lower && value + 0.005 < lower.price) {
      mark(
        `${parsed.qty} szt. kosztuje mniej (${formatPriceAlternative(value)}) niż ${lower.qty} szt. (${formatPriceAlternative(lower.price)})`
      );
    }
    if (higher && value > higher.price + 0.005) {
      mark(
        `${parsed.qty} szt. kosztuje więcej (${formatPriceAlternative(value)}) niż ${higher.qty} szt. (${formatPriceAlternative(higher.price)})`
      );
    }
  }
  if (issues.length === 0) return null;
  const rest = issues.length - 1;
  return `Sprawdź: ${issues[0]}${rest > 0 ? ` oraz ${rest} innych` : ""}.`;
}

/** Klucze, których wartość różni się między stanem sprzed i po zapisie. */
export function changedPriceKeys(
  before: Readonly<Record<string, number | null | undefined>>,
  after: Readonly<Record<string, number | null | undefined>>
): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(after)) {
    if (before[key] !== value) out.push(key);
  }
  return out;
}
