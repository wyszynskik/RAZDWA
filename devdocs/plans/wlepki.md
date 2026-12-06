# Plan: Wlepki — wybór grupy w kreatorze + dodanie progu z walidacją

## Cel

W kreatorze: wybór istniejącej grupy m² lub tabeli sztukowej, dodanie progu
z walidacją, że nowy zakres nie nakłada się na istniejące.

## Stan faktyczny (zweryfikowane grepem)

- Dwa typy grup w kreatorze "Nowy materiał": `wlepkiM2`/"grupa m²",
  `wlepkiSzt`/"tabela szt" (`ustawienia.ts:358-359`). `case "wlepki"` w
  pickerze bulk-prefiksów jest PUSTY (linia 1067-1070) — nową grupę z
  progami startowymi dodaje się przez "Nowy materiał" +
  `btn-add-material-tier` (linia 4954/6239-6242); "wybierz ISTNIEJĄCĄ
  grupę i dodaj do niej próg" NIE jest tu widoczny — do potwierdzenia.
- Próg: `{min, max, price}` (`prices.json:342-350`); tabele sztukowe to
  "zdegenerowane przedziały" `{min:qty,max:qty}` — punkty-kotwice
  (`wlepki-naklejki.ts:103-107,151-153`). `getWlepkiM2Groups()` (linia
  39-47) łączy 3 statyczne grupy z dynamicznymi przez `getCombinedMaterials`.
  Brak walidacji nakładania zakresów w `dynamicMaterials.ts` — NOWA funkcja.

## Pliki do zmiany

`src/core/dynamicMaterials.ts` (walidacja), `ustawienia.ts` (lokalnie), `wlepki-naklejki.ts` (defensywnie).

## Ryzyko

"Nakładanie" różni się semantycznie: m² to przedziały, szt. to punkty-kotwice
(duplikat qty) — jedna funkcja może nie wystarczyć. Zakaz przeliczania progów.

## Testy

Nakładający się próg m² → błąd bez zapisu; próg bez nakładania → sukces;
duplikat punktu-kotwicy w tabeli szt → błąd; regresja 3 grup m² + 4 tabel.

## Pytania do Karola

1. Dodawanie progu do zapisanej grupy — jest ścieżka UI, czy budować od zera?
2. Tabele sztukowe: "nakładanie" = duplikat sztuk, czy szerzej (np. "do 10" i
   nowy "5-15")?
