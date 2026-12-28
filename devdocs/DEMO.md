# Demo sprzedażowe

`npm run build:demo` tworzy `dist-demo/`: statyczną stronę dla fikcyjnej „Drukarni Przykładowej”.

- **Zapis:** build z `RAZDWA_ENV=demo` nie zna adresu arkusza (podany adres przerywa build). Zamówienia i PIN działają lokalnie, CSP blokuje połączenia poza własną domenę.
- **Ceny:** wymyślone, zapisane jako reguły w `scripts/demo-prices.mjs`. Cena powstaje z klucza pozycji i progu ilości, bez udziału prawdziwej kwoty, więc z demo nie da się odtworzyć cennika bazowego. Bez zmian zostają procenty (EXPRESS, satyna, zadruk) i mnożniki rabatów za ilość.
- **Nowa pozycja w cenniku:** bez reguły dostaje w demo „—”, a build wypisuje jej klucz. Zmiana kwoty wpisanej na stałe w HTML lub kodzie zatrzymuje build demo z nazwą pliku do poprawy.
- **Panel cen:** otwarty bez PIN-u, zmiany zostają w przeglądarce odwiedzającego.
- **Usunięte:** logo, analityka, link do dostawcy i protokół odbioru Raz Dwa.

## Publikacja

Wgraj zawartość `dist-demo/` na **inną domenę niż `wyszynskik.github.io`**. Aplikacja używa tych samych kluczy `razdwa_*` w localStorage, więc pod wspólną domeną demo nadpisywałoby ceny i koszyk aplikacji Raz Dwa.

Testy: `tests/demoPrices.test.ts`, `tests/demoEnv.test.ts`, `e2e/demo.spec.ts`.
