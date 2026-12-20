/**
 * Trwałe usunięcie wbudowanego (fabrycznego) progu/ceny: znacznik „nagrobek".
 *
 * PROBLEM
 * Fabryczne klucze cen wracają po każdym cyklu danych — „Zapisz cennik"
 * serializuje całą mapę i scala ją z fabryką przy starcie
 * (priceService.applyStorageOverrides) oraz po pull z arkusza
 * (catalogSync.applyCatalogState: `{ ...getDefaultPricesMap(), ...remotePrices }`).
 * Zwykły `delete prices[key]` znika przy najbliższym scaleniu. Dla zaproszeń
 * dochodzi drugie źródło: progi `zaproszeniaKreda.formats`/`satynaFormats`,
 * z których panel re-syntetyzuje wiersze w loadPrices.
 *
 * ROZWIĄZANIE
 * Zamiast usuwać klucz, dopisujemy OSOBNY klucz-znacznik do tej samej mapy
 * `defaultPrices`: `__deleted__<kluczOryginalny>`. To zwykła para klucz-cena,
 * więc przechodzi przez arkusz GAS bez nowej kolumny (readCennikAsObject /
 * _writeCennikRows filtrują tylko pusty KLUCZ, nie wzorzec). Prefiks
 * `__deleted__` nie pasuje do żadnego prefiksu kategorii w BASE_PRICE_CATEGORIES,
 * nie zawiera kropki (priceStoreSync.syncRecordToDefaultPrices odrzuca etykiety
 * z `.`), a isSafePathSegment go przepuszcza (nie jest w
 * {__proto__, prototype, constructor}).
 *
 * MODEL
 *  - buildTombstoneKey / isTombstoneKey / collectTombstonedKeys: czysta logika.
 *  - isTombstoneKey rozpoznaje znacznik WYŁĄCZNIE po prefiksie — wartość nie ma
 *    znaczenia (null też jest znacznikiem; arkusz zapisuje null jako pustą
 *    komórkę i odczytuje z powrotem jako null).
 *  - SUPPRESSION jest aktywna: każdy punkt odczytu „wszystkich kluczy" sam
 *    wycina otombstonowane oryginały (stripTombstonedOriginals), zamiast polegać
 *    na tym, że oryginał zniknął z mapy.
 *  - LIFT (zdjęcie znacznika) dzieje się WYŁĄCZNIE w jawnej akcji dodania ceny
 *    przez użytkownika (handler kreatora #btn-add-row / „Dodaj materiał"), bo
 *    fabryczny oryginał jest zawsze obecny w getDefaultPricesMap i „obecność
 *    oryginału" nie odróżnia re-add od fabrycznego resurrect.
 */

export const TOMBSTONE_PREFIX = "__deleted__";

/**
 * Kategorie, w których ✕ przy kluczu fabrycznym zapisuje znacznik zamiast
 * zwykłego delete. Lista = kategorie z progami (D-211, D-224) oraz pozycje
 * płaskie (D-231). `modifier-*` i etykiety nadal zwykły delete (poza zakresem).
 */
export const TOMBSTONE_ALLOWED_CATEGORIES: readonly string[] = [
  "zaproszenia",
  "ulotki",
  "dyplomy",
  "dyplomy-eko",
  "plakaty-a4-a3",
  "wizytowki",
  "canvas",
  "wycinanie-folii",
  // D-224: wszystkie pozostałe kategorie z progami ilościowymi/zakresami.
  "vouchery",
  "wlepki",
  "druk-a4-a3",
  "laminowanie",
  "solwent",
  "banner",
  "rollup",
  "folia",
  // D-231 (Plan E, reszta): pozycje płaskie i kategorie bez progów ilościowych.
  "plakaty-wf",
  "druk-cad",
  "artykuly",
  "uslugi",
  "koperty",
  // D-232: zakładka dopłat globalnych — tylko zadruk >25% i rabat Zaproszeń
  // (rodzina `modifiers` poniżej nie łapie stawek papieru ani EXPRESS).
  "modifiers",
];

/**
 * D-232: stawki, których NIE wolno usunąć ✕ — papier (satyna, Modigliani,
 * satyna eko) jest częścią ceny wybranego papieru, a EXPRESS ma checkbox w
 * każdym formularzu. Nagrobek takiego klucza w danych (np. z arkusza) jest
 * ignorowany w collectTombstonedKeys, więc stawka dalej się liczy i wiersz
 * zostaje w Ustawieniach.
 */
export const PROTECTED_RATE_KEYS: readonly string[] = [
  "modifier-satyna",
  "modifier-modigliani",
  "modifier-satyna-eko",
  "modifier-express",
];

export function isTombstoneAllowedForCategory(categoryId: string): boolean {
  return TOMBSTONE_ALLOWED_CATEGORIES.includes(categoryId);
}

