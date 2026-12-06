# Plan: Zaproszenia — cennik jednostkowy (materiał × format × strony)

## Cel

4 materiały (Kreda 350g, Kreda 200g eko, Satyna 350g, Modigliani 260g) ×
formaty A6/A5/DL/15x15 (jedno/dwustronne) × winietka. Rabat -10% >100 szt.
jednego rodzaju/formatu. Minimalka 30 szt.

## Schemat kluczy (zweryfikowane grepem)

- `zaproszenia-kreda.ts:163-184`: tylko 2 bazy — `paperBase:"kreda"|"satyna"`.
  Modigliani = satyna + `modifier-modigliani` (multiplikator, linia 180-184),
  NIE osobna tabela. "Kreda 200g eko" bez odrębnej tabeli — gramatury w
  formularzu są etykietami, nie wymiarem ceny.
- Prefiks: `zaproszenia-satyna-*` (satyna/Modigliani) vs `zaproszenia-*`
  (kreda, linia 78). Klucz generyczny `{prefix}{qty}` (variantKeys.ts:139-178).
- Per-unit (D-212): klucz `{prefix}1` z ceną>0 przez `resolveStoredPrice` z
  IDB (tombstone short-circuit) — `[[project_zaproszenia_per_unit_pr280]]`.

## Pliki do zmiany

`src/categories/zaproszenia-kreda.ts`, `src/config/prices.json` (bez
seedowania cen — D-102), `src/ui/views/zaproszenia-kreda.ts`, `ustawienia.ts` (lokalnie).

## Ryzyko

Rabat -10%/minimalka 30 szt. to NOWE reguły (decyzja: modifier vs reguła
wbudowana). Migracja bez przeliczeń cen. "Winietka" bez miejsca w kodzie.

## Testy

Macierz materiał×format×strony (mock GAS, wzorzec testów Zaproszeń),
regresja kreda/satyna/Modigliani, test minimalki/rabatu.

## Pytania do Karola

1. "Kreda 200g eko" — nowa tabela cen czy etykieta przy istniejącej?
2. Rabat -10% >100 szt. — modifier globalny czy reguła wbudowana?
3. Minimalka 30 szt. — blokada UI czy komunikat informacyjny?
4. "Winietka" — format czy modifier jak Modigliani?
