/**
 * Static category registry and pure lookup helpers.
 * No DOM, no localStorage, no side effects.
 */

export type PriceCategory = {
  id: string;
  label: string;
  icon: string;
  prefixes: string[];
  description: string;
  newKeyPrefix?: string;
};

export const BASE_PRICE_CATEGORIES: PriceCategory[] = [
  {
    id: "druk-a4-a3",
    label: "Druk A4/A3 + skan",
    icon: "assets/icons/printer.svg",
    prefixes: [
      "druk-bw-",
      "druk-kolor-",
      "skan-",
      "druk-email",
      "druk-label-sticker",
      "druk-koszulka",
      "modifier-druk-",
    ],
    description: "Ceny druku czarno-białego, kolorowego, skanowania i dopłaty za duży zadruk.",
    newKeyPrefix: "druk-bw-a4-",
  },
  {
    id: "druk-cad",
    label: "CAD wielkoformatowy",
    icon: "assets/icons/drafting-compass.svg",
    prefixes: ["druk-cad-", "cad-fold-", "cad-"],
    description: "Stawki CAD formatowe, za metr bieżący, składanie i usługi dodatkowe.",
    newKeyPrefix: "druk-cad-bw-fmt-",
  },
  {
    id: "laminowanie",
    label: "Introligatornia",
    icon: "assets/icons/book-open.svg",
    prefixes: [
      "laminowanie-a3-",
      "laminowanie-a4-",
      "laminowanie-a5-",
      "laminowanie-a6-",
      "laminowanie-intro-",
      "laminowanie-oprawa-",
      "laminowanie-bindowanie-",
      "laminowanie-",
    ],
    description: "Laminowanie na gorąco, oprawy, bindowanie oraz usługi introligatorskie.",
    newKeyPrefix: "laminowanie-a4-",
  },
  {
    id: "plakaty-wf",
    label: "Plakaty A3-A0",
    icon: "assets/icons/image.svg",
    // Rozdzielone z kategorii "solwent": trasa #/plakaty (widok plakaty-wf) —
    // klucze plakaty-format-* (formatowe/nieformatowe) oraz forward-looking
    // plakaty-blockout200g-* (dziś 0 kluczy; blockout realnie żyje pod
    // solwent-blockout-200g-* w zakładce "Solwent - Plakaty").
    prefixes: ["plakaty-format-", "plakaty-blockout200g-"],
    description: "Cenniki plakatów A3-A0+ (wielki format).",
    newKeyPrefix: "plakaty-format-120g-formatowe-",
  },
  {
    id: "solwent",
    label: "Solwent - Plakaty",
    icon: "assets/icons/palette.svg",
    prefixes: ["solwent-"],
    description: "Cenniki solwentu (115/150/200g, blockout) rozliczane za m².",
    newKeyPrefix: "solwent-150g-",
  },
  {
    id: "plakaty-a4-a3",
    label: "Plakaty A4-A3",
    icon: "assets/icons/image.svg",
    prefixes: ["plakaty-duzy-canon-"],
    description: "Cenniki plakatów A4-A3 (duży Canon).",
    newKeyPrefix: "plakaty-duzy-canon-",
  },
  {
    id: "vouchery",
    label: "Vouchery",
    icon: "assets/icons/ticket-percent.svg",
    prefixes: ["vouchery-"],
    description: "Ceny voucherów jednostronnych i dwustronnych.",
    newKeyPrefix: "vouchery-1-jed",
  },
  {
    id: "banner",
    label: "Banner",
    icon: "assets/icons/layout-panel-top.svg",
    prefixes: ["banner-"],
    description: "Materiały bannerowe i dopłata za oczkowanie.",
    newKeyPrefix: "banner-powlekany-",
  },
  {
    id: "rollup",
    label: "Roll-up",
    icon: "assets/icons/panel-top.svg",
    prefixes: ["rollup-"],
    description: "Komplety roll-up oraz wymiana wkładu.",
    newKeyPrefix: "rollup-85x200-",
  },
  {
    id: "folia",
    label: "Folia szroniona / OWV",
    icon: "assets/icons/layers.svg",
    prefixes: ["folia-szroniona-"],
    description: "Wydruk i oklejanie folii szronionej oraz OWV.",
    newKeyPrefix: "folia-szroniona-wydruk-",
  },
  {
    id: "wycinanie-folii",
    label: "Wycinanie z folii",
    icon: "assets/icons/scissors.svg",
    prefixes: ["wycinanie-folii-"],
    description: "Stawki wycinania folii kolorowej i złoto/srebro.",
    newKeyPrefix: "wycinanie-folii-kolorowa",
  },
  {
    id: "canvas",
    label: "Canvas / Płótno",
    icon: "assets/icons/gallery-horizontal.svg",
    prefixes: ["canvas-"],
    description: "Canvas z oprawą, bez oprawy i stawka za m².",
    newKeyPrefix: "canvas-framed-",
  },
  {
    id: "wlepki",
    label: "Wlepki / naklejki",
    icon: "assets/icons/sticker.svg",
    prefixes: ["wlepki-"],
    description: "Naklejki standardowe, po obrysie, PP i dopłaty dodatkowe.",
    newKeyPrefix: "wlepki-standard-folia-",
  },
  {
    id: "wizytowki",
    label: "Wizytówki",
    icon: "assets/icons/id-card.svg",
    prefixes: ["wizytowki-"],
    description: "Ceny wizytówek standard i z folią dla obu formatów.",
    newKeyPrefix: "wizytowki-85x55-none-",
  },
  {
    id: "zaproszenia",
    label: "ZAPROSZENIA",
    icon: "assets/icons/mail.svg",
    prefixes: ["zaproszenia-"],
    description: "Ceny zaproszeń (format, strony, łamanie, ilość).",
    newKeyPrefix: "zaproszenia-a6-single-normal-",
  },
  {
    id: "ulotki",
    label: "Ulotki",
    icon: "assets/icons/file-text.svg",
    prefixes: ["ulotki-jed-", "ulotki-dwu-"],
    description: "Ceny ulotek jednostronnych i dwustronnych dla formatów A6, A5 i DL.",
    newKeyPrefix: "ulotki-jed-a6-",
  },
  {
    id: "dyplomy",
    label: "Dyplomy",
    icon: "assets/icons/award.svg",
    // "dyplomy-papier-a4-"/"dyplomy-papier-a5-": progi dynamicMaterials.ts
    // (kategorie "dyplomyA4"/"dyplomyA5", papier kreda per gramatura) — bez
    // tego dwóch prefiksów te klucze nie dopasują się do żadnej kategorii i
    // wylądują w "Pozostałe" (ten sam bug co przy "ulotki-ulotki-...").
    // Celowo NIE rozszerzamy do gołego "dyplomy-", bo złapałoby to też
    // "dyplomy-eko-" (osobna kategoria "dyplomy-eko" poniżej).
    prefixes: ["dyplomy-qty-", "dyplomy-papier-a4-", "dyplomy-papier-a5-"],
    description: "Ceny dyplomów wg progów ilościowych i papieru (kreda).",
    newKeyPrefix: "dyplomy-qty-",
  },
  {
    id: "dyplomy-eko",
    label: "Dyplomy Ekonomiczny",
    icon: "assets/icons/scroll-text.svg",
    prefixes: ["dyplomy-eko-"],
    description: "Ceny dyplomów ekonomicznych (A5/A4/A3) wg formatu i progów ilościowych.",
    newKeyPrefix: "dyplomy-eko-A4-qty-",
  },
  {
    id: "artykuly",
    label: "Artykuły biurowe",
    icon: "assets/icons/package.svg",
    prefixes: [
      "artykuly-teczka-",
      "artykuly-skoroszyt-",
      "artykuly-segregator-",
      "artykuly-koszulka-",
      "artykuly-papier-",
      "artykuly-dugopis",
      "artykuly-olowek",
      "artykuly-pendrive-",
      "artykuly-pudelko-",
      "artykuly-plyty-",
    ],
    description: "Ceny materiałów biurowych i akcesoriów.",
    newKeyPrefix: "artykuly-",
  },
  {
    id: "uslugi",
    label: "Usługi",
    icon: "assets/icons/handshake.svg",
    prefixes: ["uslugi-"],
    description: "Stawki usług dodatkowych, projektowych i archiwizacji.",
    newKeyPrefix: "uslugi-",
  },
  {
    id: "offset",
    label: "OFFSET",
    icon: "assets/icons/offset.svg",
    prefixes: ["offset-"],
    description: "Druk offsetowy — pozycje i progi ilości dodaje właścicielka w Ustawieniach.",
    newKeyPrefix: "offset-",
  },
  {
    id: "koperty",
    label: "Koperty",
    icon: "assets/icons/mail.svg",
    prefixes: ["koperty-", "artykuly-koperta-"],
    description: "Ceny kopert (A–G oraz pozycje kopert z artykułów biurowych).",
    newKeyPrefix: "artykuly-koperta-",
  },
  {
    id: "broszury-katalogi",
    label: "Broszury i katalogi",
    icon: "assets/icons/book-text.svg",
    prefixes: ["broszury-katalogi-"],
    description: "Ceny broszur i katalogów wg papieru, formatu, liczby stron i nakładu.",
    newKeyPrefix: "broszury-katalogi-satyna120-a4-",
  },
  {
    id: "modifiers",
    label: "Dopłaty globalne",
    icon: "assets/icons/settings.svg",
    prefixes: ["modifier-express", "modifier-satyna", "modifier-modigliani", "modifier-"],
    description: "Dopłaty procentowe współdzielone przez wiele kalkulatorów.",
    newKeyPrefix: "modifier-",
  },
];

