# Odbiór etapu grudniowego 2026-12

Stan: main `cbf85e42` (merge PR #356, D-250), sprawdzony 24.12.2026. Dokument nie zawiera cen, kluczy ani nazw pozycji klientki, tylko zagregowane liczby.

## Werdykt

**Etap do zamknięcia: NIE, dopóki deploy main jest czerwony.**

- Kod i kwoty są w porządku: bramki zielone, siatka kwot bez różnic bez decyzji.
- Deploy `cbf85e42` (GitHub Pages) nie przeszedł: padł job „Smoke tests”, więc krok deploy został pominięty. Na produkcji stoi więc stan z #355 (D-249), bez D-250.
- Przyczyną jest niestabilny spec e2e z #356, a nie zła kwota (szczegóły w punkcie „Znaleziony problem”).

## A. Stan etapu

| Prompt | PR   | Merge SHA  | Decyzja | Status w DECYZJE.md             |
| ------ | ---- | ---------- | ------- | ------------------------------- |
| 21     | #342 | `413456e4` | D-233   | OBOWIĄZUJE                      |
| 24     | #343 | `969538c1` | D-234   | OBOWIĄZUJE                      |
| 25     | #344 | `fa5ff785` | D-235   | OBOWIĄZUJE                      |
| 26     | #345 | `827e6c2b` | D-236   | brak linii „Status” w rejestrze |
| 27     | #346 | `1bfc8b32` | D-237   | brak linii „Status” w rejestrze |
| 23     | #347 | `129ed414` | D-238   | brak linii „Status” w rejestrze |
| 31     | #348 | `375bc69f` | D-243   | brak linii „Status” w rejestrze |
| 28     | #349 | `018705ec` | D-240   | OBOWIĄZUJE                      |
| 29     | #350 | `f851441b` | D-241   | OBOWIĄZUJE                      |
| 34     | #351 | `43f87f00` | D-245   | brak linii „Status” w rejestrze |
| 36     | #352 | `0324aa2c` | D-247   | OBOWIĄZUJE                      |
| 33     | #353 | `80243c5a` | D-244   | OBOWIĄZUJE                      |
| 32     | #354 | `de3aa855` | D-242   | brak linii „Status” w rejestrze |
| 38     | #355 | `3d819f44` | D-249   | OBOWIĄZUJE                      |
| 39     | #356 | `cbf85e42` | D-250   | OBOWIĄZUJE                      |

Wszystkie 15 PR-ów jest zmergowanych do main, numery decyzji zgadzają się z tytułami PR i nagłówkami w `devdocs/DECYZJE.md`. Prompty 22 (D-239), 35 (D-246), 37 (D-248) i 40 (D-251) są po odbiorze i nie są liczone jako braki.

## B. Regresja na main

- `npm run lint`: 0 błędów (403 ostrzeżenia, istniejące).
- `npm run typecheck`: OK.
- `npm run format:check`: OK (bez plików roboczych w repo).
- `npm test` (vitest): 192 pliki zielone, 5 pominiętych; 2551 testów zielonych, 6 pominiętych.
- `npm run build`: OK (podbicie cache cofnięte).
- Playwright, całość lokalnie: 344 testy, 339 zielonych, 3 czerwone, 2 pominięte. Port 8081 zajmował inny proces, więc użyto tymczasowego configu na porcie 8099 (niecommitowany).
  - Trzy czerwone osobno, `--repeat-each=5 --workers=1`: stabilność zależna od obciążenia (wyścig przemontowania widoku i nawigacji, timeout lokatora). Żaden z błędów nie dotyczy kwoty. Przyczyny źródłowej nie badano.
- CI main `cbf85e42`: „Push on main” zielone; „Deploy to GitHub Pages” **czerwone** (Smoke tests: 341 zielonych, 1 czerwony po retry, 2 pominięte; deploy pominięty). Poprzedni zielony deploy: `3d819f44` (#355).

### Znaleziony problem (nie zła cena)

- Spec `e2e/folia-modigliani-d250.spec.ts:70` („Zaproszenia Modigliani A6 100 szt.: formularz z EXPRESS = pozycja po EXPRESS w koszyku”).
- W CI padł na `:97` (oczekiwane kwota po EXPRESS, otrzymane 0), 2× z rzędu na main; w CI tego samego kodu przy PR #356 był zielony.
- Lokalnie: 0/5 błędów przy `--workers=1`, przy obciążeniu CPU 9/30 błędów na `:85` (kwota 0 zamiast > 0).
- Migawka strony przy błędzie: lista „Format” wróciła do „— wybierz format —”, papier i ilość zostały. Widok przemontował się w trakcie kolejnych `selectOption`/`fill`. Formularz pokazuje wtedy brak kwoty, a nie złą kwotę.
- Wniosek: niestabilność testu (wyścig z przemontowaniem widoku po EXPRESS, jak w D-242). Poprawka poza zakresem odbioru; wzorzec jak `fillFolia` w tym samym pliku (`expect(...).toPass`).

## C. Siatka kwot (246 opcji)

Baza porównawcza `fa5ff785` (stan po #344) kontra main, na cenniku fabrycznym i na kopii cennika klientki. Siatka jest liczona bez EXPRESS i bez dopłat.

- Kontrola harnessu: main na cenniku fabrycznym jest identyczny co do bajtu z `tests/fixtures/siatka-cen.txt`. Zmiana jednego wiersza w kopii zmienia siatkę (kontrola dodatnia), więc atrapa wczytuje kopię.
- Fabrycznie: **134 linie** różnią się (971 komórek), dokładnie jak w punkcie odniesienia z 24.12.
- Na kopii: **130 linii** różni się (962 komórki). Wszystkie należą do zbioru fabrycznego; brakujące 4 linie to Zaproszenia A6 jednostronne, które w kopii mają trwale usunięte progi (obie bazy liczą je tak samo).

| Rodzina            | Linie (fabr.) | Linie (kopia) | Decyzja       |
| ------------------ | ------------- | ------------- | ------------- |
| Zaproszenia        | 60            | 56            | D-249         |
| Plakaty WF         | 32            | 32            | D-249         |
| Ulotki             | 16            | 16            | D-249         |
| Bindowanie plastik | 16            | 16            | D-249         |
| Wlepki szt.        | 4             | 4             | D-249         |
| Duży Canon (kreda) | 4             | 4             | D-245         |
| Folia z oklejaniem | 2             | 2             | D-249 / D-250 |

Różnic bez decyzji: **0**. Kierunki zmian zgodne z decyzjami: Zaproszenia i Wlepki rosną powyżej ostatniego progu (cena sztuki × ilość), Plakaty WF (rabat 300+) i większość komórek Ulotek (interpolacja) tanieją, Folia powyżej 20 m² daje „—” (8 komórek) zamiast 0 zł.

Dodatkowo, testami (14 testów zielonych): `tests/expressDoplatyStale.test.ts`, `tests/zaproszenia-modigliani-express.test.ts`, `tests/siatkaCen.test.ts`. Poza siatką (nie objęte): OFFSET, Broszury. Broszury w kopii nie mają cen w formacie, który czyta kalkulator (czyta tylko papier × format × strony × nakład); osobno nie liczone.

## D. Przegląd cennika z kopii (tylko odczyt)

Szczegółowa lista z cenami jest poza repo (katalog roboczy odbioru). Liczby:

- Pozycji na liście porządków: 42, z tego zmieniających cenę dla klienta: 28.
- Pozycje do usunięcia ✕ bez zmiany kwot: 9 (kontrola: siatka 246 opcji przed i po usunięciu jest identyczna; zmiana wartości tych wierszy też nie zmienia siatki, a zmiana kontrolnego wiersza czytanego przez kalkulator zmienia ją).
- Ceny ujemne: 0. Puste lub zerowe ceny w pozycjach widocznych: tylko opisane na liście.
- Pary progów z cenami „większa ilość taniej”: 14 w 2 kategoriach, poza zamierzonym wyjątkiem z D-249. Pary typu ×10 lub /10: 0.
- Stare klucze plakatów (Mały Canon, ekonomiczne): 0. Zdublowanych podgrup i wariantów: 0.
- Dopłaty: 5 ma kategorie tylko w polu głównym, bez zapasowego zapisu (do sprawdzenia po zapisie cennika). Komunikat minimalnej ceny pokazuje kwotę poprawnie, bez klamer.
- 22 można puszczać: **TAK** (stawka EXPRESS większa od zera, brak znacznika `__deleted__modifier-express`).

## Znane ograniczenia

- Kreator: po dodaniu nowej podgrupy lista „Podgrupa” wraca na pierwszą pozycję, więc przed każdym „Dodaj” trzeba ją sprawdzić. Naprawia to prompt 35.
- Artykuły biurowe, Koperty A–G bez ceny: formularz pokazuje „0.00 zł” z napisem „Brak ceny — wycena indywidualna” i wyłączonym przyciskiem Dodaj, zamiast „—” (D-102). Kwota 0 nie trafia do koszyka. Powód: `src/categories/artykuly-biurowe.ts:95` (`resolveStoredPrice(..., 0)` zamienia brak ceny na 0), wyświetlanie w `:158`.
- Kreator dodawania produktów OFFSET: klientka ma poczekać z dodawaniem na poprawkę kreatora.

## Po etapie (kolejka)

1. EXPRESS ✕ (prompt 22) — pierwszy w kolejce.
2. Bezpieczny kreator (prompt 35).
3. Okno „Dodaj nową rzecz” (prompt 37).
4. Formaty z Ustawień w CAD Upload (prompt 40).
5. Koperty z EXPRESS: formularz nie mnoży, koszyk mnoży (decyzja Karola).
6. Broszury (cennik).
7. Ulotki wariant B.
8. CAD „+50%” i trymer do kluczy.
9. Kreator Solwentu z zakresami.
10. Wybór wielu gramatur.
11. Dwustronne w Voucherach.
12. 17. kolumna arkusza (nie jest potrzebna do działania dopłat, D-227).
13. Decyzja, co z otwartym PR #327 (stary dokument kontraktu).
14. Naprawa niestabilnego specu `folia-modigliani-d250` (wyżej), żeby odblokować deploy.
