/**
 * D-249 pkt 9: ostrzeżenie w Ustawieniach po zapisie / dodaniu progu. Jeśli WŁAŚNIE
 * zmieniony próg jest tańszy od mniejszej ilości albo droższy od większej w tej
 * samej grupie, zwraca zdanie „Sprawdź: …”. Dotyczy tylko kategorii z progami
 * KWOT ZA NAKŁAD (cena za całą ilość), nie cen za sztukę zależnych od zakresu.
 *
 * Czysta funkcja: nie czyta localStorage/GAS, nic nie zapisuje ani nie blokuje.
 */
import { joinNeighbourIssues, neighbourIssues } from "./addItem/neighbourWarning";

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

export function parseThresholdKey(
  key: string,
  extraGroupPrefixes: readonly string[] = []
): ThresholdKey | null {
  // D-246 D: podgrupy własne liczone za całą ilość (klucz `{prefiks}{ilość}`) —
  // prefiksy przychodzą w parametrze, bo wiedzę o podgrupach ma wywołujący.
  for (const prefix of extraGroupPrefixes) {
    if (!key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    if (!/^\d+$/.test(rest)) continue;
    const qty = Number(rest);
    return Number.isFinite(qty) && qty > 0 ? { group: prefix, qty } : null;
  }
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
  changedKeys: readonly string[],
  extraGroupPrefixes: readonly string[] = []
): string | null {
  const byGroup = new Map<string, Array<{ qty: number; price: number }>>();
  for (const [key, value] of Object.entries(prices)) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    const parsed = parseThresholdKey(key, extraGroupPrefixes);
    if (!parsed) continue;
    const list = byGroup.get(parsed.group) ?? [];
    list.push({ qty: parsed.qty, price: value });
    byGroup.set(parsed.group, list);
  }
  for (const list of byGroup.values()) list.sort((a, b) => a.qty - b.qty);

  const issues: string[] = [];
  const seen = new Set<string>();
  for (const key of changedKeys) {
    const parsed = parseThresholdKey(key, extraGroupPrefixes);
    const value = prices[key];
    if (!parsed || typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    const list = byGroup.get(parsed.group) ?? [];
    for (const text of neighbourIssues(list, parsed.qty)) {
      if (!seen.has(text)) {
        seen.add(text);
        issues.push(text);
      }
    }
  }
  return joinNeighbourIssues(issues);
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
