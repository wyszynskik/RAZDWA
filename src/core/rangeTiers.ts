/**
 * Walidacja nowego zakresu w kategoriach zakresowych (prompt 17, część B):
 * Druk A4/A3, Solwent, Banner, Rollup, Folia szroniona. Czysta logika bez DOM i
 * bez zapisu — kreator woła ją PRZED jakąkolwiek mutacją, żeby nachodzący zakres
 * nie zapisał się jako martwy klucz (kalkulator i tak pomija nakładające się
 * zakresy, patrz appendStoredAdjacentRanges w compat.ts).
 *
 * Reguła „aktywny zakres" jest ta sama co w czytniku: klucz tej samej grupy w
 * kształcie `{prefiks}-{od}-{do}` / `{prefiks}-{od}+`, bez nagrobka. Zakres z
 * nagrobkiem nie blokuje (wolno go dodać ponownie).
 */
import { buildTombstoneKey } from "./tombstones";

/** Prefiks grupy zakresów (bez końcowego „-{od}…") per kategoria. */
const RANGE_GROUP_PREFIX: Readonly<Record<string, string>> = {
  "druk-a4-a3": "druk-(?:bw|kolor)-a[34]",
  solwent: "solwent-(?:150g|200g|115g|blockout-200g)",
  banner: "banner-(?:powlekany|blockout)",
  rollup: "rollup-\\d+x\\d+",
  folia: "folia-szroniona-(?:owv-)?(?:wydruk|oklejanie)",
};

interface ParsedRange {
  group: string;
  min: number;
  max: number | null;
}

function parseRangeKey(categoryId: string, key: string): ParsedRange | null {
  const prefix = RANGE_GROUP_PREFIX[categoryId];
  if (!prefix) return null;
  const match = new RegExp(`^(${prefix})-(\\d+)(?:-(\\d+)|(\\+))$`).exec(key);
  if (!match) return null;
  return {
    group: match[1],
    min: Number(match[2]),
    max: match[4] === "+" ? null : Number(match[3]),
  };
}

function overlaps(a: { min: number; max: number | null }, b: { min: number; max: number | null }) {
  return (
    a.min <= (b.max ?? Number.POSITIVE_INFINITY) && b.min <= (a.max ?? Number.POSITIVE_INFINITY)
  );
}

/** Czy klucz należy do rodziny zakresów kategorii (kształt `{grupa}-{od}-{do}` / `{od}+`). */
export function isRangeFamilyKey(categoryId: string, key: string): boolean {
  return parseRangeKey(categoryId, key) !== null;
}

/**
 * Czy prefiks (`{grupa}-`) jest grupą zakresów kategorii. Wpisanie w nią ilości
 * sztuk daje klucz `{grupa}-{ilość}`, którego czytnik zakresów nie czyta.
 */
export function isRangeGroupPrefix(categoryId: string, prefix: string): boolean {
  const group = RANGE_GROUP_PREFIX[categoryId];
  return Boolean(group) && new RegExp(`^(?:${group})-$`).test(prefix);
}

export type RangeKeyEvaluation = { ok: true } | { ok: false; message: string };

/**
 * `key` — klucz, który kreator ma zapisać; `prices` — mapa cen z panelu (wraz z
 * nagrobkami `__deleted__*`). Klucze spoza rodziny zakresów (inne kategorie,
 * inne kształty) przechodzą bez zmian — walidujemy wyłącznie zakresy.
 */
export function evaluateRangeKeyAddition(
  categoryId: string,
  key: string,
  prices: Record<string, unknown>,
  requireRangeShape = false
): RangeKeyEvaluation {
  const candidate = parseRangeKey(categoryId, key);
  if (!candidate) {
    // Tryb nazwy: klucz w grupie zakresów, który nie jest zakresem (np. „51+" → `-51`),
    // byłby cicho martwy — odrzucamy z komunikatem zamiast zapisywać.
    const prefix = RANGE_GROUP_PREFIX[categoryId];
    if (requireRangeShape && prefix && new RegExp(`^(?:${prefix})-`).test(key)) {
      return {
        ok: false,
        message:
          "Wpisz zakres jako dwie liczby całkowite, np. 11-20 (zakres otwarty z plusem nie jest dostępny w kreatorze).",
      };
    }
    return { ok: true };
  }

  const canonical =
    candidate.max === null ? `${candidate.min}+` : `${candidate.min}-${candidate.max}`;
  if (!key.endsWith(`-${canonical}`) || candidate.min < 1) {
    return {
      ok: false,
      message: "Zakres musi składać się z liczb całkowitych od 1 (np. 11-20), bez zer wiodących.",
    };
  }
  // Powyżej 50000 kalkulator czyta zakres jako otwarty ({od}+), więc taki klucz byłby martwy.
  if (candidate.max !== null && candidate.max > 50000) {
    return { ok: false, message: "Górna granica zakresu nie może przekraczać 50000." };
  }
  if (candidate.max !== null && candidate.max <= candidate.min) {
    return { ok: false, message: "W zakresie „do” musi być większe niż „od”." };
  }
  // Ten sam klucz już istnieje: to edycja ceny istniejącego zakresu, nie nowy zakres.
  if (key in prices && !(buildTombstoneKey(key) in prices)) return { ok: true };

  for (const existingKey of Object.keys(prices)) {
    if (existingKey === key) continue;
    const other = parseRangeKey(categoryId, existingKey);
    if (!other || other.group !== candidate.group) continue;
    if (buildTombstoneKey(existingKey) in prices) continue;
    if (overlaps(candidate, other)) {
      return {
        ok: false,
        message: "Ten zakres nakłada się z istniejącym progiem — wybierz wolny zakres.",
      };
    }
  }
  return { ok: true };
}
