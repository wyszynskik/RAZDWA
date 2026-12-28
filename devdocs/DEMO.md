# Demo sprzedażowe

`npm run build:demo` tworzy `dist-demo/`: statyczną stronę dla fikcyjnej „Drukarni Przykładowej”.

- **Zapis:** build z `RAZDWA_ENV=demo` nie zna adresu arkusza (podany adres przerywa build). Zamówienia i PIN działają lokalnie, CSP blokuje połączenia poza własną domenę.
- **Ceny:** przeliczane przy buildzie z cennika bazowego (`scripts/demo-prices.mjs`). Procenty, minima i kilka stałych dopłat zostają. Przeliczenie jest odwracalne, więc nie chroni cennika bazowego jako tajemnicy.
- **Panel cen:** otwarty bez PIN-u, zmiany zostają w przeglądarce odwiedzającego.
- **Usunięte:** logo, analityka, link do dostawcy i protokół odbioru Raz Dwa.

## Publikacja

Wgraj zawartość `dist-demo/` na **inną domenę niż `wyszynskik.github.io`**. Aplikacja używa tych samych kluczy `razdwa_*` w localStorage, więc pod wspólną domeną demo nadpisywałoby ceny i koszyk aplikacji Raz Dwa.

Testy: `tests/demoPrices.test.ts`, `tests/demoEnv.test.ts`, `e2e/demo.spec.ts`.
