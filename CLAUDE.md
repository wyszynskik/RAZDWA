# RAZDWA — kalkulator cennika

TypeScript, build statyczny do docs/ (GitHub Pages), backend Google Apps Script w gas/. Interfejs i komunikaty po polsku.

## Komendy

- npm run lint | typecheck | format:check | test (vitest) | build
- npm run test:smoke (Playwright): tylko specy dotknięte zmianą

## Zasady

- Odpowiadaj po polsku, krótko. Raport końcowy max 15 linii.
- Duże pliki (ustawienia.ts ~340 KB, main.ts ~100 KB, laminowanie.ts, config/prices.json): nigdy nie czytaj w całości. Użyj grep -n i Read z offset/limit.
- Pracuj w podanym zakresie plików; nie zgaduj struktury repo.
- Nie zgaduj cen ani decyzji biznesowych. Brak ceny = "—" i blokada koszyka (D-102), nigdy 0,00 zł.
- Decyzje biznesowe: devdocs/DECYZJE.md (czytaj tylko wskazane D-xxx, przez grep).
- Nie zmieniaj istniejących wyników obliczeń bez polecenia. Zmiany lokalne i minimalne.
- Nie usuwaj istniejących komentarzy; nowe tylko gdy wyjaśniają "dlaczego".
- gas/Code.gs w repo jest nieaktualny względem wdrożenia: nie zmieniaj bez polecenia.
- docs/assets/app.js to wynik builda: nie edytuj ręcznie.
- ustawienia.ts i dynamicMaterials.ts to pliki o wysokim ryzyku konfliktów: zmieniaj tylko lokalnie i tylko w zakresie zadania.

## Standard PR

- Branch od świeżego origin/main, jeden PR na zadanie.
- Przed STOP: rebase na origin/main; lint, typecheck, format:check, test, build.
- STOP przed merge; nigdy nie merguj.
- Raport: co zmieniono, pliki, wyniki testów, SHA main.
