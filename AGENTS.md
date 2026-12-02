# AGENTS.md — RAZDWA (kalkulator cennika)

TypeScript, build statyczny do docs/, backend Google Apps Script w gas/. Interfejs po polsku. Odpowiadaj po polsku, krótko.

## Gdzie co jest

- src/categories/: logika wyceny każdej kategorii (jeden plik na kategorię).
- src/ui/: widoki (views/), router.ts, main.ts; docs/categories/\*.html to szablony widoków.
- src/core/: wspólne helpery (compat.ts, pricing.ts, tombstones.ts, dynamicMaterials.ts, dynamicSurcharges.ts, categoryRegistry.ts).
- src/services/: priceService.ts, catalogSync.ts, orderExportService.ts (zapis i odczyt katalogu z arkusza).
- src/config/prices.json: ceny fabryczne. Bieżący cennik klienta jest w arkuszu Google, edytowany w Ustawieniach.
- devdocs/DECYZJE.md: decyzje biznesowe (D-xxx). Czytaj tylko wskazane przez grep.
- tests/ (vitest), e2e/ (Playwright).

## Zasady

- Nie zgaduj cen ani decyzji biznesowych. Brak ceny = "—" i blokada koszyka, nigdy 0,00 zł (D-102).
- Nie zmieniaj istniejących wyników obliczeń bez osobnego zadania. Zmiany lokalne i minimalne.
- Duże pliki (src/ui/views/ustawienia.ts, src/ui/main.ts, src/config/prices.json): nie czytaj w całości, użyj grep i zakresów linii.
- gas/Code.gs w repo jest nieaktualny względem wdrożenia: nie zmieniaj bez polecenia.
- Każda zmiana ma testy. Jeśli dane są niejednoznaczne, zadaj pytanie zamiast zgadywać.

## Jak dodać kategorię

Zarejestruj ją w src/core/categoryRegistry.ts, dodaj plik w src/categories/, widok w src/ui/views/, szablon w docs/categories/, test w tests/. Lista miejsc do aktualizacji jest długa: najpierw zrób plan i wypisz je grepem.

## Standard PR

Branch od świeżego origin/main, jeden PR na zadanie. Przed STOP: rebase, lint, typecheck, format:check, test, build. Nigdy nie merguj. Raport max 15 linii z SHA main.
