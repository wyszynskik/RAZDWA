# PLAN — ostrzeżenie o niezaładowanych podgrupach

Diagnoza 16 pominiętych + 2 needs-review zweryfikowana czytaniem kodu (classifyVariantsIntoProducts, getAddablePrefixOptions,
kalkulatory kategorii). 14/16 pominiętych to natywne prefiksy wprost listowane w getAddablePrefixOptions (dyplomy-qty-,
ulotki-{jed|dwu}-{a5|a6|dl}- ×6, wizytówki foliowane/softtouch ×2, zaproszenia-a6-{single|double}-{normal|skladane}- ×4) —
rejestr dostaje wpis bez calcScheme przy "Dodaj nowy próg" do natywnego prefiksu (ustawienia.ts ~L6765), klasyfikator poprawnie
je odrzuca, klient liczy je natywnym kalkulatorem kategorii.

**Gap w proponowanym źródle prawdy:** `wlepki-standard-folia-` i `wycinanie-folii-kolorowa` to RÓWNIEŻ natywne, czytane klucze
(wlepki-naklejki.ts:85 overrideTiersWithStoredPrices; wycinanie-folii.ts:28 + prices.json factory) — ale NIE są w
getAddablePrefixOptions, bo te 2 kategorie dodają nowe pozycje przez formularz "Nowy materiał" (getCombinedMaterials), nie przez
ten picker. Filtr oparty wyłącznie na getAddablePrefixOptions + isVoucheryBaseKey + __surcharge__ zostawiłby je błędnie jako
"problem". __surcharge__ i vouchery-jed- (D-207) potwierdzone jak w diagnozie. `plakaty-ekonomiczne-a4-` (2 klucze różne
etykieta/widoczność) jedyny realny problem.

**Decyzja (właściciel):** drugi sygnał „natywny" = WSZYSTKIE klucze klastra są obecne w `getFactoryDefaultPricesMap()`
(orphanedPriceKeys.ts:116, źródło prawdy o fabrycznych kluczach z prices.json) — bez twardej listy prefiksów w kodzie. Klaster
natywny, gdy spełnia sygnał 1 (natywny prefiks z getAddablePrefixOptions / isVoucheryBaseKey / __surcharge__) LUB sygnał 2
(wszystkie klucze fabryczne). Jeden klucz dopisany przez admina w fabrycznym klastrze ⇒ sygnał 2 nieprawdziwy dla całego
klastra (nie ucina pojedynczych kluczy) — wtedy o losie klastra decyduje tylko sygnał 1.

**DoD filtra (uzupełnienie):**
1. `wlepki-standard-folia-` i `wycinanie-folii-kolorowa` → sygnał 2 prawdziwy (wszystkie klucze w getFactoryDefaultPricesMap) ⇒
   NIE problem, nie trafiają do ostrzeżenia.
2. `plakaty-a4-a3-plakaty-ekonomiczne-a4-` → sygnał 1 fałszywy (brak w getAddablePrefixOptions dla plakaty-a4-a3) i sygnał 2
   fałszywy (różne etykiety/widoczność oznaczają niejednoznaczny klaster — realny błąd danych, nie fabryczny stan) ⇒ JEST
   problem, zostaje w ostrzeżeniu z kluczami i instrukcją.
3. Test jednostkowy per klaster (pkt 2 z KROKÓW): `isNativeSkippedCluster(cluster, factoryPrices)` →
   `wlepki-standard-folia-` = true, `wycinanie-folii-kolorowa` = true, `plakaty-ekonomiczne-a4-` = false (zostaje w raporcie
   needs-review, nie w skipped — więc sygnał 2 sprawdzany tylko dla klastrów z `skipped`, nigdy dla `needsReview`, żeby nie
   zamaskować klastra, który klasyfikator już oznaczył jako niejednoznaczny).