const SUPPRESSED_KEY_FAMILIES: Readonly<Record<string, RegExp>> = {
  zaproszenia: /^zaproszenia-/,
  ulotki: /^ulotki-(?:jed|dwu)-[a-z0-9]+-\d+$/i,
  dyplomy: /^dyplomy-qty-\d+$/,
  "dyplomy-eko": /^dyplomy-eko-[A-Za-z0-9]+-qty-\d+$/,
  // Duży Canon: kreda (4 warianty) + satyna 200g (2 formaty), klucz
  // `plakaty-duzy-canon-{variantId}-{qty}`. Solwent m2/format (inny baseId:
  // "solwent"/"plakaty-wf") nie wchodzi — poza zakresem tej kategorii.
  "plakaty-a4-a3":
    /^plakaty-duzy-canon-(?:a4|a3)-(?:170-kreda-130-170|200-kreda-200|200-satyna-200)-\d+$/,
  // Standard (85x55/90x50 × none/matt_gloss/softtouch) + DELUXE (uv3d_softtouch,
  // uv3d_gold_softtouch) — obie rodziny idą przez mergeStoredQuantityTable,
  // więc jedna ✕ ma jednolite zachowanie w całej zakładce „Wizytówki".
  wizytowki:
    /^wizytowki-(?:(?:85x55|90x50)-(?:none|matt_gloss|softtouch)|deluxe_(?:uv3d_softtouch|uv3d_gold_softtouch))-\d+szt$/,
  // Canvas: KAŻDY próg jest płaskim kluczem przez resolveStoredPriceOrNull
  // (nie tablicą tiers) — tombstone daje `null` zamiast ceny z kodu. D-230
  // (decyzja Karola 2026-12-20): rozmiar stały i stawka „Własny rozmiar" z
  // nagrobkiem ZNIKAJĄ z wyboru w kalkulatorze i z legendy (nie „—"); gdy w
  // trybie nic nie zostaje — „Brak dostępnych rozmiarów" i blokada koszyka.
  // Wyjątek: `canvas-m2-unframed` („Sam wydruk") zostaje „—" (D-102).
  // Formaty z oprawą/bez oprawy (5 rozmiarów × 2 tryby), "Sam
  // wydruk" za m², i 3 stawki "Własny rozmiar" (ramka liczona tylko dla
  // "z oprawą" — nie ma "canvas-unframed-custom-border").
  canvas:
    /^canvas-(?:framed|unframed)-\d+x\d+$|^canvas-m2-unframed$|^canvas-framed-custom-(?:m2|border)$|^canvas-unframed-custom-m2$/,
  // Wycinanie z folii: 2 statyczne materiały (kolorowa, złoto/srebro), każdy
  // z 2 płaskimi kluczami próg "<1m²"/"≥1m²" przez resolveStoredPriceOrNull —
  // ten sam mechanizm "—"/D-102 co Canvas. Nowe (dynamicznie dodane)
  // materiały nie mają klucza legacy i nie wchodzą w tę rodzinę.
  "wycinanie-folii": /^wycinanie-folii-(?:kolorowa|zloto-srebro)(?:-ponizej)?$/,
  // D-224. Rodziny poniżej obejmują klucze progów (ilość/zakres); D-231 dodał
  // do nich opcje doliczane (banner-oczkowanie, rollup-wymiana-*). Dopłaty
  // `modifier-*` zostają zwykłym delete.
  // Vouchery: klucze bazowe kredy `vouchery-{qty}-{jed|dwu}` (D-207).
  vouchery: /^vouchery-\d+-(?:jed|dwu)$/,
  // Wlepki: tabele szt. `wlepki-szt-{tabela}-{qty}` + grupy m² `wlepki-{grupa}-{min}-{max}|{min}+`.
  wlepki:
    /^wlepki-szt-[a-z0-9-]+-\d+$|^wlepki-(?:obrys-folia|polipropylen|standard-folia)-(?:\d+-\d+|\d+\+)$|^wlepki-modifier-(?:mocny-klej|arkusze|pojedyncze)$/,
  // D-231: + zakresy skanowania (sąsiedni zakres, jak druk) i dodatki płaskie
  // (e-mail, naklejka A6, koszulka — reguła 2: opcja niedostępna).
  "druk-a4-a3":
    /^druk-(?:bw|kolor)-a[34]-(?:\d+-\d+|\d+\+)$|^skan-(?:auto|reczne)-(?:\d+-\d+|\d+\+)$|^druk-(?:email|label-sticker|koszulka)$|^modifier-druk-zadruk25$/,
  // D-231: + pozycje płaskie Introligatorni: usługi intro, oprawy, bindowanie
  // (stawki kodowane w widoku/laminowanie.ts, nie progi ilościowe).
  laminowanie:
    /^laminowanie-a[3-6]-(?:\d+-\d+|\d+\+)$|^laminowanie-(?:intro|oprawa|bindowanie)-[a-z0-9-]+$/,
  // D-231: rozmiary Plakatów WF (klucz płaski przez resolveStoredPriceOrNull).
  "plakaty-wf":
    /^plakaty-format-(?:120g|260g-satyna|180g-pp)-(?:formatowe|nieformatowe)-(?:\d+x\d+|rolka\d+)$/,
  // D-231: stawki statycznych formatów CAD (fmt/mb), składanie wg formatu i usługi
  // dodatkowe. Formaty dynamiczne (dodane kreatorem) nie wchodzą — zwykłe usunięcie.
  "druk-cad":
    /^druk-cad-(?:bw|kolor)-(?:fmt|mb)-(?:a3|a2|a1|a1plus|a0|a0plus|mb1067)$|^cad-fold-(?:a0plus|a0|a1plus|a1|a2|a3|a3l)$|^cad-(?:klient-skladanie|nieformatowe-skladanie|paski-wzmacniajace|skanowanie)$/,
  artykuly:
    /^artykuly-(?:(?:teczka|skoroszyt|segregator|koszulka|papier|pendrive|pudelko|plyty)-[a-z0-9-]+|dugopis|olowek)$/,
  uslugi: /^uslugi-[a-z0-9+-]+$/,
  koperty: /^artykuly-koperta-[a-z0-9-]+$/,
  solwent: /^solwent-(?:150g|200g|115g|blockout-200g)-(?:\d+-\d+|\d+\+)$/,
  // D-231: + oczkowanie (Banner) i stawki wymiany wkładu (Roll-up) — opcje
  // doliczane (reguła 2).
  banner: /^banner-(?:powlekany|blockout)-(?:\d+-\d+|\d+\+)$|^banner-oczkowanie$/,
  rollup: /^rollup-\d+x\d+-(?:\d+-\d+|\d+\+)$|^rollup-wymiana-(?:labor|m2)$/,
  // D-232: tylko dwa klucze z zakładki dopłat globalnych mają ✕ (zadruk >25% i
  // rabat Zaproszeń). Satyna/Modigliani/satyna eko/EXPRESS oraz modifier-dyn-*
  // (osobna ścieżka D-228) nie wchodzą.
  modifiers: /^modifier-(?:druk-zadruk25|zaproszenia-rabat)$/,
  folia: /^folia-szroniona-(?:owv-)?(?:wydruk|oklejanie)-(?:\d+-\d+|\d+\+)$/,
};

