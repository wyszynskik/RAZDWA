import { isStoredPriceTombstoned, resolveStoredPrice } from "./compat";
import { formatPLN } from "./money";
import { resolveExpressRate } from "./modifiers";

/**
 * Formatuje stawkę ułamkową (0.2) jako procent dla etykiety klienta: "20".
 * Pokazuje miejsca po przecinku tylko gdy niezerowe (12.5% → "12,5",
 * 20% → "20", 7% → "7"), separator dziesiętny = przecinek (pl-PL). Zaokrągla
 * szum zmiennoprzecinkowy (0.2 * 100 === 20.000000000000004 → "20").
 */
export function formatRatePercent(rate: number): string {
  if (!Number.isFinite(rate)) return "0";
  const fixed = (rate * 100).toFixed(2);
  const trimmed = fixed.replace(/\.?0+$/, "");
  return trimmed.replace(".", ",");
}

/** Procent EXPRESS z AKTUALNEJ stawki (modifier-express) do etykiet i opisów pozycji (D-239). */
export function formatExpressPercent(rate: number = resolveExpressRate(0.2)): string {
  return formatRatePercent(rate);
}

/**
 * Formatuje stawkę kwotową (zł) dla etykiety klienta wg konwencji pieniężnej
 * aplikacji: dwa miejsca po przecinku, separator = przecinek (pl-PL). Sam jednostka
 * "zł" (oraz ewentualne "/m²") pozostaje literałem w szablonie — tu zwracamy tylko
 * liczbę (2 → "2,00", 10 → "10,00", 2.5 → "2,50"). Zaokrągla szum
 * zmiennoprzecinkowy do dwóch miejsc.
 */
export function formatRateFixed(rate: number): string {
  if (!Number.isFinite(rate)) return "0,00";
  return rate.toFixed(2).replace(".", ",");
}

/**
 * Ożywia statyczne etykiety procentowe w szablonach: dla każdego elementu z
 * atrybutem data-rate-key czyta żywą stawkę z tego samego klucza, co ścieżka
 * liczenia (resolveStoredPrice), i ustawia jego textContent na sformatowany
 * procent. Zmienia WYŁĄCZNIE prezentację — nie dotyka ceny. Wywoływać po
 * wstawieniu szablonu oraz w handlerze "prices-updated", żeby etykieta
 * aktualizowała się po zmianie stawki w panelu bez przeładowania.
 */
export function hydrateRateLabels(root: ParentNode): void {
  if (!root || typeof root.querySelectorAll !== "function") return;
  root.querySelectorAll<HTMLElement>("[data-rate-key]").forEach((el) => {
    const key = el.dataset.rateKey;
    if (!key) return;
    const parsedDefault = Number(el.dataset.rateDefault ?? "0");
    const def = Number.isFinite(parsedDefault) ? parsedDefault : 0;
    // D-232: opcja procentowa z trwałym ✕ — „—” zamiast literału z kodu (D-102).
    el.textContent = isStoredPriceTombstoned(key)
      ? "—"
      : formatRatePercent(resolveStoredPrice(key, def));
  });
  // D-239: wzmianki o EXPRESS w statycznych szablonach znikają po ✕ (bez „+0%” i „—”).
  const expressGone = isStoredPriceTombstoned("modifier-express");
  root.querySelectorAll<HTMLElement>("[data-express-only]").forEach((el) => {
    el.hidden = expressGone;
  });
  root.querySelectorAll<HTMLElement>("[data-rate-fixed]").forEach((el) => {
    const key = el.dataset.rateFixed;
    if (!key) return;
    const parsedDefault = Number(el.dataset.rateDefault ?? "0");
    const def = Number.isFinite(parsedDefault) ? parsedDefault : 0;
    // D-231: stawka z trwałym ✕ — „—" zamiast literału z kodu (D-102).
    el.textContent = isStoredPriceTombstoned(key)
      ? "—"
      : formatRateFixed(resolveStoredPrice(key, def));
  });
}

/**
 * Procent dopłaty za zadruk >25% do etykiet i rozbić (D-233): z klucza
 * modifier-druk-zadruk25 (tego samego, który czyta liczenie); po ✕ „—” (D-102).
 */
export function formatZadruk25Percent(): string {
  return isStoredPriceTombstoned("modifier-druk-zadruk25")
    ? "—"
    : formatRatePercent(resolveStoredPrice("modifier-druk-zadruk25", 0.5));
}

/**
 * Stawka do legendy: kwota albo „—" dla klucza z trwałym ✕ (D-231, D-102) —
 * nigdy literał z kodu. Wspólne dla legend Druku CAD i CAD Upload.
 */
export function formatRateOrDash(key: string, defaultValue: number): string {
  return isStoredPriceTombstoned(key) ? "—" : formatPLN(resolveStoredPrice(key, defaultValue));
}
