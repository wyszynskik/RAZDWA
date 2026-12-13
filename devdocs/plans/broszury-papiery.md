# Plan: wybór papieru w Broszurach/Katalogach (satyna 120g, kreda 170g, kreda 250g)

> **ZREALIZOWANE** w PR „Broszury: cennik papier × format × liczba stron × nakład” (gałąź `feat/broszury-cennik-papier`), decyzje w D-218 (`devdocs/DECYZJE.md`). Decyzje Karola z 2026-12-13 zmieniły plan: każdy papier ma własny cennik, liczba stron jest wymiarem ceny (klucz `broszury-katalogi-{papier}-{format}-{strony}str-{nakład}`), stary schemat 12 kluczy został zastąpiony, a EXPRESS jest liczony po dopłatach. Poniżej plan bez zmian.

Status: PLAN do decyzji właściciela. Bez zmian w kodzie. Żadnych cen w tym dokumencie.

## 1. Obecny model kluczy i odczytu

- Klucz: `broszury-katalogi-{a4|a5|dl}-{1-50|51-100|101-200|201-500}` (`QTY_TIERS`, `getResolvedBroszuryTiers` w `src/ui/views/broszury-katalogi.ts`); progi dodane w Ustawieniach to pojedyncza liczba (`mergeStoredNumericTiers` w `src/core/compat.ts`, `max: null`). 12 kluczy fabrycznych w `src/config/prices.json` ma wartość 0.0, więc realne ceny są dziś tylko w nadpisaniach właściciela.
- Cena = cena/szt z przedziału × nakład, skokowo, bez interpolacji (`resolveTierPrice`, `performCalculation`). Liczba stron (`#bk-pages`) trafia tylko do opisu, nie do ceny (podpowiedź „Ceny dotyczą nakładu bez uwzględnienia liczby stron” w `ensureLegend`).
- Kolejność: baza + EXPRESS (`broszuryExpressCost`) → `applySurcharges` (`performCalculation`). Kategoria w `src/core/productCat.ts`: prefiks `broszury-katalogi-`, `newKeyPrefix` `broszury-katalogi-a4-`.

## 2. Warianty

- **(a) Osobna tabela per papier (format × papier × przedział).** Klucz z papierem PRZED formatem: `broszury-katalogi-{satyna120|kreda170|kreda250}-{a4|a5|dl}-{przedział}`, żeby nie wpaść pod prefiks `broszury-katalogi-a4-` (D-207). Migracja: 12 istniejących kluczy zostaje bez zmian i bez zmiany nazwy, jako tabela papieru domyślnego. Papier domyślny czyta stare klucze, a pozostałe papiery czytają swoje. Kreator w Ustawieniach (`newKeyPrefix`) potrzebuje kroku „papier”, a nagłówki sekcji i sortowanie grupują po papierze, potem po formacie (3 papiery × 3 formaty × 4 przedziały = 36 pozycji). Nagrobki D-216 działają per klucz: ✕ na `kreda250-a4-1-50` nie dotyka innych papierów. Dziś działa to przez `resolveStoredPrice` (wartość domyślna 0 daje „—”), a nie przez `tombstonedQuantities` w `compat.ts`: sufiks przedziału daje NaN, więc próg zostaje w legendzie jako „—”.
- **(b) Papier jako modyfikator % od obecnej tabeli.** Obecne 12 kluczy bez zmian (= papier bazowy) plus po jednym kluczu na papier niebazowy, np. `modifier-broszury-{papier}`. Nie używać wspólnego `modifier-satyna`, bo jest współdzielony między kategoriami (`productCat.ts`, wpis `modifiers`). Migracja: żadna, bo stare klucze to papier bazowy. Kreator: bez zmian w tabeli broszur, a stawki edytuje się w „Dopłatach globalnych”. Nagrobek D-216 na kluczu modyfikatora ma dawać „—” dla tego papieru, a nie stawkę z kodu. Wymaga to `resolveStoredPriceOrNull` (`compat.ts`), bo `resolveStoredPrice` przy nagrobku zwraca wartość domyślną z kodu.

## 3. Ciągłość (oba warianty)

- Opcje formatu A4/A5/DL (`#bk-format`) i liczby stron 8–64 (`#bk-pages`) zostają bez zmian. Żaden wariant nie usuwa istniejącej opcji ani klucza.
- Nowe pole „Papier” ma domyślnie papier, do którego należą dzisiejsze ceny. Klient, który nie zmieni papieru, dostaje dokładnie dzisiejszą cenę z tych samych 12 kluczy (D-111).

## 4. Rekomendacja

Wariant (a). Drukarnia zwykle wycenia papier osobnym cennikiem, a nie stałym %. Stare klucze zostają nietknięte jako papier domyślny, a ✕ i „—” działają per papier bez specjalnych przypadków. Jeśli właściciel potwierdzi, że różnica to stały %, wariant (b) jest tańszy w realizacji.

## 5. Ryzyka

- D-102: brak ceny wybranego papieru = „—” i blokada koszyka. Nigdy nie wracać po cichu do tabeli innego papieru.
- `resolveTierPrice` zwraca 0 przy braku progu. Dziś blokuje to dopiero `renderPriceResult`. Nowy kod papieru musi przejść przez ten sam strażnik, nie omijać go.
- D-111: stara cena działa tam, gdzie nie ma nowej. W planie dotyczy to tylko papieru domyślnego. To, że inne papiery bez cen dostają „—”, a nie stare ceny, wynika z D-102 i wymaga potwierdzenia (pytanie 2).
- D-207 (DO POTWIERDZENIA): klucz `broszury-katalogi-a4-satyna120-…` pasowałby do prefiksu `broszury-katalogi-a4-`. `mergeStoredNumericTiers` go dziś pominie (Number(sufiks) = NaN), ale panel i kreator przypisałyby go do A4. Stąd papier przed formatem w (a).
- EXPRESS jest liczony przed dopłatami globalnymi (`performCalculation`), a D-113 mówi: dopłaty, potem EXPRESS. Papier to „baza z papierem” w D-113, więc wchodzi przed EXPRESS i dopłaty. Samej kolejności EXPRESS nie zmieniamy w tym zadaniu.
- D-206: „Broszury: model nieustalony” i „wspólny mechanizm, nie kopia logiki”. Plan wymaga potwierdzenia, że to ma być model broszur.

## 6. Pytania do właściciela

1. Do którego papieru należą dzisiejsze ceny broszur (satyna 120g, kreda 170g czy kreda 250g)?
2. Czy pozostałe papiery mają osobny cennik (wariant a), czy dopłatę % od ceny bazowej (wariant b)?
3. Czy liczba stron ma kiedyś wpływać na cenę? Jeśli tak, wymiar papieru trzeba zaprojektować razem z nią.
4. Czy papier ma być tym samym materiałem co „Papier do kilku kategorii” (D-206/D-207), czy wyborem tylko dla broszur?
5. Czy kolejność EXPRESS → dopłaty w broszurach wyrównać do D-113 w osobnym PR?