/**
 * Czy dla tego klucza istnieje tłumienie w warstwie odczytu. Tylko wtedy ✕
 * zapisuje znacznik i obiecuje trwałość; inne klucze tych samych kategorii
 * dostają zwykłe usunięcie.
 */
export function isTombstoneSuppressedKey(categoryId: string, key: string): boolean {
  const family = SUPPRESSED_KEY_FAMILIES[categoryId];
  return family ? family.test(key) : false;
}

export function buildTombstoneKey(originalKey: string): string {
  return `${TOMBSTONE_PREFIX}${originalKey}`;
}

/** Rozpoznaje znacznik wyłącznie po prefiksie, niezależnie od wartości. */
export function isTombstoneKey(key: string): boolean {
  return key.startsWith(TOMBSTONE_PREFIX);
}

/** Klucz oryginalny zakodowany w znaczniku albo null, gdy to nie znacznik. */
export function originalKeyFromTombstone(key: string): string | null {
  return isTombstoneKey(key) ? key.slice(TOMBSTONE_PREFIX.length) : null;
}

/** Czy `originalKey` został oznaczony znacznikiem w tej mapie. */
export function isTombstoned(prices: Record<string, unknown>, originalKey: string): boolean {
  return buildTombstoneKey(originalKey) in prices;
}

/** Zbiór kluczy ORYGINALNYCH oznaczonych znacznikiem w mapie. */
export function collectTombstonedKeys(prices: Record<string, unknown>): Set<string> {
  const out = new Set<string>();
  for (const key of Object.keys(prices)) {
    const original = originalKeyFromTombstone(key);
    if (original && !PROTECTED_RATE_KEYS.includes(original)) out.add(original);
  }
  return out;
}

/**
 * Zwraca NOWĄ mapę bez otombstonowanych kluczy oryginalnych. Znaczniki
 * (`__deleted__*`) zostają — muszą przeżyć zapis do arkusza. Czysta funkcja,
 * nie mutuje wejścia.
 */
export function stripTombstonedOriginals<T>(prices: Record<string, T>): Record<string, T> {
  const tombstoned = collectTombstonedKeys(prices);
  if (tombstoned.size === 0) return { ...prices };
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(prices)) {
    if (tombstoned.has(key)) continue;
    out[key] = value;
  }
  return out;
}
