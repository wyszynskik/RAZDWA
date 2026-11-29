# Plan przebudowy kreatora „Dodaj cenę / wariant" w Ustawieniach cen

**Status:** plan, do akceptacji właściciela. Zero zmian w `src/`, `tests/`, `e2e/`, `gas/` — ten PR dodaje wyłącznie ten dokument.
**Baza:** `origin/main` @ `dcd433af` (po PR #272).
**Cel biznesowy:** kreator w krokach 1–7 (Kategoria → Podgrupa → Nazwa wariantu → Materiał/gramatura → Ilość → Cena → Opis), który uniemożliwia błędne trafienie klucza, działa dla wszystkich kategorii (w tym powierzchniowych) i opisuje klucz spójnie we wszystkich widokach. Obecne kolumny arkusza mają wystarczyć — GAS tylko przechowuje, logika liczenia zostaje w kliencie.

**Metoda weryfikacji:** 7 niezależnych audytorów read-only (A–G) na `dcd433af` + osobny ślepy red-team, który dostał wyłącznie listę twierdzeń i potwierdzał/obalał je w kodzie. Wynik w sekcji [Weryfikacja](#weryfikacja). Twierdzenia red-team: **24/24 potwierdzone**, jedna korekta merytoryczna (próg ceny `< 0`, nie `≤ 0` — wbudowana poniżej).

---

## 1. Mapa kategorii i modeli wyceny

`BASE_PRICE_CATEGORIES` ma 23 pozycje (`src/core/productCat.ts:15-226`). Dla kreatora dzielą się na trzy modele wyceny:

### 1a. Model ilościowy (qty-based) — cena od progów ilości

`QUANTITY_BASED_CATEGORIES` (`src/core/variantKeys.ts:50-64`): `dyplomy`, `dyplomy-eko`, `vouchery`, `ulotki`, `zaproszenia`, `wizytowki`, `broszury-katalogi`, `plakaty-a4-a3`, `solwent`.
Cena liczona przez interpolację progów `getInterpolatedPrice(tiers, qty, "per-unit")` (D-110, `src/core/compat.ts`). Jednostka: sztuki. To jedyne kategorie, dla których kreator pokazuje tryb ceny relatywnej (`#new-price-mode`).

### 1b. Model powierzchniowy/długościowy — cena od m²/mb/wymiaru przez materiały dynamiczne

`DynamicMaterialCategoryId` (`src/core/dynamicMaterials.ts:40-53`): `banner`, `solwentPlakaty`, `foliaSzroniona`, `wycinanieFolii`, `canvasFramed`, `canvasUnframed`, `laminowanieFormat`, `laminowanieIntro`, `rollup`, `wlepkiM2`, `wlepkiSzt`, `dyplomyA4`, `dyplomyA5`.
Cena liczona z `getCombinedMaterials(categoryId)` → `MaterialTier { min, max|null, price }` (`dynamicMaterials.ts:212-216`, `84-88`). Drabina progów rekonstruowana z płaskich kluczy `{pricePrefix}-{materialId}-{suffix}` w `defaultPrices` (`dynamicMaterials.ts:16-21`). Materiał dynamiczny to zwykły `VariantDefinition` z zarezerwowanym `subcategoryPrefix === MATERIAL_ASSIGNMENT_PREFIX` (`dynamicMaterials.ts:226-228`) — round-trip przez `catalog.save` bez zmian GAS.

### 1c. Model nazwowy (name-mode) / natywne renderery

`artykuly`, `uslugi` (produkty gotowe, flat-per-unit), oraz kategorie z własnym rendererem kalkulatora (`druk-a4-a3`, `druk-cad`, `koperty`, `laminowanie`). `modifiers` to dopłaty globalne, nie lista produktów — wykluczone z kreatora.

### 1d. Źródło podgrup w kroku 2 i ryzyko pustej listy

Podgrupy w kreatorze pochodzą z `getAddablePrefixOptions()` (`ustawienia.ts:756-1046`) wzbogaconych o custom-subgroups tylko gdy `categorySupportsCustomSubgroups(id)`. `CUSTOM_SUBGROUP_CATEGORIES` (`ustawienia.ts:714-731`): `plakaty-a4-a3`, `artykuly`, `uslugi`, `druk-a4-a3`, `vouchery`, `wizytowki`, `dyplomy`, `dyplomy-eko`, `ulotki`, `zaproszenia`, `broszury-katalogi`, `solwent`. **Kategorie powierzchniowe `wlepki`, `wycinanie-folii`, `banner`, `canvas`, `folia`, `rollup`, `laminowanie` NIE są w tym zbiorze** — dla nich lista podgrup bywa pusta (szczegół w sekcji 2 i 4).

| Kategoria (id)                | Model                    | Jednostka       | Podgrupy w kreatorze  | Lista może być pusta? |
| ----------------------------- | ------------------------ | --------------- | --------------------- | --------------------- |
| dyplomy                       | ilościowy + papier       | szt / gramatura | prefixy + custom      | nie                   |
| dyplomy-eko                   | ilościowy                | szt             | prefixy + custom      | nie                   |
| vouchery                      | ilościowy                | szt             | prefixy + custom      | nie                   |
| ulotki                        | ilościowy                | szt             | prefixy + custom      | nie                   |
| zaproszenia                   | ilościowy                | szt             | prefixy + custom      | nie                   |
| wizytowki                     | ilościowy                | szt             | prefixy + custom      | nie                   |
| broszury-katalogi             | ilościowy                | szt             | prefixy + custom      | nie                   |
| plakaty-a4-a3                 | ilościowy (custom)       | szt             | custom (progi admina) | nie                   |
| solwent                       | ilościowy + powierzchnia | szt / m²        | prefixy + custom      | nie                   |
| banner                        | powierzchniowy           | m²              | materiały dynamiczne  | **tak**               |
| canvas                        | powierzchniowy           | m²              | materiały dynamiczne  | **tak**               |
| folia (szroniona)             | powierzchniowy           | m²              | materiały dynamiczne  | **tak**               |
| wlepki                        | powierzchniowy           | szt / m²        | materiały dynamiczne  | **tak**               |
| wycinanie-folii               | powierzchniowy           | mb/wymiar       | materiały dynamiczne  | **tak**               |
| rollup                        | powierzchniowy           | wymiar          | materiały dynamiczne  | **tak**               |
| laminowanie (Introligatornia) | mieszany                 | format/mb       | prefixy natywne       | częściowo             |
| druk-a4-a3                    | nazwowy natywny          | szt             | prefixy + custom      | nie                   |
| druk-cad                      | nazwowy natywny          | mb/format       | prefixy natywne       | częściowo             |
| artykuly                      | nazwowy                  | szt             | prefixy + custom      | nie                   |
| uslugi                        | nazwowy                  | usługa          | prefixy + custom      | nie                   |
| koperty                       | nazwowy natywny          | szt             | prefixy natywne       | —                     |
| modifiers                     | dopłaty globalne         | %               | wykluczone z kreatora | —                     |

---

## 2. Stan obecny kreatora i ryzyka błędnego trafienia klucza

Handler dodawania: `ustawienia.ts:5066-5393` (przycisk `#btn-add-row` `:4415`). Klucz powstaje z `buildUniqueQuantityKey` / `buildUniquePriceKey` (`variantKeys.ts:153-169`, `33-48`), `categoryId` z `#new-price-category`, `subcategoryPrefix` z `#new-price-prefix` lub — dla nowej podgrupy — z `buildUniqueSubgroupPrefix(resolveNewSubgroupBasePrefix(...))` (`ustawienia.ts:5195-5200`, `386-388`). Pola: `new-price-*` i `new-subgroup-*` (brak `new-variant-*`).

**Ryzyka potwierdzone w kodzie:**

- **R1 — pusta lista Podgrupa → osierocony klucz.** `getAddablePrefixOptions` dla `case "wlepki"` (`ustawienia.ts:891-895`) i `case "wycinanie-folii"` (`1012-1016`) zawiera tylko komentarz i `break`, zero `options.push`. Dociążenie custom tylko dla `categorySupportsCustomSubgroups` (`1042-1045`), którego te kategorie nie spełniają. Kategorie są jednak wybieralne w kroku 1 (`getAddableCategories` filtruje tylko `inne`/`modifiers`, `2047-2057`). Efekt: pusty `<select>`, a submit robi fallback `selectedPrefix = addPrefixSelect?.value || chosenCategory.newKeyPrefix || chosenCategory.prefixes[0] || "nowa-"` (`5074-5078`). Klucz ląduje pod `wlepki-standard-folia-` / `wycinanie-folii-kolorowa`, których kalkulator nie czyta (liczy z `getCombinedMaterials`) → **martwy klucz, ten sam wzorzec co „Mały Canon" z PR #272.**

- **R2 — cena ujemna / nieliczbowa cicho przepada.** `parsedPrice >= 0 ? parsedPrice : null` (`ustawienia.ts:5210`). `min="0"` (`4402`) jest bezczynne, bo przycisk ma `type="button"` i nie ma `<form>` (brak natywnej walidacji HTML5). Wartość `-10` → `null` („— do uzupełnienia") bez komunikatu. **Korekta red-team:** próg to `< 0` lub `NaN`; **cena `0` przechodzi jako `0`** — co koliduje z D-102 (zakaz pozycji 0 zł w koszyku), bo kreator pozwala wpisać 0, a blokada 0 zł działa dopiero w widoku kalkulatora.

- **R3 — przycisk „Dodaj" nigdy nie jest `disabled`.** `#btn-add-row` ma tylko deklarację (`4415`) i listener (`5066`); brak `.disabled =` (kontrast z `btn-delete-material` `5892-5907`, które taką logikę ma). Cała walidacja jest reaktywna po kliknięciu (`5131-5194`). Użytkownik nie wie z góry, czego brakuje.

- **R4 — drugi wpis materiału/gramatury cicho ginie.** `buildMaterialSizeOptionsFromInputs` zwraca tablicę długości ≤ 1 (`444-452`). UI nie potrafi stworzyć dwóch wpisów. Jeśli taki wpis powstanie (import/backup), przy pierwszym zapisie z panelu `propagateMaterialSizeOptionsToSiblings` (`464-474`, wywołanie `5307-5337`) nadpisze wszystkie progi podgrupy jednoelementową tablicą — drugi wpis znika trwale. Ścieżka liczenia ceny nigdy nie czyta `materialSizeOptions` (`dynamicSubgroups.ts:343-344`, `431`) — pole jest informacyjne.

- **R5 — placeholdery z Ulotek dla każdej kategorii.** Statyczne w HTML: `4349` „np. Ulotki kwadratowe", `4376` „np. 2000 szt.", `4407` „np. Ulotki A5 dwustronne 2000 szt.". `syncAddCategorySelection` zmienia tylko `textContent` etykiety (`3272-3276`), nigdy `.placeholder`. Dla kategorii powierzchniowych i name-mode sugerują zły format wpisu.

- **R6 — fuzzy-duplikat podgrupy tylko miękko ostrzegany.** `#new-subgroup-dupe-hint` (`4880-4899`) to niewiążący hint; admin może utworzyć konkurencyjną podgrupę, która trafi do „Pozostałe".

- **R7 — podgląd klucza znika bez wyjaśnienia.** `updateKeyPreview` ma trzy ciche `display="none"` (brak nazwy podgrupy `4904-4906`, brak ilości `4930-4932`, brak nazwy wariantu `4936-4938`) — admin widzi znikający podgląd, nie wie dlaczego.

- **R8 — brak podświetlenia nowego wiersza.** `_lastAddedKey` jest ustawiane (`5292`, deklaracja `597`), ale nigdzie nie odczytywane — martwa zmienna, brak CSS.

**Co już działa dobrze (nie ruszać):** idempotentny upsert duplikatu wariantu (`findExistingQuantityKey`/`findVariantBySignature` `5216-5225`); `trim()` na wszystkich wejściach (`4876-4878`, `5079-5084`); klucz techniczny nieedytowalny (budowany wyłącznie przez `buildUnique*Key`); `subcategoryPrefix` liczony `buildUniqueSubgroupPrefix` tylko dla nowej podgrupy, istniejąca = wybór z selecta (`5178-5207`, `4901-4913`).

---

## 3. Rozwiązania per krok kreatora 1–7

### Krok 1 — Kategoria

Bez zmian w źródle danych (`getAddableCategories`). Rekomendacja: po wyborze kategorii cały formularz dostosowuje etykiety/placeholdery/jednostkę do jej modelu (sekcja 1). Wybór kategorii nigdy nie jest pusty.

### Krok 2 — Podgrupa (lista nigdy pusta)

Problem: R1 (kategorie powierzchniowe). Opcje:

- **2A (rekomendacja):** dla kategorii powierzchniowych lista Podgrupa = materiały z `getCombinedMaterials(categoryId)` (ścieżka `MATERIAL_ASSIGNMENT_PREFIX`). Admin wybiera istniejący materiał jako „podgrupę" albo „+ Nowy materiał". Spójne z modelem 1b, zero zmian w liczeniu, round-trip bez GAS.
- **2B:** dodać te kategorie do `CUSTOM_SUBGROUP_CATEGORIES` z własną jednostką m²/mb. Ryzyko: generyczny mechanizm qty-based jest niekompatybilny z m² (D-206 potwierdza to dla plakatów) — odrzucone.
- **2C:** strażnik — w kroku 2 pokazać komunikat „Ta kategoria zarządza wariantami przez «Dodaj materiał»" + przycisk przejścia, a „Dodaj" w kreatorze zablokować.
  Rekomendacja: **2A** jako docelowe, **2C** jako natychmiastowy strażnik anty-błędowy (etap 1), żeby zlikwidować R1 zanim powstanie pełna ścieżka 2A (etap 2). Wybór między 2A a 2C to decyzja biznesowa → [pytanie P2](#8-pytania-do-właściciela).

### Krok 3 — Nazwa wariantu

Placeholder generowany z kategorii (R5), nie z Ulotek. Dla name-mode: „np. Teczka A4 z gumką"; dla powierzchniowych: „np. Folia holograficzna".

### Krok 4 — Materiał / gramatura (wielokrotny wybór + cena pochodna)

Cel: jak w Dyplomach — kilka gramatur (np. 200 i 250) liczonych z tej samej ceny, plus cena pochodna („satyna z kredy", precedens D-210).

- **Opcja 4A — wiele wpisów w `materialSizeOptions` jednego wariantu.** Odrzucona: cała ścieżka zapisu nadpisuje tablicę jednoelementową (R4), a liczenie i tak nie czyta `materialSizeOptions`. Wprowadzałaby ciche gubienie danych. Niezgodna z obecnym modelem.
- **Opcja 4B (rekomendacja) — kilka wariantów-rodzeństwa, jeden z ceną, pozostałe z `priceFormula`/`materialPriceFormula`.** Dokładnie model Dyplomów (jeden wariant na gramaturę, `dyplomyPaperTables.ts:73`) i materiałów dynamicznych. Zgodne z D-201 (interpolacja po gramaturze), D-110 (progi ilości), D-111 (nowa cena ma pierwszeństwo, stara działa gdzie nowej brak). Cena pochodna już ma żywy mechanizm.
- **Opcja 4C — nowa zagnieżdżona struktura cen.** Odrzucona: wymagałaby zmiany GAS i modelu (sprzeczne z celem „obecne kolumny wystarczą").

Cena pochodna — uogólnienie istniejących mechanizmów:

- Progi ilościowe: `priceFormula { baseCategoryId, basePrefix, op, value }`, liczona żywo w `resolveEntryPrice` (`productModel.ts:217-240`). Brak progu bazowego → `null` (`:230`). **Ochrona przed cyklem:** `if (baseVariant.priceFormula) return null` (`:231`), brak rekurencji (`208-211`).
- Materiały: `materialPriceFormula { baseMaterialId, op, value }` (`dynamicMaterials.ts:167-184`). **Ochrona przed cyklem:** `basePool` nigdy nie zawiera `formulaRows` (`:252`, `162-165`), two-pass.
- Zgodność D-105: stawka ceny pochodnej (np. satyna) pochodzi z klucza cennika (`modifier-satyna`, `satynaPricing.ts:4-5,38`), nigdy z mnożnika wpisanego na stałe — żadnego hardcode `1.12`.
- Zgodność D-102: wynik `≤ 0` → `null` („— do uzupełnienia"), nie 0 zł w koszyku.
- Zgodność D-113: cena pozycji = baza+papier → modyfikatory kategorii → dopłaty globalne; EXPRESS to warstwa koszyka. Cena pochodna działa na poziomie bazy, przed modyfikatorami — spójne.
- UI: brak ceny bazowej wyświetlany jako „—"; dropdown bazy filtruje warianty/materiały z własną formułą (`materialIdsWithFormula` `5485-5498`; `productModel.ts:212-214`), więc admin nie zbuduje łańcucha.

### Krok 5 — Ilość (jednostka zależna od kategorii)

Jednostka pokazywana, nie zgadywana: szt (ilościowe), m² (banner/canvas/folia/wlepki-m²), mb (CAD/wycinanie), wymiar (rollup). Źródło: model kategorii (sekcja 1). Walidacja: liczba całkowita dodatnia dla szt (`/^\d+$/` już jest, `5131-5161`).

### Krok 6 — Cena

Walidacja na blur: liczba `> 0` (D-102 — zero traktowane jako „do uzupełnienia", nie jako 0 zł), przecinek i kropka akceptowane (normalizacja przed `parseFloat`), `trim`. Wartość `< 0`/NaN/0 → czerwona ramka + komunikat zamiast cichego `null` (R2). Numeracja kroku przywrócona (dziś Cena bez numeru, `4400-4402`).

### Krok 7 — Opis (legenda)

Opcjonalny (D-108 — legenda nie zastępuje nazwy). Placeholder generowany z kroków 1–6, nie statyczny tekst o Ulotkach (R5). Numeracja kroku przywrócona.

---

## 4. UX anty-błędowy + makieta

Zasady (każda likwiduje konkretne ryzyko z sekcji 2, zgodna z D-106):

- Lista Podgrupa nigdy pusta (krok 2, R1).
- Placeholdery i etykiety per kategoria i model (R5).
- Numeracja ciągła 1–7 (dziś urywa się na 3).
- Walidacja: ilość i cena dodatnie, przecinek/kropka, `trim`, duplikaty podgrupy twardo (nie tylko hint — R6, D-106).
- Podgląd klucza zawsze widoczny; gdy niekompletny → „Uzupełnij: Ilość, Cena" zamiast zniknięcia (R7).
- Klucz techniczny nieedytowalny (już jest — nie regresować).
- „Dodaj" `disabled` z podaniem powodu w tooltipie, dopóki wymagane pola nie są poprawne (R3, D-106).
- Podświetlenie nowego wiersza po dodaniu (`.settings-row--just-added`, R8) + toast.

Makieta tekstowa:

```
┌─ Nowy wariant / produkt ──────────────────────────────┐
│ 1. Kategoria *        [ Wlepki / naklejki        ▾ ]  │
│ 2. Podgrupa *         [ — wybierz lub nowa —     ▾ ]  │
│    (gdy lista pusta → strażnik 2C:                    │
│     ⚠ „Ta kategoria zarządza wariantami przez         │
│       «Dodaj materiał» niżej”  [Przejdź →]            │
│     — krok pominięty, Dodaj zablokowany)              │
│ 3. Nazwa wariantu *   [ np. Folia holograficzna    ]  │
│    (placeholder zależny od kategorii, nie Ulotki)     │
│ 4. Materiał / gramatura (wielokrotny wybór)           │
│    [x] 200 g   cena bazowa                             │
│    [x] 250 g   = 200 g (ta sama cena)                 │
│    [ ] satyna  = kreda + modifier-satyna (pochodna)   │
│    + Dodaj materiał                                    │
│ 5. Ilość *            [ 500 ]  [ szt. ▾ ]             │
│    (jednostka z modelu kategorii, pokazana)          │
│ 6. Cena (zł) *        [ 1,08 ]                         │
│    (blur: > 0, przecinek/kropka; błąd → czerwona     │
│     ramka „Cena musi być liczbą > 0”, nie cichy null)│
│ 7. Opis (opcjonalnie) [ widoczny klientowi w cenniku ]│
│ Klucz: wlepki-folia-holograf-500szt-1                 │
│    (zawsze widoczny; niekompletny → „Uzupełnij: …”)   │
│ [ + Dodaj wariant ] (disabled + tooltip „Uzupełnij:   │
│   Ilość, Cena”; aktywny gdy 1,2,3,5,6 poprawne)       │
└───────────────────────────────────────────────────────┘
Po dodaniu: wiersz .settings-row--just-added (żółte tło 2 s) + toast „✓ Dodano: <klucz>”.
```

---

## 5. GAS — round-trip per pole

Fakt: repo `gas/Code.gs` `VARIANTS_HEADERS` ma **16 kolumn** (`:29-46`), reader czyta `row[0..15]` (`~495-527`), writer zapisuje 16 kolumn z `clearContent` + pełną podmianą (`628-662`). Wdrożona wersja wg właściciela ma **17 kolumn** (z `appliesToCategoryIds`). Poniższy wniosek rozumuje względem wdrożonego kontraktu 17 kolumn.

| Pole VariantDefinition       | Kolumna repo (16)                               | Round-trip     | Wniosek dla kreatora                                   |
| ---------------------------- | ----------------------------------------------- | -------------- | ------------------------------------------------------ |
| key                          | row[0]                                          | tak            | wystarcza                                              |
| categoryId                   | row[1]                                          | tak            | wystarcza                                              |
| subcategoryPrefix            | row[2]                                          | tak            | wystarcza                                              |
| subgroupLabel                | row[3]                                          | tak            | wystarcza                                              |
| label                        | row[4]                                          | tak            | wystarcza                                              |
| legend                       | row[5]                                          | tak            | wystarcza                                              |
| visibleInSettings/Calculator | row[6-7]                                        | tak            | wystarcza                                              |
| sortOrder                    | row[8]                                          | tak            | wystarcza                                              |
| createdAt/updatedAt          | row[9-10]                                       | tak            | wystarcza                                              |
| subgroupSortOrder            | row[11]                                         | tak            | wystarcza                                              |
| calcScheme                   | row[12]                                         | tak            | wystarcza                                              |
| materialSizeOptions          | row[13] (JSON całej tablicy, `644-645`/`520`)   | tak            | wystarcza — krok 4 (opcja 4B) nie potrzebuje zmian GAS |
| priceFormula                 | row[14] (JSON)                                  | tak            | wystarcza — cena pochodna progów                       |
| materialPriceFormula         | row[15] (JSON)                                  | tak            | wystarcza — cena pochodna materiałów                   |
| appliesToCategoryIds         | **brak w repo (16); row[16] we wdrożonym (17)** | tylko wdrożone | **patrz niżej**                                        |

Wniosek: **wszystkie pola potrzebne kreatorowi (kroki 1–7, w tym `materialSizeOptions`, `priceFormula`, `materialPriceFormula`) mieszczą się w kolumnach już obecnych w repo (16) i round-tripują w kodzie — bez zmiany `Code.gs`.** `appliesToCategoryIds` (materiał przypisany do wielu kategorii) wymaga 17. kolumny; wg właściciela wdrożona wersja ją ma, ale **z repo tego nie potwierdzę** — to pozycja do potwierdzenia ([P5](#8-pytania-do-właściciela)).

Dryf repo(16) vs wdrożone(17): wdrożenie kopii z repo gubiłoby `appliesToCategoryIds` przy każdym `catalog.save` (writer nie zapisuje, reader nie czyta). To ryzyko operacyjne, nie zadanie tego planu — ale deploy GAS musi iść z wdrożonej (17-kolumnowej) wersji, nie z repo.

---

## 6. Macierz weryfikacji end-to-end

Dla każdej kategorii sprawdzić łańcuch: (a) kreator pozwala dodać bez błędnego klucza, (b) klucz spójny, (c) render w Ustawieniach, (d) render w kalkulatorze, (e) wynik liczony poprawnie.

| Kategoria                                                          | Kreator | Klucz | Ustawienia | Kalkulator | Wynik | Uwaga                                                       |
| ------------------------------------------------------------------ | ------- | ----- | ---------- | ---------- | ----- | ----------------------------------------------------------- |
| ulotki/vouchery/zaproszenia/wizytowki/dyplomy/dyplomy-eko/broszury | 🟢      | 🟢    | 🟢         | 🟢         | 🟢    | qty-based działa                                            |
| plakaty-a4-a3                                                      | 🟢      | 🟢    | 🟢         | 🟢         | 🟢    | custom progi (po PR #272)                                   |
| solwent                                                            | 🟢      | 🟢    | 🟢         | 🟢         | 🟢    | mieszany                                                    |
| banner/canvas/folia/rollup                                         | 🔴      | 🔴    | 🔴         | 🟢         | 🟢    | pusta lista Podgrupa (R1); kalkulator liczy przez materiały |
| wlepki                                                             | 🔴      | 🔴    | 🔴         | 🟢         | 🟢    | R1 — osierocony klucz                                       |
| wycinanie-folii                                                    | 🔴      | 🔴    | 🔴         | 🟢         | 🟢    | R1 — osierocony klucz                                       |
| laminowanie (Introligatornia)                                      | 🟡      | 🟡    | 🟡         | 🟢         | 🟢    | prefiksy natywne, częściowo                                 |
| artykuly/uslugi                                                    | 🟢      | 🟡    | 🟢         | 🟢         | 🟢    | placeholder mylący (R5)                                     |

Jak testować:

- **vitest (jednostkowo):** czyste funkcje — `computeUnrenderedDeletableKeys` (istnieje), nowe: budowanie listy Podgrupa per kategoria (nigdy pusta), walidacja ceny (`> 0`, przecinek/kropka), generowanie placeholdera per model, rozwiązywanie ceny pochodnej (cykl → `null`, brak bazy → `null`).
- **e2e (Playwright):** per kategoria — dodaj wariant przez kreator, sprawdź że klucz renderuje się w Ustawieniach i w kalkulatorze, policz wynik; dla powierzchniowych sprawdź brak osieroconego klucza. Seed localStorage z sentinelem sessionStorage (wzorzec z `maly-canon-unrendered-delete.spec.ts`).

---

## 7. Etapy implementacji (PR-y)

Zasada: jeden PR = jedna sprawdzalna zmiana, od świeżego `origin/main`, właściciel merguje. Kolejność: najpierw higiena kreatora, potem kategorie powierzchniowe, wielokrotny wybór gramatur, cena pochodna; Broszury na końcu. Sprzątanie (sekcja 9) nigdy w tym samym PR co zmiana kreatora.

### Etap 1 — Higiena kreatora (anty-błąd, bez nowych modeli)

- **Zakres:** przycisk „Dodaj" `disabled` z tooltipem (R3); walidacja ceny `> 0` + przecinek/kropka + komunikat (R2, D-102, D-106); twardy blok duplikatu podgrupy (R6, D-106); podgląd klucza zawsze widoczny z komunikatem (R7); podświetlenie nowego wiersza (R8); placeholdery per kategoria (R5); strażnik 2C na pustą listę Podgrupa (R1 — natychmiastowe zatkanie osieroconego klucza).
- **Pliki:** `src/ui/views/ustawienia.ts`, CSS, `tests/`, `e2e/`.
- **Done:** nie da się dodać wariantu do kategorii powierzchniowej przez kreator (strażnik); cena ≤ 0 blokuje z komunikatem; „Dodaj" nieaktywny dopóki brak wymaganych pól.
- **Testy:** vitest (walidacja ceny, placeholder, strażnik), e2e (disabled→enabled, strażnik wlepki).
- **Bramki:** prettier/typecheck/lint/vitest/build/smoke.
- **Ryzyka:** niskie — brak zmian w liczeniu.
- **Zależności:** brak.
- **Przystanek:** właściciel sprawdza w Ustawieniach, że „Dodaj" jest nieaktywny bez ceny i że Wlepki/Wycinanie-folii kierują do „Dodaj materiał".

### Etap 2 — Kategorie powierzchniowe: realna ścieżka podgrup (opcja 2A)

- **Zakres:** krok 2 dla banner/canvas/folia/wlepki/wycinanie/rollup = materiały z `getCombinedMaterials` + „Nowy materiał"; zastępuje strażnik 2C z etapu 1.
- **Pliki:** `src/ui/views/ustawienia.ts`, `src/core/dynamicMaterials.ts` (tylko odczyt/adapter, bez zmiany liczenia), `tests/`, `e2e/`.
- **Done:** dodanie materiału przez kreator renderuje się w Ustawieniach i w kalkulatorze, bez osieroconego klucza.
- **Testy:** vitest — budowanie listy Podgrupa z `getCombinedMaterials` (nigdy pusta, poprawny `MATERIAL_ASSIGNMENT_PREFIX`); e2e — dodaj materiał w Wlepkach, sprawdź render w kalkulatorze Wlepek i brak wpisu w „Pozostałe".
- **Bramki:** jak Etap 1 (prettier/typecheck/lint/vitest/build/smoke).
- **Ryzyka:** średnie — dotyka współdzielonego `getCombinedMaterials` (wołanego przez kilka widoków kalkulatora); regresja renderu materiałów. Mitygacja: adapter tylko do odczytu, zero zmian w liczeniu; grep wszystkich call-site'ów `getCombinedMaterials` przed zmianą.
- **Zależności:** etap 1. **Blokuje:** [P2](#8-pytania-do-właściciela).
- **Przystanek:** właściciel dodaje testowy materiał w Wlepkach i widzi go w kalkulatorze Wlepek.

### Etap 3 — Wielokrotny wybór gramatur (opcja 4B)

- **Zakres:** krok 4 — kilka gramatur jako warianty-rodzeństwo z jedną ceną bazową; UI wielokrotnego wyboru; propagacja `materialSizeOptions` bez gubienia (naprawa R4 lub jawne ograniczenie do 1 z komunikatem).
- **Pliki:** `src/ui/views/ustawienia.ts`, `src/core/productModel.ts` (klaster progów, tylko jeśli potrzeba), `src/core/dyplomyPaperTables.ts` (weryfikacja `length===1`), `tests/`, `e2e/`.
- **Done:** 200 g i 250 g liczą się z tej samej ceny jak w Dyplomach; drugi wpis nie ginie przy zapisie.
- **Testy:** vitest — zapis wariantu z 2 gramaturami nie wywołuje cichego `propagateMaterialSizeOptionsToSiblings` gubiącego wpis; interpolacja D-201 po gramaturze bez zmian; e2e — dodaj 200 g i 250 g, sprawdź obie w kalkulatorze Dyplomów.
- **Bramki:** jak Etap 1.
- **Ryzyka:** wysokie — dotyka ścieżki zapisu `materialSizeOptions` i modelu Dyplomów (D-201 „interpolacji po gramaturze NIE zmieniać"). Mitygacja: testy liczbowe przed/po; żadnej zmiany w `getInterpolatedPrice`.
- **Zależności:** etap 1. **Blokuje:** [P3](#8-pytania-do-właściciela).
- **Przystanek:** właściciel sprawdza w Dyplomach i jednej kategorii powierzchniowej.

### Etap 4 — Cena pochodna uogólniona (satyna z kredy)

- **Zakres:** krok 4/6 — `priceFormula`/`materialPriceFormula` dostępne w kreatorze dla większej liczby kategorii (dziś tryb relatywny tylko qty-based); brak bazy → „—"; dropdown bazy filtruje formuła-nośne.
- **Pliki:** `src/ui/views/ustawienia.ts`, `src/core/productModel.ts` i `src/core/dynamicMaterials.ts` (tylko weryfikacja guardów cyklu, bez zmiany logiki), `tests/`, `e2e/`.
- **Done:** „satyna = kreda + modifier-satyna" (D-210) da się ustawić z kreatora dla wskazanych kategorii; cykl niemożliwy; stawka z cennika (D-105).
- **Testy:** vitest — cena pochodna liczona żywo przy zmianie bazy; cykl (A z B, B z A) → `null`; brak bazy → „—"; wynik ≤ 0 → `null` (D-102); e2e — ustaw satynę pochodną, zmień cenę kredy, sprawdź że pochodna nadąża w kalkulatorze.
- **Bramki:** jak Etap 1.
- **Ryzyka:** średnie — rozszerza dostępność trybu relatywnego; ryzyko zbudowania łańcucha. Mitygacja: istniejące guardy cyklu (`productModel.ts:231`, `dynamicMaterials.ts:252`) + filtr dropdownu bazy; zero zmian w samej formule liczenia.
- **Zależności:** etap 3. **Blokuje:** [P4](#8-pytania-do-właściciela).
- **Przystanek:** właściciel ustawia satynę pochodną i zmienia cenę kredy — pochodna nadąża.

### Etap 5 — Broszury i katalogi (ostatni)

- **Zakres:** model Broszur w kreatorze wg D-206/D-207 (po zabezpieczeniach kolizji nazwy z wbudowanym prefiksem „A4"/„A5"/„DL").
- **Pliki:** `src/ui/views/ustawienia.ts`, `src/categories/` (widok Broszur), `src/core/productCat.ts` (prefiksy, jeśli potrzeba), `tests/`, `e2e/`.
- **Done:** zależne od decyzji modelu Broszur (P1); nazwa podkategorii kolidująca z „A4"/„A5"/„DL" twardo blokowana (D-207, D-106).
- **Testy:** vitest — kontrola kolizji nazwy z wbudowanym prefiksem Broszur; e2e — dodaj wariant Broszur przez kreator, sprawdź render i wynik.
- **Bramki:** jak Etap 1.
- **Ryzyka:** wysokie — model nieustalony (D-206), zależny od decyzji właściciela; ryzyko kolizji kluczy. Mitygacja: nie zaczynać przed rozstrzygnięciem P1; zabezpieczenia D-207 jako warunek wejścia.
- **Zależności:** etapy 1–4. **Blokuje:** [P1, P6](#8-pytania-do-właściciela).
- **Przystanek:** właściciel akceptuje model Broszur przed wdrożeniem.

---

## 8. Pytania do właściciela (decyzje blokujące)

Nie rozstrzygam ich — przy każdym rekomendacja + uzasadnienie + który etap blokuje.

- **P1 — Model Broszur i katalogów.** D-206: „model nieustalony, czeka na klientkę". _Rekomendacja:_ ten sam mechanizm progów ilościowych + papier co Dyplomy (D-201), nie kopia logiki. _Uzasadnienie:_ D-206 wprost zakazuje kopiowania logiki Dyplomów, każe użyć wspólnego mechanizmu. _Blokuje:_ etap 5.
- **P2 — Kategorie powierzchniowe: podgrupa = materiał (2A) czy strażnik na stałe (2C)?** _Rekomendacja:_ 2A (podgrupa = materiał z `getCombinedMaterials`). _Uzasadnienie:_ spójne z modelem 1b, zero zmian GAS, likwiduje R1 docelowo zamiast tylko blokować. _Blokuje:_ etap 2.
- **P3 — Wielokrotny wybór gramatur: ile cen?** Czy 200 g i 250 g zawsze dzielą jedną cenę (jak Dyplomy D-201), czy mogą mieć własne? _Rekomendacja:_ domyślnie jedna cena z opcją nadpisania własną (wzorzec D-210: własne punkty nadpisują formułę). _Uzasadnienie:_ zgodne z żywym mechanizmem cen pochodnych, bez zmiany GAS. _Blokuje:_ etap 3.
- **P4 — Dla których kategorii włączyć cenę pochodną w kreatorze?** Dziś tryb relatywny tylko dla 9 qty-based. _Rekomendacja:_ rozszerzyć o kategorie powierzchniowe (materiały mają już `materialPriceFormula`), bez Artykułów/Usług. _Uzasadnienie:_ te kategorie mają gotowy mechanizm i guard cyklu; Artykuły/Usługi celowo bez dopłat (DECYZJE, „Dopłaty globalne — Artykuły i Usługi bez dopłat"). _Blokuje:_ etap 4.
- **P5 — Potwierdzenie 17. kolumny GAS.** Czy wdrożony `Code.gs` ma kolumnę `appliesToCategoryIds` (17)? Z repo (16) nie potwierdzę. _Rekomendacja:_ potwierdzić przed jakąkolwiek zmianą GAS; deploy zawsze z wdrożonej wersji, nie z repo. _Uzasadnienie:_ ochrona przed zgubieniem przypisań materiału do wielu kategorii. _Blokuje:_ nic w kreatorze (pola kreatora mieszczą się w 16), ale blokuje bezpieczny deploy GAS.
- **P6 — D-102 a cena 0.** Kreator dziś akceptuje cenę `0`. Czy `0` ma być twardo blokowane przy zapisie (jak sugeruje D-102), czy zapisywane jako „do uzupełnienia"? _Rekomendacja:_ blokować `0` i puste z komunikatem „— do uzupełnienia", spójnie z D-102/D-106. _Uzasadnienie:_ darmowa pozycja przez pomyłkę = realna strata (D-102). _Blokuje:_ etap 1 (walidacja ceny).

---

## 9. Rejestr porządków

Każda pozycja przypisana do etapu albo „poza zakresem". Sprzątanie jako osobne PR per kategoria, nigdy w PR ze zmianą kreatora.

| Pozycja                                                                                                                                   | file:line                               | Waga                    | Przypisanie                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------- | --------------------------------------------------------------------- |
| Puste `case "wlepki"`/`"wycinanie-folii"` bez `options.push` → osierocony klucz                                                           | ustawienia.ts:891-895, 1012-1016        | blokuje spójność        | Etap 1 (strażnik) → Etap 2 (docelowo)                                 |
| Placeholdery hardcode z Ulotek dla każdej kategorii                                                                                       | ustawienia.ts:4349, 4376, 4407          | blokuje spójność        | Etap 1                                                                |
| `_lastAddedKey` ustawiane, nigdzie nie odczytywane (martwe)                                                                               | ustawienia.ts:597, 5292                 | kosmetyka               | Etap 1 (podświetlenie wiersza)                                        |
| `newKeyPrefix: "wycinanie-folii-kolorowa"` bez myślnika końcowego (niespójne z wzorcem prefiksów)                                         | productCat.ts:111                       | kosmetyka/ryzyko klucza | Osobny PR porządkowy (wycinanie-folii)                                |
| D-105: satyna/EXPRESS hardcode w Ulotkach/Wizytówkach/Broszurach/Laminowaniu/CAD do wyrównania (`satynaPricing.ts` częściowo konsoliduje) | satynaPricing.ts:4-5, 38; DECYZJE D-105 | blokuje spójność        | Osobne PR per kategoria (poza kreatorem), DO POTWIERDZENIA właściciel |
| Pełny audyt martwego kodu/duplikatów per kategoria **niedokończony** (audytor G przerwany limitem sesji)                                  | —                                       | —                       | Poza zakresem — wymaga dokończenia przed PR-ami sprzątającymi         |

---

## Weryfikacja

7 audytorów read-only (A–G) na `dcd433af` + ślepy red-team (osobny agent, dostał wyłącznie 24 twierdzenia, bez rozumowania audytorów). Audytorzy A, D, E, G zostali dokończeni inline przez wątek główny po tym, jak ich subagenci przerwali pracę na limicie sesji — fakty zweryfikowane tym samym rygorem (`git log` guard `dcd433af`, file:line z realnego kodu). Red-team: **24/24 potwierdzone**, jedna korekta merytoryczna (nr 13).

| #   | Twierdzenie                                                          | Werdykt     | file:line                                                                                                        |
| --- | -------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | plakaty-a4-a3 prefixes = ["plakaty-duzy-canon-"]                     | CONFIRMED   | productCat.ts:69                                                                                                 |
| 2   | QUANTITY_BASED_CATEGORIES = 9 kategorii                              | CONFIRMED   | variantKeys.ts:50-64                                                                                             |
| 3   | CUSTOM_SUBGROUP_CATEGORIES bez powierzchniowych                      | CONFIRMED   | ustawienia.ts:714-731                                                                                            |
| 4   | `case wlepki`/`wycinanie-folii` bez options.push                     | CONFIRMED   | ustawienia.ts:891-895, 1012-1016                                                                                 |
| 5   | Pusty select → fallback na newKeyPrefix (4-poziomowy)                | CONFIRMED   | ustawienia.ts:5074-5078                                                                                          |
| 6   | Powierzchniowe liczą przez getCombinedMaterials/MaterialTier         | CONFIRMED   | dynamicMaterials.ts:212-216, 84-88                                                                               |
| 7   | buildMaterialSizeOptionsFromInputs zwraca ≤1 wpis                    | CONFIRMED   | ustawienia.ts:444-452                                                                                            |
| 8   | Drugi wpis materialSizeOptions cicho usuwany przy zapisie            | CONFIRMED   | ustawienia.ts:3241, 464-474, 5307-5337                                                                           |
| 9   | Ścieżka ceny nie czyta materialSizeOptions                           | CONFIRMED   | dynamicSubgroups.ts:343-344, 431                                                                                 |
| 10  | priceFormula guard cyklu (null gdy base ma formułę)                  | CONFIRMED   | productModel.ts:231, 208-211                                                                                     |
| 11  | materialPriceFormula guard cyklu (basePool bez formulaRows)          | CONFIRMED   | dynamicMaterials.ts:252, 162-165                                                                                 |
| 12  | Tryb relatywny tylko qty-based; recompute nieżywy; priceFormula żywy | CONFIRMED   | ustawienia.ts:3288-3291, 4980-5031                                                                               |
| 13  | Cena ≤0/NaN → cichy null; min="0" bezczynne                          | **PARTIAL** | ustawienia.ts:5210, 4402, 4415 — **próg to `< 0`/NaN; cena `0` przechodzi jako `0`** (korekta wbudowana w R2/P6) |
| 14  | #btn-add-row nigdy disabled; walidacja reaktywna                     | CONFIRMED   | ustawienia.ts:5066, 5131-5194                                                                                    |
| 15  | \_lastAddedKey ustawiane, nieodczytywane                             | CONFIRMED   | ustawienia.ts:597, 5292                                                                                          |
| 16  | Placeholdery hardcode z Ulotek                                       | CONFIRMED   | ustawienia.ts:4349, 4376, 4407                                                                                   |
| 17  | gas/Code.gs = 16 kolumn, bez appliesToCategoryIds                    | CONFIRMED   | Code.gs:29-46; reader ~495-527; writer 628-653                                                                   |
| 18  | materialSizeOptions round-trip jako JSON całej tablicy               | CONFIRMED   | Code.gs:644-645, 520                                                                                             |
| 19  | appliesToCategoryIds = 17. pole schematu, brak w repo GAS            | CONFIRMED   | variantSchema.ts:65                                                                                              |
| 20  | Dyplomy: 1 wariant/gramatura, length===1; D-201                      | CONFIRMED   | dyplomyPaperTables.ts:73; dyplomy.ts:119-131                                                                     |
| 21  | viewSelfMountsSubgroups ISTNIEJE (obala trop Copilota)               | CONFIRMED   | variantKeys.ts:123; router.ts:307                                                                                |
| 22  | subcategoryPrefix liczony tylko dla nowej podgrupy                   | CONFIRMED   | ustawienia.ts:5178-5207, 4901-4913                                                                               |
| 23  | satynaPricing SATYNA_RATE_DEFAULT=0.12, czyta modifier-satyna        | CONFIRMED   | satynaPricing.ts:4-5, 38                                                                                         |
| 24  | D-210 satyna 200g = kreda × (1 + modifier-satyna)                    | CONFIRMED   | DECYZJE.md:183-189                                                                                               |

**Obalone tropy (z raportu Copilota):** „BRAK `viewSelfMountsSubgroups`" — REFUTED, funkcja istnieje (`variantKeys.ts:123`, użyta `router.ts:307`). Numery linii z Copilota przesunięte ~140 — plan używa linii zweryfikowanych na `dcd433af`.
