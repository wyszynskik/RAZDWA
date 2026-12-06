# Plan E: trwałe usuwanie progów — Plakaty A4-A3 i Wizytówki

## Cel

Dodać "plakaty-a4-a3" i "wizytowki" do TOMBSTONE_ALLOWED_CATEGORIES razem z tłumieniem każdego źródła progów. Wzorzec: Ulotki (#298), Dyplomy (#299).

## Stan faktyczny (grep)

- Plakaty `src/categories/plakaty.ts:118-130`: próg = `resolveStoredPrice(klucz, tier.price)`, klucz `{prefix}-{min}-{max}` lub `{min}+`. Prefiksy: `solwent-200g|150g|115g`, `plakaty-blockout200g`, `plakaty-{id}`.
- Plakaty Duży Canon `plakaty.ts:333-433`, `633-677`: `plakaty-duzy-canon-{variantId}-{qty}` z DUZY_CANON_TABLE i DUZY_CANON_SATYNA_200 (druga mapa fabryczna, nie tiers).
- Wizytówki `wizytowki-druk-cyfrowy.ts`: tabele ilości przez `mergeStoredQuantityTable` (#298 już tłumi), ale ceny 85/90 i satyna idą przez `resolveStoredPrice` i `finalizeSatynaPrice`.
- `modifier-satyna` i `modifier-express` to modyfikatory: bez znaczników (D-105).

## Kroki (1 PR kodowy, kolejno)

1. Plakaty: tłumienie w `plakatyTierPrice` (klucz otombstonowany = pomiń próg) i w DUZY_CANON (lista qty); puste tiers = "—" + blokada koszyka (D-102), nigdy 0 zł.
2. Wizytówki: odfiltrować otombstonowane qty przed `finalizeSatynaPrice`; sprawdzić, że usunięcie qty w tabeli bazowej usuwa też wariant satyna.
3. `SUPPRESSED_KEY_FAMILIES` (tombstones.ts): regexy dla rodzin kluczy z pkt 1-2; ✕ dla reszty = zwykłe usunięcie.
4. Dodać obie kategorie do listy dopiero po testach tłumienia.

## DoD

- ✕ progu → Zapisz → odświeżenie i pull z arkusza: próg nie wraca (vitest z mockiem GAS).
- Ponowne dodanie progu zdejmuje marker (#btn-add-row).
- Kalkulator bez progu: "—", koszyk zablokowany.
- lint, typecheck, format:check, test, build zielone; żadna istniejąca cena nie zmieniona.

## Ryzyka / pytania do Karola

- Plakaty ekonomiczne mają 8 legacy kluczy: osobna decyzja, poza tym PR.
- Czy usunięcie qty w Wizytówkach ma znikać też z wariantów DELUXE? (domyślnie: nie, osobne prefiksy).

## STOP

Nie zgadywać cen. Brak decyzji biznesowej = STOP i pytanie.
