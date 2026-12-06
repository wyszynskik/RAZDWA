# Plan: Canvas — grupy "z oprawą / bez oprawy" i widoczność rozmiaru

## Cel

Grupy "z oprawą/bez oprawy" w kreatorze + nowy rozmiar dodany w kreatorze
widoczny na liście klienta (`#cv-format`).

## Stan faktyczny — WIĘKSZOŚĆ JUŻ DZIAŁA (zweryfikowane grepem)

- Kreator ma już te grupy: `canvasFramed`/"z oprawą", `canvasUnframed`/"bez
  oprawy" + `canvas-m2-unframed` (`ustawienia.ts:353-354`, linia 1028).
- Dynamiczne rozmiary trafiają do `#cv-format` już dziś: `getCanvasMaterials()`
  (`canvas.ts:36-37`) → `getCombinedMaterials()`, ten sam mechanizm z
  `[[project_dynamic_materials_6_categories]]` (canvas był jedną z 6).
  `canvas-fixed.ts:148-172` renderuje `formatSel` przy każdej zmianie trybu,
  zachowując wybór (linia 174-179).
- Legenda `getCanvasSectionTitle` (`ustawienia.ts:2377-2382`) już rozróżnia
  oprawę/własny rozmiar/cenę za m².
- Schemat kluczy: `canvas-framed-{WxH}` / `canvas-unframed-{WxH}`
  (`prices.json:1815-1824`), `canvas-m2-unframed`, `canvas-*-custom-m2/-border`.

## Pliki (jeśli coś wymaga doszlifowania)

`src/categories/canvas.ts`, `src/ui/views/canvas-fixed.ts`, `ustawienia.ts`
(lokalnie — `sortCanvasCategoryKeys` linia 2679).

## Ryzyko

Niskie — mechanizm już przetestowany w 6 kategoriach; ryzyko to regresja,
nie budowa od zera.

## Testy

Rozszerzyć testy canvas o "dodaj rozmiar w kreatorze → widoczny w `#cv-format`".

## Pytania do Karola

Obie funkcje już są okablowane. Proszę o konkretny przykład czego nie widać
— możliwe, że problem jest węższy (np. `m2-unframed` bez grupy) albo dotyczy
innego widoku.
