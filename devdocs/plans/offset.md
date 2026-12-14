# Plan: Pusta kategoria "OFFSET" w "Wykończenie i Inne"

## Status

ZREALIZOWANE (2026-12-13, gałąź `feat/offset-kategoria`, D-220). PR otwarty,
niezmergowany.

## Cel

Nowa, pusta kategoria "OFFSET" w grupie menu "Wykończenie i Inne" —
produkty/ceny dodaje właścicielka przez kreator w Ustawieniach. Zero
seedowanych cen (D-102). Klient widzi `#/offset`, pusty stan przy braku
pozycji, "—" i zablokowany koszyk przy braku ceny.

## Kierunek (poprawka wcześniejszego planu)

Wcześniejszy szkic modelował OFFSET na `uslugi` — to był BŁĘDNY kierunek.
`uslugi`/`artykuly` to NATYWNY renderer "cena za sztukę" (FLAT_PER_UNIT), bez
progów ilości i bez dopłat globalnych. Właściciel chce progów i dopłat, więc
OFFSET idzie przez GENERYCZNY renderer podgrup (`mountDynamicSubgroupContainers`
montowany przez router), który sam liczy interpolację (D-110) i woła
`applySurcharges` przez `surchargeCategoryIdFor` (D-113). Dlatego OFFSET
celowo NIE trafia do `NATIVE_SUBGROUP_RENDERER_CATEGORIES`,
`VIEW_SELF_MOUNTS_SUBGROUPS`, `QUANTITY_BASED_CATEGORIES` ani
`FLAT_PER_UNIT_CONFIRMED_CATEGORIES` — scheme podgrupy z kreatora
(`interpolated`) wystarcza.

## Rejestracja — zweryfikowana lista miejsc (12)

1. `src/core/categoryRegistry.ts` — `{ baseId:"offset", routeIds:["offset"], pricesJsonKeys:[], categoriesJsonId:"offset" }`.
2. `src/core/productCat.ts` — `BASE_PRICE_CATEGORIES`: id "offset", prefixes `["offset-"]`, newKeyPrefix "offset-", ikona `offset.svg`.
3. `src/categories/offset.ts` (NOWY) — cienki widok: nagłówek, pusty stan (liczony z `getRenderableProducts`), marker `#dyn-subgroups-slot`.
4. `src/ui/main.ts` — import `offsetCategory` + `router.addRoute(offsetCategory)`.
5. `src/ui/router.ts` — "offset" w grupie kafelków "Wykończenie i Inne" (meta z `categories.json`, bez `fallbackMeta`).
6. `data/categories.json` — wpis id "offset", name "OFFSET", icon, implemented true. (`docs/data/categories.json` to stara, nieużywana kopia — pominięta.)
7. `docs/index.html` — `<a href="#/offset">` w `data-group="wykonczenie"`.
8. `src/core/surchargeCategories.ts` — "offset" w `SURCHARGE_APPLYING_CATEGORY_IDS`.
9. `src/ui/views/ustawienia.ts` — JEDNA linia: "offset" w `CUSTOM_SUBGROUP_CATEGORIES`.
10. Testy: `tests/offset.test.ts` (NOWY); listy w `routePriceCategoryCoverage.test.ts`, `navigation-consistency.test.ts` (2 zbiory), rozmiar w `surchargeCategories.test.ts` (18→19); smoke `#/offset`.
11. `devdocs/DECYZJE.md` — D-220; ten plik.
12. `docs/assets/icons/offset.svg` (NOWY, jedyny dozwolony nowy plik — zgoda ownera 2026-12-13).

## Poza zakresem

GAS, inne kategorie, `prices.json`, seedy, `dynamicSubgroups.ts`,
`variantKeys.ts`, `productModel.ts` — żadne nie wymagały zmiany.
