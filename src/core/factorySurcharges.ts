/**
 * D-232: rejestr fabrycznych dopłat i opcji doliczanych oraz logika „przywróć
 * usuniętą pozycję". Czysta logika bez DOM — używana przez sekcję „Dopłaty i
 * opcje fabryczne" w Ustawieniach i przez testy.
 *
 * Rejestr NIE zawiera cen: kwoty czytamy z `prices` (cennik), a jednostka jest
 * wzięta z użycia klucza w kalkulatorze (nie z etykiety, która bywa myląca).
 */
import { PROTECTED_RATE_KEYS, buildTombstoneKey, collectTombstonedKeys } from "./tombstones";

export type FactoryUnit =
  | "percent"
  | "pln"
  | "pln-szt"
  | "pln-m2"
  | "pln-cm"
  | "pln-cut"
  | "pln-page"
  | "pln-staple"
  | "pln-big";

export interface FactoryOption {
  key: string;
  unit: FactoryUnit;
  /** false = stawka papieru / EXPRESS: można edytować, nie można usunąć. */
  removable: boolean;
}

const UNIT_SUFFIX: Readonly<Record<FactoryUnit, string>> = {
  percent: "%",
  pln: " zł",
  "pln-szt": " zł/szt.",
  "pln-m2": " zł/m²",
  "pln-cm": " zł/cm",
  "pln-cut": " zł/cięcie",
  "pln-page": " zł/kartkę",
  "pln-staple": " zł/zszywkę",
  "pln-big": " zł/big",
};

const opt = (key: string, unit: FactoryUnit, removable = true): FactoryOption => ({
  key,
  unit,
  removable,
});

/**
 * Jednostki wg użycia w kalkulatorach: modifier-* i mocny klej to mnożniki
 * (ułamek → „+12%"), reszta to kwoty. Wlepki: arkusze/pojedyncze = fixed_per_unit
 * (zł/m²); banner-oczkowanie = fixed_per_unit (zł/m², mimo etykiety „za oczko").
 */
export const FACTORY_OPTIONS: readonly FactoryOption[] = [
  opt("modifier-druk-zadruk25", "percent"),
  opt("wlepki-modifier-mocny-klej", "percent"),
  opt("wlepki-modifier-arkusze", "pln-m2"),
  opt("wlepki-modifier-pojedyncze", "pln-m2"),
  opt("modifier-zaproszenia-rabat", "percent"),
  opt("modifier-satyna", "percent", false),
  opt("modifier-modigliani", "percent", false),
  opt("modifier-satyna-eko", "percent", false),
  opt("modifier-express", "percent", false),
  // D-231, reguła 2 — opcje doliczane (kwotowe, bez zmian).
  opt("druk-email", "pln"),
  opt("druk-label-sticker", "pln"),
  opt("druk-koszulka", "pln-szt"),
  opt("cad-klient-skladanie", "pln-szt"),
  opt("cad-nieformatowe-skladanie", "pln-m2"),
  opt("cad-paski-wzmacniajace", "pln-szt"),
  opt("cad-skanowanie", "pln-cm"),
  opt("cad-fold-a0plus", "pln-szt"),
  opt("cad-fold-a0", "pln-szt"),
  opt("cad-fold-a1plus", "pln-szt"),
  opt("cad-fold-a1", "pln-szt"),
  opt("cad-fold-a2", "pln-szt"),
  opt("cad-fold-a3", "pln-szt"),
  opt("cad-fold-a3l", "pln-szt"),
  opt("laminowanie-intro-gilotyna", "pln-cut"),
  opt("laminowanie-intro-trymer", "pln-cut"),
  opt("laminowanie-intro-broszurowanie", "pln-cut"),
  opt("laminowanie-intro-dziurkowanie-powyzej-20", "pln-page"),
  opt("laminowanie-intro-zszywanie", "pln-staple"),
  opt("laminowanie-intro-bigowanie", "pln-big"),
  opt("laminowanie-oprawa-twarda-rozszycie", "pln"),
  opt("laminowanie-oprawa-twarda-ponowne-zszycie", "pln"),
  opt("artykuly-plyty-cd", "pln-szt"),
  opt("banner-oczkowanie", "pln-m2"),
  opt("rollup-wymiana-labor", "pln"),
  opt("rollup-wymiana-m2", "pln-m2"),
];

/** Stawka papieru albo EXPRESS: edytowalna, ale bez ✕ (żaden papier nie znika). */
export function isProtectedRateKey(key: string): boolean {
  return PROTECTED_RATE_KEYS.includes(key);
}

/** Krótki tekst zamiast ✕ przy stawce, której nie wolno usunąć. */
export function protectedRateNote(key: string): string {
  return key === "modifier-express"
    ? "EXPRESS — można zmienić stawkę, nie można usunąć"
    : "Stawka papieru — można zmienić, nie można usunąć";
}

function trimNumber(value: number, digits: number): string {
  return value
    .toFixed(digits)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}

export function formatFactoryValue(unit: FactoryUnit, value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (unit === "percent") return `+${trimNumber(value * 100, 2)}%`;
  return `${value.toFixed(2).replace(".", ",")}${UNIT_SUFFIX[unit]}`;
}

/** Wartość z pola edycji: liczba > 0; % wpisywany jako procent, zwracany jako ułamek. */
export function parseFactoryInput(unit: FactoryUnit, text: string): number | null {
  const normalized = text.trim().replace(/\s/g, "").replace(",", ".");
  if (normalized === "") return null;
  const n = Number(normalized);
  if (!Number.isFinite(n) || n <= 0) return null;
  return unit === "percent" ? Number((n / 100).toFixed(6)) : n;
}

/** Jednostka wyświetlana przy polu wartości (% lub zł…). */
export function factoryInputUnitLabel(unit: FactoryUnit): string {
  return unit === "percent" ? "%" : UNIT_SUFFIX[unit].replace(/^ /, "");
}

/** Wartość do pola edycji: ułamek → procent. */
export function factoryValueToInput(unit: FactoryUnit, value: number): string {
  return unit === "percent" ? trimNumber(value * 100, 2) : trimNumber(value, 2);
}

/**
 * Klucze ORYGINALNE z nagrobkiem w `prices`, które spełniają `inScope` (zakładka
 * kategorii albo cała lista). Stawki chronione pomija już collectTombstonedKeys
 * (ich nagrobek jest ignorowany, więc nie są „usunięte").
 */
export function listRestorableKeys(
  prices: Record<string, unknown>,
  inScope: (key: string) => boolean
): string[] {
  return [...collectTombstonedKeys(prices)].filter((k) => inScope(k)).sort();
}

/** Przywrócenie = zdjęcie nagrobka (LIFT) + zapis wartości pod TYM SAMYM kluczem. */
export function restoreTombstonedKey(
  prices: Record<string, number | null>,
  key: string,
  value: number
): void {
  delete prices[buildTombstoneKey(key)];
  prices[key] = value;
}
