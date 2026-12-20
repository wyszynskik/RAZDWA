# Plan E: trwałe usuwanie i dodawanie pozycji — kategorie bez znacznika

> **Status: ZREALIZOWANY (2026-12-20).** PR #312 (`resolveStoredPriceOrNull`), #329 (D-224: kategorie z progami), ten PR (D-231: pozycje płaskie, Plakaty WF, Druk A4/A3 dodatki i skan, Druk CAD, Laminowanie, Banner, Roll-up, Artykuły, Usługi, koperty). Broszury — nieaktualne po D-218 (klucz `{papier}-{format}-{N}str-{nakład}`). Dalej: `modifier-*` i etykiety (osobne zadanie). Treść poniżej to analiza wyjściowa, nie bieżący stan.

## Cel

Rozszerzyć mechanizm nagrobka `__deleted__` (D-211/D-214, wzorzec PR #279–#304)
na 13 kategorii spoza `TOMBSTONE_ALLOWED_CATEGORIES` i naprawić istniejącą
lukę D-102 w Canvas/Wycinanie folii (✕ wraca do ceny z kodu zamiast „—”).
Stan zweryfikowany na origin/main 1cee9768 (świeższy niż 076876e z briefu).

## 1. Kategoria → źródła progów → funkcja odczytu

| Kategoria         | Odczyt                                                                                                                                                                                                                                                                            | Wzorzec                                                                                                                 | Fabryczne klucze w `prices.json`         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| plakaty-wf        | `plakaty.ts:129` `resolveStoredPrice` w pętli tierów, `getInterpolatedPrice` (`plakaty.ts:331`)                                                                                                                                                                                   | **tier-array (bezpieczny)**                                                                                             | tak                                      |
| solwent           | `solwent-plakaty.ts:51,87` `overrideTiersWithStoredPrices`                                                                                                                                                                                                                        | **tier-array (bezpieczny, w pełni)**                                                                                    | tak                                      |
| folia             | `folia-szroniona.ts:29,57` `overrideTiersWithStoredPrices`                                                                                                                                                                                                                        | **tier-array (bezpieczny, w pełni)**                                                                                    | tak                                      |
| banner            | `banner.ts:30,48` `overrideTiersWithStoredPrices`; `banner-oczkowanie` L52 flat                                                                                                                                                                                                   | **tier-array** + 1 flat modifier                                                                                        | tak                                      |
| rollup            | `roll-up.ts:35,93` `overrideTiersWithStoredPrices`; `rollup-wymiana-labor/m2` L68-69 flat                                                                                                                                                                                         | **tier-array** + 2 flat stawki admina                                                                                   | tak                                      |
| wlepki            | `wlepki-naklejki.ts:85` `overrideTiersWithStoredPrices`, L238 `mergeStoredNumericTiers`                                                                                                                                                                                           | **tier-array (bezpieczny)**; LIFT już defensywnie wpięty (`ustawienia.ts:6721`)                                         | tak                                      |
| broszury-katalogi | `broszury-katalogi.ts:77,81` `resolveStoredPrice`(default 0)+`mergeStoredNumericTiers`                                                                                                                                                                                            | **tier-array**, fabryczne wartości = 0.0 (placeholder)                                                                  | tak (12× `0.0`)                          |
| laminowanie       | `laminowanie.ts:59` `overrideTiersWithStoredPrices` (materiały); L130-134 `resolveStoredPrice` flat „intro”                                                                                                                                                                       | mieszany: tier-array + **flat z kodowym fallbackiem**                                                                   | tak                                      |
| vouchery          | `vouchery.ts:29-30` `resolveStoredPrice(`vouchery-{qty}-jed/dwu`, tier.single/double)`                                                                                                                                                                                            | **flat z kodowym fallbackiem — ten sam bug co Canvas**                                                                  | tak                                      |
| druk-a4-a3        | **Główna ścieżka**: `compat-logic.ts:50,57,94,100` `calculateSimplePrint`/`calculateSimpleScan` — `pickTier` na TABELI STRON ZAKODOWANEJ W JS + `storedPrice`→`resolveStoredPrice` flat na cenę jednostkową. Dodatki: `druk-a4-a3-skan.ts:44,48,278` (naklejka/koszulka/podgląd). | **flat z kodowym fallbackiem**; zakres stron to struktura kodu (D-101) — usuwalna jest tylko CENA progu, nie sam zakres | tak                                      |
| druk-cad          | **Główna ścieżka**: `compat-logic.ts:153` `calculateCad`, `:183` `calculateCadFold`, `:195` `calculateWfScan` — flat `storedPrice`. Dodatkowo `druk-cad.ts:81,91` per format/mb.                                                                                                  | **flat z kodowym fallbackiem**, rozproszona na 3 funkcje w compat-logic.ts + druk-cad.ts                                | tak                                      |
| artykuly          | `artykuly-biurowe.ts:70,78` `resolveStoredPrice(canonicalKey, defaultValue)` per pozycja                                                                                                                                                                                          | **flat z kodowym fallbackiem**                                                                                          | tak (~16 pozycji)                        |
| uslugi            | analogiczny wzorzec `canonicalKey`                                                                                                                                                                                                                                                | **flat z kodowym fallbackiem**                                                                                          | tak (18 pozycji)                         |
| koperty           | `artykuly-biurowe.ts:87` `resolveStoredPrice(`koperty-{letter}`, 0)`                                                                                                                                                                                                              | flat, default **0** — już D-102-bezpieczny                                                                              | **brak** (0 wystąpień w `defaultPrices`) |

Canvas i Wycinanie folii (już w liście dozwolonych) mają dokładnie ten sam
„flat z kodowym fallbackiem” wzorzec przez `resolveStoredPrice` — to jest
źródło zgłoszonej luki (`tombstones.ts:74-86`, komentarz przy `canvas`).

## 2. Rodzina kluczy / czy D-214 wystarcza

- **koperty**: D-214 w pełni wystarcza — zero fabrycznych kluczy, nic do
  wskrzeszenia. Nie dodawać do `TOMBSTONE_ALLOWED_CATEGORIES`.
- **Pozostałe 13**: D-214 chroni tylko klucze NIEOBECNE w `prices.json`;
  każda ma realne fabryczne wpisy, więc bez znacznika ✕ wraca po pull/merge
  z arkuszem — potrzebują wpisu w `SUPPRESSED_KEY_FAMILIES` dokładnie jak
  Ulotki/Dyplomy. Dokładny regex (prefiks+sufiks) do wyprowadzenia grepem
  `prices.json` przy każdym PR — nie zgaduję go tu na pamięć.

## 3. Czy tłumienie da się zrobić w compat.ts zamiast per kategoria

Tak, częściowo już jest generyczne: `overrideTiersWithStoredPrices` /
`mergeStoredNumericTiers` / `mergeStoredQuantityTable` filtrują tombstonowany
wiersz z tablicy PRZED jakimkolwiek dalszym liczeniem — żadna z 7 kategorii
„tier-array” powyżej nie wymaga nowego kodu odczytu, tylko wpisu w
`SUPPRESSED_KEY_FAMILIES` + ewentualnego LIFT przy „Dodaj”.

Dla wzorca „flat z kodowym fallbackiem” (Canvas, Wycinanie folii, Vouchery,
Druk A4-A3, Druk CAD, Laminowanie-intro, Artykuły, Usługi) `resolveStoredPrice`
strukturalnie nie może dać „—”: zwraca `defaultValue` (literał z kodu) dla
klucza z nagrobkiem, nie `null`. **Proponowany jeden nowy helper w
compat.ts**, np. `resolveStoredPriceOrNull(key): number | null` (zwraca
`null` gdy klucz ma nagrobek LUB nie ma żadnego zapisanego nadpisania — bez
fallbacku z kodu), żeby naprawić Canvas/Wycinanie folii i objąć od razu
resztę tej grupy jednym mechanizmem, zamiast 8 osobnych łatek.

## 4. Czyszczenie rekordów IDB razem z pozycją

Handler ✕ (`ustawienia.ts:4256-4276`) już, niezależnie od kategorii, robi
`delete prices[key]` + `delete customPriceLabels[key]` +
`deleteVariantDefinition(key)` (`priceService.ts:718`) — materiały dynamiczne
(banner/rollup/folia/laminowanie/wlepki/solwent) SĄ `VariantDefinition`, więc
już są czyszczone; persystencja do IDB dopiero przy „Zapisz”, jak reszta
panelu. CAD „format” nie jest `VariantDefinition` — to czysto klucz ceny
(`druk-cad-{bw|kolor}-{fmt|mb}-{format}`), czyli objęty punktem 3, bez
nowego typu rekordu. Weryfikacja per PR: `tests/tombstones.test.ts` już ma
wzorzec na „zapisz → przeładuj → nie wraca”, rozszerzyć o IDB.

## 5. D-110 — interpolacja nie przeskakuje przez usunięty próg

Już poprawne dla ścieżki tier-array: `tombstonedQuantities` wycina punkt z
tablicy ZANIM `getInterpolatedPrice`/`pickTier` go zobaczą — usunięty próg
jest dla interpolacji tak, jakby nigdy nie istniał (zgodnie z D-110), a nie
punktem 0 zł ciągnącym krzywą do zera. Nie wymaga nowego kodu — tylko
potwierdzenia przy każdej kategorii, że jej odczyt faktycznie idzie przez
jeden z tych trzech helperów przed interpolacją.

## 6. Kolejność PR-ów (2-3 kategorie/PR) i macierz testów

1. **compat.ts**: `resolveStoredPriceOrNull` + fix Canvas/Wycinanie folii (luka już zgłoszona, bez rozszerzania listy kategorii).
2. solwent + folia (w pełni tier-safe, zero dodatkowego kodu odczytu).
3. banner + rollup (tier-safe; flat stawki admina — pyt. 2 niżej).
4. wlepki + broszury-katalogi (tier-safe, wlepki ma już defensywny LIFT).
5. plakaty-wf + laminowanie (tier-safe główna ścieżka + flat „intro” przez helper z PR 1).
6. vouchery + druk-a4-a3 (flat-fallback, helper z PR 1).
7. druk-cad + artykuly + uslugi (flat-fallback, do 3 kategorii).

Macierz testów per kategoria: {usuń fabryczny, usuń dodany lokalnie, dodaj
ponownie (LIFT)} × {po przeładowaniu strony, po „Pobierz ceny z arkusza”} =
6 scenariuszy, wzorem `tests/tombstones.test.ts`.

## 7. Pytania biznesowe

1. Fix Canvas/Wycinanie folii („—” zamiast ceny z kodu) ma dokładny odpowiednik w Vouchery, Druk A4-A3 (naklejka/koszulka), Druk CAD, Laminowanie „intro”, Artykuły, Usługi — rozszerzyć naprawę na wszystkie od razu w PR 1, czy oceniać kategorię po kategorii osobno?
2. Banner „oczkowanie” i Roll-up „wymiana” to stawki administracyjne, nie pozycja cennika per se (jak `modifier-*`) — ✕ na nich ma dawać nagrobek jak zwykły próg, czy zostają poza zakresem tego zadania?
3. Broszury-katalogi: fabryczne klucze mają dziś cenę 0.0 (placeholder „do uzupełnienia”) — po ✕ czy klient ma widzieć to samo „—” co dla nigdy-nie-wypełnionego progu, czy rozróżnienie „usunięte” vs „nieustawione” ma znaczenie?
4. Artykuły/Usługi: pozycja to pojedynczy wiersz nazwa+cena (nie próg ilości) — ✕ całej pozycji ma dawać nagrobek jak reszta, czy to inny przypadek wymagający osobnej decyzji?
