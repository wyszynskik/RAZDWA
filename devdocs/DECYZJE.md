# DECYZJE.md — rejestr decyzji biznesowych

Jedno miejsce na decyzje biznesowe właściciela: zaakceptowane ryzyka, odroczenia, zasady procesu i rozstrzygnięcia produktowe. Decyzje czysto architektoniczne trafiają do [adr/](adr/), nie tutaj.

**Format wpisu:** nazwa, data (choćby przybliżona), treść decyzji, powód, status. Nowe decyzje dopisuj na górze właściwej sekcji.

**Statusy w sekcjach D-1xx i D-2xx:**

- **OBOWIĄZUJE** — tak działa kod albo tak zdecydował właściciel; kod niezgodny to odstępstwo do poprawienia.
- **DO POTWIERDZENIA (właściciel)** — rekomendacja, o której decyduje Karol.
- **DO POTWIERDZENIA (klientka)** — rekomendacja, która zmienia to, co klientka widzi lub jak wycenia.
- **KIERUNEK** — cel docelowy, bez terminu.

Stan kodu dla sekcji D-1xx i D-2xx: `main` @ beced81 (PR #230), zweryfikowany 2026-11-14. Zgodnie z AGENTS.md każda decyzja zmieniająca wynik istniejącego liczenia wymaga osobnego zadania „refactor core" z testami.

---

## Zasady systemu wariantów i cen

### D-248 Okno „Dodaj nową rzecz” (OFFSET) i jedna funkcja zapisu cennika

- **Data:** 2026-12-28 (zlecenie i plan: Karol, 2026-12-23; prompt B).
- **Decyzja:** w zakładce OFFSET w Ustawieniach jest przycisk „+ Dodaj nową rzecz”. Otwiera okno z trzema krokami: co dodać (tabela nakładów, za sztukę, stała kwota, nowe nakłady do istniejącego produktu) → dane → sprawdzenie i zapis. Do kliknięcia „Zapisz w cenniku” nic się nie zmienia; potem lista wchodzi w całości albo wcale i od razu idzie do arkusza. Kreator „Nowy wariant / produkt” zostaje bez zmian obok.
- **Podział na trzy części:**
  1. silnik `src/core/addItem/` (walidacja, wklejanie tabeli, lista zmian, ostrzeżenia) — bez DOM i bez nazw kategorii, papierów, cen i marki; pilnuje tego `tests/addItem.test.ts`, a `tests/addItemPlan.test.ts` sprawdza go na wymyślonej drukarni;
  2. opis kategorii `src/config/addItemCategories.ts` — same dane;
  3. okno `src/ui/addItemDialog.ts` — buduje się z opisu, a stan cennika, próbę ceny i zapis dostaje przez `AddItemPort` z `ustawienia.ts`.
- **Dlaczego opis to same dane:** da się go kiedyś przenieść do konfiguracji drukarni bez zmian w kodzie, a nowa kategoria nie wymaga warunków `categoryId === …`.
- **Opis kategorii (`AddItemCategoryDescription`):** `categoryId` (z `BASE_PRICE_CATEGORIES`), `unit`, `namePlaceholder`, `choices[]` (`id`, `calcScheme`, `title`, `help`, `priceBasis`), `extend` (teksty dopisywania nakładów), `extraFields` (etykiety pól materiału i rozmiaru; brak wpisu = brak pola).
- **Jak dodać kolejną kategorię:** (1) kategoria jest w `BASE_PRICE_CATEGORIES` i `CATEGORY_REGISTRY`, a jej podgrupy renderuje wspólny mechanizm kart (`getRenderableProducts`); (2) dopisz wpis w `ADD_ITEM_CATEGORIES`, przycisk pojawi się sam; (3) dopisz produkt tej kategorii do `e2e/okno-dodaj-zgodnosc.spec.ts` (okno ma zapisać to samo co kreator). Kategoria, która czyta ceny własnym formularzem albo zakresami m², wymaga najpierw nowego sposobu dodawania w silniku.
- **Ten sam wynik co kreator:** klucze, ceny, definicje, `sortOrder`, podgrupy i nazwy są identyczne (test zgodności dla trzech sposobów liczenia i dopisywania).
- **Zmiana istniejącej ceny:** okno pokazuje „teraz … → będzie …” i wymaga zaznaczenia „Tak, zmień te ceny”. Jeśli cennik zmieni się między pokazaniem listy a kliknięciem, okno wraca do listy i zeruje zgodę. Materiału i rozmiaru istniejącego produktu okno nie zmienia.
- **Zajęta nazwa po zmianie nazwy produktu:** okno daje nowemu produktowi początek klucza `…-2-`. Kreator i „Dodaj papier do kilku kategorii” dawały `…-2` (bez kreski), przez co nakład 100 miał klucz nakładu 2100 innego produktu; poprawione w D-252 (jedna wspólna funkcja `buildUniqueSubgroupPrefix`, klucze takie same w oknie i kreatorze).
- **Próba ceny:** liczy ją ta sama droga co kartę w kalkulatorze (`getRenderableProducts` z podanym cennikiem, `computeCartResult`, `evaluatePriceMinimum`), bez zapisu.
- **Zapis:** jedna funkcja `saveCatalog()` w `ustawienia.ts` dla przycisku „Zapisz cennik” i dla okna; zwraca `SaveCatalogOutcome`. „Spróbuj ponownie” tylko ponawia zapis, listy nie nakłada drugi raz. Gdy arkusz ma nowszą wersję, okno niczego nie nakłada i zachowuje wpisane dane (do odświeżenia strony). Razem z oknem zapisują się inne niezapisane zmiany, więc okno je wymienia.
- **Poprawka kreatora przy okazji:** „Nowa, niezależna podkategoria…” zaczyna z pustym materiałem i rozmiarem; wcześniej brała po cichu wartości poprzedniej podgrupy. Kolejny próg tej samej podgrupy nadal je pamięta.
- **Bez zmian:** schemat danych, klucze, kwoty, GAS, tabela cennika.
- **Status:** wdrożone w PR z D-248, etap 1 (OFFSET).
- **Powiązane:** D-101, D-102, D-110, D-237, D-242, D-246, D-249.

### D-257 Kalkulator ładuje się raz; nowa wersja wchodzi od razu po publikacji

- **Data:** 2027-01-01 (zlecenie: Karol, prompt T).
- **Decyzja:**
  1. Usunięty `docs/cache-buster.js` (wyrejestrowanie SW, kasowanie cache i reload przy różnicy `localStorage.appVersion`) razem z `injectCacheBusterVersion`. `sw.js` pobiera `index.html` najpierw z sieci, a `app.js`, style i skrypty mają `?v=<wersja>`, więc nowa strona od razu bierze nowe pliki; stare cache kasuje `activate`.
  2. `docs/init.js`: po `controllerchange` strona przeładowuje się tylko gdy miała już kontrolera (`hadController`) i `index.html` pobrany z `cache: 'no-store'` ma inne `meta app-version` niż otwarta strona; raz na wersję (`sessionStorage.sw_reloaded`). W pozostałych przypadkach `warmCache()` wysyła do SW komunikat `warm-cache`.
  3. `docs/sw.js`: obsługa komunikatu `warm-cache` (tylko ten sam origin) dopisuje do cache bieżącej wersji adresy załadowanych zasobów i strony, jeśli ich tam nie ma. Bez niej po pierwszym otwarciu cache byłby pusty i kalkulator nie otworzyłby się offline. `install`, `activate` i `fetch` bez zmian.
- **Znane ograniczenie:** karta otwarta przy pierwszej w życiu wizycie (bez kontrolera) i trzymana otwarta przez publikację nie przeładuje się sama; nowa wersja wejdzie przy następnym otwarciu.
- **Bez zmian:** ceny, liczenie, koszyk, synchronizacja cennika, GAS, wygląd, zasady cache w `fetch`.
- **Test:** `e2e/jedno-ladowanie.spec.ts` (5 przypadków, własny serwer, bez stuba SW).
- **Status:** OBOWIĄZUJE (PR draft, czeka na zatwierdzenie).
- **Powiązane:** D-256.

### D-256 Układ na telefonie i tablecie: progi 1200 i 1024 px

- **Data:** 2026-12-31 (zlecenie: Karol, prompt P).
- **Decyzja:**
  1. Dwa progi, takie same w `docs/assets/styles.css` (sekcja „UKŁAD RESPONSYWNY”), `docs/ui.js` i `docs/init.js`: poniżej 1200 px (`max-width: 1199.98px`) i poniżej 1024 px (`max-width: 1023.98px`). Od 1200 px wygląd bez zmian (0 różnic położenia i rozmiaru `.category-sidebar`, `.left-col`, `.right-col` przy 1200, 1280, 1366 i 1920 px dla ekranu głównego, Dyplomów, Usług i Ustawień).
  2. 1024–1199 px: dwie kolumny (formularz, koszyk 340 px), a lista kategorii to wysuwana szuflada pod ☰ (także na ekranie głównym, gdzie dotąd ☰ nic nie robił). Szuflada: Esc i tło ją zamykają, wybór kategorii zamyka, fokus wchodzi do szuflady i wraca na ☰, zamknięta jest `inert`/`visibility: hidden`, tło się nie przewija.
  3. Poniżej 1024 px: jedna kolumna, zakładki „Kalkulator” / „Koszyk” (`aria-pressed`) także na ekranie głównym, karty z paddingiem 16 px. Zakładka „Koszyk” pokazuje liczbę pozycji i tę samą sumę, co podsumowanie („Koszyk (2) · 49,00 zł”; pusty koszyk = „Koszyk”). Wybór kategorii albo „Ekran główny” przełącza na „Kalkulator”.
  4. Ustawienia: bez zakładek Kalkulator/Koszyk, treść na pełną szerokość, kategorie w szufladzie poniżej 1200 px; układ wewnątrz bez przebudowy.
  5. Komunikaty (`#toastHost`: „Dodano do koszyka”, błędy, „Cofnij”, panel statusu zamówienia, baner niezweryfikowanej sesji) poniżej 1024 px stoją na dole ekranu i są widoczne z obu zakładek (i w Ustawieniach); strona ma 72 px zapasu na dole. Komunikat o braku internetu jest wtedy na dole, nie nad nagłówkiem. Od 1024 px jak dotąd.
  6. Poniżej 1200 px pola mają co najmniej 16 px, a przyciski i pola co najmniej 44 px (zmienne `--touch-fs`, `--touch-min`). Wiersze Usług i Artykułów mają klasy zamiast stylów inline; na wąskim telefonie nazwa jest w pierwszej linii, w drugiej ilość, godziny, cena i „+”. Pary „szerokość × wysokość” dzielą wiersz (poniżej 420 px jedna pod drugą), tabele cennika i lista plików CAD przewijają się w swojej ramce.
- **Bez zmian:** ceny, liczenie, `prices.json`, GAS, PDF, treść zamówienia, Ustawienia, wygląd od 1200 px. Żadne pole ani opcja nie znika.
- **Przy okazji:** opis „Cena za sztukę razy ilość.” w podglądzie cennika dla produktów `flat-per-unit` (wcześniej błędnie „z tabeli nakładów”); stabilny test Introligatorni.
- **Status:** OBOWIĄZUJE (PR draft, czeka na zatwierdzenie).
- **Powiązane:** D-254, D-255.

### D-255 EXPRESS tylko w koszyku; ilość Druku CAD w zamówieniu = arkusze

- **Data:** 2026-12-28 (zlecenie: Karol, prompt F, poprawki po audycie).
- **Decyzja:**
  1. Formularz każdej kategorii zawsze liczy i pokazuje cenę BEZ EXPRESS, także przy włączonym przełączniku (bez podpowiedzi „W tym dopłata EXPRESS” i bez linii EXPRESS w rozbiciu). `ViewContext.expressMode` jest stałe `false`; funkcje liczące i ich parametr `express` bez zmian.
  2. Dopłatę dolicza koszyk: pozycja z EXPRESS = zaokrąglenie do grosza (cena bez EXPRESS × (1 + stawka)). Dotyczy każdej pozycji, także Introligatorni, Foliowania, bindowania, opraw, usług dodatkowych CAD Upload, Usług i Artykułów. `ctx.cart.addItem` po dodaniu wywołuje `cart.setExpressForAll(true)` gdy `resolveNewItemExpress`; wyłączenie przełącznika przywraca dokładnie cenę z formularza. Przełączenie nie przeładowuje widoku (dane w formularzu zostają).
  3. Wyjątek: koszty kopert w Zaproszeniach i Voucherach nie podlegają EXPRESS (decyzja z 25.12). Pole `CartItem.expressExemptPrice` jest pomijane przy mnożeniu; cena jednostkowa = suma pozycji ÷ ilość.
  4. Dopisek „EXPRESS” w opisie pozycji dodaje i usuwa koszyk razem z przełączeniem (także stara postać „EXPRESS (+20%)”).
  5. Druk CAD w zamówieniu: ilość = liczba arkuszy (`payload.sheets`), jednostka „szt”, cena za sztukę = cena pozycji ÷ arkusze; długość w mm i „N szt” zostają w opisie. Dodatki w opisie oddziela „; ”, a „|” w treści opisu zamieniany jest na „/” (jak w nazwie). Pozycje zapisane bez `sheets` idą jak dotąd.
- **Bez zmian:** D-239 (po ✕ zamrożone pozycje zostają, nowe są bez EXPRESS), minimum (D-242), kwoty bez EXPRESS (0 różnic), GAS, kolumny arkusza, ceny.
- **Status:** OBOWIĄZUJE (PR draft, czeka na zatwierdzenie).
- **Powiązane:** D-113, D-218, D-239, D-242, D-244, D-249, D-250.

### D-254 Podgląd cennika (tylko do odczytu) we wszystkich kategoriach

- **Data:** 2026-12-28 (zlecenie: Karol, prompt D).
- **Decyzja:**
  1. Przycisk „Podgląd cennika” w nagłówku Ustawień otwiera pełnoekranowe okno tylko do odczytu (`<dialog>`, Esc i „Wróć do Ustawień” zamykają, fokus wraca na przycisk). Ustawienia pod spodem zostają nietknięte (zakładka, przewinięcie, wpisane wartości); otwarcie nie wywołuje zatwierdzania pól ani zapisu.
  2. Lewa strona: kafelki 21 kategorii w tych samych grupach i kolejności co strona główna (jedno źródło: `src/core/homeTiles.ts`; „Zamówienia zewnętrzne” pominięte). Otwiera się kategoria aktywnej zakładki, a gdy nie ma kafelka, pierwsza.
  3. Prawa strona: zdanie „jak się liczy”, etykiety dopłat (EXPRESS z aktualną stawką, dopłaty z Ustawień, minimum), wiersze Materiał | Skąd bierze się cena | Ilość i cena. Papiery z tym samym źródłem i kwotami są scalone w jeden wiersz.
  4. Sześć oznaczeń źródła (zawsze kolor + tekst): „Własna cena”, „Procent od innej ceny” (pełny przepis, np. „Kreda 350g +12%, a potem +20%.”), „Tak samo jak”, „Wyliczana”, „Bez dopłaty” (wybór tylko opisuje zamówienie, np. kolor folii albo bindowania), „Brak ceny” („—”, „Klient nie doda do koszyka.”). Oznaczenie wynika z danych cennika, nie z wpisanego opisu.
  5. Podgląd nie ma własnego liczenia: kwota to wynik tej samej funkcji liczącej, której używa kalkulator, dla 1 kompletu bez EXPRESS i dopłat. Procent i nazwa źródła są czytane na żywo.
  6. Niezapisane zmiany: kalkulator czyta ceny dopiero po „Zapisz cennik” (do tego czasu wpisy żyją w pamięci Ustawień), więc podgląd pokazuje ostatnio zapisane ceny. Gdy wskaźnik zmian, wpisane pole albo lista niezapisanych zmian (ta sama, co w oknie z D-253; obejmuje też ceny fabryczne bez własnego zapisu) mówi o niezapisanych zmianach, na górze jest tekst: „Masz niezapisane zmiany. Podgląd pokazuje ostatnio zapisane ceny.”.
  7. Błąd jednego adaptera nie psuje reszty: w tej kategorii „Nie udało się pokazać tej kategorii.”, błąd do konsoli.
  8. Grupy dodane oknem z D-253 są widoczne w każdej z 15 kategorii okna, tam gdzie w kalkulatorze: karty Dyplomów Ekonomicznych w kafelku Dyplomy, Solwentu w kafelku Plakaty A3-A0, a grupy Artykułów i Usług na ich listach. Własne pozycje bindowania i opraw mają osobne grupy w Introligatorni.
- **Poza zakresem:** edycja cen w podglądzie, wyszukiwarka, lista duplikatów i ostrzeżenia, zmiana sposobu liczenia, nowe papiery na listach, GAS i kolumny arkusza, ceny fabryczne, eksport i druk.
- **Bez zmian:** kwoty (siatki przed/po: 0 różnic), klucze, schemat danych, GAS, wygląd strony głównej.
- **Status:** OBOWIĄZUJE (PR draft, czeka na zatwierdzenie).
- **Powiązane:** D-102, D-110, D-212, D-221, D-242, D-252, D-253.

### D-253 Okno „Dodaj nową rzecz” w każdej kategorii z opcją „Nowa, niezależna podkategoria…”

- **Data:** 2026-12-28 (decyzja Karola: okno ma się otwierać przy dodawaniu nowej podkategorii w każdej kategorii; wariant cenowy do istniejącej grupy zostaje w kreatorze, bez okna).
- **Zakres:** 15 kategorii: OFFSET, Druk A4/A3, Plakaty A3-A0, Solwent, Plakaty A4-A3, Vouchery, Wlepki, Wizytówki, Zaproszenia, Ulotki, Dyplomy, Dyplomy Ekonomiczne, Broszury, Artykuły, Usługi. Lista okna = lista `CUSTOM_SUBGROUP_CATEGORIES` (pilnuje test). Bez okna, jak dotąd bez opcji nowej podkategorii: Banner, Roll-up, Folia, Wycinanie, Canvas, CAD, Introligatornia.
- **Wejścia:** przycisk „+ Dodaj nową rzecz” oraz wybór „Nowa, niezależna podkategoria…” w kreatorze. Po wyborze lista w kreatorze wraca do poprzedniej podgrupy (dane wpisane w kreatorze zostają); po zapisie z okna stoi na nowej podgrupie (jak D-246 A). W pustej kategorii lista pokazuje „— wybierz podgrupę —”.
- **„Zwykły formularz”** w oknie otwartym z kreatora prowadzi do dotychczasowych pól nowej podgrupy: tylko tam jest cena liczona od innej podgrupy i dodanie bez ceny. Żadna możliwość nie znikła.
- **Dopisywanie nakładów** do istniejącego produktu z tabelą nakładów zostaje także w oknie (wklejanie kilku naraz), w każdej kategorii z tabelami nakładów.
- **Artykuły i Usługi:** nazwa grupy i lista „nazwa + cena” (`named-items`); zapis bez `calcScheme`, jak w kreatorze. Bez panelu kart (`cardsPanel: false`), bo ich widok nie zna kolejności, ukrywania ani listy materiałów.
- **Dyplomy i Vouchery:** papier × format rozpoznany przez parsery D-201/D-221 zasila formularz; okno pokazuje cenę formularza (`src/core/paperFormTarget.ts`, te same tabele i interpolacja). Okno odrzuca: gramaturę Dyplomów spoza listy formularza (np. kreda 280g: nikt jej nie wybierze, a zmieniłaby cenę 300g) oraz papier × format, który ma już ceny w innym produkcie. Kreator („Zwykły formularz”) zachowuje się jak dotąd; poprawka liczenia Dyplomów = osobne zadanie.
- **Nowy produkt nie przejmuje cudzej ceny:** gdy jego klucz ma już cenę innej pozycji, okno nic nie zapisuje i prosi o inną nazwę.
- **Panel „Karty w kalkulatorze”** (D-252) działa w 13 kategoriach okna z kartami. Grupy zasilające formularz (tabele papieru, progi produktów wbudowanych) są poza listą, a przesuwanie kart nie zmienia ich numeru (w Voucherach numer rozstrzyga, która cena wygrywa).
- **Synchronizacja (zmienia D-252 pkt 9):** o ochronie lokalnej nazwy i kolejności decyduje wyłącznie znacznik niezapisanych zmian. Rozjazd rejestru z wariantami, który został po dawnej synchronizacji, naprawia się przy najbliższym pobraniu z arkusza.
- **Zapis a zmiana widoku:** zapis zaczęty przed wyjściem z Ustawień kończy się, ale nie przerysowuje zakładek i tabeli nowego widoku.
- **Bez zmian:** kwoty (siatki przed/po: 0 różnic), format kluczy i wariantów (okno = kreator, test e2e w każdej kategorii dla tabeli nakładów), GAS, kolumny arkusza. Różnica świadoma: w kategoriach ilościowych „za sztukę” i „stała kwota” z okna mają klucz z nazwą, a z kreatora klucz z ilością; karta liczy tak samo.
- **Poza zakresem:** kategorie m²/wymiar, papier × format w jednym oknie, nowe papiery na listach formularzy.
- **Status:** OBOWIĄZUJE (PR draft, czeka na zatwierdzenie).
- **Powiązane:** D-102, D-201, D-221, D-241, D-246, D-248, D-252.

### D-252 Klucz przy zajętej nazwie, panel „Karty w kalkulatorze” i standard nowej kategorii

- **Data:** 2026-12-28 (zlecenie: Karol, prompt C).
- **Decyzja:**
  1. **Klucz przy zajętej nazwie.** Nowy produkt o nazwie, która już istnieje, dostaje początek klucza `…-2-`, `…-3-` (zawsze z „-” na końcu). Jedna wspólna funkcja `buildUniqueSubgroupPrefix` działa tak w oknie „Dodaj nową rzecz”, w kreatorze i w „Dodaj papier do kilku kategorii”. Zajęta jest też stara postać `…-2` bez kreski. Nazwa wolna: klucz jak dotąd. Stare dane `…-2` zostają bez migracji i liczą się tak samo.
  2. **Ochrona cudzego klucza.** Gdy klucz ilości należy do produktu z innym początkiem klucza (stare `…-2` dzieli przestrzeń kluczy z `…-`), kreator i okno nic nie zapisują i nie pytają „Zmienić cenę?”. Komunikat: „Tej ilości nie da się dodać do „Teczki”, bo zajmuje ją produkt „Teczki stare”. Dodaj ten produkt od nowa.” (w obie strony).
  3. **Panel „Karty w kalkulatorze”** nad tabelą cen, tylko w kategoriach z wpisem w `ADD_ITEM_CATEGORIES`. Jedna linia na kartę: ↑, ↓, „Ukryj”/„Pokaż”, „Opis i materiały”. Pusta kategoria: panelu nie ma. Logika w `src/core/cardsPanel.ts` (czyste funkcje), widok w `src/ui/cardsPanel.ts`.
  4. **Kolejność.** Produkt sam w grupie (cały produkt z tabelą nakładów albo jedyna pozycja za sztukę/stałą kwotę) przesuwa grupę względem innych grup (`subgroupSortOrder` na każdym progu i wpis rejestru). Pozycja za sztukę lub stałą kwotę w grupie z kilkoma produktami przesuwa się wśród produktów tej grupy (`sortOrder`). „Pozycja n z m” liczy w tym samym zakresie. Przenumerowanie obejmuje tylko tę kategorię (0…n−1). Kolejność progów się nie zmienia. Grupy wieloproduktowej jako całości nie da się przesunąć (zakres strzałek jej nie obejmuje).
  5. **Ukrywanie** to `visibleInCalculator=false` na wszystkich progach produktu; ceny zostają. Nowy nakład w ukrytym produkcie dziedziczy ukrycie (kreator i okno). Produkt z progami o różnej widoczności jest na liście z dopiskiem, a „Pokaż”/„Ukryj” ujednolica progi.
  6. **Jeden opis na produkt** (`legend` na wszystkich progach). Odczyt starych danych: pierwszy niepusty opis od najmniejszego nakładu (wcześniej: pierwszy alfabetycznie). Wpisany opis obowiązuje cały produkt; puste pole = bez zmian; czyszczenie tylko w panelu.
  7. **Lista materiałów** (`materialSizeOptions`, tylko opis, bez wpływu na cenę): do 20 wpisów, pusty wiersz pomijany, powtórzony = błąd przy polu. Dotyczy całej grupy. Jeden wpis: karta jak dziś; kilka: lista wyboru, wybór trafia do koszyka. Gdy wpisów jest kilka, kreator i okno pokazują je tylko do odczytu („Zmienisz w „Karty w kalkulatorze””) i nigdy nie skracają listy.
  8. **Jednostka** jest cechą kategorii (pole `unit` w opisie kategorii; opcjonalne formy `unitPerOne`, `unitOneOf`, `unitMany`; bez opisu „szt.”). Z niej teksty karty, kreatora, okna, ostrzeżeń i `unit` w koszyku. OFFSET zostaje „szt.”, jego teksty i dane zamówienia są identyczne znak w znak.
  9. **Synchronizacja.** Po pobraniu z arkusza nazwa i kolejność podgrupy z wariantów arkusza wygrywają z lokalnym rejestrem w kategoriach z opisem, o ile arkusz niesie poprawną wartość i nie ma lokalnych niezapisanych zmian. Inne kategorie: zachowanie bez zmian. Puste podgrupy lokalne zostają.
  10. **Zapis.** Zmiany z panelu są niezapisane do „Zapisz cennik” (drafty + rejestr w pamięci, jak okno z D-248), zapis przez `saveCatalog()`.
- **Założenia robocze (do potwierdzenia przez Karola):** jeden opis na produkt, nie na nakład; jednostka jest cechą kategorii w kodzie (`addItemCategories.ts`), nie pojedynczego produktu, bo osobna jednostka produktu wymagałaby nowej kolumny w arkuszu; lista materiałów dotyczy całej grupy, jak dotąd.
- **Co musi mieć każda nowa kategoria (standard OFFSET, także dla kopii dla innych drukarń):**
  1. trzy sposoby liczenia: tabela nakładów, za sztukę, stała kwota;
  2. trzy typy dopłat: procent, kwota, kwota × ilość (D-232…D-235);
  3. minimum ceny z jedną bramką koszyka (D-242);
  4. okno „Dodaj nową rzecz” z wpisem w `ADD_ITEM_CATEGORIES` (D-248);
  5. panel „Karty w kalkulatorze” (D-252), pojawia się razem z wpisem w opisie;
  6. jednostka w opisie kategorii (teksty, koszyk);
  7. pusty stan kategorii (kafel i sidebar prowadzą do widoku bez błędów);
  8. brak ceny = „—” i blokada koszyka, nigdy 0,00 zł (D-102);
  9. adapter podglądu cennika (D-254): `src/core/priceOverview/`, wpis w rejestrze `PRICE_OVERVIEW_ADAPTERS`; test zgodności pilnuje, że kafelek i adapter idą parami.
- **Poza zakresem:** panel w innych kategoriach; papier × format z różną ceną w jednym formularzu; m², metry, strony; dopłata do jednego produktu; jednostka per produkt; nowe kategorie w menu; przeciąganie myszą; GAS i kolumny arkusza; ceny fabryczne; marka. Ilość z jednostką spoza `szt|str|mb|m²` jest zdejmowana z opisu zamówienia po `unit` pozycji.
- **Bez zmian:** kwoty (siatki przed/po: 0 różnic), schemat danych, klucze istniejących produktów, GAS.
- **Status:** OBOWIĄZUJE (PR draft, czeka na zatwierdzenie).
- **Powiązane:** D-102, D-108, D-220, D-246, D-248.

### D-251 CAD Upload rozpoznaje formaty dodane w Ustawieniach (szerokość + długość + stawki)

- **Data:** 2026-12-25 (zadanie Karola, prompt 40).
- **Decyzja:** format CAD dodany w „Dodaj format CAD” działa nie tylko w Druku CAD, ale też przy wgrywaniu plików w CAD Upload: plik o pasujących wymiarach dostaje jego nazwę i stawkę. Plik, który do niego nie pasuje, kosztuje tyle co dotąd (wzorzec 2310 wierszy: 0 różnic bez formatów własnych).
- **Nowy klucz:** `druk-cad-baza-szerokosc-{id}` (szerokość w mm, wartość, nie cena; `cadBaseWidthKey` obok `cadBaseLengthKey`). Pole „Szerokość (mm)” jest wymagane, liczba > 0, zapisuje się tą samą drogą co długość; „Usuń format CAD” usuwa też szerokość. Etykieta klucza: „Szerokość formatu CAD (mm) – {id}”. `CadFormatDefinition.baseWidthMm: number | null`; format dodany przed D-251 (bez szerokości) działa w Druku CAD bez zmian, CAD Upload go pomija, a przy usuwaniu ma dopisek „bez szerokości: nie działa w CAD Upload, dodaj go ponownie”.
- **Rozpoznawanie (krótszy bok pliku = szerokość, tolerancja ±3 mm), w tej kolejności:**
  1. A4 i mniejsze oraz pełny format fabryczny (oba boki pasują, dotychczasowe `isFormatowy`) → jak dotąd.
  2. Oba boki pasują do własnego formatu → własny format, stawka za format; gdy ma tylko stawki za metr → za metr.
  3. Krótszy bok równy szerokości własnego formatu, a ta szerokość nie pokrywa się (±3 mm) z żadną fabryczną (w tym 1067) → własny format, stawka za metr.
  4. Krótszy bok większy niż 1067 + 3 mm i mieszczący się w szerokości własnego formatu (≤ szerokość + 3 mm) → najwęższy pasujący własny format, stawka za metr.
  5. W każdym innym przypadku → jak dotąd (w tym plik szerszy niż każdy własny format = Rolka 1067).
  - Remis (ta sama szerokość): wygrywa pasująca długość (±3 mm), potem najbliższa długość, potem id (porównanie leksykalne). Wynik nie zależy od kolejności wierszy.
  - Format fabryczny o tym samym id wygrywa z własnym.
- **Cena:** stawki własnego formatu przez `getCombinedCadPrice` i `cadRateKey` (nie `_cadStorageKey`, który przerabia „0p”, „1p”, „r1067” w id). Stawka formatowa → gdy jej nie ma (i nie zdjęto jej ✕) → za metr. Brak potrzebnej stawki w danym trybie = „—” i zablokowany wariant (jak po ✕, D-231, D-102), nigdy 0,00 zł. Składanie własnego formatu niedostępne (wyszarzone, „Składanie niedostępne”), nigdy za 0 zł. Skanowanie, zadruk, powiększanie, EXPRESS i minimum (D-242) bez zmian; CAD Upload nadal bez dopłat globalnych.
- **Widok:** nazwa własnego formatu w wierszu pliku, podsumowaniu, opisie koszyka, nazwie pozycji z pliku wielostronicowego i legendzie (zawsze przez `escapeHtml`/`textContent`). Po zmianie cennika (`prices-updated`) wgrane pliki rozpoznają się ponownie z zapisanych wymiarów, także PDF; usunięty format = powrót do dotychczasowego liczenia.
- **Poza zakresem:** szerokości fabryczne i ich ceny, plik szerszy niż 1067 mm bez własnego formatu (dalej liczony jak Rolka 1067), dopłaty w CAD Upload, cena składania dla własnych formatów, edycja formatu, formularz Druk CAD, okno „Dodaj nową rzecz”, ceny, GAS i kolumny arkusza. Własny format, którego długość jest mniejsza niż szerokość, rozpoznaje się wg reguł 3 i 4 (reguła 2 porównuje krótszy bok z szerokością, dłuższy z długością).
- **Powiązane:** D-102, D-231, D-232, D-233, D-237, D-242, D-243, D-250.
- **Status:** OBOWIĄZUJE.

### D-239 EXPRESS: trwałe ✕ (tryb znika) i etykiety z aktualnej stawki

- **Dopisek (D-255):** formularz nie pokazuje już EXPRESS (cena i rozbicie zawsze bez dopłaty); dopłatę dolicza wyłącznie koszyk po przełączeniu.

- **Data:** 2026-12-24 (zadanie Karola, prompt 22).
- **Decyzja:** ✕ przy `modifier-express` w zakładce „Dopłaty globalne” (okno potwierdzenia jak przy zadruku, D-232) usuwa tryb EXPRESS trwale (nagrobek `__deleted__modifier-express`, także z arkusza): znika przełącznik nad koszykiem, opcja „Express” w „Realizacji”, podpowiedzi „W tym dopłata EXPRESS” i wzmianki o EXPRESS w legendach/notkach (bez „+0%” i „—”); kalkulatory liczą bez EXPRESS. „Przywróć usuniętą pozycję” przywraca tryb ze wpisaną stawką (w %). To **wyjątek od reguły ciągłości** z wyraźnego polecenia Karola, tylko dla EXPRESS.
- **Jedno źródło:** `resolveExpressRate()` (po ✕ = 0; `resolveOptionalRate("modifier-express", …)`) i `isExpressAvailable()` w `src/core/modifiers.ts`; czytają przez nie `getExpressRate`, `withResolvedExpress`, `finalizeSatynaPrice`, `applySurcharges` (mnożnik dopłat stałych, D-249), CAD Upload, Broszury i wszystkie kategorie. Kolejność D-113 bez zmian (EXPRESS na końcu).
- **Koszyk:** pozycje EXPRESS w chwili ✕ zostają bez zmian (cena, `expressRate`, ⚡); przełącznik jest widoczny i zaznaczony tylko póki takie pozycje są, z dopiskiem „EXPRESS usunięty z cennika — można tylko wyłączyć”, a wyłączenie = powrót do `baseTotalPrice`. Nowe pozycje po ✕ zawsze `isExpress = false` (obie ścieżki dodawania). `Cart.setExpressForAll(true)` po ✕ nic nie zmienia (odtworzenie szkicu, strażnik wysyłki). Widoczność przełącznika wynika z zawartości koszyka, nie ze szkicu. Pozycje już w koszyku nigdy nie zmieniają ceny po cichu (także po zmianie stawki 20 → 30%). „Dopłata” w podsumowaniu = suma (cena − cena bazowa) pozycji EXPRESS.
- **Etykiety:** stawka z klucza (`formatExpressPercent`, `data-rate-key`) w `index.html`, opisach pozycji i rozbiciach (Dyplomy, Vouchery, Ulotki, Wlepki, Zaproszenia, Laminowanie, Folia szroniona, Druk A4/A3, Wycinanie folii); w Laminowaniu kwota EXPRESS w rozbiciu liczona ze stawki (było `0,2` na sztywno).
- **Nieusuwalne zostają:** `modifier-satyna`, `modifier-modigliani`, `modifier-satyna-eko` (D-232: „EXPRESS: usuwalny od D-239”).
- **Poza zakresem:** ✕ papierów, `modifier-dyn-*`, przeliczanie pozycji już w koszyku po zmianie stawki, etykiety kluczy w Ustawieniach i arkusz/GAS, „Tryb EXPRESS: TAK/NIE” w PDF, Koperty z EXPRESS (formularz nie mnoży, koszyk mnoży — otwarta decyzja Karola), różnica 0,01 zł po wyłączeniu EXPRESS dla pozycji dodanej już z EXPRESS (D-249).
- **Dowód „kwoty bez zmian”:** cztery siatki regresji (`siatkaDoplaty`, `siatkaDoplatyQty`, `siatkaDoplatyKwota`, `siatkaReszta`) przed (origin/main) vs po, bez ✕: 0 różnic; `siatkaCen` zielony, wzorzec bez zmian.
- **Powiązane:** D-102, D-105, D-113, D-228, D-231, D-232, D-242, D-249, D-250.
- **Status:** OBOWIĄZUJE.

### D-246 Bezpieczny kreator „Nowy wariant / produkt”: cena trafia tam, gdzie widzi ją użytkownik

- **Data:** 2026-12-24 (zadanie Karola, prompt 35; wygląd zaakceptowany 24.12 „robimy”).
- **Cel:** klientka bez wiedzy technicznej dodaje ilość, podgrupę lub produkt w dowolnej kategorii, nie zmienia niechcący ceny innego produktu i nie wpisuje ceny, której kalkulator nie użyje.
- **Podgrupa docelowa (A, H):** po dodaniu progu lista „Podgrupa” zostaje na tej samej podgrupie (także nowej, niezapisanej); pasek „Dodajesz do: {kategoria} → {podgrupa}” (przy nowej „(nowa)”). Gdy podgrupy nie ma na liście: „— wybierz podgrupę —” i blokada. Materiał, rozmiar i sposób liczenia niezapisanej podgrupy dziedziczy kolejny próg (kreator czyta zapisane definicje i szkice; szkic ma pierwszeństwo).
- **Istniejąca cena (B):** wpisanie ilości, która już ma cenę, nie nadpisuje jej po cichu: okno „1000 szt. w „Teczki A4” ma już cenę 500,00 zł. Zmienić na 650,00 zł?” [Anuluj][Zmień] (Anuluj ma fokus, Esc = Anuluj, bez `window.confirm`, przyciski wyłączane po pierwszym kliknięciu). Pozycja bez ceny: „…nie ma jeszcze ceny. Ustawić …?”. Ta sama cena: „Ta cena już jest w cenniku”, bez zapisu. Pusta cena nie zeruje istniejącej. Po „Zmień” kreator sprawdza jeszcze raz, czy pozycja ma tę cenę, którą pokazało pytanie. Nowa podgrupa trafia do rejestru dopiero z zapisanym progiem — Anuluj i odrzucony zakres nie zostawiają śladu. Kategorie, które już odmawiały (Zaproszenia za sztukę, Broszury, Canvas, Wlepki), odmawiają nadal; ujednolicony tekst „Ta cena już istnieje: 5,00 zł. Zmień ją w tabeli cennika.” (kwota tam, gdzie znana).
- **Ilość (E):** jedna funkcja `parseQuantityInput` (`src/core/addItem/`): „1000”, „1 000”, „1000 szt”, „1000 szt.” (także z twardą spacją) = 1000; „1.000”, „1,5”, „-5”, „0”, „10-20”, tekst = komunikat pod polem „Ilość”. Pola zakresów m² bez zmian.
- **Za co jest cena (C):** „Cena za wpisaną ilość sztuk (zł)” (także zamiast „Cena za całą ilość” we Wlepkach), „Cena za sztukę”, „Cena za m²”, „Cena stała” — wg sposobu liczenia podgrupy; pod polem „= 0,50 zł za sztukę”; puste pole: „Puste: klient zobaczy „—” i nie doda do koszyka.”. Wyjątki (bez calcScheme): Zaproszenia za sztukę, Canvas i Foliowanie = za sztukę; Wlepki m² = za m².
- **Ostrzeżenie (D):** przy wpisywaniu, pod polem ceny, bez blokady: „Sprawdź: 1000 szt. kosztuje mniej (400,00 zł) niż 500 szt. (450,00 zł).” — to samo zdanie i ta sama funkcja (`describeNeighbourWarning`) co D-249 (`thresholdWarning.ts`); D-249 po dodaniu i po „Zapisz cennik” obejmuje też podgrupy własne liczone za całą ilość (schemat progowy).
- **Gdzie się pojawi (F):** przed dodaniem jedno zdanie (`role="status"`): „Pojawi się w formularzu …”, „Pojawi się jako osobna karta pod formularzem.” albo „Kalkulator nie użyje tej ceny. …” + blokada z podpowiedzią. Źródło: istniejąca klasyfikacja kart (`getRenderableProducts`), czytniki kategorii i `evaluateRangeKeyAddition` (`src/core/addPlacement.ts`; silnik `describePlacement` nie zna kategorii). Pewne przypadki: Duży Canon kreda od 10 szt. (poniżej: nikt nie czyta, D-245), satyna Dużego Canona tylko 11 progów (10, 20, 30, 40, 50, 100, 150, 200, 250, 300, 500), Ulotki każda ilość (D-249), zakresy Druku, Solwentu, Bannera, Roll-upu i Folii wg oceny zakresu (Folia z oklejaniem powyżej 20 m², D-250), Solwent: ilość w sztukach w grupie zakresów m² = „Kalkulator nie użyje tej ceny. Ta podgrupa liczy cenę za m² w zakresach… Zmień cenę zakresu w tabeli cennika.”. Gdy nie da się ustalić na pewno: „Dodano do cennika. Sprawdź wynik w kalkulatorze.” bez blokady. Zapisane wcześniej ceny, których kalkulator nie czyta, zostają w tabeli bez zmian.
- **Powód blokady (G):** pod właściwym polem, zawsze widoczny, powiązany `aria-describedby` (`title` zostaje); w tekstach kreatora nie ma słów „klucz” i „prefiks”; podgląd klucza w zwiniętych „Szczegółach technicznych” (pokazuje istniejący wpis, nie „-2”); nazwa zaczynająca się od nazwy kategorii: „Nazwa nie może zaczynać się od „Offset”. Wpisz samą nazwę produktu, np. „Ulotki A4”.”.
- **Mniej pól naraz (J):** istniejąca podgrupa — widać Kategorię, Podgrupę, Ilość (albo Od–Do, Liczbę stron, wymaganą Nazwę/Rozmiar) i Cenę; przycisk „Dodatkowe pola: …” (`aria-expanded`/`aria-controls`) pokazuje Materiał, Rozmiar, opisy, „Sposób wpisania ceny” na ich dawnych miejscach (ukrywa je osobna klasa panelu, bez zmiany `style.display`). Nowa podgrupa — dodatkowo Nazwa, „Za co podajesz cenę?”, Materiał, Rozmiar. Pole wymagane nigdy nie jest ukryte; ukryte pole z wartością albo błędem otwiera panel; zmiana kategorii lub podgrupy zwija panel i czyści wpisane w nim wartości. „Schemat liczenia” → „Za co podajesz cenę?” (wartości opcji bez zmian). Wstęp: „Dodaj cenę dla nowej ilości albo nowy produkt.”, dawny tekst pod „Jak to działa?”.
- **Brak ceny w zdaniu „gdzie się pojawi” (P1, 2026-12-28):** kalkulator nie pokazuje karty bez ceny, więc przy pustym polu kreator pisze „Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny pojawi się jako osobna karta pod formularzem.” (albo „…w formularzu …”), a linia „Puste: …” jest wtedy ukryta. Wpisane 0: „Cena 0 to brak ceny: klient zobaczy „—” i nie doda do koszyka.”. To samo w podpowiedzi papieru Dyplomów i Voucherów. Artykuły, Usługi, „nie wiadomo” i blokada: teksty bez zmian. Dodanie bez ceny nadal jest możliwe.
- **Stara cena 0 = brak ceny (P2, 2026-12-28):** pytanie „…nie ma jeszcze ceny. Ustawić 650,00 zł?”, odmowa bez kwoty; wpisane 0 przy istniejącej cenie: „…ma już cenę 500,00 zł. Wpisano 0, więc klient zobaczy „—”. Zmienić?”. „0,00 zł” nie pojawia się jako cena.
- **Zmienione pola istniejącej pozycji (P3, 2026-12-28):** ta sama cena i zmieniony materiał, rozmiar lub opis: „Cena bez zmian (500,00 zł). Zapisać zmienione pola: …?” [Anuluj][Zapisz zmiany] (ta sama droga zapisu co „Zmień”); inna cena: „Zapiszą się też: …”; pusta cena: „Zmienione pola nie zostały zapisane: …”. Puste pole opisu = bez zmian (zapisany opis i nazwa zostają); wyczyszczony materiał lub rozmiar = „usunięty”. Zgoda dotyczy dokładnie treści okna: gdy w międzyczasie zmieni się cena lub pola, kreator pyta ponownie.
- **Bez zmian:** format zapisywanych kluczy, wariantów i etykiet; kwoty w kalkulatorach (siatki: 0 różnic); parsery i kalkulatory; GAS; „Dodaj nową rzecz” (krok B), „Dodaj materiał”, „Dodaj papier”, „Dodaj format CAD”, dopłaty i minimum.
- **Poza zakresem:** pytanie „Zmień” w Zaproszeniach za sztukę, Broszurach, Canvas i Wlepkach (odmowa zostaje); wiele nakładów naraz; edycja cen w tabeli; nowe kategorie w menu; CAD Upload.
- **Funkcje do ponownego użycia (prompt 37):** `src/core/addItem/` — `parseQuantityInput`, `unitPriceFromTotal`, `formatUnitPriceLine`, `priceFieldLabel`, `describeNeighbourWarning`, `describePlacement`, `evaluateExistingPrice`, `collectTiersByKeyShape`, `mergeEffectiveDefinitions`.
- **Powiązane:** D-102, D-105, D-110, D-207, D-208, D-211, D-218, D-220, D-224, D-230, D-237, D-240, D-241, D-245, D-249, D-250.
- **Status:** OBOWIĄZUJE.

**Tabela: kategoria → podgrupa → gdzie się pojawia → za co jest cena** (pozycje listy „Podgrupa” w kreatorze; ilość testowa 60 szt.):

| Kategoria             | Podgrupa (z listy)                                                                                                                                                                             | Gdzie się pojawia                                                                                                       | Za co jest cena                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Druk A4/A3 + skan     | Druk czarno-biały A4; Druk kolorowy A4; Druk czarno-biały A3; … (10 pozycji)                                                                                                                   | zakres: formularz, gdy zakres jest wolny (ocena zakresu); inaczej kalkulator nie użyje                                  | wg wpisanej pozycji                                           |
| Druk A4/A3 + skan     | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| CAD wielkoformatowy   | CAD kolorowy – formatowy; CAD kolorowy – metr bieżący; CAD czarno-biały – formatowy; … (6 pozycji)                                                                                             | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | wg wpisanej pozycji                                           |
| Introligatornia       | Oprawa grzbietowa (listwa wsuwana); Oprawa kanałowa dyplomowa; Oprawa zaciskowa; … (6 pozycji)                                                                                                 | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | wg wpisanej pozycji                                           |
| Introligatornia       | Foliowanie – nowy próg ilościowy (cena/szt wg przedziału)                                                                                                                                      | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | za sztukę wg przedziału                                       |
| Introligatornia       | Oprawy – nowa pozycja (etykieta + cena, poza macierzą); Bindowanie – nowa pozycja (etykieta + cena, poza macierzą)                                                                             | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | wg wpisanej pozycji                                           |
| Plakaty A3-A0         | Plakaty 120g formatowe; Plakaty 120g nieformatowe; Fotoplakaty 260g satyna formatowe; … (6 pozycji)                                                                                            | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | za wpisaną ilość                                              |
| Plakaty A3-A0         | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Solwent - Plakaty     | Solwent 115g matowy; Solwent 150g półmat; Solwent 200g połysk; Solwent blockout 200g satyna                                                                                                    | zakres m²: formularz; ilość w sztukach: kalkulator nie użyje (zmień cenę zakresu w tabeli)                              | za m² w zakresie                                              |
| Solwent - Plakaty     | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Plakaty A4-A3         | Duży Canon A4 130/170g; Duży Canon A3 130/170g; Duży Canon A4 200g; Duży Canon A3 200g                                                                                                         | formularz od 10 szt.; poniżej: kalkulator nie użyje                                                                     | za wpisaną ilość                                              |
| Plakaty A4-A3         | Duży Canon A4 200g satyna — wpisz ceny przy ilościach z cennika; puste = liczone od kredy 200g; Duży Canon A3 200g satyna — wpisz ceny przy ilościach z cennika; puste = liczone od kredy 200g | formularz — tylko 11 progów satyny (10, 20, 30, 40, 50, 100, 150, 200, 250, 300, 500); inna ilość: kalkulator nie użyje | za wpisaną ilość                                              |
| Plakaty A4-A3         | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Vouchery              | KREDA (cena bazowa) – jednostronne: dodaj nowy próg ilości; KREDA (cena bazowa) – dwustronne: dodaj nowy próg ilości                                                                           | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | za wpisaną ilość                                              |
| Vouchery              | Nowa, niezależna podkategoria…                                                                                                                                                                 | formularz, gdy materiał i rozmiar z listy pasują do tabeli papieru; inaczej osobna karta                                | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Banner                | Banner powlekany (m²); Banner blockout (m²)                                                                                                                                                    | zakres: formularz, gdy zakres jest wolny (ocena zakresu); inaczej kalkulator nie użyje                                  | wg wpisanej pozycji                                           |
| Roll-up               | Wymiana wkładu roll-up                                                                                                                                                                         | zakres: formularz, gdy zakres jest wolny (ocena zakresu); inaczej kalkulator nie użyje                                  | wg wpisanej pozycji                                           |
| Folia szroniona / OWV | Folia szroniona – wydruk (m²); Folia szroniona – oklejanie (m²); Folia OWV – wydruk (m²); Folia OWV – oklejanie (m²)                                                                           | zakres: formularz, gdy zakres jest wolny (ocena zakresu); inaczej kalkulator nie użyje                                  | wg wpisanej pozycji                                           |
| Canvas / Płótno       | Canvas – z oprawą; Canvas – bez oprawy; Canvas bez oprawy – cena za m²                                                                                                                         | formularz Canvas                                                                                                        | za sztukę                                                     |
| Wlepki / naklejki     | Naklejki papier SRA3 – nowy próg (szt.); Naklejki folia SRA3 – nowy próg (szt.); Naklejki plotowane papier – nowy próg (szt.); Naklejki plotowane folia – nowy próg (szt.)                     | formularz Wlepki (własny kreator progów)                                                                                | za wpisaną ilość                                              |
| Wlepki / naklejki     | Naklejki wycinane po obrysie – nowy zakres (m²); Naklejki polipropylenowe – nowy zakres (m²); Naklejki standardowe folia – nowy zakres (m²)                                                    | formularz Wlepki (własny kreator progów)                                                                                | za m²                                                         |
| Wlepki / naklejki     | Nowy rodzaj naklejki – tabela szt.                                                                                                                                                             | formularz Wlepki (własny kreator progów)                                                                                | za wpisaną ilość                                              |
| Wlepki / naklejki     | Nowy rodzaj naklejki – grupa m²                                                                                                                                                                | formularz Wlepki (własny kreator progów)                                                                                | za m²                                                         |
| Wlepki / naklejki     | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Wizytówki             | Wizytówki standard 85×55 mm; Wizytówki foliowane 85×55 mm; Wizytówki Soft touch 85×55 mm; … (8 pozycji)                                                                                        | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | za wpisaną ilość                                              |
| Wizytówki             | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| ZAPROSZENIA           | Kreda A6 jednostronne bez składania; Kreda A6 jednostronne składane; Kreda A6 dwustronne bez składania; … (24 pozycji)                                                                         | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | za wpisaną ilość                                              |
| ZAPROSZENIA           | Za sztukę · Kreda 350g · A6 · jednostronne; Za sztukę · Kreda 350g · A6 · dwustronne; Za sztukę · Kreda 350g · A5 · jednostronne; … (35 pozycji)                                               | formularz Zaproszenia (cena za sztukę)                                                                                  | za sztukę                                                     |
| ZAPROSZENIA           | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Ulotki                | Ulotki jednostronne A5; Ulotki jednostronne A6; Ulotki jednostronne DL; … (8 pozycji)                                                                                                          | formularz Ulotki (każda dopisana ilość)                                                                                 | za wpisaną ilość                                              |
| Ulotki                | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Dyplomy               | Dyplomy – nowy próg ilościowy                                                                                                                                                                  | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | za wpisaną ilość                                              |
| Dyplomy               | Nowa, niezależna podkategoria…                                                                                                                                                                 | formularz, gdy materiał i rozmiar z listy pasują do tabeli papieru; inaczej osobna karta                                | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Dyplomy Ekonomiczny   | Dyplomy Ekonomiczny A5 – nowy próg ilościowy; Dyplomy Ekonomiczny A4 – nowy próg ilościowy; Dyplomy Ekonomiczny A3 – nowy próg ilościowy                                                       | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | za wpisaną ilość                                              |
| Dyplomy Ekonomiczny   | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Artykuły biurowe      | Teczki; Skoroszyty; Segregatory; … (10 pozycji)                                                                                                                                                | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | wg wpisanej pozycji                                           |
| Artykuły biurowe      | Nowa, niezależna podkategoria…                                                                                                                                                                 | formularz kategorii (własny kalkulator)                                                                                 | cena za sztukę (cena × ilość)                                 |
| Usługi                | Formatowanie i archiwizacja; Archiwizacja; Scalanie i przetwarzanie plików; … (7 pozycji)                                                                                                      | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | wg wpisanej pozycji                                           |
| Usługi                | Nowa, niezależna podkategoria…                                                                                                                                                                 | formularz kategorii (własny kalkulator)                                                                                 | cena za sztukę (cena × ilość)                                 |
| OFFSET                | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |
| Koperty               | Koperta (typ A–G, etykieta = litera); Koperta – pozycja artykułu biurowego                                                                                                                     | nie wiadomo (Dodano do cennika. Sprawdź wynik w kalkulatorze.)                                                          | wg wpisanej pozycji                                           |
| Broszury i katalogi   | Satyna 120g · A4; Satyna 120g · A5; Satyna 120g · DL; … (9 pozycji)                                                                                                                            | formularz Broszury (własny kreator)                                                                                     | za wpisaną ilość (nakład)                                     |
| Broszury i katalogi   | Nowa, niezależna podkategoria…                                                                                                                                                                 | osobna karta pod formularzem                                                                                            | wybrane w „Za co podajesz cenę?” (domyślnie za wpisaną ilość) |

Pary „nikt nie czyta”, które kreator dziś blokuje: Solwent (4 pozycje, ilość w sztukach), Duży Canon kreda poniżej 10 szt., Duży Canon satyna poza 11 progami, zakres nakładający się na istniejący albo niepoprawny (Druk, Solwent, Banner, Roll-up, Folia). Pary „nie wiadomo” (bez blokady, zdanie „Dodano do cennika. Sprawdź wynik w kalkulatorze.”): pozostałe pozycje stałe — m.in. Plakaty A3-A0 (klucz `…-{ilość}`, a kalkulator czyta klucze formatów), CAD, Introligatornia, Wizytówki, Dyplomy, Vouchery, Zaproszenia (stare progi), Artykuły, Usługi, Koperty.

### D-250 Folia z oklejaniem bez 0 zł i z cenami powyżej 20 m²; Modigliani z EXPRESS jedną kwotą

- **Dopisek (D-255):** formularz nie pokazuje już EXPRESS (cena i rozbicie zawsze bez dopłaty); dopłatę dolicza wyłącznie koszyk po przełączeniu.

- **Data:** 2026-12-24 (zadanie Karola, prompt 39).
- **Folia szroniona / OWV — brak ceny to „—”, nigdy 0,00 zł (D-102):** `calculateFoliaSzroniona` zwraca `basePrice`, `tierPrice` i `totalPrice` = `null`, gdy dla powierzchni nie ma ceny > 0 (wycena indywidualna albo usunięte zakresy) — dla każdej usługi tej kategorii, także dodanej w Ustawieniach. Dopłaty globalne i EXPRESS nie zamieniają `null` w kwotę. Widok: „—” w sumie i cenie za m², koszyk zablokowany, podpowiedź „Brak ceny — skontaktuj się z nami.”.
- **Oklejanie (`full-service`, `owv-full-service`) powyżej 20 m²:** zerowy próg fabryczny 21+ to tylko znacznik „wycena indywidualna” i nie blokuje zakresów dopisanych w Ustawieniach. Powierzchnia w zakresie z ceną > 0 = normalna cena i aktywny koszyk; w luce przed kolejnym wyższym zakresem z ceną = cena tego zakresu; powyżej ostatniego zakresu z ceną (albo bez żadnego zakresu ponad 20 m²) = wycena indywidualna, jak dotąd. Do 20 m² kwoty bez zmian. Przykład (cena wymyślona): `folia-szroniona-oklejanie-21-50` = 110 → 20 m² = 2400, 20,5 m² = 2255, 25 m² = 2750 (z EXPRESS 3300), 60 m² = wycena indywidualna; to samo dla OWV.
  - Komunikat „Powyżej N m² (oklejanie) — wycena indywidualna” pokazuje granicę z cennika (koniec ostatniego zakresu z ceną, min. 20); legenda: wpisany zakres ze swoją ceną, a „Wycena ind.” zaczyna się od pierwszej powierzchni bez ceny (np. 51+).
  - **Aktualizuje D-230** (reguła „sąsiedni zakres”, Folia szroniona) tylko dla Folii z oklejaniem: zakres dopisany powyżej 20 m² jest teraz czytany mimo zerowego progu 21+. Wspólne `appendStoredAdjacentRanges` i `calculateBasePrice` bez zmian (zmiana lokalna w `categories/folia-szroniona.ts`).
- **Zaproszenia, stare progi, papier Modigliani + EXPRESS:** reguła D-113 jak w Voucherach i Dyplomach: baza × (1 + Modigliani) = cena pozycji zaokrąglona do grosza, potem × (1 + EXPRESS). Formularz = koszyk (`Cart.setExpressForAll`) co do grosza; rozbicie ceny liczy EXPRESS od ceny z Modigliani, więc wiersze sumują się do „Razem”. Przykłady (EXPRESS 20%, Modigliani 20%): A6 jednostronne płaskie 100 szt. 105,00 → 108,00; A5 dwustronne płaskie 50 szt. 126,00 → 129,60; DL jednostronne płaskie 24 szt. 70,00 → 72,00; A6 jednostronne składane 100 szt. 162,40 → 167,04. **Potwierdza D-113.** Bez zmian: Modigliani bez EXPRESS, kreda i satyna, cennik za sztukę, dopłaty globalne, kwota do minimum (D-242).
- **Siatka cen:** wzorzec zmienia się tylko w dwóch liniach (`folia|full-service`, `folia|owv-full-service`): `0.00` → `—` dla ilości powyżej 20.
- **Poza zakresem:** Koperty z EXPRESS (formularz ich nie mnoży, koszyk mnoży — do decyzji Karola), Dyplomy A3 bez ceny, nowe ceny w `prices.json`, kreator, `gas/Code.gs`, układ kluczy.
- **Powiązane:** D-102, D-110, D-113, D-217, D-224, D-230, D-242, D-249.
- **Status:** OBOWIĄZUJE.

### D-249 Spójne ceny dla każdej ilości, zapisana siatka cen i ostrzeżenie w Ustawieniach

- **Dopisek (D-255):** formularz nie pokazuje już EXPRESS (cena i rozbicie zawsze bez dopłaty); dopłatę dolicza wyłącznie koszyk po przełączeniu.

- **Data:** 2026-12-23 (reguły zatwierdzone przez Karola).
- **Powyżej ostatniego progu:** Zaproszenia (stare progi) i Wlepki szt. (tabele fabryczne) = cena sztuki z ostatniego progu × ilość (D-110). Przykłady: Zaproszenia A6 jednostronne składane kreda 500 szt.: 125,00 → 416,67; Wlepki folia SRA3 100 szt.: 420 → 1400. Wlepki szt. MIĘDZY progami zostają „w górę do progu” (D-224).
- **Ulotki jedno- i dwustronne, wszystkie formaty:** ilość bez własnego progu = interpolacja liniowa między sąsiednimi progami (także przez próg usunięty ✕), powyżej ostatniego jak wyżej; poniżej pierwszego bez zmian. A4 jednostronne 60 szt.: 175 → 145,40; A4 dwustronne 700 szt.: 1299 → 999,60. Kwota na istniejącym progu bez zmian.
- **EXPRESS mnoży też dopłaty stałe** („kwota wpisywana”, „zł × ilość”) w każdej kategorii (`applySurcharges(…, express)`); formularz, włączenie i wyłączenie EXPRESS w koszyku dają tę samą kwotę. Wycinanie 250 zł + 25 zł: z EXPRESS 330 (było 325), po wyłączeniu 275 (było 270,83). Kwota porównywana z minimum (D-242) bez zmian.
- **Wlepki plotowane papier, 20 szt. = 169 zł** (wpisana cena; poprawka `prices.json`). 15 szt. = 189 zł jest zamierzone — jedyny jawny wyjątek reguły „większa ilość nie jest tańsza”.
- **Plakaty WF powyżej 300 szt.:** ten sam rabat co przy 300, bez górnego limitu; legenda pokazuje „300+ szt”. 120g formatowe 297×420, 301 szt.: 3612,00 → 3142,44.
- **Bindowanie plastik:** wiersz cennika (1–50, 51–100, 101–200) = liczba KARTEK w egzemplarzu, kolumna = liczba SZTUK (do 50, 51–100, od 101); powyżej 200 kartek wiersz 101–200. Klucze i ceny bez zmian (`do20 / 21-100 / 100plus` to tylko nazwy kolumn; mapowanie i progi w `core/bindowanieLabels.ts`). Etykieta równa starej domyślnej pokazuje się jako nowa domyślna przy odczycie (bez migracji danych), ręczne zostają. Bindowanie metal bez zmian. Spirala: 1 szt. × 60 kartek = 9 (było 5); 51 × 10 = 255 (było 459); 101 × 10 = 404 (było 1313).
- **Błędy uśpione:** Vouchery — próg dopisany dla jednej strony nie tworzy progu drugiej; Zaproszenia — próg z ceną 0 nie wchodzi do obliczeń (D-102).
- **Siatka cen:** wzorzec kwot cennika fabrycznego `tests/fixtures/siatka-cen.txt` (jedna linia na opcję: papier, format, strony, składanie, wariant; ilości: 1, każdy próg, próg ±1, 2× i 10× ostatni próg). `tests/siatkaCen.test.ts` (zwykły `npm test`, więc CI przy każdym PR) liczy siatkę produkcyjnymi funkcjami i porównuje z wzorcem (błąd: opcja, ilość, było, jest) oraz sprawdza reguły: wpisany próg = wynik, większa ilość nie jest tańsza, powyżej ostatniego progu kwota rośnie. **Po ZAMIERZONEJ zmianie ceny odśwież wzorzec ręcznie komendą `npm run siatka:odswiez` i przejrzyj diff pliku — nigdy test ani CI.**
- **Ostrzeżenie w Ustawieniach** (`core/thresholdWarning.ts`): po udanym „Zapisz cennik” i po dodaniu progu w kreatorze — jeśli WŁAŚNIE zmieniony próg jest tańszy od mniejszej albo droższy od większej ilości w tej samej grupie: „Zapisano. Sprawdź: 60 szt. kosztuje mniej (61,00 zł) niż 50 szt. (73,00 zł).”; kilka przypadków = pierwszy i „oraz N innych”. Bez blokady zapisu, bez okna; nie wraca przy zapisie bez zmian. Tylko kategorie z progami kwot za nakład.
- **Poza zakresem:** Wlepki szt. między progami, kategorie z zakresami, nowe progi satyny Dużego Canona i skanu, CAD Upload, `gas/Code.gs`, układ kluczy.
- **Aktualizuje (tylko w zmienionym zakresie):** D-215, D-224, D-234, D-235. **Powiązane:** D-102, D-110, D-113, D-217, D-242.
- **Status:** OBOWIĄZUJE.

### D-242 Minimalna cena usługi: wszystkie kategorie z kalkulatorem i szczelna blokada koszyka

- **Data:** 2026-12-23 (decyzja Karola: minimum ma działać w każdej kategorii z kalkulatorem, także przyszłych; klientka nie wpisuje znaczników).
- **Decyzja:** lista kategorii pochodzi z rejestru (`getCalculatorCategoryIds` = `CATEGORY_REGISTRY` minus jawna mapa wykluczeń `{ id: powód }` w `calculatorCategories.ts`), tak samo jak przy dopłatach (D-243). Poza listą, z powodem w kodzie: `uslugi`, `artykuly` (gotowe pozycje z cennika), `koperty` (brak kalkulatora), `modifiers`, `plakaty-wf` (alias grupy `solwent`; reguła „Solwent – Plakaty” obejmuje też zakładkę Plakaty A3-A0 i karty podgrup na `#/plakaty`). Każda inna kategoria dochodzi do listy sama.
- **Co porównujemy:** cenę CAŁEJ pozycji (nakład × stawka, z papierem i opcjami kalkulatora, np. trymer plakatów, zadruk/skalowanie CAD, koperty w zaproszeniach i voucherach, usługi CAD dodane do pozycji) PRZED dopłatami globalnymi i BEZ EXPRESS. Dopłata ani EXPRESS nigdy nie „ratują” ceny poniżej minimum. Równa minimum = OK (porównanie w groszach), cena nie jest podnoszona, „—” (brak ceny) zostaje dotychczasową blokadą bez komunikatu o minimum. „Ilość nie spełnia warunku” = ilość, przy której cena wychodzi poniżej minimum; osobnego ustawienia „minimalna ilość” nie ma.
- **Jedna reguła na kategorię obejmuje każdy jej formularz i kartę podgrupy:** Laminowanie = także Bindowanie, Oprawy, Introligatornia, Foliowanie i pozycje płaskie; druk-cad = także CAD Upload (wydruk Kolor i CZ-B; bez usług dodatkowych, patrz „Wyjątek”); solwent = także plakaty-wf; Dyplomy i Dyplomy Eko są osobne.
- **Wyjątek: usługi dodatkowe CAD Upload (decyzja Karola, 2026-12-23):** składanie od klienta, składanie nieformatowych i doklejanie pasków, dodawane osobnym przyciskiem, są dodatkiem do usługi, a nie osobną usługą, więc nie podlegają minimum druk-cad. Bramka przepuszcza je jako `{ exempt: "dodatek do usługi", categoryId: "druk-cad", addonId }` tylko dla id z zamkniętej listy `PRICE_MINIMUM_EXEMPT_ADDONS` (`priceMinimum.ts`). Wydruk w CAD Upload i formularz Druk CAD nadal podlegają minimum. Składanie i skan WF w formularzu Druk CAD nie mają własnego wejścia do koszyka: wchodzą do ceny pozycji z drukiem, jak wyżej.
- **Kwestia otwarta: koperty** w Zaproszeniach i Voucherach. Dziś wliczają się do porównywanej ceny; nie wiadomo, czy ta opcja zostanie, więc nic nie zmieniamy.
- **Bramka koszyka (main.ts, `passesCartGate`):** `ctx.cart.addItem` i `ctx.addToBasket` mają WYMAGANY drugi argument `CartGate`: `{ categoryId, servicePrice }` albo `{ exempt: "powód" }` (tylko uslugi, artykuly i dodatki z „Wyjątku”). Bramka (`checkPriceMinimumGate`, `priceMinimum.ts`) czyta regułę świeżo w chwili kliknięcia i jest fail-closed: nieznane `categoryId` (spoza rejestru), `exempt` bez powodu, z kategorią objętą minimum lub z `addonId` spoza listy, a gdy reguła istnieje — `servicePrice` niebędąca liczbą > 0 albo niższa od minimum → nic nie trafia do koszyka, toast z komunikatem reguły. Kontekst nie wchodzi do `CartItem`, localStorage ani zamówienia. Zdarzenie `document` „razdwa:addToCart” nie ma nadawcy w repo (grep) — odrzucane z toastem, bo nie niesie kontekstu ceny. Cofnięcie usunięcia (`cart.insertItem`) celowo omija bramkę: przywraca pozycję przyjętą wcześniej; pozycje już w koszyku w chwili ustawienia reguły zostają.
- **Formularze:** każdy woła wspólny `applyPriceMinimumGuard` (viewHelpers): komunikat pod wynikiem swojego formularza + `aria-disabled` przycisku; kliknięcie sprawdza `isButtonGuardDisabled`. Dyplomy, Zaproszenia, CAD Upload i karty podgrup (`dynamicSubgroups`) nie miały strażnika w kliknięciu — dodany. Naprawiona luka z audytu: karta własnej podgrupy za 5 zł przy regule 30 zł wchodziła do koszyka.
- **Szybka zmiana pola + klik:** hipoteza z czytania kodu potwierdziła się w kodzie (`autoCalc` kasował oczekujące przeliczenie przy kliknięciu, więc klik używał poprzedniego wyniku). Naprawa w jednym miejscu: `autoCalc` domyka (`flush`, faza capture) oczekujące przeliczenie PRZED obsługą kliknięcia. Test e2e: zmiana pól i klik w jednym zadaniu.
- **Komunikat układa program:** w formularzu Ustawień klientka wpisuje kwotę i opcjonalną „Podpowiedź dla sprzedawcy” (domyślnie „Zwiększ ilość lub rozmiar.”); pod polami podgląd na żywo „Minimalna cena tej usługi to 30,00 zł. Zwiększ ilość lub rozmiar.” (też w edycji). Zapis: ten sam format legend, bez nowych kolumn, pełne zdanie „Minimalna cena tej usługi to {kwota}. {podpowiedź}” (starsza wersja aplikacji też je odczyta); limit 200 znaków dotyczy całości. Klamry w podpowiedzi → „Wpisz sam tekst. Kwotę dodamy za Ciebie.” przy polu, bez zapisu. Stare zapisy bez migracji: przy wyświetlaniu `{kwota}`, `{liczba}`, `{30}`, `{30 zł}` = aktualna kwota (bez „zł zł”); przy edycji początek „Minimalna cena tej usługi to {…}” z separatorem jest odcinany, reszta trafia do podpowiedzi; własny tekst o innej budowie kalkulator pokazuje bez zmian do czasu zapisu edycji. Samo otwarcie edycji niczego nie zapisuje.
- **Tabela cen:** wiersz `modifier-dyn-minimum-*` przyjmuje tylko kwotę > 0 (≤ 99 999, 2 miejsca); usunięcie reguły wyłącznie przez ✕. Zamyka „znaną lukę” z D-236.
- **Mapa wejść do koszyka:** kategoria → formularz → plik → skąd `servicePrice`:

| Kategoria                   | Formularz                                                                     | Plik                                      | `servicePrice`                                                         |
| --------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------- |
| banner                      | Banner                                                                        | views/banner.ts                           | `calculateBanner` z `express:false` i bez dopłat (z oczkowaniem)       |
| broszury-katalogi           | Broszury                                                                      | views/broszury-katalogi.ts                | `basePrice`                                                            |
| canvas                      | Canvas                                                                        | views/canvas-fixed.ts                     | `basePrice`                                                            |
| druk-a4-a3                  | Druk A4/A3 + skan                                                             | views/druk-a4-a3-skan-view.ts             | `baseTotal`                                                            |
| druk-cad                    | Druk CAD                                                                      | views/druk-cad.ts                         | `basePrice` + opcje liczone od `basePrice` + usługi CAD                |
| druk-cad                    | CAD Upload (Kolor, CZ-B)                                                      | views/cad-upload.ts                       | suma przed `applyCadUploadExpress`; usługa dodatkowa osobno = `exempt` |
| dyplomy / dyplomy-eko       | Dyplomy standard / Eko                                                        | views/dyplomy.ts                          | baza × satyna × Modigliani (przed EXPRESS i dopłatami)                 |
| folia                       | Folia szroniona                                                               | views/folia-szroniona.ts                  | `basePrice`                                                            |
| laminowanie                 | Laminowanie, Bindowanie, Oprawy, Introligatornia, Foliowanie, pozycje płaskie | views/laminowanie.ts                      | `basePrice` / wartość przed `expressFactor` i dopłatami                |
| plakaty-a4-a3               | Duży Canon / Ekonomiczne                                                      | views/plakaty-a4-a3.ts                    | `basePrice` + trymer                                                   |
| plakaty-wf (reguła solwent) | Plakaty A3-A0                                                                 | views/plakaty-wf.ts                       | `basePrice` + trymer                                                   |
| solwent                     | Solwent – Plakaty                                                             | views/solwent-plakaty.ts                  | `basePrice`                                                            |
| rollup                      | Roll-up                                                                       | views/roll-up.ts                          | `basePrice`                                                            |
| ulotki                      | Ulotki cyfrowe                                                                | views/ulotki-cyfrowe.ts                   | baza × satyna                                                          |
| vouchery                    | Vouchery                                                                      | views/vouchery.ts                         | baza + satyna/Modigliani + koperty                                     |
| wizytowki                   | Wizytówki (standard, foliowane, softtouch, DELUXE)                            | views/wizytowki-druk-cyfrowy.ts           | baza × satyna                                                          |
| wlepki                      | Wlepki: szt. i m²                                                             | views/wlepki-naklejki.ts                  | `basePrice` / `calculateWlepki` bez EXPRESS i dopłat                   |
| wycinanie-folii             | Wycinanie z folii                                                             | views/wycinanie-folii.ts                  | `basePrice`                                                            |
| zaproszenia                 | Zaproszenia kreda                                                             | views/zaproszenia-kreda.ts                | cena bazowa (za sztukę / stara ścieżka) + koperty                      |
| każda                       | Karty własnych podgrup (także Offset)                                         | dynamicSubgroups.ts                       | `computeSubgroupPrice` (przed EXPRESS i dopłatami)                     |
| uslugi, artykuly            | gotowe pozycje                                                                | categories/uslugi.ts, artykuly-biurowe.ts | `exempt` (bez kalkulatora)                                             |

Pliki w `src/categories/` (druk-a4-a3-skan, druk-cad, dyplomy, plakaty, wizytowki) mają martwy kod `mount` — nie są w routerze; dostały kontekst ceny tylko dla typecheck.

- **Granica ochrony:** ochrona dotyczy interfejsu aplikacji. Zmiana danych (localStorage, wywołania w konsoli) przez narzędzia deweloperskie przeglądarki jest poza zakresem — strona działa bez serwera, który mógłby to egzekwować.
- **Czego NIE zmienia:** kwot w siatkach bez reguły (0 różnic), schematu koszyka i zamówienia, 16 kolumn arkusza, GAS, `prices.json`, istniejących minimów (30 szt. w Zaproszeniach, minimalna powierzchnia m², podnoszenie do 30 zł w Wycinaniu), wyglądu dopłat (D-243).
- **Poza zakresem:** minimalna ilość sztuk jako ustawienie; minimum całego koszyka; minimum per materiał; EXPRESS ✕; kasowanie starych plików z `src/categories/`.
- **Rozszerza:** D-236, D-102, D-113, D-243.

### D-244 Zamówienia do arkusza: cena za sztukę z dopłatami, powierzchnia poniżej 1 m² jako 1 usługa

- **Data:** 2026-12-23 (prompt 33, Karol).
- **Decyzja:** w kolumnie „Cena za sztukę” jest odtąd cena pozycji z dopłatami i EXPRESS (cena pozycji ÷ ilość), a nie sama stawka — serwer sprawdza Σ(ilość × cena) z sumą zamówienia. Pozycja z ilością powyżej 0 i poniżej 1 (np. 0,235 m²) idzie jako ilość 1 = jedna usługa za całą cenę pozycji, a dokładna powierzchnia stoi na początku Materiału („0,235 m², 470x500 mm, …”, przecinek, bez zer na końcu, do 6 miejsc). Ilości od 1 (także 1,5) bez zmian w kolumnie ilości. Pozycji poniżej 1 m² nie grupujemy.
- **Limity:** Materiał do 500 i Produkt do 1000 znaków łącznie. Przy przekroczeniu skracamy reszty opisów („…”), potem pomijamy wymiary; powierzchnie zostają. „|” w nazwie produktu zamieniamy na „/”. Pola klienta w formularzu mają limity serwera (Firma 120, E-mail 120, Kto dodał 80, Uwagi 900, imię i nazwisko po 80); dłuższy tekst dostaje komunikat przy polu.
- **Panel błędu:** odmowa serwera pokazuje „Serwer odrzucił zamówienie: {powód}”; bez powodu tekst jak dotąd.
- **Kwoty:** w kalkulatorach, koszyku, PDF i sumie zamówienia bez zmian (zmienia się tylko to, co trafia do arkusza).
- **Poza zakresem:** gas/Code.gs i arkusz; minimalna cena; `lastSendRequestId`.
- **Status:** OBOWIĄZUJE.

### D-247 Wizytówki foliowane: wybór folii mat / błysk w opisie zamówienia

- **Data:** 2026-12-23 (prompt 36, Karol).
- **Decyzja:** dla rodzaju Foliowane pojawia się pole „Folia” („— wybierz —”, „Mat”, „Błysk”) pod „Rozmiar”. Bez wyboru cena jest widoczna, ale przycisk koszyka jest zablokowany, a pod polem stoi „Wybierz folię: mat albo błysk.”; brak ceny (D-102) ma pierwszeństwo. Wybór trafia do opisu pozycji („100 szt, 85x55 mm, Kreda 350g, folia mat, EXPRESS…”), do rozbicia ceny („Folia: mat”), a stąd do koszyka, PDF i zamówienia. Zmiana rodzaju i dodanie do koszyka przywracają „— wybierz —”.
- **Cena:** bez zmian — mat i błysk mają jeden klucz `wizytowki-{rozmiar}-matt_gloss-{n}szt`; wybór nie wchodzi do `finish` ani do wyceny. Standard, SoftTouch i DELUXE bez zmian i bez pola.
- **Poza zakresem:** osobne ceny mat i błysk; folia jedno/dwustronna; kolumny arkusza; GAS.
- **Status:** OBOWIĄZUJE. Rozszerza D-204.

### D-245 Plakaty Duży Canon: progi kredy z cennika i brak obcinania ilości

- **Data:** 2026-12-23 (prompt 34, Karol).
- **Decyzja:** kreda Dużego Canona liczy progi fabryczne + ilości dopisane w cenniku (cena > 0), minus usunięte trwale; pusta, 0 lub błędna cena dopisanego progu = progu nie ma. Dopisany próg poniżej 10 szt. jest ignorowany (dolna granica 10 bez zmian). Powyżej najwyższego progu liczy D-110 (cena sztuki z ostatniego progu × ilość), bez górnego limitu — kreda i satyna. Do koszyka i zamówienia trafia ilość wpisana przez sprzedawcę. Satyna: siatka 11 progów i „komplet albo —” (D-102) bez zmian; kreda nie wpływa na satynę. Etykiety Ustawień kredy nie twierdzą już „tylko nadpisanie”.
- **Przed/po (ceny testowe, A4 170 g, ostatni próg 200 szt. = 250 zł):** 250 szt.: przed 250,00 zł jako 200 szt. → po 312,50 zł jako 250 szt.; z dopisanym progiem 500 szt. = 520 zł: 400 szt. = 430,00 zł (interpolacja), 600 szt. = 624,00 zł. Satyna A4, 1000 szt.: przed 720 zł jako 500 szt. → po 1440 zł. Kwoty do 200 szt. (kreda) i do 500 szt. (satyna) bez zmian co do grosza.
- **Powód:** sprzedawca wpisywał nakłady spoza tabeli, a kalkulator po cichu obcinał ilość i wyceniał mniej sztuk.

### D-241 Kreator podgrupy: materiał i format z listy (Dyplomy, Vouchery) + podpowiedź, gdzie cena zadziała

- **Data:** 2026-12-23 (prompt 29, Karol).
- **Decyzja:** w kreatorze „Dodaj wariant” dla Dyplomów i Voucherów materiał i rozmiar nowej podgrupy wybiera się z listy (pierwsza opcja „— nie podano —”, ostatnia „Inne (wpisz ręcznie)” pokazuje dotychczasowe pole tekstowe). Pod polami jest informacja (bez blokady dodawania): „Cena zadziała w formularzu Dyplomy/Vouchery: A4, kreda 250g.” albo „Ta podgrupa będzie osobną kartą pod formularzem.”. Powód: literówka w polu tekstowym cicho odłączała cenę od formularza.
- **Opcje:** Dyplomy — materiał 130g, 170g, 200g, 250g, 300g, 350g (kreda; satyna i Modigliani to dopłata od kredy, parser ich nie czyta, więc tylko przez „Inne”), format A3, A4, A5. Vouchery — kreda 130–350g („250g”), satyna 130–350g („satyna 250g”), „modigliani”; format DL, A4, A5, A6. Lista zapisuje wyłącznie teksty, które parsery już czytają (test sprawdza każdą kombinację).
- **Nic nie jest przepisywane:** wybór z listy wypełnia to samo pole (te same id) tylko po zmianie przez użytkownika; zapisany inaczej tekst („Kreda 250g”, „a4”) pokazuje „Inne” i trafia do zapisu znak w znak. Pozostałe kategorie: pola tekstowe jak dotąd.
- **Podpowiedź** korzysta z `isDyplomyPaperTableProduct` / `isVoucheryPaperTableProduct`, więc zgadza się z kalkulatorem (tylko schemat progowy; Vouchery: puste pole z nazwy podgrupy, „dwustronne” wyklucza).
- **Poza zakresem:** wybór kilku gramatur naraz i „Odłącz cenę”; Ulotki, Zaproszenia, Broszury i inne kategorie; „Dodaj materiał”/„Dodaj papier”; parsery, wycena i ceny; GAS.
- **Status:** OBOWIĄZUJE.

### D-243 Dopłaty globalne: kompaktowe karty, lista kategorii z rejestru, dopłaty w pozostałych formularzach Laminowania

- **Data:** 2026-12-22 (prompt 31, Karol).
- **Decyzja:** karta dopłaty jest niska i czytelna także przy długiej nazwie; każda kategoria poza Usługami i Artykułami da się wybrać dla dopłaty (także przyszłe); dopłata działa w każdym formularzu wybranej kategorii, w którym da się ją doliczyć na końcu (`applySurcharges`). Nazwy nigdy nie są ucinane ani skracane.
- **A. Wygląd (tylko `styles.css`):** siatka `align-items:start` (krótka karta nie rozciąga się do wysokości najwyższej w rzędzie); karta `padding 10px 12px`, `min-height 44px` (cel dotykowy), nazwa i etykiety pól ilości/kwoty 13px / 1.35, pola wpisywania 16px (iOS nie powiększa strony). Reguła `#viewContainer .form label` (15px) biła same klasy, więc 13px ma osobny blok o wyższej specyficzności (bez wyjątków per kategoria). Kolejność i miejsce kart (D-228) bez zmian.
- **B. Ustawienia:** pod nazwą dopłaty (dodawanie i edycja) podpowiedź „Krótko, bez ceny. Cenę dopiszemy sami, np. Rozłożenie wielu projektów (5,00 zł/szt.)” i podgląd karty tak, jak zobaczy ją klient (nazwa przez `textContent`). Bez blokady zapisu, nazwy istniejących dopłat bez zmian.
- **C. Lista kategorii:** `getCalculatorCategoryIds` (`src/core/calculatorCategories.ts`) = `CATEGORY_REGISTRY` minus jawna mapa wykluczeń `{ id: powód }`: `uslugi`, `artykuly` (decyzja Karola), `koperty` (brak kalkulatora), `modifiers` (nie kategoria), `plakaty-wf` (alias grupy `solwent`). Zastępuje ręczny zbiór w `surchargeCategories.ts`; wynik dziś = dokładnie te same 19 id. Nowa kategoria w rejestrze trafia na listę sama; `tests/calculatorCategories.test.ts` pilnuje kompletności (każda kategoria rejestru jest na liście albo ma powód). Funkcja nie zna pojęcia dopłaty (użyje jej minimalna cena); `PRICE_MINIMUM_ENFORCING_CATEGORY_IDS` bez zmian.
- **D. Nowe karty w Laminowaniu:** Bindowanie, Oprawy oraz pozycje płaskie (Bindowanie/Oprawy „custom”) dostały karty dopłat kategorii `laminowanie` (trzy typy: %, zł × ilość, kwota wpisywana). Dopłata liczona na końcu, PO EXPRESS (jak w zakładce Laminowanie): `applySurcharges("laminowanie", cena z EXPRESS, zaznaczone)`; niezaznaczona nie zmienia ceny. Brak ceny bazowej nadal blokuje koszyk (D-102) — dopłata nie „ratuje” pozycji. Nazwy dopłat w opisie koszyka i w podsumowaniu jak w innych formularzach. Pozycje płaskie: cena jednostkowa w koszyku bez zmian, gdy nic nie zaznaczono.
- **E. Pokrycie (kategoria → formularz → dopłaty):**

| Kategoria                                                                                                                                                                                    | Formularz                                                                                                 | Dopłaty | Dlaczego                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| banner, broszury-katalogi, canvas, druk-a4-a3, dyplomy, dyplomy-eko, folia, plakaty-a4-a3, rollup, solwent (+ plakaty-wf), ulotki, vouchery, wizytówki, wlepki, wycinanie-folii, zaproszenia | formularz kategorii (`applySurcharges`, plik:linia w historii nagłówka `surchargeCategories.ts` do D-243) | TAK     | bez zmian                                                                                                                                                                             |
| offset                                                                                                                                                                                       | generyczne karty podgrup (fabrycznie pusta, D-220)                                                        | TAK     | karta po dodaniu podgrupy                                                                                                                                                             |
| laminowanie                                                                                                                                                                                  | Laminowanie, Introligatornia, Foliowanie                                                                  | TAK     | było                                                                                                                                                                                  |
| laminowanie                                                                                                                                                                                  | Bindowanie, Oprawy, pozycje płaskie                                                                       | TAK     | dodane w D-243                                                                                                                                                                        |
| druk-cad                                                                                                                                                                                     | Druk (cena druku + opcje procentowe)                                                                      | TAK     | było                                                                                                                                                                                  |
| druk-cad                                                                                                                                                                                     | Składanie i skanowanie WF (dodatki doliczane do pozycji)                                                  | NIE     | składniki pozycji głównej; dopłata kategorii liczy się od ceny druku (zmiana objęłaby wyniki zaznaczonych już dopłat) — na razie NIE                                                  |
| cad-upload (`druk-cad`)                                                                                                                                                                      | upload plików z cenami wierszy i usługami                                                                 | NIE     | każdy plik ma własne przeliczenie (A4/mb/składanie/skan) — to więcej niż doliczenie `applySurcharges` na końcu; NIE, decyzja Karola 2026-12-22: działającego mechanizmu nie zmieniamy |
| uslugi, artykuly                                                                                                                                                                             | —                                                                                                         | NIE     | decyzja Karola                                                                                                                                                                        |
| koperty                                                                                                                                                                                      | —                                                                                                         | NIE     | brak kalkulatora                                                                                                                                                                      |

- **Przed / po:** bez zaznaczonej dopłaty 0 różnic kwot (testy siatek dopłat, `priceMinimum`, `offset`). Zapis dopłat (legendy, klucze, 16 kolumn) bez zmian.
- **Poza zakresem:** dopłaty w Usługach i Artykułach; dane i nazwy klientki; reguły minimum i układ koszyka (prompt 32); EXPRESS; etykiety w tabeli cen; GAS; `prices.json`.
- **Rozszerza:** D-228, D-234, D-235, D-236.

### D-240 Ustawienia: czytelna etykieta automatyczna zamiast surowego klucza; oczkowanie za m²

- **Data:** 2026-12-22 (prompt 28, Karol).
- **Decyzja:** klientka widzi w Ustawieniach po polsku, co oznacza każda cena. Oczkowanie Banneru jest opisane jako „Dopłata za oczkowanie (zł/m²)” (tak liczy kalkulator, potwierdzone 2026-12-20; kwota i liczenie bez zmian). Nowy próg dodany bez nazwy dostaje opis jak sąsiednie progi, np. „Solwent 150g półmat – 41–60 m²” zamiast „solwent 150g 41 60”.
- **Etykieta ręczna jest nietykalna.** Zamieniamy wyłącznie tekst IDENTYCZNY z dawnym automatycznym: surowy klucz (`key.replace(/-/g," ")`) w rodzinach niżej albo dokładnie „Dopłata za oczkowanie (cena za oczko)”. Etykieta podobna, ale nie identyczna, zostaje.
- **Tylko przy wyświetlaniu.** Bez migracji, bez zapisu do arkusza przy starcie; kolejne „Zapisz cennik” może utrwalić nowy tekst tą samą drogą co dotąd (`persistedLabels`). Dotyczy etykiety w `customPriceLabels` i w `variant.label` (`isLegacyAutoLabel` w `resolvePriceLabelFor` i `resolveDisplayLabel`).
- **Rodziny z surowym fallbackiem:** banner-{powlekany|blockout}, druk-{bw|kolor}-{a4|a3}, folia-szroniona-{wydruk|oklejanie|owv-wydruk|owv-oklejanie}, laminowanie-{a3..a6}, laminowanie-bindowanie-plastik-_, plakaty-duzy-canon-_, rollup-{85|100|120|150}x200, skan-{auto|reczne}, solwent-{115g|150g|200g|blockout-200g}, vouchery-{n}-{jed|dwu}.
- **Skąd etykieta nowego progu:** z etykiety istniejącego fabrycznego progu tej samej serii (`getSeriesAutoLabel`) — ten sam początek, podmieniony tylko zakres lub ilość, ta sama jednostka (szt., m², stron, kartek); zakres otwarty jak w serii („51+ m²”). Seria nierozpoznana albo końcówka nie jest progiem → zachowanie jak dotąd. Bez ręcznej listy etykiet.
- **Przed / po:** z 753 fabrycznych kluczy zmienia się tylko `banner-oczkowanie`; 752 etykiety identyczne. Klucze, ceny, kolejność i grupowanie wierszy bez zmian (sortowania czytają klucze, nie etykiety).
- **Poza zakresem:** etykiety wpisane ręcznie; synchronizacja etykiet przez nowe pole arkusza; GAS; klucze i ceny; etykiety w kalkulatorach i koszyku; nazwy podgrup klientki; `prices.json`; formularz Banneru (już pokazuje „za każdy 1 m2”).
- **Status:** OBOWIĄZUJE.

### D-238 Wizytówki: „—” przy braku ceny rodzaju, walidacja ilości, siatka na produkcyjnej funkcji

- **Data:** 2026-12-22 (zadanie Karola: audyt Wizytówek, fałszywy alarm „24 punkty z błędem” w siatce).
- **Decyzja:** pracownik, który wybierze Foliowane, SoftTouch albo DELUXE bez cen w cenniku, widzi „—”, zablokowany koszyk i komunikat, że brakuje ceny rodzaju (nie że ilość jest zła). Testy i siatka regresji liczą funkcją, której używa aplikacja.
- **A. Silnik (`calculateBusinessCards`):** ilość niebędąca liczbą całkowitą ≥ 1 (NaN, 0, ujemna, ułamek) → „Ilość musi być liczbą całkowitą co najmniej 1.” (dotąd NaN dawał cenę ostatniego progu, 0/−5/33,5 cenę pierwszego; formularz tego nie przepuszczał). Pusta tabela rodzaju → `WizytowkiNoPriceError`: „Brak ceny dla rodzaju Foliowane (85×55) w cenniku.” (analogicznie SoftTouch, Standard, „DELUXE – UV 3D + SOFTTOUCH”, „DELUXE – UV 3D + ZŁOCENIE + SOFTTOUCH”). Progi, interpolacja, clamp poniżej pierwszego progu i cena/szt × ilość nad najwyższym (D-110) bez zmian. Cena nigdy nie jest brana z innego rodzaju ani rozmiaru.
- **B. Widok:** przy `WizytowkiNoPriceError` wynik jest widoczny z „—” (`renderPriceResult` z `totalPrice: null`), koszyk `aria-disabled`, komunikat pod polem Rodzaj (Standard/Foliowane/SoftTouch) albo pod polem ilości opcji (DELUXE). Rozbicie ukryte. Inne błędy jak dotąd; w gałęzi standard catch zeruje `currentResult` i `currentOptions` (jak DELUXE). Pusta legenda Foliowane/SoftTouch/DELUXE = jeden wiersz z „—” w każdej komórce. Żadna opcja wyboru nie znika.
- **C. Stawki:** satyna i EXPRESS czytane przy każdym renderze rozbicia i przy dodaniu do koszyka (dotąd raz przy montażu, więc po `prices-updated` rozbicie pokazywało „20% × …” przy stawce 30%). Opis koszyka „EXPRESS (+N%)” bierze N z aktualnej stawki (domyślnie 20%).
- **D. Testy:** blok Wizytówek w `siatkaDoplaty.test.ts` woła produkcyjny `quoteWizytowki` (Standard/Foliowane/SoftTouch × 2 rozmiary × 9 ilości × satyna × EXPRESS + DELUXE 2 opcje × 4 ilości × EXPRESS); brak ceny rodzaju = `BRAK_CENY`, inne wyjątki `ERR:`. `wizytowki.test.ts` przeniesiony na produkcyjną funkcję: nad najwyższym progiem cena/szt × ilość (2000 szt 85×55 = 580 zł, 1500 szt 90×50 = 450 zł) — to opis tego, co klient już dziś dostaje; stara płaska cena (290/300 zł) wynikała z nieużywanej funkcji `categories/wizytowki.ts` (@deprecated, zostaje w repo bez importów produkcyjnych).
- **Przed / po (zrzut 232 punktów produkcyjnego `quoteWizytowki`):** 72 kwoty (Standard) identyczne, 0 różnic liczbowych; 160 punktów bez ceny rodzaju zmienia tylko tekst błędu („Brak progu cenowego dla takiej ilości.” → „Brak ceny dla rodzaju …”). Reszta siatki (1285 kluczy) bez zmian.
- **Smoke „wizytowki DELUXE” (flake):** przyczyna to przeładowanie strony w świeżym kontekście po wyborze rodzaju (`init.js`: `controllerchange` po pierwszej rejestracji SW; `cache-buster.js`: czyszczenie cache + `location.reload()`). Test stubuje rejestrację SW i nie ładuje cache-bustera; bez zmiany timeoutów. 140/140 zielonych (w tym 3 × 40 przy 6 workerach, gdzie wcześniej padało ok. 10%).
- **Czego NIE zmienia:** `prices.json`, schematu danych, GAS, kwot dla poprawnych ilości, `renderPriceResult`, `setButtonGuarded`, `finalizeSatynaPrice`, innych kategorii.
- **Poza zakresem:** ukrywanie rodzajów bez cen, zmiana modelu cen, różnicowanie papieru 300g/350g, ostrzeżenie o jednym progu w Ustawieniach, ✕ EXPRESS, etykiety kluczy w Ustawieniach.
- **Rozszerza:** D-102, D-110, D-204, D-213.

### D-237 Ustawienia: cena zapisuje się dokładnie taka, jaką wpisano, albo wcale (walidacja i dokładność pola ceny)

- **Data:** 2026-12-22 (zadanie Karola: audyt pól cen w Ustawieniach).
- **Decyzja:** jedna reguła `parsePriceInput` (kropka i przecinek, liczba ≥ 0; puste i 0 = „do uzupełnienia”, D-102; ujemna i tekst = błąd) dla pól cen w tabeli i w kreatorach. Zapis bez edycji nigdy nie zmienia ceny, której nikt nie ruszał.
- **A. Pole w tabeli:** `type="text" inputmode="decimal" autocomplete="off"`, `aria-label` z nazwą pozycji, `data-orig` = wyświetlona wartość. Wyświetlanie przez `formatPriceForInput`: minimum 2 miejsca, a gdy wartość ma więcej — pełna dokładność do 6 (53 → `53.00`, 0.125 → `0.125`). Format zapisu bez zmian (liczba albo null, z kropką).
- **B. Flush:** cenę przepisuje do `prices` TYLKO wiersz, którego tekst różni się od `data-orig` (`planPriceFlush`, czysta). Zmieniony wiersz przechodzi przez `parsePriceInput`; błąd → `prices` bez zmian. Gdy jest choć jeden błąd, nie jest stosowana żadna zmiana (ani cen, ani etykiet). Po zastosowaniu `data-orig` = bieżący tekst (inaczej „cofnięcie” do pierwotnej wartości wyglądałoby na brak zmiany). Pola disabled (cena pochodna) pomijane.
- **C. Wywołujący:** błąd ceny przerywa akcję PRZED zmianą stanu i renderem — zmiana zakładki, „Dodaj”, przywracanie pozycji, „Zapisz cennik” (przed zmianą stanu przycisku), eksport kopii i import (sprawdzenie przed potwierdzeniem). Komunikat „Popraw cenę: „{nazwa}” [i jeszcze N]. Wpisz liczbę, np. 12,50.”, focus na pierwszym błędnym polu, wpisany tekst zostaje.
- **D. Stan błędu pola:** `aria-invalid="true"`, ramka i tekst „Wpisz liczbę, np. 12,50” pod polem (`aria-describedby`), kolor #b91c1c (≈ 6,5:1), znika po poprawnym wpisie.
- **E. Kreatory:** `#new-price-value`, `.tier-price` („Dodaj materiał”, „Dodaj papier”), `#idb-new-price` i 4 stawki formatu CAD → `type="text" inputmode="decimal"` + `parsePriceInput`. Próg z błędną ceną → komunikat z numerem progu i przerwanie (dotąd `continue` bez słowa); całkiem puste wiersze nadal pomijane. CAD: błędna stawka dotąd = puste pole, teraz komunikat.
- **Przed / po:**
  - „-10” w tabeli: zapis −10 → komunikat, focus, stara cena.
  - „12-5”: pole `number` puste → null, cena znika bez słowa → komunikat, tekst zostaje.
  - „12,5” wpisane klawiaturą w polu `type=number`: błąd 125 (potwierdzony na main w Chromium z en-US i pl-PL: zakładka Banner, wpis klawiaturą, zapis) → 12,5 (pole tekstowe).
  - 0,125 / 0,085 przy zapisie bez edycji: 0,13 / 0,09 → bez zmian.
  - Próg „abc” w „Dodaj materiał”/„Dodaj papier”: pominięty po cichu → komunikat „Próg N”.
  - Puste pole i 0: null / 0, „do uzupełnienia” → bez zmian.
- **F. Flush przed innymi akcjami panelu (dokończenie):** wpisana, niezapisana cena (i etykieta) nie ginie, gdy admin zrobi coś innego niż „Zapisz”. `flushOrReport()` jest przed pierwszą zmianą stanu w: ✕ wiersza, usunięciu pustej podgrupy, ✕ w „Pozycje bez zakładki”, zmianie `#new-price-category`, zmianie nazwy podgrupy, „Dodaj materiał”, „Dodaj papier”, dodaniu i usunięciu formatu CAD, usunięciu materiału, dodaniu / edycji / ✕ dopłaty globalnej i dodaniu / edycji / ✕ minimalnej ceny (edycja i ✕ idą przez `updateGlobalSurcharge` / `removeGlobalSurcharge`). Tam, gdzie jest `confirm`: najpierw zgoda, potem flush, potem zmiana; anulowanie niczego nie zmienia.
  - ✕ wiersza i ✕ dopłaty przekazują klucz usuwanego wiersza (`flushOrReport(klucz)`): jego cena i etykieta nie są walidowane ani zapisywane, więc „abc” w usuwanym wierszu nie blokuje usunięcia, a usunięty klucz nie wraca przez flush. Błąd w INNYM wierszu przerywa akcję.
  - Zmiana `#new-price-category` przy błędnej cenie: selektor wraca do aktywnej kategorii, tabela się nie zmienia.
  - Edycja dopłaty / minimum: wartość z formularza edycji wygrywa z tekstem w wierszu tabeli tego samego klucza (wiersz stawki jest pomijany we flushu, potem nadpisany renderem).
  - **Bez flush (świadomie zastępują dane):** „Pobierz ceny z arkusza” i bootstrap z arkusza, „Przywróć” (reset), render po imporcie, render po zapisie (z wyjątkiem: gdy admin wpisał cenę w trakcie zapisu, `hasUnflushedPrice()` pomija przerysowanie, a wpis czeka na kolejny „Zapisz”; bez flush, bo flush w połowie pisania zapisałby niepełną liczbę), odświeżenie po zdarzeniu `storage` z innej karty, start na pustym urządzeniu. Martwy `#btn-add-wlepki-tier` nie ruszany.
- **Dowód:** zapis bez edycji na fabrycznym cenniku po przejściu przez wszystkie zakładki: 0 zmienionych wartości względem `prices.json` (e2e). 91 kluczy „dopisanych” to klucze Zaproszeń wyliczane przez `loadPrices`, nie przez flush.
- **Czego NIE zmienia:** formatu danych, GAS, `prices.json`, kalkulatorów, pól ilości / od–do / długości / %.
- **Poza zakresem:** zamiana ułamka na procenty w „Dopłatach globalnych”; kontrola zakresu min–max dla kwoty domyślnej (luka D-235); reguła „> 0” dla `modifier-dyn-minimum-*` (D-236); naprawa cen już zaokrąglonych w arkuszu klientki; lista gramatur; etykiety. Niezrenderowany kod `#btn-add-wlepki-tier` (pole `#wlepki-tier-price` nie istnieje w szablonie) — nie ruszany.
- **Rozszerza:** D-102, D-106, D-227, D-235.

### D-236 Minimalna cena usługi z blokadą koszyka (reguła w rejestrze dopłat, nigdy dopłata)

- **Data:** 2026-12-22 (decyzja Karola: klientka ustawia w Ustawieniach minimalną cenę usługi dla kategorii; pierwsza kategoria: Wycinanie z folii).
- **Decyzja:** gdy cena SAMEJ usługi (przed dopłatami globalnymi i przed EXPRESS, D-113; w Wycinaniu `result.basePrice` = powierzchnia × stawka) jest niższa niż minimum, kalkulator pokazuje komunikat (np. „Minimalna cena tej usługi to 30,00 zł, zwiększ rozmiar obszaru wycinania.”), cena NIE jest podnoszona (pokazujemy wyliczoną), a „Dodaj do koszyka” jest zablokowane mechanizmem D-102 (`setButtonGuarded` + `flashFieldHints`). Cena ≥ minimum (równa też) → brak komunikatu. Cena „—” (D-102/D-224) → tylko dotychczasowy stan „—”, bez komunikatu minimum. Komunikat jest świadomym, jedynym wyjątkiem od zasady „komunikaty = chaos”; bez alertów i modali w kalkulatorze.
- **Model danych (bez GAS, kolumn i nowego rejestru):** wiersz w TYM SAMYM rejestrze co dopłaty globalne: `__surcharge__minimum-{kategoria}` + `modifier-dyn-minimum-{kategoria}` (kwota w zł, > 0, max 2 miejsca, ≤ 99 999). Typ i treść w `legend`: `surcharge-cats:{kategoria}|minimum:{encodeURIComponent(treść)}` (przecinek, średnik, dwukropek, cudzysłów, polskie znaki bezpieczne). Zapisy % / zł × ilość / kwota wpisywana bajt w bajt jak w D-227/D-234/D-235 (dowód: siatki `siatkaDoplaty`, `siatkaReszta`, `siatkaDoplatyQty`, `siatkaDoplatyKwota` origin/main vs gałąź = 0 różnic). Drafty, „Pobierz ceny z arkusza”, round-trip 16 kolumn, ✕ (`removeGlobalSurcharge`, D-228) i edycja (`updateGlobalSurcharge`, D-229) działają bez kopiowania.
- **Założenia:** (1) jedna reguła na kategorię, id stałe `minimum-{kategoria}`; druga odrzucona („Ta kategoria ma już minimalną cenę — edytuj ją na liście”); kategorii nie zmienia się w edycji (✕ + dodanie). (2) Treść: max 200 znaków, `{kwota}` → `formatPLN(minimum)`; domyślna w formularzu z końcówką o obszarze wycinania, pusta treść → „Minimalna cena tej usługi to {kwota}.”. (3) Kwota ≤ 0 (np. wyzerowanie wiersza w tabeli cen, gdzie nie ma walidacji — jak luka (1) w D-235) = brak reguły. (4) Picker kategorii = tylko `PRICE_MINIMUM_ENFORCING_CATEGORY_IDS` (dziś `wycinanie-folii`); reguła z kategorią spoza zbioru (np. z arkusza) → ostrzeżenie „nie działa w: …”. (5) Test kompletności: każdy id zbioru ma w widoku `evaluatePriceMinimum("{id}", …)`.
- **Nigdy dopłata:** jedno miejsce odfiltrowania — `isChargeableSurcharge` w `getSurchargesForCategory` (karty, `applySurcharges`, nazwy koszyka, podsumowanie). Listy, select „Usuń” i ostrzeżenie dopłat w Ustawieniach filtrują ten sam predykat; `getSurchargeDefinitions` zostaje bez filtra (potrzebuje go ✕ z tabeli cen i „Pozycje bez zakładki”).
- **Logika:** jedyna w `src/core/priceMinimum.ts` (`getPriceMinimumRule`, `evaluatePriceMinimum` — porównanie po zaokrągleniu do groszy, rejestr czytany świeżo); UI: `updatePriceMinimumNotice` w `viewHelpers.ts` (`role="status"`, `aria-live="polite"`, `textContent`, ikona „⚠” + kolor #b91c1c).
- **Wycinanie z folii, zgodność wsteczna:** gdy reguła istnieje (kwota > 0) `calculateWycinanieFolii` pomija literał „minimum 30 zł” (nic więcej w tabeli się nie zmienia), legenda `#wf-legend-min` pokazuje kwotę reguły („30,00 zł / zlecenie”). Bez reguły zachowanie i legenda identyczne jak dotąd; ✕ reguły przywraca podnoszenie do 30 zł. Early return D-224 bez zmian.
- **Czego NIE zmienia:** `computeTotalPrice.ts` (reguła `pln` zostaje), `removeGlobalSurcharge`, karty i CSS dopłat, `gas/`, `prices.json`, kategorie bez reguły (siatka 0 różnic), D-224/227/228/229/232–235.
- **Poza zakresem:** minimum per materiał; minimum w innych kategoriach (kandydaci: folia szroniona, wlepki ×3, solwent, plakaty legacy 200 g — tam minimum m² podnosi powierzchnię; Zaproszenia — minimum 30 szt. z własną blokadą); usunięcie literału 30 zł z kodu i `prices.json` (osobna decyzja po wdrożeniu reguły); minimum łączne koszyka; EXPRESS; automatyczna migracja/usunięcie martwego wiersza „Kwota MINIMALNA Wycinania” (jest tylko podpowiedź + „Wypełnij formularz”).
- **Znane luki:** edycja wiersza `modifier-dyn-minimum-*` w tabeli cen nie ma walidacji > 0 (wartość ≤ 0 = brak reguły, bez błędu).
- **Rozszerza:** D-102 (blokada koszyka), D-103/D-234/D-235 (rejestr dopłat), D-113 (kolejność: minimum przed dopłatami i EXPRESS).

### D-235 Dopłata globalna „+zł kwota wpisywana (min–max)” (trzeci typ obok „+%” i „+zł × ilość”)

- **Data:** 2026-12-21 (decyzja Karola: dopłata ze zmienną kwotą wpisywaną przez sprzedawcę w zakresie, np. „Przygotowanie napisu do wycinania”, 20 zł, 20–50 zł, Wycinanie z folii)
- **Decyzja:** w Ustawieniach → „Dodaj dopłatę globalną” trzecie radio „+zł kwota wpisywana (zakres)”: nazwa, kwota domyślna, minimum, maksimum (zł), kategorie. W kalkulatorze karta „{Nazwa} (20–50 zł)” w tym samym `.surcharge-grid` co karty % i zł × ilość; po zaznaczeniu pole „Kwota (zł):” wypełnione kwotą domyślną, edytowalne, ze stałą podpowiedzią „Zakres: 20–50 zł”.
- **Model danych (bez zmiany schematu, GAS i kolumn):** ta sama para `__surcharge__{id}` + `modifier-dyn-{id}`; wartość klucza = kwota DOMYŚLNA w zł. Zakres jedzie w `legend`: `surcharge-cats:a,b|amount:20-50` (liczby z kropką, max 2 miejsca). Zapis % (`surcharge-cats:a,b`) i zł × ilość (`…|perqty:<etykieta>`) BAJT W BAJT jak w D-234. Znacznik `|amount:` bez poprawnego zakresu = definicja niepoprawna: karta się nie renderuje, nic nie liczy, Ustawienia pokazują „brak zakresu — edytuj” (bez wyjątku, bez zgadywania zakresu).
- **Walidacja definicji (dodawanie i edycja, `validateSurchargeAmountDefinition`):** 0 < min ≤ domyślna ≤ max ≤ 99 999, max 2 miejsca po przecinku, przecinek akceptowany, min = max dozwolone. Komunikat z nazwą pola przez `showAddErrorModal`.
- **Walidacja wpisu w kalkulatorze:** JEDNA funkcja `evaluateSurchargeAmountEntry(def, raw)` → `empty` (puste lub 0) | `valid` | `out-of-range` | `invalid` (tekst, ujemna, >2 miejsc). (Nazwa inna niż w zadaniu, bo `parseSurchargeAmountInput(raw)` istnieje od D-234 jako parser stawki; format kwoty współdzielą przez jedną stałą.) Używają jej `applySurcharges`, nazwy, podsumowanie i stan błędu pola. Dolicza się wyłącznie `valid`; kwota nigdy nie jest przycinana do min/max.
- **Liczenie:** cena = baza × (1 + Σ%) + Σ(zł × ilość) + Σ(kwoty wpisane). Kwota wpisana dolicza się raz do ceny CAŁEJ pozycji, nie podlega procentom innych dopłat ani ilości zamówienia. Miejsce w kolejności D-113 bez zmian (tam, gdzie działa `applySurcharges`).
- **Token:** ten sam format i separator co D-234: `{id}*{kwota znormalizowana kropką}` (np. `przygotowanie-napisu*25.5`); `collectCheckedSurchargeIds` zawsze wysyła surową znormalizowaną wartość (też pustą), decyzję „dolicz / nie” podejmuje wyłącznie `evaluateSurchargeAmountEntry`. Dla % i zł × ilość tablica identyczna jak dotąd.
- **Stan błędu:** poza zakresem lub niepoprawna kwota → dopłata się nie dolicza (cena, podsumowanie, koszyk), pole dostaje `aria-invalid="true"` i klasę `.surcharge-amount--invalid` (czerwona ramka), podpowiedź zmienia tekst na „Poza zakresem: 20–50 zł” (kolor #b91c1c). Puste/0 = stan neutralny. Bez alertów, modali i blokady „Dodaj do koszyka”. Stan odświeża `collectCheckedSurchargeIds` — jedno miejsce, które woła każdy widok przy przeliczeniu (zero kodu per kategoria).
- **Prezentacja:** podsumowanie „+ {Nazwa} (25,00 zł)”; koszyk: nazwa po przecinku + „ 25,00 zł” (np. „…, Przygotowanie napisu do wycinania 35,00 zł”). Lista w Ustawieniach: „20,00 zł (zakres 20–50 zł, kwota wpisywana)”; select i potwierdzenie ✕ tym samym formatterem (`surchargeValueText`), nigdy „+2000%”. Etykieta wiersza w tabeli cen: „Dopłata globalna (kwota domyślna, zł): {nazwa}”. Ukryta karta nie dolicza (filtr D-228).
- **Typ niezmienny** (jak D-234). Edycja: nazwa, kwota domyślna, min, max, kategorie.
- **Znane luki:** (1) kwota domyślna edytowana z tabeli cen (wiersz `modifier-dyn-{id}`) nie przechodzi walidacji zakresu w ścieżce zapisu tabeli (D-106 nieprzebudowywana) — kalkulator pokaże wtedy pole z czerwoną ramką, gdy domyślna leży poza zakresem; (2) po „prices-updated” widok Wycinania z folii renderuje karty od nowa, więc wpisana kwota wraca do domyślnej (to samo zachowanie co pole ilości z D-234; nie zmieniane); (3) EXPRESS w ścieżkach `finalizeSatynaPrice`, Dyplomy, Vouchery, Broszury mnoży też kwotę stałą (jak w D-234).
- **Czego NIE zmienia:** dopłaty % i zł × ilość (dowód: siatka `tests/siatkaDoplatyKwota.test.ts`, 1214 punktów w 19 kategoriach, origin/main vs gałąź = 0 różnic, HTML kart % i zł × ilość identyczny), `removeGlobalSurcharge`, dopłaty fabryczne (D-232), pliki kategorii, EXPRESS, `gas/`, `prices.json`. Ceny nigdy w kodzie ani seedach.
- **Poza zakresem:** zmiana typu istniejącej dopłaty, min/max dla typów % i zł × ilość, blokada koszyka przy złej kwocie, minimalna cena usługi, migracja wiersza klientki „PRZYGOTOWANIE napisu do wycinania od 20 do 50 zł” (usuwa ręcznie ✕).
- **Rozszerza:** D-103 (dopłaty globalne: %, D-234 zł × ilość, D-235 kwota wpisywana) i D-234.
- **Status:** OBOWIĄZUJE

### D-234 Dopłata globalna „+zł × ilość” (obok „+% do ceny”)

- **Data:** 2026-12-21 (decyzja Karola: klientka wybiera typ dopłaty globalnej; kwota stała × ilość wpisywana przy zamówieniu)
- **Decyzja:** w Ustawieniach → „Dodaj dopłatę globalną” wybór typu („+% do ceny” domyślnie, „+zł × ilość”). Typ „zł × ilość” ma: nazwę, kwotę za 1 szt. (zł, > 0, przecinek akceptowany, max 2 miejsca), etykietę pola ilości (domyślnie „Ilość (szt.)”, max 40 znaków) i kategorie. W kalkulatorze to karta z checkboxem w tym samym kontenerze `.surcharge-grid` co dopłaty % (D-228, przed „Dodaj do koszyka”); po zaznaczeniu pod kartą pojawia się pole „{etykieta}:”.
- **Model danych (bez zmiany schematu, bez nowej kolumny GAS, `gas/Code.gs` nietknięty):** ta sama para `__surcharge__{id}` + `modifier-dyn-{id}`. Wartość klucza: dla % ułamek (0.2), dla zł × ilość kwota w zł (5). Typ i etykieta ilości jadą w polu `legend` wiersza (jedyne pole, które przeżywa 16-kolumnowy GAS): % = `surcharge-cats:a,b` BAJT W BAJT jak dotąd; zł × ilość = `surcharge-cats:a,b|perqty:<encodeURIComponent(etykieta)>`. Brak znacznika = typ %. Uszkodzony legend → pusta lista kategorii, typ %, bez wyjątku. Drafty (`surchargeDrafts`) bez migracji: pole `percent` niesie wartość klucza, typ czytany z `variant.legend`.
- **Typ niezmienny w edycji** (ta sama wartość klucza znaczyłaby raz ułamek, raz złotówki): zmiana typu = ✕ i dodanie od nowa. Edycja zł × ilość: nazwa, kwota, etykieta ilości, kategorie.
- **Liczenie:** cena = baza × (1 + Σ%) + Σ(stawka × ilość). Kwota stała NIE podlega procentom innych dopłat ani ilości zamówienia. Dodawana w tym samym miejscu co dziś `applySurcharges` (kolejność D-113 bez zmian; EXPRESS działa na wynik tak, jak dziś na dopłaty % w danej ścieżce — w Zaproszeniach, Canvasie, Laminowaniu i dynamicSubgroups EXPRESS jest liczony przed dopłatami, więc kwoty stałej nie mnoży; w ścieżkach `finalizeSatynaPrice` (Ulotki, Wizytówki), Dyplomy, Vouchery i Broszury EXPRESS mnoży cały wynik, także kwotę stałą: 15,00 zł przy EXPRESS +20% daje 18,00 zł, a podsumowanie dopłaty pokazuje 15,00 zł — znane odstępstwo, EXPRESS poza zakresem D-234). Wszystkie wołania `applySurcharges` dostają cenę łączną (nie za sztukę).
- **Ilość:** liczba całkowita 1–9999. Puste, 0, ujemne, ułamek, tekst = dopłata się nie dolicza i nie pojawia w podsumowaniu ani koszyku; bez komunikatu błędu i bez blokady „Dodaj do koszyka”. Brak stawki (≤ 0) = „— zł/szt.” i brak dopłaty (D-102).
- **Token:** `collectCheckedSurchargeIds` zwraca dla zł × ilość `{id}*{ilość}` (`*` spoza alfabetu slugów); dla % tablica identyczna jak dziś. Jedna funkcja `parseSurchargeToken` w `core/dynamicSurcharges.ts` używana przez `applySurcharges`, nazwy i podsumowanie; poza modułem żaden kod nie porównuje elementów tablicy z id (widoki tylko ją przekazują).
- **Prezentacja:** karta „{Nazwa} (5,00 zł/szt.)”; podsumowanie „+ {Nazwa} (3 × 5,00 zł = 15,00 zł)”; koszyk: nazwa + „ ×3” (np. „…, Rozłożenie wielu projektów ×3”). Ukryta karta nie dolicza (filtr D-228 obejmuje też ilość). Pole ilości zostaje w DOM po odznaczeniu z zachowaną wartością (widoczność: CSS `:has`). Wiersz `modifier-dyn-{id}` w tabeli cen: „Dopłata globalna (zł × ilość): …” (wartość edytowalna jak dotąd, w zł).
- **Czego NIE zmienia:** dopłaty % (dodawanie, lista, edycja D-229, ✕ D-228, legend D-227 — dowód: siatka `tests/siatkaDoplatyQty.test.ts`, 697 punktów, origin/main vs gałąź = 0 różnic, snapshot HTML dopłat % identyczny), kategorie bez dopłaty zł × ilość, `removeGlobalSurcharge`, dopłaty fabryczne (D-232), EXPRESS, `gas/`, `prices.json`. Ceny nigdy w kodzie ani seedach.
- **Poza zakresem:** zmiana typu istniejącej dopłaty, dopłata zł za m² lub za sztukę zamówienia, kategorie spoza `SURCHARGE_APPLYING_CATEGORY_IDS` (artykuly, uslugi, koperty), automatyczna migracja wiersza klientki „Rozłożenie wielu projektów” (jej klucz z etykietą w grupie `wlepki-standard-folia` ma sufiks nienumeryczny i nie wpływa na cenę Wlepek — `tests/wlepkiKluczWierszaEtykieta.test.ts`; instrukcja ręcznej wymiany w raporcie PR).
- **Status:** OBOWIĄZUJE

### D-233 Skanowanie CAD: jedna wspólna stawka (`cad-skanowanie`) + „+50%” zadruku z klucza

- **Data:** 2026-12-21 (decyzja Karola: „jedna stawka” skanu w Druku CAD i CAD Upload; stawka fabryczna 0,08 zł/cm potwierdzona przez Karola)
- **Decyzja:** skanowanie wielkoformatowe kosztuje tyle samo w Druku CAD i w CAD Upload; stawkę zmienia się w jednym miejscu (klucz `cad-skanowanie`, Ustawienia: Druk CAD albo „Dopłaty i opcje fabryczne”) i działa w obu formularzach po `prices-updated`, bez przeładowania.
- **Jedno źródło:** `resolveCadScanRate()` w `core/compat.ts` (= `resolveOptionalRate("cad-skanowanie", getWfScanPricePerCm() || 0.08)`); czytają ją WYŁĄCZNIE `calculateWfScan` (Druk CAD) i `calculateCadScanningPrice` (CAD Upload). Wzór bez zmian: `round(mm/10) × stawka × ilość`.
- **Kwoty przed/po (110 cm × 2 szt.):** stan fabryczny 17,60 → 17,60; nadpisanie 0,1: Druk CAD 17,60 → 22,00 (CAD Upload 22,00 bez zmian); ✕: 0 → 0 (opcja niedostępna, przycisk „Dodaj skan” wyszarzony — jak w D-231).
- **„+50%” zadruku >25% z klucza:** etykiety w `cad-upload.html`, `druk-a4-a3-skan.html` (`data-rate-key`, po ✕ „—” przez `hydrateRateLabels`) oraz rozbicie i opis pozycji w Druku CAD i rozbicie „× X%” w Druku A4/A3 (`formatZadruk25Percent()`). Przy 0,5 tekst identyczny jak wcześniej.
- **Dowód „kwoty bez zmian”:** siatka `tests/siatkaReszta.test.ts` (1121 punktów × 2 stany) przed vs po: stan fabryczny 0 różnic; nadpisania — 3 różnice, wyłącznie `wfscan|297`, `wfscan|1000`, `wfscan|2500` (nadpisanie testowe zmienia `cad-skanowanie`, zamierzone).
- **Poza zakresem:** „Skalowanie (+50%)” w Druku CAD i „Powiększanie (+50%)” w CAD Upload (literał 0.5 — do wyniesienia do kluczy kategorii), nieużywany szablon w `categories/druk-a4-a3-skan.ts`, etykiety kluczy w Ustawieniach, nowy wiersz stawki skanu w legendzie, EXPRESS.
- **Status:** OBOWIĄZUJE

### D-232 Dopłaty fabryczne i opcje doliczane: jedna lista, edycja, ✕, przywracanie

- **Data:** 2026-12-20 (decyzje Karola: „dopłaty fabryczne mają być usuwalne ✕” 2026-12-15; EXPRESS bez ✕ w tym PR — osobny prompt później, 2026-12-20)
- **Decyzja:** ✕ w Ustawieniach działa trwale (nagrobek `__deleted__`) dla opcji, które w formularzu są prawdziwym checkboxem albo automatycznym rabatem. Po ✕ opcja zostaje na formularzu w tym samym miejscu, wyszarzona („niedostępne”, wariant reguły 2 z D-231), nic nie dolicza, legenda „—”. Ponowne dodanie (albo „Przywróć usuniętą pozycję”) zdejmuje nagrobek i zapisuje wartość pod TYM SAMYM kluczem.
- **Usuwalne ✕ (5 kluczy):** `modifier-druk-zadruk25` (zadruk >25%: Druk A4/A3 — pole ilości z dopłatą, Druk CAD i CAD Upload — checkbox; jedno źródło `resolveZadruk25Rate`), `wlepki-modifier-mocny-klej` (%), `wlepki-modifier-arkusze` (zł/m²), `wlepki-modifier-pojedyncze` (zł/m²), `modifier-zaproszenia-rabat` (%; po ✕ rabat 0%, brak wiersza rabatu w „Jak liczona jest cena”, minimum 30 szt. bez zmian). Zadruk jest widoczny w dwóch zakładkach (Druk A4/A3 i Dopłaty globalne): ✕ w jednej usuwa w obu (nagrobek jest globalny), okno potwierdzenia mówi „Usunie też z: …”.
- **Nieusuwalne (stawki, nie opcje; EXPRESS: usuwalny od D-239):** `modifier-satyna`, `modifier-modigliani`, `modifier-satyna-eko` — w Dyplomach, Voucherach, Zaproszeniach, Ulotkach, Wizytówkach i Dużym Canonie są częścią CENY wybranego papieru (nie checkboxem; sprawdzone grepem po `src/` i `docs/categories`), więc ✕ zabrałby papier. `modifier-express` — checkbox w każdym formularzu + przełącznik w koszyku (~33 pliki); ✕ EXPRESS będzie osobnym zadaniem. Przy tych wierszach zamiast ✕ jest tekst („Stawka papieru — można zmienić, nie można usunąć” / „EXPRESS — można zmienić stawkę, nie można usunąć”); edycja wartości działa. Nagrobek takiego klucza w danych (np. z arkusza) jest IGNOROWANY w `collectTombstonedKeys`/`getTombstonedKeys` — stawka dalej liczona, wiersz zostaje.
- **Opcje doliczane z D-231 (reguła 2) zostają KWOTOWE:** klucze, jednostki i wartości bez zmian; w nowej sekcji są widoczne z jednostką (`druk-email` zł, `druk-koszulka` zł/szt., `cad-skanowanie` zł/cm, `banner-oczkowanie` zł/m² — jak liczy kalkulator, mimo etykiety „za oczko”, `rollup-wymiana-*`, `laminowanie-intro-*`, `cad-fold-*` …). Rejestr: `core/factorySurcharges.ts` (jednostka wzięta z użycia w kalkulatorze, nie z etykiety).
- **WYCOFANE 2026-12-21 (Karol: „podwójne klucze”):** sekcja „Dopłaty i opcje fabryczne” pokazywała drugi raz te same klucze, które są wierszami zakładek (CAD wielkoformatowy: składanie, cad-fold-_, skanowanie; Introligatornia: laminowanie-intro-_, oprawa twarda; Druk A4/A3; Banner; Roll-up; Artykuły; Wlepki; Dopłaty globalne). Sekcję usunięto z Ustawień; edycja kwoty i ✕ każdej pozycji są tylko w jej zakładce, „Przywróć usuniętą pozycję” zostaje w zakładce kategorii. Klucze, kwoty, nagrobki, ochrona stawek papieru/EXPRESS i rejestr `FACTORY_OPTIONS` (jednostki przy przywracaniu) bez zmian. Test: `tests/doplatyFabryczneBezDublowania.test.ts`.
- ~~**Nowa sekcja „Dopłaty i opcje fabryczne”**~~ (wycofana, opis historyczny; Ustawienia, pod listą dopłat globalnych; D-227–D-229 i `removeGlobalSurcharge` bez zmian): nazwa, kategorie, wartość z jednostką, „Edytuj” (pole wartości, Zapisz zmiany/Anuluj/Escape; walidacja: liczba > 0; % wpisywany jako procent, zapisywany jak dotąd jako ułamek), ✕ tam, gdzie wolno. Edycja zapisuje ten sam klucz w tej samej mapie `prices` co wiersze zakładek kategorii (nie `surchargeDrafts`), więc oba miejsca pokazują tę samą wartość, a „Zapisz cennik” ją utrwala.
- **„Przywróć usuniętą pozycję”:** jedna lista rozwijana (nazwy po polsku) + pole wartości + „Przywróć”; w KAŻDEJ zakładce kategorii (sekcja fabryczna wycofana 2026-12-21) (jej klucze z nagrobkiem, łącznie z D-231 reguła 1 i progami D-224). Przywrócenie = zdjęcie nagrobka (LIFT) + zapis wartości pod tym samym kluczem; cena nie jest zgadywana (wartość > 0 wymagana). Pusta lista = sekcja ukryta. Zamyka lukę z D-231: pozycje bez ścieżki „Dodaj ponownie” w kreatorze (`druk-email`, `druk-label-sticker`, `druk-koszulka`, `banner-oczkowanie`, statyczne `laminowanie-intro-*`) da się przywrócić z Ustawień bez edycji arkusza.
- **Kontrakt techniczny:** `TOMBSTONE_ALLOWED_CATEGORIES` + `modifiers`; rodziny: `druk-a4-a3` (+ zadruk), `wlepki` (+ 3 opcje), nowa `modifiers` (tylko zadruk i rabat Zaproszeń; bez `modifier-dyn-*`, papieru i EXPRESS); odczyt przez `resolveOptionalRate` / `isStoredPriceTombstoned`; checkboxy dostały `data-option-key` (helper `optionUnavailable.ts` z D-231, rozszerzony o pole ilości zadruku w Druku A4/A3).
- **Dowód „kwoty bez zmian”:** siatka 1333 punkty (Druk A4/A3 z zadrukiem, Wlepki m² i szt. ze wszystkimi kombinacjami opcji, Zaproszenia za sztukę z rabatem i bez, Dyplomy, Vouchery, Ulotki, Duży Canon z satyną/Modigliani/EXPRESS; stan fabryczny i z nadpisaniami stawek) przed vs po = 0 różnic (`tests/siatkaDoplaty.test.ts`, `SIATKA_DOPLATY_OUT=<plik>`). 24 punkty Wizytówek zwracają ten sam błąd w obu stanach (tabela `cyfrowe` pusta w środowisku vitest) — nie są dowodem.
- **Poza zakresem:** ✕ EXPRESS, ✕ papieru, `modifier-dyn-*`, zamiana opcji kwotowych na %, rozbieżność `calculateWfScan`/`cad-skanowanie` (D-231), zmiana stawek i kolejności D-113.
- **Status:** OBOWIĄZUJE

### D-231 Trwałe ✕ w pozostałych kategoriach i pozycjach płaskich (Plan E domknięty)

- **Data:** 2026-12-20 (decyzje Karola: reguły 1 i 2, „brakująca cena nigdy nie liczy się z innego wariantu ani innej pozycji")
- **Decyzja:** ✕ w Ustawieniach działa trwale (nagrobek `__deleted__`) we WSZYSTKICH zakładkach: Plakaty WF, Druk A4/A3 (zakresy skanowania i dodatki), Druk CAD (+ CAD Upload), Laminowanie (usługi intro, oprawy, bindowanie), Banner (oczkowanie), Roll-up (wymiana wkładu), Artykuły, Usługi, koperty. Ponowne dodanie tego samego klucza zdejmuje nagrobek. Żadna opcja wyboru nie znika z formularza (Canvas z D-230 zostaje wyjątkiem, bo tak zdecydowano osobno).
- **Reguła 1 — pozycja główna** (bez niej nie ma wyniku): pozycja zostaje na liście, cena „—", koszyk zablokowany (D-102); reszta formularza liczy się normalnie. Dotyczy: rozmiary Plakatów WF (`plakaty-format-*`), stawki formatów Druku CAD (`druk-cad-{bw|kolor}-{fmt|mb}-*`), wariant oprawy/bindowania Laminowania (`laminowanie-oprawa-*`, `laminowanie-bindowanie-*`; dopłata za grubość z ✕ blokuje całą oprawę), Artykuły (`artykuly-*`), Usługi (`uslugi-*`), koperty (`artykuly-koperta-*`), skanowanie gdy ✕ obejmuje wszystkie zakresy wybranego typu.
- **Reguła 2 — opcja doliczana** (checkbox lub usługa dodatkowa): zostaje w tym samym miejscu, wyszarzona (disabled + aria-disabled) z dopiskiem „niedostępne"; nie da się jej zaznaczyć, nic nie dolicza, zaznaczona w chwili wczytania jest odznaczana; legenda pokazuje „—". Koszyk nie jest blokowany. Dotyczy: `druk-email`, `druk-label-sticker`, `druk-koszulka`, `cad-klient-skladanie`, `cad-nieformatowe-skladanie`, `cad-paski-wzmacniajace`, `cad-skanowanie`, `cad-fold-*` (składanie per plik), `laminowanie-intro-*` (opcja listy wyboru: disabled + „(niedostępne)"), `laminowanie-oprawa-twarda-rozszycie` / `-ponowne-zszycie`, płyta CD w oprawach (`artykuly-plyty-cd`), `banner-oczkowanie`, wymiana wkładu Roll-up (✕ którejkolwiek z `rollup-wymiana-labor` / `-m2`, opcja listy wyboru).
- **Sąsiedni zakres (D-224):** `skan-(auto|reczne)-*` — ilość spoza pozostałych zakresów liczy się z następnego wyższego, a gdy go brak z ostatniego niższego; wszystkie zakresy usunięte → „—".
- **Łańcuch płyty CD:** po ✕ `artykuly-plyty-cd` opcja płyty w oprawach jest niedostępna; ✕ `uslugi-archiwizacja-cd` nie zmienia jej ceny i nigdy nie liczy się z `artykuly-plyty-dvd`. Bez ✕ kwota bez zmian.
- **Kontrakt techniczny:** kategorie w `TOMBSTONE_ALLOWED_CATEGORIES` + regex w `SUPPRESSED_KEY_FAMILIES` (pokrycie: plakaty-wf 32/32, druk-a4-a3 37/38 — poza rodziną tylko `modifier-druk-zadruk25`, druk-cad 38/38, laminowanie 57/57, banner 7/7, rollup 10/10, artykuly 20/20, uslugi 18/18, koperty 4/4); odczyt przez `resolveStoredPriceOrNull` / `resolveOptionalRate`; wspólny helper UI `ui/optionUnavailable.ts` wołany centralnie z routera. `modifier-*` i etykiety poza zakresem (kolejny krok planu).
- **Znane odstępstwa:** formularz skanu WF w Druku CAD (`calculateWfScan`) nie czyta nadpisania `cad-skanowanie` (CAD Upload czyta) — istniejąca rozbieżność, nietknięta (zmieniłaby kwoty bez ✕); ✕ działa w obu. **Naprawione w D-233** (jedna stawka `resolveCadScanRate`). Pozycje bez ścieżki „Dodaj ponownie" w kreatorze (picker buduje inny klucz): `druk-email`, `druk-label-sticker`, `druk-koszulka`, `banner-oczkowanie`, statyczne `laminowanie-intro-*` — cofnięcie ✕ wymaga dopisania klucza w arkuszu albo rozszerzenia kreatora (osobne zadanie).
- **Dowód „kwoty bez zmian":** siatka 2242 punktów (stan fabryczny i z nadpisaniami) przed vs po = 0 różnic (`tests/siatkaReszta.test.ts`, `SIATKA_RESZTA_OUT=<plik>`).
- **Status planu E (`devdocs/plans/E-trwale-usuwanie.md`):** ZREALIZOWANY — PR #312, #329, ten PR; Broszury nieaktualne po D-218.
- **Status:** OBOWIĄZUJE

### D-230 Kontrakt ✕ / dodaj próg: Canvas znika z wyboru, Druk bez wyjątku, nowy zakres czytany w 5 kategoriach

- **Data:** 2026-12-20 (decyzja Karola: Canvas; część B potwierdzona tego dnia)
- **Decyzja (Canvas):** „Nie ma ceny — nie liczy, ta pozycja znika z wyboru." Po ✕ rozmiaru stałego (`canvas-{framed|unframed}-{W}x{H}`) rozmiar znika z listy rozmiarów w kalkulatorze (także jako wyszarzona pozycja „brak ceny") i z legendy; nie jest liczony z własnego rozmiaru. Zapamiętany (wybrany) rozmiar, który zniknął, zamienia się na pierwszy dostępny i cena się przelicza. Po ✕ stawki `canvas-*-custom-m2` (dla „z oprawą" także `canvas-framed-custom-border`) znika opcja „Własny rozmiar" w tym trybie. Gdy w trybie nie zostaje żaden rozmiar: „Brak dostępnych rozmiarów" i zablokowany koszyk. Dotyczy WYŁĄCZNIE pozycji z nagrobkiem; nic innego nie znika. To wyraźne polecenie Karola, więc nie łamie reguły ciągłości.
  - **Dodaj ponownie:** kreator Canvas zapisuje rozmiar jako materiał dynamiczny (klucz `canvas-{tryb}-{id}-1+`), nie jako płaski klucz fabryczny; stary nagrobek zostaje i nie blokuje takiego rozmiaru (kalkulator najpierw szuka materiału na liście, nagrobek dotyczy tylko stałego rozmiaru fabrycznego).
  - **Stawka za m² (potwierdzone przez Karola):** „Sam wydruk" i „Własny rozmiar" bez oprawy liczą się z jednej stawki `canvas-m2-unframed` (w cenniku nie ma osobnej stawki własnego rozmiaru). Po ✕ tej stawki nic nie da się policzyć, więc „Własny rozmiar" bez oprawy znika z wyboru; „Sam wydruk" nie jest dziś pozycją wyboru trybu w kalkulatorze, a jego wartość w legendzie to „—" (D-102).
  - **Zastępuje zdanie** w D-224 „Canvas: wariant ma jeden klucz — „—" jak dotąd" (D-224 nie przepisujemy).
- **Decyzja (Druk A4/A3):** ✕ wszystkich zakresów trybu×formatu nie rzuca wyjątku: `calculateSimplePrint` zwraca pola `null` (brak ceny), `calculateDrukA4A3Skan` — `totalPrice: null`. Widok Druk A4/A3 i CAD Upload (A4 liczone cennikiem Druku) pokazują „—" i blokują koszyk tylko dla tego trybu; inny tryb/format i sam skan liczą dalej. Skanowanie nie ma rodziny nagrobków — bez zmian.
- **Decyzja (nowy zakres, część B):** kalkulator czyta nowe zakresy dopisane do grup fabrycznych w kategoriach **Druk A4/A3, Solwent, Banner, Rollup, Folia szroniona** (Wlepki m² — już D-226) tą samą regułą „sąsiedni zakres" co po ✕ (zakres zawierający ilość; w luce następny wyższy; gdy brak — ostatni niższy). Wspólny `appendStoredAdjacentRanges` (`core/compat.ts`). Wzorce kluczy, które od teraz liczą cenę (cena > 0, bez nagrobka, liczby całkowite ≥ 1 w zapisie kanonicznym, `od < do`, bez nachodzenia na żywy zakres):
  - `druk-{bw|kolor}-{a4|a3}-{od}-{do}` | `…-{od}+`
  - `solwent-{150g|200g|115g|blockout-200g}-{od}-{do}` | `…-{od}+`
  - `banner-{powlekany|blockout}-{od}-{do}` | `…-{od}+`
  - `rollup-{W}x{H}-{od}-{do}` | `…-{od}+`
  - `folia-szroniona-[owv-]{wydruk|oklejanie}-{od}-{do}` | `…-{od}+`
  - Rollup: ✕ na kluczu `{od}+` zapisuje nagrobek (regex rozszerzony o `{od}+`).
  - **Kreator:** walidacja nakładania (`core/rangeTiers.ts`, `evaluateRangeKeyAddition`) odrzuca zakres nachodzący na aktywny (komunikat: „Ten zakres nakłada się z istniejącym progiem — wybierz wolny zakres."), bez zapisu; zakres z nagrobkiem wolno dodać ponownie. Kreator nie dostał nowych pól.
  - **Ograniczenie kreatora (bez zmiany kreatora poza walidacją):** zakres wpisuje się jako nazwa pozycji („11-20") w Druku, Bannerze, Folii i Rollupie; zakres otwarty „{od}+" nie da się wpisać (znak „+" znika w kluczu). Solwent w kreatorze jest w trybie ilości (pole „Ilość" = jedna liczba), więc zakresu stamtąd nie utworzy — kalkulator czyta jednak takie klucze, gdy trafią do cennika (np. z arkusza).
- **Nie zmienia:** żadnej kwoty zwykłej ilości (siatka przed/po: 17 sond × 74 ilości, stan czysty — 0 różnic). Klucze fabryczne i `-1` nietknięte.
- **Konsekwencja do wiedzy:** każdy niefabryczny klucz z powyższych wzorców, który nie nachodzi na żywy zakres i ma cenę > 0, zacznie liczyć cenę po wdrożeniu. Przed merge sprawdzić w arkuszu zakładki Druk A4/A3, Solwent, Banner, Rollup, Folia (i Wlepki).
- **Poza zakresem:** etykiety, dopłaty `modifier-*`, kategorie bez progów (prompt 18/19).
- **Status:** OBOWIĄZUJE.

### D-229 Dopłata globalna: edycja z listy (nazwa, procent, kategorie), id stałe, nazwy w opisie koszyka

- **Data:** 2026-12-18 (zadanie Karola)
- **Problem:** lista dopłat w Ustawieniach pozwalała tylko dodać i usunąć („zmiana = usuń i dodaj”), co gubiło powiązania i wymuszało ponowne przypisanie kategorii.
- **Decyzja (edycja):** przy każdym wierszu `#surcharge-list` przycisk „Edytuj” (aria-label „Edytuj dopłatę {nazwa}”) rozwija w wierszu formularz: nazwa, procent, kategorie (checkboxy; kategorie już przypisane, a spoza listy, zostają, żeby nic nie zniknęło po cichu). „Zapisz zmiany” / „Anuluj” / Escape; focus wraca na „Edytuj”. Walidacja jak przy dodawaniu (nazwa niepusta, procent > 0, min. 1 kategoria). Odznaczenie kategorii wymaga potwierdzenia, które ją nazywa („Dopłata zniknie z: Ulotki”).
- **Decyzja (id stałe):** zmiana nazwy zmienia WYŁĄCZNIE `label`. `id`, `__surcharge__{id}` i `modifier-dyn-{id}` zostają, więc nic nie traci powiązania. Nazwa, której slug lub etykieta (bez względu na wielkość liter) równa się innej dopłacie, jest odrzucana.
- **Decyzja (kwoty i kategorie):** procent trafia do `modifier-dyn-{id}`; kategorie do `appliesToCategoryIds` i pola zapasowego `legend` naraz (`buildUpdatedSurchargeVariant`, D-227), więc przeżywają arkusz 16-kolumnowy. `applySurcharges` bez zmian.
- **Decyzja (utrwalenie przed zapisem):** niezmiennik `surchargeDrafts` („tylko dopłaty nigdy niezapisane”) i scalanie w `catalogSync` bez zmian.
  - Dopłata niezapisana w arkuszu: `upsertSurchargeDraft` z tym samym id (ten sam kanał co dodawanie).
  - Dopłata zsynchronizowana: zwykłe writery w chwili edycji (`upsertVariantDefinition`, `setPrice` stawki, `reconcilePriceStore` z PEŁNĄ mapą, bo cache IDB wygrywa z localStorage w `resolveStoredPrice`). Obie ścieżki zapalają znacznik „niezapisane”; ścieżki automatyczne nie dotykają stanu dirty (D-214), więc edycja przeżywa reload.
  - Znane ograniczenie: jawne „Pobierz ceny z arkusza” (po potwierdzeniu) nadpisze edycję zsynchronizowanej dopłaty, jak każdą inną niezapisaną zmianę; niezapisane NOWE dopłaty nadal przeżywają.
- **Decyzja (opis koszyka):** każda ścieżka „Dodaj do koszyka” w kategoriach z dopłatami dopisuje nazwy zaznaczonych dopłat (`formatCheckedSurchargeNames`, kolejność kart, bez procentu) do `optionsHint`, po przecinku. Audyt 19 kategorii i wszystkich ścieżek (m.in. Wlepki szt./m², Dyplomy kreda/eko, Laminowanie, Wizytówki deluxe, podgrupy klientki) nie wykazał luk; widoki bez zmian, dodany test regresji.
- **Nie zmienia:** żadnej kwoty poza jawnie edytowanym procentem, fabrycznych `modifier-*`, schematu `VariantDefinition`, `gas/Code.gs`.
- **Status:** OBOWIĄZUJE.

### D-228 Dopłata globalna: jedno usuwanie, jedna karta, jeden kontener

- **Data:** 2026-12-18 (zadanie Karola, Prompt 15)
- **Problem:** ✕ wiersza `modifier-dyn-{id}` w tabeli cen usuwał samą stawkę, a wariant `__surcharge__{id}` zostawał, więc kalkulator pokazywał dopłatę „(+0%)”. Dopłaty globalne w kalkulatorze były gołymi checkboxami (w Dyplomach 4 dopłaty w pionie z dużymi odstępami), a we Wlepkach lądowały w grupie „Opcje dodatkowe”, która w trybie szt. jest ukryta, więc dopłata mogła się doliczać niewidocznie.
- **Decyzja (usuwanie):** jedna funkcja `removeGlobalSurcharge(id)` w Ustawieniach (confirm → stawka, etykieta, wariant `__surcharge__{id}`, drafty). Wołają ją: select „Usuń dopłatę” + przycisk, ✕ przy wierszu `#surcharge-list` (aria-label „Usuń dopłatę {nazwa}”) oraz ✕ wiersza `modifier-dyn-*` w tabeli cen. Efekt po zapisie identyczny z każdej ścieżki.
- **Decyzja (styl i miejsce):** `renderSurchargeCheckboxesHtml` zwraca jeden kontener `.surcharge-grid` (`repeat(auto-fill, minmax(min(200px,100%),1fr))`, gap 12px, ≤400 px jedna kolumna) z kartami `label.surcharge-option` (nazwa zawijana, procent pogrubiony w osobnej linii, widoczny focus). CSS tylko dla tych klas, w `docs/assets/styles.css`. Zachowane: `.dyn-surcharge-row`, `.dyn-surcharge-check`, `data-surcharge-id`, `id`/`for`, escapeHtml (Z-01). Kategoria bez dopłat renderuje pusty string (bez zmian).
- **Decyzja (Wlepki):** kontener `#wlepki-surcharges` jest rodzeństwem BEZPOŚREDNIO ZA `#wlepki-modifiers-group` (nie w niej), więc jest widoczny w trybie szt. i m². Grupa, jej markup, CSS i `syncMode` bez zmian.
- **Decyzja (ukryta dopłata):** `collectCheckedSurchargeIds` pomija zaznaczone checkboxy ukryte (`hidden`/`display:none`) przez kontener w obrębie własnego formularza; zakładka, w której leży cały box (Dyplomy/Laminowanie), NIE jest brana pod uwagę, bo wynik zakładki liczy się z jej własnego boxa i nikt nie przeliczy go po powrocie. Wybrano filtr zamiast „ukrycie odznacza”, bo nie zmienia stanu formularza.
- **Nie zmienia:** żadnej kwoty (`applySurcharges`, stawki), fabrycznych `modifier-*`, CAD upload, schematu `VariantDefinition`, `gas/Code.gs`.
- **Status:** OBOWIĄZUJE.

### D-227 Dopłata globalna: kategorie w polu zapasowym `legend` (przeżywają 16-kolumnowy GAS)

- **Data:** 2026-12-18 (zadanie Karola)
- **Problem:** repozytoryjny `gas/Code.gs` ma 16 kolumn wariantów i nie zapisuje `appliesToCategoryIds`. Dopłata dodana w Ustawieniach wracała z arkusza z `categoryIds: []`, więc na świeżym stanowisku nie było jej checkboxa (u admina działało przez localStorage).
- **Decyzja:** kategorie dopłaty zapisywane są dodatkowo w `legend` wiersza `__surcharge__{id}` w formacie `surcharge-cats:wlepki,ulotki` (`encode/decodeSurchargeCategoriesLegend`, `resolveSurchargeCategoryIds` w `core/dynamicSurcharges.ts`). Odczyt: `appliesToCategoryIds`, jeśli niepuste, w przeciwnym razie `legend`; id spoza `[a-z0-9-]` są ignorowane (bez wyjątku). Działa z arkuszem 16- i 17-kolumnowym; GAS bez zmian.
  - **Dlaczego `legend`:** kategoria `modifiers` nie ma trasy ani widoku, więc legenda wiersza `__surcharge__` nigdzie się nie wyświetla ani nie wpływa na klasyfikację podgrup/ostrzeżenia (`isSurchargeCluster` patrzy tylko na klucze).
  - **Dopłaty zapisane wcześniej bez kategorii:** wczytują się dalej i pokazują „⚠️ brak przypisanej kategorii”; kategorie NIE są zgadywane. Naprawa ręczna: ✕ i dodanie ponownie.
- **Nie zmienia:** żadnej kwoty; dopłaty sumują się addytywnie (`applySurcharges`).
- **Odroczone (decyzja 6 Karola: dopłaty fabryczne mają być usuwalne ✕):** `modifier-express/-satyna/-modigliani/-satyna-eko/-zaproszenia-rabat/-druk-zadruk25` są czytane literałem w ok. 35 plikach kalkulatorów/widoków, a Satyna/Modigliani w kilku kategoriach to wybór papieru, nie checkbox — wymaga osobnego zadania.
- **Znane ograniczenie:** lista dopłat w Ustawieniach renderuje się raz; jeśli Ustawienia są pierwszą stroną na świeżym stanowisku, lista może nie zobaczyć danych z syncu startowego (użyj „Pobierz ceny z arkusza”).
- **Status:** OBOWIĄZUJE.

### D-226 Wlepki: nowe zakresy m² w 3 grupach fabrycznych (obrys-folia, polipropylen, standard-folia)

- **Data:** 2026-12-16 (zadanie Karola; stan arkusza potwierdzony tego dnia: w arkuszu są wyłącznie klucze fabryczne `wlepki-obrys-folia-{1-5,6-25,26-50,51+}`, `wlepki-polipropylen-{1-10,11+}`, `wlepki-standard-folia-{1-5,6-25,26-50,51+}`; wiersze `__deleted__*` to nagrobki, wartość 1 to znacznik, nie cena)
- **Decyzja:** kalkulator czyta nowe zakresy m² dopisane do trzech grup fabrycznych w modelu „sąsiedni zakres" (D-224). Format klucza `wlepki-{grupa}-{od}-{do}` i `wlepki-{grupa}-{od}+`, liczby całkowite ≥ 1, kanoniczny zapis (bez zer wiodących).
  - **Odczyt (`resolveWlepkiGroupTiers`):** do wyniku dotychczasowych nadpisań dopisywane są tylko klucze z dodatnią ceną, bez nagrobka i **niezachodzące na żaden żywy zakres**; klucz „goły" (`-999`), odwrócony zakres, ułamek, zero i `__deleted__*` są martwe. Zakresy fabryczne i ich nadpisania liczą się dokładnie jak dotąd.
  - **Konsekwencja do wiedzy:** zakresy fabryczne są ciągłe od 1 m² do ∞, więc nowy zakres można dodać dopiero po ✕ istniejącego (np. ✕ 6–25, potem 6–10). Nakładanie jest blokowane („Ten zakres nakłada się z istniejącym progiem — wybierz wolny zakres."), duplikat — „Ten zakres już istnieje — zmień jego cenę w tabeli poniżej albo wpisz inny."
  - **Kreator „Dodaj cenę/wariant":** 3 pozycje „Naklejki {rodzaj} – nowy zakres (m²)" z polami Od/Do; istniejący zakres jest blokowany, nie nadpisywany; zakres po ✕ można dodać ponownie (zdejmuje nagrobek).
  - **Blokada kolizji nazw podgrup (D-225):** do zarezerwowanych prefiksów doszły `wlepki-obrys-folia-`, `wlepki-polipropylen-`, `wlepki-standard-folia-`.
  - **Ostrzeżenie o podgrupach:** poprawny nowy zakres w natywnej grupie m² nie wywołuje ostrzeżenia; klucz o innym kształcie (np. `-999`) nadal je wywołuje.
  - **Etykiety:** „Naklejki {rodzaj} – {min}–{max} m²" i „– {min}+ m²" ({rodzaj}: wycinane po obrysie / polipropylenowe / standardowe folia), bez surowego klucza.
  - **✕:** nowe zakresy zapisują nagrobek jak fabryczne (D-224; regex rodziny `wlepki` już je obejmuje).
- **Nie zmienia:** żadnej kwoty (siatka Wlepek m² przed/po: 3 grupy × 17 powierzchni × dopłaty × express, stany: czysty, martwe klucze, nadpisania, nagrobki każdego zakresu — 9384 kwoty, 0 różnic).
- **Zamyka:** punkt „Odroczone" w D-225.
- **Poza zakresem (notatki):** `wlepki-szt-plotowane-papier-20` (169 vs 199, pytanie do klientki); etykieta `wlepki-modifier-arkusze`; synchronizacja etykiet przez arkusz; dopłaty `modifier-*` usuwalne ✕.
- **Status:** OBOWIĄZUJE.

### D-225 Wlepki: dodawanie progów i rodzajów naklejek w kreatorze „Dodaj cenę/wariant"

- **Data:** 2026-12-16 (zadanie Karola)
- **Decyzja:** w Ustawieniach cen kategoria Wlepki dostaje w kreatorze „Dodaj cenę/wariant" jedną drogę dla obu przypadków: (A) nowy próg w istniejącym rodzaju, (B) nowy rodzaj naklejki. Lista „Podgrupa" zawiera, w tej kolejności: 4 natywne tabele szt. („Naklejki papier SRA3 – nowy próg (szt.)" itd.), progi już dodanych rodzajów („Naklejki {rodzaj} – nowy próg (szt.|m²)"), „Nowy rodzaj naklejki – tabela szt.", „Nowy rodzaj naklejki – grupa m²", dotychczasowe podgrupy custom i „Nowa, niezależna podkategoria…" (bez zmiany tekstu).
  - **A, tabele szt.:** zapis klucza `wlepki-szt-{tabela}-{ilość}` (zwykły klucz ceny, bez nowego wariantu); kalkulator czytał takie ilości już wcześniej (`mergeStoredNumericTiers`). Istniejąca ilość jest blokowana (cena się nie nadpisuje po cichu); ilość z nagrobkiem (D-224) wolno dopisać ponownie — zdejmuje nagrobek.
  - **B, nowy rodzaj:** ten sam zapis co formularz „Nowy materiał" (wiersz `mat__wlepkiM2|wlepkiSzt__{id}` + klucz `wlepki-grupa-{id}-{od}-{do}|{od}+` albo `wlepki-szt-tabela-{id}-{ilość}+`), więc rodzaj trafia do listy w kalkulatorze; kolejne progi dodaje się tą samą drogą. Zakresy m² tylko liczby całkowite (parser kluczy nie czyta ułamków), zakresy nie mogą się nakładać; dalej obowiązuje D-215 (interpolacja luk dla dynamicznych).
  - **Blokada kolizji w obrębie kategorii:** nazwa nowej podgrupy custom, której prefiks klucza (`wlepki-{nazwa}-`) zaczyna się jak prefiks czytany przez natywny kalkulator (4 tabele szt., `wlepki-grupa-`, `wlepki-szt-tabela-`), jest blokowana krótkim komunikatem — inaczej jej klucze `…-{ilość}` wciągnęłyby się do tabeli fabrycznej. Sprawdzane tylko przy tworzeniu podgrupy; inne nazwy bez ostrzeżeń.
  - **Etykiety:** nowe progi i rodzaje: „Naklejki {rodzaj} – {N} szt." oraz „Naklejki {rodzaj} – {min}–{max} m²" (otwarty zakres „{min}+ m²"), nigdy surowy klucz; nagłówek sekcji „NAKLEJKI {RODZAJ}". Etykiety fabryczne i nadpisane bez zmian.
- **Nie zmienia:** żadnej kwoty zwykłej ilości (zweryfikowane siatką Wlepek przed/po: grupy m² × pola × dopłaty × express oraz tabele szt. × ilości 1–35, 40, 100, 1000, z nadpisaniami i bez). ✕ na nowych progach: tabele szt. fabryczne — nagrobek i krok w górę (D-224); rodzaje dynamiczne — zwykłe usunięcie klucza i D-110/D-215.
- **Odroczone (czeka na sprawdzenie arkusza):** natywne grupy m² (obrys-folia, polipropylen, standard-folia) w kreatorze oraz odczyt NOWYCH zakresów w tych grupach (model „sąsiedni zakres", D-224). Dziś kalkulator czyta tylko nadpisania istniejących zakresów, więc nowy zakres w grupie fabrycznej byłby martwy. Włączenie odczytu sprawi, że każdy niefabryczny klucz `wlepki-(obrys-folia|polipropylen|standard-folia)-…` obecny w arkuszu zacznie liczyć cenę — najpierw trzeba potwierdzić, że takich kluczy nie ma albo ich cena jest zamierzona.
- **Poza zakresem (notatki):** `wlepki-szt-plotowane-papier-20` — 169 w `defaultPrices`, 199 w `pieceTables` (pytanie do klientki, bez zmiany); etykieta `wlepki-modifier-arkusze` („cena za arkusz (m²)") vs cennik „+2 zł/m²"; pusty klucz „wiele projektów" (dane arkusza); synchronizacja etykiet przez arkusz; dopłaty `modifier-*` usuwalne ✕.
- **Status:** OBOWIĄZUJE (część m² wdrożona w D-226).

### D-224 ✕ przy progu trwale usuwa klucz we wszystkich kategoriach z progami; cenę liczy model kategorii

- **Data:** 2026-12-16 (decyzja Karola)
- **Decyzja:** ✕ przy fabrycznym progu w Ustawieniach zapisuje nagrobek (`__deleted__<klucz>`, D-211) w każdej kategorii z progami; próg nie wraca po przeładowaniu ani po pobraniu arkusza. Cenę dla usuniętej ilości liczy model, którego kategoria używa już dziś. Kwoty zwykłych ilości (bez ✕) nie zmieniają się nigdzie.
  - **Interpolacja liniowa (D-110):** Zaproszenia, Wizytówki, Dyplomy, Dyplomy Eko, Duży Canon (plakaty A4/A3) oraz **Vouchery** (klucze bazowe `vouchery-{qty}-{jed|dwu}`, per strona; nagrobek ignorowany do tej zmiany).
  - **Schodkowo w górę do następnego progu:** Ulotki, Wlepki (tabela szt.).
  - **Sąsiedni zakres (materiały m², druk, laminowanie):** solwent, banner, rollup, folia szroniona, wlepki m², laminowanie, **Druk A4/A3** oraz **Wycinanie z folii** (2 zakresy: <1 m² i ≥1 m²). Reguła jak `findSimpleTier`: zakres zawierający ilość, a w luce NASTĘPNY WYŻSZY, a gdy go brak — ostatni niższy. Wycinanie folii: usunięty zakres liczy się ceną drugiego zakresu materiału.
  - **Brak progu wariantu:** gdy po ✕ nie zostaje żaden próg wariantu → „—" i blokada koszyka (D-102). Dotyczy też Canvas: wariant (format) ma jeden klucz, więc nie ma sąsiedniego progu — „—" jak dotąd; klucze `canvas-m2-unframed`, `*-custom-m2`, `*-custom-border` to składniki obowiązkowe, nie progi.
- **Mechanizm:** `TOMBSTONE_ALLOWED_CATEGORIES` + `SUPPRESSED_KEY_FAMILIES` (`src/core/tombstones.ts`) rozszerzone o vouchery, wlepki, druk-a4-a3, laminowanie, solwent, banner, rollup, folia. Regexy obejmują wyłącznie klucze progów; `modifier-*` i opcje bez progów zostają zwykłym delete. Odczyt: Vouchery (`getResolvedBaseTiers`), Druk A4/A3 (`calculateSimplePrint`, helper `isStoredPriceTombstoned`) i Wycinanie folii (`resolveActiveRate`) honorują nagrobek; pozostałe kategorie honorowały go już w warstwie odczytu.
- **Zastępuje zdania:** D-211 „dziś wyłącznie `zaproszenia`" i „dla wszystkich innych kategorii zachowanie ✕ niezmienione"; D-216 „Canvas i Wycinanie folii dają „—"" (Wycinanie liczy teraz z drugiego zakresu; Canvas bez zmian); D-214 „tombstone dziś aktywny tylko dla `zaproszenia`".
- **Poza zakresem (notatka):** dopłaty fabryczne `modifier-*` mają być usuwalne ✕ — osobny PR.
- **Konsekwencja do wiedzy:** w Rollupie usunięcie zakresu 6–10 daje cenę zakresu 1–5, czyli DROŻEJ (285 → 305 zł); w pozostałych zakresach taniej. To skutek istniejącego modelu zakresów, nie nowej reguły.
- **Status:** OBOWIĄZUJE.

### D-223 Dyplomy i Dyplomy Eko: ilość progu zawsze z klucza

- **Data:** 2026-12-15
- **Decyzja:** Ilość progu Dyplomów i Dyplomów Eko pochodzi **wyłącznie z klucza ceny** (`dyplomy-qty-{N}`, `dyplomy-eko-{A5|A4|A3}-qty-{N}`). Etykieta progu jest tylko nazwą i **nigdy** nie zmienia ilości ani kwoty (np. „Dyplomy 10 szt.” na `dyplomy-qty-50` to nadal punkt 50). Zamyka niespójność W-1 z `devdocs/plans/kontrakt-kategorii.md` (decyzja D-1 tamże: „Nie”).
- **Powód:** etykieta jest lokalna (`customPriceLabels`, nie idzie do arkusza), więc ilość z etykiety dawała różne ceny na różnych stanowiskach i po cichu zmieniała cenę po wpisaniu nazwy z inną liczbą „szt.”.
- **Kod:** `src/categories/dyplomy.ts` (`getResolvedDyplomyTiers`, `getResolvedDyplomyEkoTiers`) czyta ilość tylko z klucza. Kwoty z `prices.json` bez zmian (zrzut tabel przed/po, także z etykietami auto: diff pusty). W `prices.json`, fixture'ach testów i wzorcu kreatora (prefiks + ilość `^\d+$`) nie ma klucza, którego ilość pochodziłaby tylko z etykiety; klucz bez liczby (np. `dyplomy-qty-abc`) pozostaje martwy jak dotąd.
- **Etykiety progów (wyświetlanie):** w tabeli Ustawień Dyplomów/Dyplomów Eko etykieta wariantu zdublowana w postaci „… N szt – N szt.” wyświetla się bez drugiego „– N szt.”. Zapisane etykiety klientki nie są przepisywane (pole zapisuje się tylko po realnej edycji).
- **Poza zakresem:** synchronizacja etykiet przez arkusz, inne kategorie, `resolveVariantLabel` przy tworzeniu wariantu (dla nazwy kończącej się „N szt” bez kropki nadal zapisuje dubel — osobna decyzja, bo dotyczy wszystkich kategorii z progami).
- **Status:** OBOWIĄZUJE.

### D-222 Ulotki: podgrupa z papierem nie nadpisuje progów formatu

- **Data:** 2026-12-14
- **Decyzja:** Do tabeli progów formatu Ulotek (jednostronne/dwustronne, formaty A4/A5/A6/DL) trafia **tylko** klucz dokładnie w postaci `ulotki-{jed|dwu}-{format}-{ilość}` (np. `ulotki-jed-a6-100`). Klucz podgrupy, który ma w nazwie dodatkowy segment papieru (np. `ulotki-jed-a6-kreda-250g-100` utworzony przez kreator pod prefiksem formatu), **nie** nadpisuje już progu tego formatu dla wszystkich papierów ani — przy trwałym usunięciu — nie usuwa progu bazowego. Kwoty dla kluczy bez papieru w nazwie pozostają **bez zmian** (zweryfikowane zrzutem 8 tabel before/after).
- **Rozpoznanie (`src/categories/ulotki-cyfrowe-{jednostronne,dwustronne}.ts`):** parser ilości w `mergeStoredNumericTiers` zawężony z `^(?:.*-)?(\d+)$` do `^ulotki-{jed|dwu}-{format}-(\d+)$` (format escapowany). Ta sama lambda zasila ścieżkę nadpisania progu i `tombstonedQuantities` w `core/compat.ts`, więc jedna zmiana domyka oba przecieki. `compat.ts` bez zmian (wspólny dla innych kategorii). Parser etykiet/legend w `ustawienia.ts` już wcześniej używał węższego wzorca `^ulotki-jed-([a-z0-9]+)-(\d+)$` — spójne.
- **Cena podgrupy z papierem:** wartość takiego klucza **zostaje zapisana** (dane niezniszczone), ale jest **nieaktywna** w wycenie — papier nie jest dziś wymiarem ceny Ulotek (poza mnożnikiem satyny). Nie jest to przypadek „braku ceny" z D-102: baza formatu nadal ma cenę i liczy się normalnie.
- **Poza zakresem:** wariant B (papier jako wymiar wyceny Ulotek, wzorem `voucheryPaperTables.ts`/D-221), zmiany widoku, zmiany danych w `prices.json`, zmiany kluczy cen. Kreator w Ustawieniach nadal pozwala wybrać prefiks formatu i dodać etykietę papieru (`ustawienia.ts` opcje prefiksów) — zablokowanie tworzenia takich kluczy to zmiana UI, odłożona do wariantu B.
- **Status:** OBOWIĄZUJE. Otwarte osobno: wariant B (cena per papier dla Ulotek).

### D-221 Vouchery: format DL/A4/A5/A6 i grupy cen podpięte pod formularz

- **Data:** 2026-12-14
- **Decyzja:** Vouchery mają jeden formularz z wyborem formatu (DL, A4, A5, A6; domyślnie A4) i papieru. Grupy cen, które właścicielka dodaje w Ustawieniach kreatorem podkategorii (np. „Voucher 350g (A6)"), podpinają się pod ten formularz zamiast renderować się jako osobne karty: wybór formatu + papieru + druku **jednostronnego** liczy cenę z pasującej grupy (zastępuje wcześniejszą), a legenda pokazuje jej progi. Wszystko, co nie ma własnej grupy (inny format, inny papier/gramatura, satyna bez własnej grupy, druk dwustronny), liczy się po cenie **A4 dokładnie jak dziś**.
- **Rozpoznanie grupy (`src/core/voucheryPaperTables.ts`):** wariant podkategorii z `calcScheme: "interpolated"` w kategorii `vouchery`. Para format × papier z `materialSizeOptions[0]` (materiał → papier, rozmiar → format); puste pole uzupełnia etykieta podgrupy (nie prefiks klucza, nie klucze cen). Papier: goła gramatura = kreda (`350g` → `kreda_350`), `satyna 250g` → `satyna_250`, `modigliani`; gramatury dozwolone 130/170/200/250/300/350 (np. 280g → nie-grupa). Format: `a4`/`a5`/`a6`/`dl` dokładnie; rozmiar pusty → A4; A3 i inne → nie-grupa. „Dwustronne" w nazwie → nie-grupa (grupy są jednostronne). Dwie grupy tej samej pary: punkty scalone, przy tej samej ilości wygrywa niższy `subgroupSortOrder`.
- **Cena (D-110/D-113):** baza z grupy = interpolacja po punktach ilości, powyżej najwyższego progu cena/szt × ilość; to już cena wybranego papieru, więc dopłaty satyny/Modigliani **nie** doliczają się do własnej grupy (`modifiersTotal = 0`). Dalej dopłaty globalne → EXPRESS mnożnikiem na końcu, jedno zaokrąglenie. Ścieżka A4 (każdy inny przypadek) bez zmian. Brak ceny grupy (brak punktów, ≤0, znacznik usunięcia) → cena z grupy się nie aktywuje i kombinacja liczy się po A4 (D-102 tylko gdy i A4 nie ma ceny).
- **Karty:** grupa dopasowana do pary format × papier jest wykluczona z renderera kart (`dynamicSubgroups.ts`), jak tabele papieru Dyplomów; grupa niedopasowana (np. rozmiar A3) zostaje osobną kartą.
- **Poza zakresem:** druk dwustronny z grupy (osobna decyzja — docelowo dopłata globalna %), interpolacja między gramaturami, klucze bazowe `vouchery-{qty}-{jed|dwu}` (bez zmian), kreator w Ustawieniach (bez nowych pól), inne kategorie (Ulotki itd.).
- **Grupa bez rozmiaru (decyzja Karola 2026-12-14):** rozmiar pusty = A4, bez ostrzeżenia i bez blokady w Ustawieniach. Cena A4 obowiązuje dla każdej kombinacji, dopóki nie ma przypisanej grupy; przypisana grupa (także bez rozmiaru, np. „Satyna 300g jednostronna”) zastępuje cenę A4 tej kombinacji jednostronnej. System przejściowy: klientka usuwa stare pozycje i dodaje nowe.
- **Status:** OBOWIĄZUJE. Otwarte osobno: dwustronne jako jednostronne z grupy + dopłata globalna % (osobna decyzja).

### D-220 OFFSET: pusta kategoria z kreatora, progi ilości, dopłaty globalne, zero seedów

- **Data:** 2026-12-13 (decyzja Karola)
- **Decyzja:** Nowa kategoria „OFFSET" w grupie menu „Wykończenie i Inne" (trasa `#/offset`, ikona `offset.svg`). Kod daje wyłącznie strukturę (rejestr, trasa, widok, test kompletności — D-101); wszystkie pozycje, progi ilości i opisy dodaje właścicielka w Ustawieniach przez kreator „Nowa podkategoria" / „Dodaj wariant". Zero cen i zero seedów w kodzie, nawet 0 zł (D-102).
- **Stany dla klienta:** brak jakiejkolwiek pozycji → komunikat pustego stanu (podgrupa bez wyceny w ogóle się nie renderuje jako karta). Dla wyrenderowanej karty cena nieokreślona dla danej ilości (ilość poza zdefiniowanym progiem) lub ≤0 → „—" i zablokowany przycisk koszyka (D-102).
- **Model liczenia:** OFFSET idzie przez GENERYCZNY renderer podgrup (jak plakaty-a4-a3/vouchery/zaproszenia), NIE przez natywny renderer „za sztukę" Usług/Artykułów. Daje to progi ilości z interpolacją (D-110) i dopłaty globalne procentowe przypisywane do kategorii „offset" (D-103, D-113: baza → dopłaty → EXPRESS per koszyk).
- **Trwałe usuwanie:** offset nie ma kluczy fabrycznych, więc ✕ pozycji to zwykłe usunięcie bez „nagrobka" — po usunięciu wszystkich progów podgrupy wraca pusty stan (D-216 w wariancie dla kategorii bez seedów).
- **Poza zakresem:** jakiekolwiek ceny/seedy, zmiany GAS, inne kategorie, nowy wymiar ceny (papier/rozmiar) — to wymagałoby osobnej decyzji i kodu.
- **Status:** OBOWIĄZUJE.

### D-219 Dyplomy: format A3 tylko z tabel papieru A3

- **Data:** 2026-12-13 (decyzje Karola)
- **Decyzja:** W głównym formularzu Dyplomów (nie Ekonomicznym) klient wybiera rozmiar A3 obok A4 i A5. A3 wycenia się WYŁĄCZNIE z tabel papieru A3 dodanych w Ustawieniach (kreator „Dodaj wariant", `materialSizeOptions` z rozmiarem `a3`, np. „kreda 250g"). Bez tabeli A3 — cena „—" i zablokowany koszyk (D-102), nigdy fallback na starą płaską tabelę `dyplomy-qty-*` (D-111 dotyczy tylko A4/A5) ani na „Dodaj materiał" (kategoria `dyplomyA3` nie istnieje i nie jest czytana).
- **Wybór papieru bez zmian:** `#dypPaper` ma te same 13 opcji co dotąd (Kreda 130–350, Satyna 130–350, Modigliani), ta sama kolejność i `value`. A3 dochodzi tylko jako rozmiar w `#dypFormat`. Żadna opcja nie znika.
- **Cennik A3:** interpolacja po ilości i po gramaturze jak w A4/A5 (D-110): dokładny punkt wprost, między punktami liniowo, powyżej ostatniego punktu cena/szt × ilość; poniżej najniższej wycenionej gramatury — cena tej najniższej (D-201). Satyna gramatury G = cena kredy G (A3) × (1 + `modifier-satyna`); Modigliani = kreda 350g (A3) × (1 + satyna) × (1 + `modifier-modigliani`) (D-201). Gramatura powyżej najwyższej wycenionej tabeli A3 → „—" (bez fallbacku, inaczej niż A4/A5). Modigliani bez wycenionej kredy 350g A3 → „—".
- **Poza zakresem:** zmiana cen, opcji lub kolejności papierów A4/A5; nowa kategoria materiałów `dyplomyA3`; Dyplomy Ekonomiczne (mają własny format A3).
- **Status:** OBOWIĄZUJE.

### D-218 Broszury: cennik papier × format × liczba stron × nakład

- **Dopisek (D-255):** formularz nie pokazuje już EXPRESS (cena i rozbicie zawsze bez dopłaty); dopłatę dolicza wyłącznie koszyk po przełączeniu.

- **Data:** 2026-12-13 (decyzje Karola)
- **Decyzja:** Broszury i katalogi wycenia się z cennika, który właścicielka buduje w Ustawieniach, osobno dla każdej trójki papier × format × liczba stron. Klucz: `broszury-katalogi-{papier}-{format}-{strony}str-{nakład}` (np. `broszury-katalogi-kreda170-a4-12str-100`), papier: `satyna120` (Satyna 120g), `kreda170` (Kreda 170g), `kreda250` (Kreda 250g); format: `a4`, `a5`, `dl`; strony 1–500, nakład ≥ 1, liczby bez zer wiodących. Papier stoi PRZED formatem, żeby klucz nie pasował do dawnych prefiksów `broszury-katalogi-a4-/a5-/dl-` (D-207). Moduł: `src/core/broszuryCennik.ts`.
- **Formularz:** Format → Papier → Liczba stron → Nakład (szt.) → dopłaty → Dodaj do koszyka. Papier: 3 opcje, domyślnie Satyna 120g. Liczba stron: dotychczasowe 8–64 plus liczby stron obecne w cenniku. Żadna dotychczasowa opcja nie znika.
- **Cena:** wartość klucza = cena za CAŁY nakład (D-110). Punkty nakładu jednej trójki są interpolowane liniowo (`getInterpolatedPrice(points, qty, "per-unit")`): poniżej pierwszego punktu cena pierwszego punktu, powyżej ostatniego cena/szt ostatniego × nakład. Między liczbami stron NIE interpolujemy.
- **Brak ceny (D-102):** brak punktów, wszystkie ≤ 0 albo znacznik `__deleted__` = „—" i zablokowany koszyk. Nigdy fallback na inny papier, format ani liczbę stron.
- **Kolejność (D-113):** baza z cennika → dopłaty globalne → EXPRESS, jedno zaokrąglenie na krok. EXPRESS jest osobną linią w „Jak liczona jest cena" (`EXPRESS +X% × cena po dopłatach = kwota`), Razem = cena po dopłatach + EXPRESS. Pozycja koszyka ma `baseTotalPrice` = cena po dopłatach i `expressRate`, więc przełącznik EXPRESS w koszyku nie dolicza go drugi raz.
- **Stary schemat zastąpiony:** 12 kluczy `broszury-katalogi-{a4|a5|dl}-{1-50|51-100|101-200|201-500}` (wszystkie 0.0) usunięte z `prices.json` razem z kodem odczytu. Klucz Broszur spoza schematu (np. stary klucz wrócił z arkusza albo localStorage) kalkulator ignoruje; w Ustawieniach trafia do sekcji „BROSZURY — STARE KLUCZE (DO USUNIĘCIA ✕)". Podgrupy custom („Nowa, niezależna podkategoria…") działają jak dotąd.
- **Kreator:** papier · format z listy (9 pozycji), liczba stron z listy z pozycją „Inna liczba stron…" (pole liczbowe 1–500), nakład i cena za cały nakład wpisywane. Istniejący klucz nie jest nadpisywany („Ta cena już istnieje — zmień ją w tabeli poniżej."). Tabela: papier → „{FORMAT} · {N} STRON" → nakład.
- **✕:** nowe klucze nie są fabryczne, więc zwykłe usunięcie propaguje się przez D-214. Kalkulator i tak pomija klucze ze znacznikiem `__deleted__` przed interpolacją (D-216).
- **Poza zakresem:** dopłaty za stronę, wspólny mechanizm papieru z D-206 (ADR), „Papier do kilku kategorii".
- **Status:** OBOWIĄZUJE.

### D-217 Zaproszenia: cennik za sztukę 4 materiały × 5 formatów

- **Data:** 2026-12-13 (decyzje Karola)
- **Decyzja:** Zaproszenia wycenia się ceną za 1 szt., osobną dla materiał × format × strony, pod kluczem `zaproszenia-szt-{materiał}-{format}-{strony}-1` (materiał: `kreda350`, `kreda200` — Kreda 200g ekonomiczna, `satyna350`, `modigliani260`; format: `a6`, `a5`, `dl`, `15x15`, `winietka`; strony: `single`, `double`). Winietka tylko jednostronna i bez Kredy 200g (kalkulator i kreator). Cena za sztukę nie zależy od niczego innego; Modigliani 260g ma własną cenę, bez `modifier-modigliani`. Formularz: pełny wybór papieru (13 opcji, domyślnie 200g Kreda — patrz niżej), formaty A6/A5/DL/15x15/Winietka, checkbox „Składane" bez zmian.
- **Składane (poprawka 2026-12-13, decyzja właścicielki):** Składane liczone starymi progami (D-111), cennik za sztukę tylko bez składania; do zastąpienia później. Zaznaczone „Składane" → zawsze stara ścieżka `isFolded: true` (Kreda 350g/200g → tabela kredy składanej, Satyna 350g → tabela satyny składanej, Modigliani 260g → satyna składana × (1 + `modifier-modigliani`)), wynik jak przed D-217, bez rabatu i minimum; klucz `zaproszenia-szt-…-1` nie jest czytany. 15x15 i Winietka składane → „—" i blokada (D-102). Brak dopłaty za składanie.
- **Pełny wybór papieru (poprawka 2026-12-13, decyzja właścicielki):** `#zapPaper` ma wszystkie 13 opcji sprzed D-217 (Kreda 130/170/200/250/300/350, Satyna 130/170/200/250/300/350, Modigliani), te same `value` i kolejność, domyślnie 200g Kreda. Materiałami cennika za sztukę są tylko 4: 200g Kreda = `kreda200`, 350g Kreda = `kreda350`, 350g Satyna = `satyna350`, Modigliani = `modigliani260`. Pozostałe gramatury zostają i liczą się po staremu (D-111): zawsze stara ścieżka bez materiału (`kreda_*` → tabela kredy, `satyna_*` → tabela satyny, z D-212 i „Składane"), bez rabatu i minimum; klucze `zaproszenia-szt-…-1` nie są dla nich czytane. 15x15 i Winietka na tych papierach → „—" i blokada (D-102). Mapowanie `value` → materiał/stara ścieżka: `resolveZaproszeniaPaper` w `src/core/zaproszeniaSzt.ts`.
- **Rabat i minimum (tylko cena z klucza za sztukę):** ilość na pozycji > 100 (101+) → rabat −X%, X z klucza `modifier-zaproszenia-rabat` (domyślnie 0,10, edytowalny w Dopłatach globalnych; brak/pusty/spoza (0; 1) = 0% i brak wiersza). Minimum 30 szt.: poniżej cena jest widoczna, koszyk zablokowany, komunikat „Minimum 30 szt. — brakuje N szt.". Próg 100 i minimum 30 to nazwane stałe w `src/core/zaproszeniaSzt.ts`. Koperty nie liczą się do rabatu ani minimum.
- **Kolejność (cena za sztukę):** baza = cena × ilość → rabat → × (1 + EXPRESS) → dopłaty globalne. EXPRESS jest w tym samym miejscu co wcześniej, tylko liczony od ceny po rabacie.
- **Migracja (aktualizuje D-212):** kombinacja bez użytecznej ceny za sztukę (brak, ≤ 0, znacznik `__deleted__`) liczy się dokładnie jak przed zmianą: Kreda 350g i 200g → tabela kredy, Satyna 350g → tabela satyny, Modigliani 260g → satyna × (1 + `modifier-modigliani`), wariant bez składania, łącznie ze starym trybem `${customPrefix}1` z D-212 — bez rabatu i minimum. 15x15 i Winietka nie mają tabeli: bez ceny za sztukę → „—" i blokada koszyka (D-102). Stare klucze `zaproszenia-*`/`zaproszenia-satyna-*` zostają nietknięte.
- **Aktualizuje D-206:** Zaproszenia mają papier jako wymiar ceny (4 materiały cennika za sztukę; pozostałe gramatury po staremu), nie „indywidualnie, bez zmian".
- **Rozbieżność z D-113 (tylko opis, bez zmiany):** D-113 mówi „EXPRESS per koszyk"; w Zaproszeniach EXPRESS jest nakładany per pozycja (jak w pozostałych kategoriach przez `cart.setExpressForAll`), a w cenie za sztukę po rabacie i przed dopłatami globalnymi.
- **Do potwierdzenia (klientka):** próg rabatu, stawka 10% i minimum 30 szt. — każde zmienialne w jednym miejscu.
- **Status:** OBOWIĄZUJE.

### D-216 Trwałe usunięcie (✕) działa we WSZYSTKICH kategoriach, nie tylko na liście dozwolonej

- **Data:** 2026-12-09
- **Decyzja:** ✕ przy pozycji cennika w Ustawieniach — fabrycznej lub dodanej przez klientkę — jest trwałym usunięciem we WSZYSTKICH kategoriach kalkulatora (poza Kopertami, gdzie D-214 już w pełni wystarcza — zero fabrycznych kluczy do wskrzeszenia). Klient widzi „—" i ma zablokowany koszyk (D-102), bez wyjątku, niezależnie od tego, czy pozycja miała wcześniej nadpisanie admina czy tylko cenę fabryczną. Stan przeżywa reload, drugi kontekst/incognito, auto-apply katalogu (D-214) i ręczne „Pobierz ceny z arkusza". Ponowne dodanie tej samej pozycji (ten sam klucz) zdejmuje znacznik i przywraca liczenie normalnie.
- **D-110 (interpolacja) stosowana dosłownie:** usunięty próg znika z tablicy PRZED interpolacją — liczy się tak, jakby nigdy nie istniał (sąsiedzi interpolują między sobą), nigdy jako punkt 0 zł ciągnący krzywą do zera.
- **Mechanizm:** rozszerzenie wzorca „nagrobek" (`__deleted__<klucz>`, D-211/D-214, core/tombstones.ts) na 13 kategorii spoza pierwotnej listy dozwolonej (zaproszenia, ulotki, dyplomy, dyplomy-eko, plakaty-a4-a3, wizytowki, canvas, wycinanie-folii), realizowane etapami (PR serii „E-trwale-usuwanie", devdocs/plans/E-trwale-usuwanie.md): solwent, folia, banner (+ oczkowanie), rollup (+ wymiana), wlepki, broszury-katalogi, plakaty-wf, laminowanie, vouchery, druk-a4-a3, druk-cad, artykuly, uslugi. Dla kategorii „flat z kodowym fallbackiem" (progi to pojedyncze klucze przez `resolveStoredPrice`, nie tablica tiers — Canvas, Wycinanie folii i reszta listy powyżej) `resolveStoredPrice` strukturalnie nie mógł dać „—" (zwracał `defaultValue` z kodu nawet dla klucza z nagrobkiem) — naprawione nowym `resolveStoredPriceOrNull` (core/compat.ts), który klucz z nagrobkiem mapuje na `null` zamiast na literał z kodu; klucz bez nagrobka i bez nadpisania zachowuje się identycznie jak dotąd (zero zmiany dla pozycji nietkniętych przez ✕).
- **Broszury-katalogi:** placeholder fabryczny 0.0 („do uzupełnienia") i stan po ✕ pokazują to samo „—" — rozróżnienie „usunięte” vs „nieustawione” nie ma znaczenia dla klienta (oba to „brak ceny”, D-102).
- **Powód:** klientka oczekuje, że ✕ działa tak samo w każdej zakładce — dotąd trwałość obejmowała tylko 8 z 21 kategorii, reszta „wskrzeszała" usunięte pozycje po każdym scaleniu z fabryką/arkuszem (D-214 bez znacznika chroni tylko klucze nieobecne w `prices.json`, a wszystkie te kategorie mają realne fabryczne wpisy).
- **Status:** OBOWIĄZUJE. Realizacja w kolejnych PR-ach wg planu; ten wpis obejmuje decyzję całościowo, niezależnie od tego, która kategoria jest już zaimplementowana w danym momencie. Uzupełnione przez D-224 (lista kategorii i modele po ✕).

### D-215 Wlepki: interpolacja luk w dynamicznych grupach m² i tabelach szt. (wyjątek od D-102 dla luk)

- **Data:** 2026-12-07
- **Decyzja:** dotyczy WYŁĄCZNIE dynamicznie dodanych grup m² i tabel szt. Wlepek (dodanych przez „Nowy materiał" albo nowy próg dopisany do nich w Ustawieniach — sekcja „Wlepki — dodaj próg do grupy/tabeli"). Fabryczne 3 grupy m² i 4 tabele szt. liczą się dokładnie jak dotychczas, bez zmian.
  - **Grupy m² (dynamiczne):** luka między dwoma sąsiednimi progami A (min, max, cena) i B (min, cena) liczona interpolacją liniową ceny za m²: `cena = cena_A + (cena_B - cena_A) × (pole - max_A) / (min_B - max_A)`. Przed pierwszym progiem i za ostatnim (gdy ten nie jest otwarty, „+") — **brak ceny**, sygnalizowany jawnym `null` (nigdy 0 zł) w `basePrice`/`tierPrice`/`totalPrice`; klient widzi „—" i ma zablokowany koszyk (D-102).
  - **Tabele szt. (dynamiczne):** zgodnie z D-110 — luka między dwoma punktami liczona interpolacją liniową, powyżej ostatniego punktu ekstrapolacja per sztukę (`getInterpolatedPrice`, ten sam mechanizm co Dyplomy). Nigdy blokada — D-110 gwarantuje cenę dla każdej ilości, gdy tabela ma choć jeden próg.
- **Powód:** admin dopisuje progi do dynamicznej grupy/tabeli pojedynczo, bez gwarancji ciągłości zakresów (m²) ani pełnego pokrycia ilości (szt.). Interpolacja daje rozsądną cenę „pomiędzy" bez czekania na wypełnienie każdej luki; dla m² blokada na krawężach chroni przed naliczeniem ceny tam, gdzie właściciel nie podał żadnego punktu odniesienia (w odróżnieniu od szt., gdzie D-110 już wcześniej ustalił, że ekstrapolacja jest bezpieczniejsza niż blokada).
- **Dotyczy:** wyłącznie `wlepkiM2`/`wlepkiSzt` (dynamiczne wpisy). Nie zmienia D-102 (brak ceny nadal = „—" + blokada koszyka) ani D-110 (tylko stosuje je tam, gdzie wcześniej nie były zaimplementowane dla Wlepek).
- **Status:** OBOWIĄZUJE.

### D-214 Propagacja usunięć cennika + brak 3-way merge dla dirty

- **Data:** 2026-12-02
- **Decyzja:** pobranie katalogu z arkusza (ręczne „Odśwież cennik", auto-apply 72 h, firstRun, startup sync, jednorazowe samoleczenie) scala stan na bazie **pristine fabryki** (`prices.json`) + arkusz, nie na bazie lokalnej mapy. Klucz lokalny spoza arkusza i spoza fabryki znika (usunięcie zrobione na innym stanowisku propaguje się). Klucz fabryczny nieobecny w arkuszu zostaje — trwałe usunięcie pozycji FABRYCZNEJ nadal wymaga znacznika `__deleted__` (tombstone; dziś aktywny tylko dla `zaproszenia`, rozszerzenie na kolejne kategorie w osobnym PR).
- **Ograniczenie (świadomie przyjęte):** przy lokalnych niezapisanych zmianach (`isConfigDirty = true`) NIE ma prawdziwego 3-way merge. `applyCatalogState` uruchamia się wtedy wyłącznie na jawne `force` (ręczne „Pobierz ceny z arkusza" z potwierdzeniem nadpisania), gdzie utrata lokalnych zmian jest akceptowaną semantyką. Ścieżki automatyczne nigdy nie dotykają stanu dirty. Odróżnianie „klucz zmieniony lokalnie" od „klucz po prostu stary" (migawka ostatniego pobrania + różnica) to osobny, większy projekt — nie zaimplementowane.
- **Powód:** ryzyko niskie (force = świadoma zgoda; auto/startup/72 h omijają dirty), a pełny merge to nieproporcjonalny koszt względem częstości przypadku.
- **Próg bezpieczeństwa:** pull zwracający mniej niż `floor(prevAppliedNonTombstone × 0.5)` pozycji (trwały licznik `razdwa_catalog_applied_count`, brak = próg wyłączony, zostaje twardy guard „0 kluczy") jest odrzucany przez ścieżki automatyczne (bez zmiany stanu), a na ścieżce ręcznej pokazuje potwierdzenie z procentem ubytku i pozwala zastosować świadomie.
- **Status:** OBOWIĄZUJE (Etap A). Rozszerzenie tombstone na kategorie fabryczne — osobny PR (Etap B-flat + follow-upy dla kategorii z drugim źródłem progów: plakaty-duzy-canon, cad-upload drukA4A3, wycinanie-folii, wizytówki DELUXE). Uzupełnione przez D-224 (lista kategorii i modele po ✕).

### D-101 Zasada nadrzędna: klientka zarządza danymi, kod zarządza strukturą

- **Data:** 2026-11-14
- **Decyzja:** wszystko, co jest ceną, progiem, materiałem, podkategorią lub dopłatą, klientka zmienia sama w Ustawieniach. Nowa kategoria, nowy wymiar ceny i nowe pole formularza powstają tylko w kodzie.
- **Powód:** tak jest zbudowany panel; nowa kategoria wymaga rejestru, widoku i testu kompletności.
- **Dotyczy:** wszystkie kategorie.
- **Status:** OBOWIĄZUJE.

### D-102 Zakaz pozycji 0 zł w koszyku

- **Data:** 2026-11-14 (zasada z ADR G §3)
- **Decyzja:** pozycja z ceną ≤ 0 lub nieliczbową nie trafia do koszyka. Docelowo każdy widok przy braku ceny pokazuje „do uzupełnienia" i wyłącza przycisk koszyka (wzorzec z Broszur), zamiast pokazywać 0,00 zł z aktywnym przyciskiem.
- **Powód:** darmowa pozycja przez pomyłkę to realna strata.
- **Dotyczy:** wszystkie kategorie. Wzorzec jest dziś w Broszurach, kartach generycznych, Artykułach, Usługach i Folii; brakuje go w ok. 15 widokach.
- **Status:** blokada koszyka OBOWIĄZUJE; ujednolicenie widoków DO POTWIERDZENIA (właściciel).

### D-103 Dopłaty globalne są wyłącznie procentowe

- **Data:** 2026-11-14
- **Decyzja:** mechanizm dopłat globalnych obsługuje tylko procent. Dopłaty kwotowe (zł/szt, zł/m²) zostają w cennikach kategorii.
- **Powód:** tak działa `dynamicSurcharges.ts`; rozszerzenie o kwoty to osobny projekt.
- **Konsekwencja:** „Oczkowanie (+2,50 zł)" i dopłaty zł/m² we Wlepkach NIE przechodzą do dopłat globalnych.
- **Rozszerzone o D-234 i D-235:** dopłaty globalne mają trzy typy — „+%”, „+zł × ilość” (D-234), „+zł kwota wpisywana (min–max)” (D-235); dopłaty zł/m² i zł/szt. zamówienia nadal zostają w cennikach kategorii.
- **Status:** OBOWIĄZUJE.

### D-104 Etykiety z ceną generują się z cennika

- **Data:** 2026-11-14
- **Decyzja:** żadna etykieta widoczna dla użytkownika nie ma kwoty ani procentu wpisanego na stałe. Tekst typu „(+12%)", „(+2 zł/m²)", „EXPRESS +20%" powstaje z tego samego klucza cennika, z którego liczy się cena.
- **Powód:** dziś zmiana stawki w panelu zmienia cenę, a opis zostaje stary (Wlepki, Banner, podpowiedzi EXPRESS w kilkunastu szablonach).
- **Dotyczy:** wszystkie szablony w `docs/categories/*.html` i podpowiedzi w koszyku.
- **Status:** DO POTWIERDZENIA (właściciel).

### D-105 Jedna stawka = jedno źródło

- **Data:** 2026-11-14
- **Decyzja:** stawki satyny i EXPRESS zawsze pochodzą z cennika admina. Zakaz stałych w kodzie.
- **Powód:** Ulotki i Wizytówki mają satynę wpisaną jako 1,12 i ignorują stawkę z panelu; Broszury mają EXPRESS wpisany jako 0,2.
- **Dotyczy:** Ulotki, Wizytówki, Broszury, Laminowanie, Druk CAD.
- **Status:** DO POTWIERDZENIA (właściciel). To poprawka błędu, zmienia wynik tylko tam, gdzie klientka zmieniła stawkę.

### D-106 Walidacja wpisów admina

- **Data:** 2026-11-14
- **Decyzja:** zapis jest blokowany z komunikatem, gdy wpis psuje cenę: cena ujemna lub nieliczbowa, próg nakładający się na inny, nazwa podkategorii kolidująca z wbudowanym prefiksem, duplikat wariantu. Pozostałe uwagi są ostrzeżeniem.
- **Powód:** dziś błędna cena cicho staje się pustą, pusta wraca do ceny domyślnej, a duplikat nadpisuje istniejący wariant bez komunikatu.
- **Status:** DO POTWIERDZENIA (właściciel). Zastępuje odłożony punkt „walidacja ceny przy zapisie" z porządków panelu admina.

### D-107 Produkty wbudowane: ukrycie zamiast usunięcia

- **Data:** 2026-11-14
- **Decyzja:** przy wierszach wbudowanych (z `prices.json`) przycisk ✕ znika; w zamian jest przełącznik „Widoczny w kalkulatorze". Usuwać można tylko to, co klientka sama dodała.
- **Powód:** dziś usunięcie wbudowanego wiersza przywraca cenę domyślną po zapisie, co wygląda jak błąd. Pole `visibleInCalculator` istnieje w modelu, ale nie ma przełącznika w panelu.
- **Status:** DO POTWIERDZENIA (klientka).
- 2026-11-23: właściciel wybrał potwierdzenie przed usunięciem i usuwanie trwałe zamiast przełącznika „widoczny"; realizacja etapami (PR-X1..X5), status: do potwierdzenia z klientką.

### D-108 Legenda nie zastępuje nazwy

- **Data:** 2026-11-14
- **Decyzja:** „Opis legendy" to opcjonalny tekst pokazywany pod kartą produktu. Pusty się nie wyświetla. Nigdy nie zastępuje nazwy wariantu.
- **Powód:** dziś tekst legendy nadpisuje nazwę wariantu i tytuł karty, a po stronie użytkownika nie jest pokazywany jako legenda.
- **Status:** DO POTWIERDZENIA (właściciel).

### D-109 Zastosowane dopłaty są widoczne w pozycji koszyka

- **Data:** 2026-11-14
- **Decyzja:** nazwy zaznaczonych dopłat globalnych trafiają do opisu pozycji w koszyku i w zamówieniu. Panel nie pozwala przypisać dopłaty do miejsca, w którym nie jest ona naliczana.
- **Powód:** dziś dopłata zmienia cenę, ale nie widać jej w pozycji; dopłata przypisana do Artykułów, Usług, Kopert, CAD Upload lub bindowania nie działa, a panel tego nie blokuje.
- **Status:** DO POTWIERDZENIA (właściciel).

### D-110 Ilości jako punkty cenowe

- **Data:** 2026-11-14
- **Decyzja:** klientka wpisuje ceny dla konkretnych ilości (np. 1, 5, 10, 20 szt); cena to kwota za całe zamówienie przy tej ilości. Pomiędzy punktami cena jest interpolowana liniowo. Powyżej ostatniego punktu: cena za sztukę z ostatniego punktu × zamawiana ilość (ostatni punkt 1500 szt, zamówienie 2000 szt → 2000 × cena 1500 / 1500).
- **Powód:** klientka tak zapisuje cenniki; ilość spoza cennika nie może blokować wyceny.
- **Dotyczy:** cały kalkulator, wszystkie kategorie liczone od ilości.
- **Status:** OBOWIĄZUJE, WDROŻONE (2026-11-18). Jedyna implementacja reguły: `getInterpolatedPrice(tiers, qty, "per-unit")` (`src/core/compat.ts`). Delegują do niej `safeInterpolate` (generyczne podgrupy, `src/ui/dynamicSubgroups.ts`) i `interpolatePrice` (Plakaty A4-A3, `src/categories/plakaty.ts`). Objęte kategorie: generyczne podgrupy punktowe wszystkich kategorii (w tym custom plakaty-a4-a3), główna drabina ilości Dyplomów i Dyplomy Eko (`src/categories/dyplomy.ts` — `getPriceForQuantity`, `calculateDyplomyEko`), tabele papieru Dyplomów (już per-unit), Vouchery (`src/categories/vouchery.ts` — `getPriceForQuantity`). Plakaty „Duży Canon" capują ilość do [10, 200], więc powyżej 200 reguła nie ma efektu (ilość nigdy nie przekracza najwyższego progu). Powyżej najwyższego punktu: per-unit ciągły na granicy, zaczepiony o zawsze najwyższy istniejący punkt (dynamiczny). Poniżej pierwszego punktu: cena pierwszego punktu (nie NaN — naprawiono Z-10). Dodatki (satyna/Modigliani/dwustronne/EXPRESS) liczone od tej samej bazy, w tej samej kolejności, z jednym zaokrągleniem.
- **Otwarte:** brak (zachowanie poniżej pierwszego punktu ustalone: cena pierwszego punktu).

### D-111 Przejście ze starych cen na nowe

- **Data:** 2026-11-14
- **Decyzja:** nowa cena wprowadzona przez klientkę ma pierwszeństwo; stara działa tylko tam, gdzie nowej jeszcze nie ma. Stare ceny usuwa się z kodu dopiero po pełnym zastąpieniu. To, co dziś jest podpięte i działa, działa dalej.
- **Powód:** płynna wymiana cennika bez przerwy w pracy klientki.
- **Dotyczy:** wszystkie kategorie.
- **Status:** OBOWIĄZUJE.
- **Rekomendacja (właściciel):** panel pokazuje, które pozycje liczą się jeszcze ze starych cen.

### D-112 Rabaty

- **Data:** 2026-11-14
- **Decyzja:** rabaty są usuwane całkowicie tylko w Dyplomach i w Plakatach A4-A3. W pozostałych kategoriach obowiązują do odwołania.
- **Status:** OBOWIĄZUJE jako decyzja; kod do wyrównania.

### D-113 Kanon ceny i EXPRESS per koszyk

- **Dopisek (D-255):** formularz nie pokazuje już EXPRESS (cena i rozbicie zawsze bez dopłaty); dopłatę dolicza wyłącznie koszyk po przełączeniu.

- **Data:** 2026-11-22
- **Decyzja:** kolejność liczenia pozycji: baza z papierem → modyfikatory kategorii (satyna, Modigliani, dwustronne, okładka) → dopłaty globalne (%) = cena pozycji. EXPRESS to osobna warstwa na poziomie **koszyka**, nie pozycji, z jednym zaokrągleniem. Stawki z cennika (D-105), etykiety z kluczy (D-104). W UI EXPRESS włącza się jednym przełącznikiem w koszyku (#globalExpress) dla całego zamówienia.
- **Powód:** EXPRESS dotyczy całego zlecenia, nie pojedynczej pozycji; liczenie per pozycja rozjeżdża sumę i zaokrąglenia.
- **Broszury (D-218):** liczą EXPRESS po dopłatach globalnych (baza → dopłaty → EXPRESS), osobną linią w rozbiciu ceny.
- **Status:** OBOWIĄZUJE. Zrealizowane w UI przez globalny przełącznik EXPRESS w koszyku (#globalExpress, jedna dopłata dla zamówienia). Wewnętrznie EXPRESS jest nakładany na każdą pozycję osobno (cart.setExpressForAll); refaktor na jedną operację koszyka odłożony (devdocs/discovery/faza4/T7-express-per-koszyk.md). Zmieniać tylko z testami liczbowymi i migracją localStorage. Otwarte (do klientki): czy EXPRESS liczy się przed czy po rabacie/dopłacie podsumowania (applySummaryPercentAdjustments).

---

## Decyzje per kategoria

### D-201 Dyplomy: model ceny per papier

- **Data:** 2026-11 (PR do #230), potwierdzone 2026-11-14
- **Decyzja:** dwa warianty cenowe na format (A4, A5): kreda 250 g i kreda 350 g, każdy z punktami ilości (D-110). Gramatura poniżej 250 g liczy się jak 250 g; pomiędzy 250 g a 350 g cena jest interpolowana. Satyna = cena kredy dla tej gramatury + 12%. Modigliani = cena satyny dla danej gramatury + 20%. Stawki pochodzą z cennika. Dotyczy obu modeli (płaska tabela i model papieru).
- **Konsekwencja:** interpolacji po gramaturze NIE zmieniać.
- **Status:** OBOWIĄZUJE. Ceny A4/A5 nie są jeszcze wszystkie wprowadzone; do tego czasu działa stara tabela (D-111).
- **Do wyrównania w kodzie:** ilości jako punkty z interpolacją (D-110); lista papierów i legenda zgodne z aktywnym modelem.

### D-202 Dyplomy: rabat od 6 szt

- **Data:** 2026-11-14
- **Decyzja:** rabat 12% od 6 szt usunąć całkowicie i od razu: logika, ścieżka zapasowa ze starą tabelą, etykiety w szablonie, testy.
- **Status:** OBOWIĄZUJE jako decyzja; kod do wyrównania.

### D-203 Dyplomy: zadruk dwustronny

- **Data:** 2026-11-14
- **Decyzja:** dwustronne to dopłata globalna +40%, doliczana do tej samej pozycji przed dodaniem do koszyka.
- **Status:** OBOWIĄZUJE; klientka dodaje dopłatę w panelu.

### D-204 Wizytówki foliowane i SoftTouch

- **Data:** 2026-11-14
- **Decyzja:** rodzaje: Standard / Foliowane / SoftTouch / DELUXE. Foliowane dostają wybór mat / błysk. Ceny foliowanych i SoftTouch wprowadza klientka; bez ceny kalkulator blokuje koszyk. Wprowadzanie tych cen ma być proste.
- **Status:** rodzaje i blokada OBOWIĄZUJĄ; wybór mat / błysk WDROŻONY (D-247).
- **Założenie (potwierdzone przez Karola 2026-12-23):** mat i błysk mają jedną cenę, różnią się tylko opisem pozycji.

### D-205 Plakaty A4-A3: Mały Canon i rabaty

- **Data:** 2026-11-14
- **Decyzja:** Mały Canon zostaje usunięty z kodu całkowicie (nie ukryty). Rabaty w tej kategorii usunięte (D-112).
- **Status:** OBOWIĄZUJE jako decyzja; kod do wyrównania.

### D-206 Papier jako wymiar ceny w pozostałych kategoriach

- **Data:** 2026-11-14
- **Decyzja:** Vouchery docelowo jak Dyplomy. Ulotki bez wariantów gramatury, cena od ilości. Zaproszenia wyceniane indywidualnie, bez zmian (zaktualizowane przez D-217: cennik za sztukę wg materiału). Plakaty A4-A3 bez zmian w modelu. Broszury: model nieustalony, czeka na klientkę (zaktualizowane przez D-218: model ustalony — cennik papier × format × liczba stron × nakład). Kolejne kategorie korzystają z jednego wspólnego mechanizmu, nie z kopii logiki Dyplomów.
- **Status:** KIERUNEK. Wspólny mechanizm wymaga ADR w `devdocs/adr/`.

### D-207 Vouchery i Broszury w „Papier do kilku kategorii"

- **Data:** 2026-11-14
- **Decyzja:** obie kategorie zostają włączone do mechanizmu po dwóch zabezpieczeniach: zawężeniu odczytu progów Voucherów do kluczy bazowych oraz kontroli kolizji nazwy podkategorii z wbudowanym prefiksem (Broszury: „A4", „A5", „DL").
- **Broszury (2026-12-13, D-218):** Broszury NIE wchodzą do „Papieru do kilku kategorii" — mają własny cennik papier × format × liczba stron × nakład i zostają w wykluczeniu `BULK_PAPER_CATEGORY_IDS`. Klucz z papierem przed formatem nie koliduje z prefiksami „A4"/„A5"/„DL".
- **Status:** część o Broszurach ROZSTRZYGNIĘTE (D-218); część o Voucherach DO POTWIERDZENIA (właściciel), po audycie. Rozszerzenie Voucherów o format i grupy cen podpięte pod formularz: patrz D-221.

### D-208 Plakaty ekonomiczne: zostają, niezależne

- **Data:** 2026-11-22
- **Decyzja:** Plakaty ekonomiczne pozostają jako niezależny byt — nie są scalane, usuwane ani podporządkowane innym wariantom plakatów. Model i ceny bez zmian.
- **Powód:** osobna oferta, działa jak ma działać.
- **Status:** OBOWIĄZUJE. Nie ruszać bez osobnej decyzji właściciela.

### D-209 Dyplomy ekonomiczne: satyna

- **Data:** 2026-11-22
- **Decyzja:** sposób naliczania satyny w Dyplomach ekonomicznych czeka na rozstrzygnięcie klientki. Do czasu decyzji kod bez zmian.
- **Powód:** zmienia to, jak klientka wycenia; wymaga jej potwierdzenia.
- **Status:** DO POTWIERDZENIA (klientka). Nie ruszać.

### D-210 Plakaty A4-A3: papier satyna 200 g

- **Data:** 2026-11-24
- **Decyzja:** Plakaty A4–A3 (Duży Canon) dostają papier satyna 200 g = cena kredy 200 g × (1 + modifier-satyna); własne ceny satyny per format nadpisują formułę. Gdy dla formatu istnieje co najmniej jeden własny punkt cenowy satyny, cała cena (z interpolacją D-110) liczona jest z jego punktów; gdy brak — od kredy. Źródła nigdy nie mieszane w jednej interpolacji. Stawka modifier-satyna z cennika (D-105), domyślnie 0,12. Kolejność D-113 i limit 200 szt bez zmian — satyna tylko podmienia bazę Dużego Canona.
- **Powód:** decyzja właściciela; klientka chce satynę w suwaku papierów, domyślnie liczoną od kredy (jak w Dyplomach).
- **Konsekwencja (zaakceptowana):** przy jednym własnym punkcie cenowym D-110 daje poniżej tego progu cenę pierwszego punktu (np. 10 szt może kosztować jak najniższy wpisany próg). To celowe zachowanie interpolacji, nie błąd.
- **Status:** OBOWIĄZUJE.

### D-211 Trwałe usunięcie wbudowanego progu: znacznik „nagrobek" (tombstone)

- **Data:** 2026-12-01
- **Decyzja:** ✕ przy fabrycznym kluczu kategorii z listy dozwolonych (dziś wyłącznie `zaproszenia`) zapisuje osobny klucz-znacznik `__deleted__<kluczOryginalny>` w tej samej mapie `defaultPrices`, zamiast zwykłego `delete`. Znacznik przechodzi przez arkusz GAS jako zwykła para klucz-cena (bez nowej kolumny). Każdy punkt odczytu „wszystkich kluczy" aktywnie wycina otombstonowane oryginały (`stripTombstonedOriginals` po scaleniu z fabryką w `applyStorageOverrides` i po `applyCatalogState`; `loadPrices`; pominięcie w `getBasePrice`/legendzie Zaproszeń). Znacznik zdejmuje WYŁĄCZNIE jawne dodanie ceny o tym samym kluczu przez użytkownika (kreator `#btn-add-row`, „Dodaj materiał"). Dla wszystkich innych kategorii zachowanie ✕ jest niezmienione. Mechanizm jest uśpiony: bez znacznika cały cennik i kalkulator działają jak przed zmianą.
- **Powód:** fabryczne klucze wracają po każdym scaleniu z fabryką/arkuszem (D-205 wymaga usuwania w kodzie, nie ukrywania), a `delete` nie przeżywa cyklu danych. Dla Zaproszeń progi żyją w dwóch źródłach (`zaproszeniaKreda.formats` + `defaultPrices`), więc tłumienie musi być aktywne po `qty`, nie oparte na nieobecności klucza.
- **Konsekwencja (zaakceptowana):** usunięcie WSZYSTKICH progów jednego wariantu Zaproszeń daje stan „brak ceny" — kalkulator pokazuje „—" i blokuje dodanie do koszyka (D-102), bez wyjątku.
- **Status:** OBOWIĄZUJE. Uzupełnione przez D-224 (lista kategorii i modele po ✕).

### D-212 Zaproszenia: tryb „cena za sztukę × ilość" przełączany per wariant

- **Data:** 2026-12-01
- **Decyzja:** dla każdej kombinacji Zaproszeń (papier, format, strony, składanie) o kluczu bazowym `${customPrefix}` kalkulator wyznacza tryb liczenia ceny podstawowej:
  - jeśli pod kluczem `${customPrefix}1` istnieje użyteczna cena (liczba > 0, czytana ścieżką `resolveStoredPrice`: IDB → localStorage → `defaultPrices`, z twardym short-circuitem na znaczniku `__deleted__`), wariant jest w trybie **per-unit**: `basePrice = cena × ilość` (zaokrąglone do 2 miejsc). Pozostałe progi tego wariantu (stare sumy, klucze qty > 1) są ignorowane w obliczeniach i w legendzie;
  - w przeciwnym razie wariant liczy się **po staremu** (`rawTiers` + klucze `defaultPrices` + interpolacja liniowa) z uwzględnieniem znaczników usunięcia (D-211). Cena za sztukę ≤ 0 pod kluczem -1 jest ignorowana i nie może zanieczyścić interpolacji;
  - brak progów i brak użytecznej ceny za sztukę → **brak ceny** (D-102): „—" i zablokowany koszyk, bez wyjątku.
- **Tryb jest niezależny dla kredy i satyny.** Mnożniki Modigliani/EXPRESS i dopłaty globalne liczone są po bazie per-unit, w niezmienionej kolejności (D-113).
- **Powód:** umożliwia stopniowe przejście cennika Zaproszeń na model „za sztukę" bez psucia aktualnych wariantów — kombinacje bez ceny za 1 szt. działają dokładnie jak wcześniej. Formularz klienta (format, papier, strony, składanie, ilość) bez zmian.
- **Konsekwencja:** klucz `${customPrefix}1` ma w panelu etykietę „Cena za 1 szt" (nie „próg 1 szt"). Bez zmian modelu danych, GAS ani innych kategorii.
- **Status:** OBOWIĄZUJE. Zaktualizowane przez D-217 (cennik za sztukę `zaproszenia-szt-…-1` ma pierwszeństwo; ta reguła działa dalej jako stara ścieżka, także dla „Składane").

### D-213 Wizytówki DELUXE: wyceniane w kalkulatorze z cennika w Ustawieniach

- **Data:** 2026-12-01
- **Decyzja:** DELUXE przestaje być zamówieniem zewnętrznym (ViperPrint + ręcznie wpisywana cena za sztukę). Dwie opcje — „UV 3D + SOFTTOUCH" oraz „UV 3D + ZŁOCENIE + SOFTTOUCH" — są wyceniane wspólnym kodem (`quoteWizytowki` → `calculateBusinessCards`) z progów ilościowych wpisanych w Ustawieniach, dokładnie jak standard/foliowane/softtouch (interpolacja liniowa D-110).
- **Rozmiar NIE jest wymiarem ceny.** Jedna grupa progów na opcję; klucze `wizytowki-deluxe_uv3d_softtouch-{ilość}szt` i `wizytowki-deluxe_uv3d_gold_softtouch-{ilość}szt`, budowane jednym helperem `deluxeStoragePrefix(opcja)` (jedno źródło dla wyceny, legendy i pickera w Ustawieniach). 85×55 i 90×50 to w DELUXE tylko informacja dla klienta.
- **Klient:** po wyborze „DELUXE" pojawiają się dwie kolumny (opcje), liczona jest dokładnie jedna naraz — wpisanie ilości w jednej czyści drugą; wspólny wynik, rozbicie, „Dodaj do koszyka" i „Resetuj zamówienie". Legenda pokazuje wyłącznie aktywną opcję.
- **Brak ceny = brak ceny (D-102):** pusty/0/ujemny próg nie nadpisuje bazy, brak progów → „—" i zablokowany koszyk, bez 0,00 zł i bez nieobsłużonego wyjątku. Zero seedów — ceny wpisuje właściciel w Ustawieniach.
- **Powód:** DELUXE ma być zwykłą, edytowalną pozycją cennika zamiast ręcznego przepisywania ceny przy każdym zamówieniu. Trasa `zamowienia-zewnetrzne` i `VIPERPRINT_URL` zostają — używa ich router dla innej pozycji.
- **Status:** OBOWIĄZUJE.

---

## Zaakceptowane ryzyka

### Dedup zamówień multi-tab — kolizja identycznych zamówień w 90 s

- **Data:** ~2026-10
- **Decyzja:** dedup zamówień między kartami przeglądarki opiera się na content-hash (`computeOrderRequestId`). Dwa faktycznie identyczne zamówienia złożone w oknie ~90 s zostaną potraktowane jako duplikat.
- **Powód:** dodanie dyskryminatora (timestamp, losowy salt) zepsułoby dedup między kartami — czyli główny cel mechanizmu. Ryzyko realnej kolizji ocenione jako znikome.
- **Konsekwencja:** NIE dodawać dyskryminatora do `computeOrderRequestId`. Udokumentowane też w kodzie.
- **Status:** obowiązuje.

### Kontrola sumy zamówienia nie weryfikuje cen z cennika

- **Data:** 2026-10 (patch GAS live od 2026-10-03)
- **Decyzja:** kontrola spójności po stronie GAS sprawdza tylko `qty × price ≈ total` dla pozycji. Nie porównuje ceny jednostkowej z aktualnym cennikiem.
- **Powód:** pełna weryfikacja wymagałaby odtworzenia logiki kalkulatorów po stronie GAS; koszt nieproporcjonalny do ryzyka.
- **Status:** residual otwarty, zaakceptowany.

## Odroczone (deferred)

### Laminowanie `specialPrints` z ceną 0

- **Data:** ~2026-06 (E1B)
- **Decyzja:** pozycje `laminowanie-special-*` z `price: 0` pozostają bez zmian. Nie rozstrzygnięto, czy `0` znaczy „darmowe", czy „wycena indywidualna / do uzupełnienia".
- **Powód:** semantyka niejednoznaczna biznesowo — wymaga decyzji właściciela, nie poprawki technicznej. Wzorcem docelowym jest obsługa `price=0` z Broszur/Katalogów („— (do uzupełnienia)" + zablokowany koszyk).
- **Status:** NIEAKTUALNE (2026-11-14). Pozycji `laminowanie-special-*` nie ma już w `src/` ani w `prices.json`; pozostały tylko wzmianki w dokumentacji (ADR G, [COVERAGE_MATRIX.md](COVERAGE_MATRIX.md)) do usunięcia. Ogólną zasadę dla ceny 0 określa D-102.

### Snapshot katalogu co 12 h — trigger nieuruchomiony

- **Data:** ~2026-10
- **Decyzja:** kod snapshotu wdrożony, GAS zredeployowany, `getSnapshot` zweryfikowany — ale trigger czasowy celowo NIE został uruchomiony.
- **Powód:** uruchomienie triggera to decyzja operacyjna właściciela (koszty, moment startu).
- **Status:** czeka na decyzję właściciela (owner-gated).

### Porządki panelu admina — punkty 2–4 odłożone

- **Data:** ~2026-11
- **Decyzja:** z planu porządków panelu admina realizowany najpierw punkt 1 w całości. Odłożone: walidacja ceny przy zapisie, `beforeunload` dla niezapisanych draftów, `try/catch` przy wysyłce.
- **Powód:** priorytetyzacja — najpierw jedna rzecz zrobiona do końca.
- **Status:** punkty 2–4 otwarte. Walidację ceny przy zapisie przejmuje D-106.

### Kolejka offline dla zamówień (K3)

- **Data:** ~2026-10
- **Decyzja:** właściciel potwierdził potrzebę kolejki offline (zamówienie złożone bez sieci nie może przepaść), ale wdrożenie czeka na osobny plan.
- **Status:** otwarte, czeka na plan.

## Zasady procesu

### Merge i deploy wykonuje wyłącznie właściciel

- **Data:** obowiązuje od początku współpracy z agentami
- **Decyzja:** żaden agent nie merguje PR ani nie pushuje na `main` — nawet po potwierdzeniu w rozmowie. Każdy PR to punkt kontrolny; właściciel merguje ręcznie, deploy idzie z `main`.
- **Powód:** kontrola nad tym, co trafia na produkcję. Push na `main` uruchamia automatyczny deploy na GitHub Pages.
- **Status:** obowiązuje bezwzględnie.

### devdocs dla Code.gs bywa nieaktualne

- **Data:** ~2026-10
- **Decyzja:** przed każdą zmianą w GAS weryfikować realny, żywy kod `Code.gs`, nie opis w devdocs. Wklejany plik `Code.gs` zawsze gubi polskie znaki — to artefakt transferu, nie stan produkcji.
- **Status:** obowiązuje.

## Decyzje produktowe (wdrożone)

### Dopłaty globalne — Artykuły biurowe i Usługi bez dopłat

- **Data:** 2026-11
- **Decyzja:** generyczny mechanizm dopłat globalnych podłączony do ~16 kategorii kalkulatora. Kategorie „Artykuły biurowe" i „Usługi" celowo pominięte.
- **Powód:** charakter tych pozycji (produkty gotowe / usługi wyceniane inaczej) — dopłaty procentowe nie mają tam sensu.
- **Status:** wdrożone (PR #220 i kolejne).

### Cena relatywna materiałów — żywy związek z ceną bazową

- **Data:** ~2026-10
- **Decyzja:** materiały z ceną relatywną (`priceFormula` na `VariantDefinition`) aktualizują się automatycznie przy zmianie ceny bazowej — relacja jest żywa, nie jednorazowo przeliczona przy tworzeniu.
- **Powód:** admin zmienia bazę w jednym miejscu, pochodne nadążają same.
- **Status:** wdrożone, kolumna w GAS wdrożona i zredeployowana.

### Plakaty — nowy materiał przez mechanizm ilościowy, nie m²

- **Data:** ~2026-10
- **Decyzja:** kreator „Nowy materiał" (model m²) jest niekompatybilny z plakatami. Dla plakatów nowe materiały dodaje się istniejącym mechanizmem opartym o progi ilościowe (qty-based).
- **Powód:** plakaty wyceniane są od sztuki/progu, nie od powierzchni.
- **Status:** obowiązuje.

### Reset cen = przywrócenie z localStorage, nie factory wipe

- **Data:** ~2026 (rozmowa „Duży Canon")
- **Decyzja:** przycisk resetu cen przywraca ostatni zapisany stan z localStorage. Nie jest to powrót do cen fabrycznych z `prices.json`.
- **Powód:** ochrona przed przypadkowym skasowaniem realnego cennika klientki.
- **Status:** obowiązuje.

---

**Utworzono:** 2026-11-14. Źródła: pamięć projektu agenta, `.remember/`, [COVERAGE_MATRIX.md](COVERAGE_MATRIX.md), historia PR. Sekcje D-1xx i D-2xx: przegląd kodu i decyzje właściciela z 2026-11-14.
