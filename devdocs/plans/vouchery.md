# Plan: Vouchery — rozmiar + materiał + zadruk, legenda jak Dyplomy

## Cel

Model rozmiar+materiał+zadruk, legenda wzorem Dyplomów, tytuł bez "A4",
usunięcie zbłąkanych podgrup A6 250g/350g.

## Schemat kluczy

- ODWRÓCONY: `vouchery-{qty}-{jed|dwu}` — `variantKeys.ts:139-142`
  ("reversed vs prefix order"); każdy call-site MUSI przejść przez ten
  match. Bulk-prefiksy `"vouchery-jed/dwu-"` też dopasowywane do tego
  formatu (`ustawienia.ts:1186-1189`). `sortVoucheryCategoryKeys`
  (`ustawienia.ts:2583-2586`) daje niepasującym kluczom `qty: Infinity` —
  prawdopodobny mechanizm klastra `vouchery-jed-*` w `needsReview`
  (niezweryfikowane uruchomieniem).
- Tytuł legendy na twardo z "A4" (`vouchery.ts:134-136`). Istniejące klucze
  `vouchery-{1..30}-{jed|dwu}` (`prices.json:3069-3096`) to qty, nie
  rozmiar/materiał. Podgrup "A6 250g/350g" NIE znaleziono — zob. Pytania.

## Pliki do zmiany

`variantKeys.ts` (case "vouchery"), `src/categories/vouchery.ts`, `src/ui/views/vouchery.ts`
(formularz+legenda), `ustawienia.ts` (lokalnie), `prices.json`.

## Ryzyko

Zmiana klucza na już odwróconym formacie — każdy call-site zgrepować i
zmienić razem (`[[feedback_grep_all_call_sites_when_wiring_shared_resolver]]`).

## Testy

Regresja starych `vouchery-N-jed/dwu`, macierz nowego schematu, tytuł bez "A4".

## Pytania do Karola

1. Gdzie renderują się podgrupy "A6 250g/350g" — nie znalazłem w kodzie.
2. Rozmiar: nowy wymiar klucza czy wybór nad kolumnami jak
   `[[project_wizytowki_deluxe_rozmiar_pr288]]`? Stare ceny qty-based jako
   fallback, czy pełne przejście na rozmiar+materiał?