const PLAKATY_WF_PREFIXES: readonly string[] =
  BASE_PRICE_CATEGORIES.find((c) => c.id === "plakaty-wf")?.prefixes ?? [];
const SOLWENT_PREFIXES: readonly string[] =
  BASE_PRICE_CATEGORIES.find((c) => c.id === "solwent")?.prefixes ?? [];

/**
 * Zakładki „Plakaty A3-A0" (plakaty-wf) i „Solwent - Plakaty" (solwent) zostały
 * rozdzielone z jednej kategorii „solwent" w listopadzie 2026 bez migracji danych
 * w arkuszu/GAS. O przynależności wariantu do zakładki decyduje więc prefiks jego
 * klucza, nie zapisany categoryId: klucze solwent-* → "solwent", plakaty-format-*
 * / plakaty-blockout200g-* → "plakaty-wf". Używa DOKŁADNYCH prefiksów z
 * BASE_PRICE_CATEGORIES, nie ogólnego „plakaty-": ten objąłby też klucze
 * kategorii plakaty-a4-a3 (plakaty-duzy-canon-*, plakaty-a4-a3-*) i błędnie
 * ściągnął je do zakładki plakatów wielkoformatowych. Zwraca null dla kluczy
 * spoza tej pary (np. własne podgrupy lub plakaty-a4-a3), żeby wołający został
 * przy zapisanym categoryId; dodatkowo produkty plakaty-a4-a3 i tak nie są tu
 * reklasyfikowane (patrz wołający — ogranicza się do categoryId plakaty-wf/solwent).
 */
export function classifyPlakatySolwentKey(key: string): "plakaty-wf" | "solwent" | null {
  if (SOLWENT_PREFIXES.some((p) => key.startsWith(p))) return "solwent";
  if (PLAKATY_WF_PREFIXES.some((p) => key.startsWith(p))) return "plakaty-wf";
  return null;
}

/**
 * Finds a category by ID in the given list.
 * Returns `fallback` if provided, otherwise synthesizes a minimal category from the ID.
 * Never returns undefined — safe to use without null-checks.
 */
export function findOrCreateCategory(
  categories: PriceCategory[],
  id: string,
  fallback?: PriceCategory
): PriceCategory {
  return (
    categories.find((c) => c.id === id) ??
    fallback ?? { id, label: id, icon: "🧩", prefixes: [`${id}-`], description: "" }
  );
}
