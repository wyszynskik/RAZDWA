/**
 * Zbiór docelowy „usuń cokolwiek": klucze cen i/lub warianty, które NIE
 * renderują się w ŻADNEJ zakładce panelu Ustawień — więc nie mają osiągalnego
 * przycisku ✕, mimo że żyją w `prices` i/lub w rejestrze `VariantDefinition`.
 *
 * Takie pozycje round-tripują w nieskończoność: „Zapisz cennik" serializuje
 * CAŁĄ mapę `prices` + wszystkie warianty (pełna podmiana na każdej warstwie —
 * localStorage, IndexedDB, arkusz GAS), więc pozycja, której nic nie usuwa z
 * mapy, wraca przy każdym zapisie. Kanoniczny przypadek: klucze
 * `plakaty-maly-canon-*`, które `filterPlakatyA4A3SettingsKeys` wycina z
 * renderu kategorii `plakaty-a4-a3` (wymaga wielkich `-A4-/-A3-`), a które są
 * zmatchowane do tej kategorii przez custom-subgroup wariantu — więc nie
 * trafiają też do syntetycznej zakładki „Pozostałe".
 *
 * Czysta funkcja: zależy wyłącznie od przekazanych zbiorów. `renderedKeys` ma
 * zawierać DOKŁADNIE to, co faktycznie renderują wszystkie zakładki (suma
 * `getCategoryKeys` po kategoriach z `getRenderedCategories` + prefiksy pustych
 * podgrup). `factoryKeys` chroni fabryczny `prices.json` — shipped-default
 * nigdy nie jest usuwalny tą ścieżką (offline fallback).
 */
import { isTombstoneKey } from "./tombstones";

export function computeUnrenderedDeletableKeys(
  priceKeys: readonly string[],
  variantKeys: readonly string[],
  renderedKeys: ReadonlySet<string>,
  factoryKeys: ReadonlySet<string>
): string[] {
  const candidates = new Set<string>([...priceKeys, ...variantKeys]);
  return [...candidates]
    .filter((key) => !renderedKeys.has(key) && !factoryKeys.has(key) && !isTombstoneKey(key))
    .sort((a, b) => a.localeCompare(b));
}
