# Plan: Pusta kategoria "OFFSET" w "Wykończenie i Inne"

## Cel

Nowa, pusta kategoria "OFFSET" w grupie menu "Wykończenie i Inne" —
produkty/ceny doda klientka przez kreator. Zero seedowanych cen (D-102).
Wzorzec: `artykuly`/`uslugi` — `categoryRegistry.ts:201-213`,
`pricesJsonKeys: []`, kategoria istnieje, ceny dopisywane później.

## Rejestracja — lista miejsc (zweryfikowane grepem)

1. `categoryRegistry.ts` — wpis w `CATEGORY_REGISTRY`: `{ baseId: "offset",
routeIds: ["offset"], pricesJsonKeys: [], categoriesJsonId: "offset" }`
   (wzorzec linia 201-207). Test kompletności `categoryRegistry.test.ts`.
2. `src/core/productCat.ts` — wpis w `BASE_PRICE_CATEGORIES`: `id: "offset"`,
   `prefixes: ["offset-"]` (pusty na starcie), wzorzec `uslugi` (linia 206-213).
3. `src/ui/router.ts` — trasa `offset` (wzorzec linia 466).
4. `src/ui/main.ts` — import widoku + `router.addRoute(...)` (linia 23-24, 1405-1406).
5. `docs/index.html` — nowy `<a href="#/offset">` w grupie
   `data-group="wykonczenie"` (linia 118-126).
6. Nowy `src/categories/offset.ts` — jak `artykuly-biurowe.ts`/`uslugi.ts`:
   struktura trasy + formularz, bez tabel cen na starcie.
7. `ustawienia.ts` (lokalnie) — `"offset"` w kategoriach z dynamicznym
   dodawaniem wariantu (pusty `case`, jak `wlepki` — wszystko przez
   "Nowy materiał"/"Dodaj wariant").
8. Testy: `categoryRegistry.test.ts` (auto), smoke test — kategoria
   istnieje, brak cen → "—"+blokada koszyka (D-102). E2E jeśli dotknięty.

## Ryzyko

Zero cen na starcie (D-102) — nie seedować nawet 0 zł. Ikona menu — wybrać
istniejący plik z `docs/assets/icons/`, nie zgadywać.

## Pytania do Karola

1. Jaka ikona dla OFFSET (istniejąca czy nowa)?
2. Własny widok/formularz (jak `uslugi.ts`) czy czysto administracyjny
   kubełek bez trasy na starcie (jak `koperty`/`modifiers`, linia 208-211)?
3. Kreator ograniczony do jednego typu (m²/szt/qty), czy wybór przy
   pierwszym dodaniu (jak Wlepki)?
