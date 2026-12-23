/**
 * Kontrakt kategorii — co dzieje się z ceną po ✕ progu fabrycznego.
 *
 * TEST KONTRAKTU (decyzja Karola 2026-12-16, D-224): tryb „handler" ma dawać cenę wg
 * modelu kategorii (TARGETS poniżej), a przebieg po WSZYSTKICH kluczach fabrycznych
 * pilnuje, by bramka nagrobka obejmowała każdy próg. Tryb „nagrobek wymuszony"
 * zostaje czysto raportowy. Dla jednego środkowego progu każdej
 * kategorii z progami symuluje ✕ dokładnie tak jak handler w
 * `src/ui/views/ustawienia.ts` (nagrobek albo zwykły delete, decyduje prawdziwa
 * para `isTombstoneAllowedForCategory` + `isTombstoneSuppressedKey`), zapisuje
 * mapę jak „Zapisz cennik" i mierzy cenę z kalkulatora w pięciu stanach:
 *   baza → po ✕ → po przeładowaniu → po pobraniu arkusza → po pobraniu starego arkusza.
 * Drugi tryb („nagrobek wymuszony") jest kontrfaktyczny — tylko odczyt: pokazuje,
 * co zrobiłaby warstwa odczytu, gdyby ✕ zawsze zapisywało nagrobek.
 *
 * Wynik trafia do tabeli (console + opcjonalnie pliki, gdy ustawiono
 * KONTRAKT_USUWANIE_OUT=<katalog>). Asercje dotyczą wyłącznie poprawności
 * samego pomiaru (klucz fabryczny istnieje, baza jest liczbą) — nie wartości.
 *
 * Poza zakresem pomiaru (patrz sekcja „Stan faktyczny ✕" w
 * devdocs/plans/kontrakt-kategorii.md):
 *  - ścieżka IDB-primary (`_priceCache`) — test idzie ścieżką localStorage,
 *  - re-synteza wierszy w Ustawieniach (`loadPrices`) — to UI, nie kalkulator.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildUniquePriceKey, buildUniqueQuantityKey } from "../src/core/variantKeys";
import { join } from "node:path";

// ---------------------------------------------------------------------------
// Typy
// ---------------------------------------------------------------------------

type Outcome = "fabryczna" | "interpolacja" | "—" | "inna";
type Mechanism = "nagrobek" | "delete";
type Mode = "handler" | "nagrobek-wymuszony";
type Model = "P" | "Z" | "płaski";

interface Probe {
  /** id kategorii z BASE_PRICE_CATEGORIES (bramka nagrobka w handlerze). */
  category: string;
  /** Opis sondy do raportu. */
  label: string;
  /** P = progi ilościowe (interpolacja D-110), Z = zakresy, płaski = pojedynczy klucz. */
  model: Model;
  /** Klucz fabryczny, który symulujemy ✕. */
  key: string;
  /** Argument sondy (ilość / pow. m²) dla ✕-owanego progu. */
  mid: number;
  /** Sąsiedzi progu (tylko model P) — z nich liczymy oczekiwaną interpolację. */
  lo?: number;
  hi?: number;
  /** Wartość z kalkulatora dla argumentu; null = „brak ceny". Wyjątek Error = „—" (D-102). */
  read: (x: number) => Promise<number | null>;
  /** Oczekiwanie wg macierzy kontraktu (2.2) — tylko do porównania w raporcie. */
  expected: Outcome;
  note?: string;
}

/**
 * Docelowa cena po ✕ (decyzja Karola):
 *  - interpolacja: liniowo między sąsiadami (D-110),
 *  - sąsiad: cena bazowa pomiaru w punkcie `at` (następny próg w górę / sąsiedni zakres),
 *  - brak: „—" (D-102).
 */
type Target = { kind: "interpolacja" } | { kind: "sąsiad"; at: number } | { kind: "brak" };

interface NotTestable {
  category: string;
  reason: string;
}

interface Reading {
  value: number | null;
  /** Komunikat wyjątku kalkulatora (D-102: wyjątek = „—"). */
  threw?: string;
}

interface Row {
  category: string;
  label: string;
  model: Model;
  key: string;
  mode: Mode;
  mechanism: Mechanism;
  expected: Outcome;
  base: number | null;
  interp: number | null;
  distinguishable: boolean;
  /** Czy baza (bez ✕) interpoluje między progami; null = nie dotyczy (model Z/płaski). */
  baseInterpolates: boolean | null;
  /** Docelowa wartość po ✕ (null = „—"). */
  targetValue: number | null;
  afterX: Reading;
  afterReload: Reading;
  afterPull: Reading;
  afterPullStale: Reading;
  outcomes: {
    afterX: Outcome;
    afterReload: Outcome;
    afterPull: Outcome;
    afterPullStale: Outcome;
  };
  note?: string;
}

// ---------------------------------------------------------------------------
// Środowisko (localStorage) i „sesja" (świeży import modułów = przeładowanie)
// ---------------------------------------------------------------------------

let storage: Record<string, string> = {};

function stubStorage(): void {
  storage = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage[k] ?? null,
    setItem: (k: string, v: string) => {
      storage[k] = String(v);
    },
    removeItem: (k: string) => {
      delete storage[k];
    },
    clear: () => {
      storage = {};
    },
  });
}

interface Session {
  ps: typeof import("../src/services/priceService");
  ts: typeof import("../src/core/tombstones");
  cs: typeof import("../src/services/catalogSync");
  op: typeof import("../src/core/orphanedPriceKeys");
}

/**
 * Nowa „sesja przeglądarki": zerujemy rejestr modułów, więc
 * `applyStorageOverrides()` wykonuje się przy imporcie priceService na tym
 * samym localStorage — dokładnie jak po odświeżeniu strony. Kalkulatory
 * importowane w `read()` po tym wywołaniu należą do tej samej generacji.
 */
async function newSession(): Promise<Session> {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  const ts = await import("../src/core/tombstones");
  const cs = await import("../src/services/catalogSync");
  const op = await import("../src/core/orphanedPriceKeys");
  return { ps, ts, cs, op };
}

type PriceMap = Record<string, number | null>;

/** Handler ✕ z ustawienia.ts:5133-5150 + „Zapisz cennik" (setPrice defaultPrices). */
function simulateDelete(s: Session, probe: Probe, mode: Mode): Mechanism {
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  const gate =
    s.ts.isTombstoneAllowedForCategory(probe.category) &&
    s.ts.isTombstoneSuppressedKey(probe.category, probe.key);
  const useTombstone = mode === "nagrobek-wymuszony" ? true : gate;
  delete prices[probe.key];
  if (useTombstone) prices[s.ts.buildTombstoneKey(probe.key)] = 1;
  s.ps.setPrice("defaultPrices", prices);
  return useTombstone ? "nagrobek" : "delete";
}

function makeRemote(prices: PriceMap) {
  return {
    prices,
    variants: [],
    catalogRevision: 7,
    catalogUpdatedAt: "2026-12-16T00:00:00.000Z",
  };
}

async function read(probe: Probe, x: number): Promise<Reading> {
  try {
    return { value: await probe.read(x) };
  } catch (error) {
    // Tylko „czysty" Error kalkulatora (brak ceny, D-102). TypeError/
    // ReferenceError itp. to błąd wykonania testu — nie wolno go połknąć.
    if (error instanceof Error && error.constructor === Error) {
      return { value: null, threw: error.message };
    }
    throw error;
  }
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

function interpolate(lo: [number, number], hi: [number, number], x: number): number {
  const ratio = (x - lo[0]) / (hi[0] - lo[0]);
  return parseFloat((lo[1] + ratio * (hi[1] - lo[1])).toFixed(2));
}

function classify(after: Reading, base: number, interp: number | null): Outcome {
  // Kalkulatory płaskich kluczy sygnalizują „brak ceny" zerem (widok pokazuje „—", D-102).
  if (after.value === null || after.value <= 0) return "—";
  if (close(after.value, base)) return "fabryczna";
  if (interp !== null && close(after.value, interp)) return "interpolacja";
  return "inna";
}

async function measure(probe: Probe, mode: Mode): Promise<Row> {
  storage = {};
  let s = await newSession();

  // Warunek wstępny: klucz jest fabryczny.
  const factory = s.op.getFactoryDefaultPricesMap() as PriceMap;
  expect(Object.keys(factory), `klucz fabryczny ${probe.key}`).toContain(probe.key);
  const factoryValue = factory[probe.key];

  // Baza.
  const baseReading = await read(probe, probe.mid);
  expect(baseReading.value, `baza ${probe.key}`).not.toBeNull();
  const base = baseReading.value as number;

  let interp: number | null = null;
  if (probe.model === "P" && probe.lo !== undefined && probe.hi !== undefined) {
    const lo = (await read(probe, probe.lo)).value;
    const hi = (await read(probe, probe.hi)).value;
    expect(lo, `baza lo ${probe.key}`).not.toBeNull();
    expect(hi, `baza hi ${probe.key}`).not.toBeNull();
    interp = interpolate([probe.lo, lo as number], [probe.hi, hi as number], probe.mid);
  }
  // Czy sama baza interpoluje między progami (a nie np. zaokrągla do progu w górę)?
  let baseInterpolates: boolean | null = null;
  if (probe.model === "P" && probe.lo !== undefined && probe.hi !== undefined) {
    const x = Math.round((probe.lo + probe.mid) / 2);
    const lo = (await read(probe, probe.lo)).value as number;
    const v = (await read(probe, x)).value;
    if (v !== null && x > probe.lo && x < probe.mid) {
      baseInterpolates = close(v, interpolate([probe.lo, lo], [probe.mid, base], x));
    }
  }
  const distinguishable = interp === null || !close(base, interp);

  const target = TARGETS[probe.key];
  let targetValue: number | null = null;
  if (target?.kind === "interpolacja") targetValue = interp;
  else if (target?.kind === "sąsiad") targetValue = (await read(probe, target.at)).value;

  // ✕ + „Zapisz cennik".
  const mechanism = simulateDelete(s, probe, mode);
  const afterX = await read(probe, probe.mid);
  const saved: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  const savedStorage = { ...storage };

  // Przeładowanie strony (ten sam localStorage).
  s = await newSession();
  const afterReload = await read(probe, probe.mid);

  // Pobranie arkusza: arkusz = to, co zapisał catalog.save.
  const pull = await s.cs.applyCatalogState(makeRemote(saved));
  expect(pull.ok, `applyCatalogState ${probe.key}`).toBe(true);
  const afterPull = await read(probe, probe.mid);

  // Drugie stanowisko: arkusz nadal zna klucz (nie widział ✕).
  storage = { ...savedStorage };
  s = await newSession();
  const stale = await s.cs.applyCatalogState(makeRemote({ ...saved, [probe.key]: factoryValue }));
  expect(stale.ok, `applyCatalogState (stary arkusz) ${probe.key}`).toBe(true);
  const afterPullStale = await read(probe, probe.mid);

  return {
    category: probe.category,
    label: probe.label,
    model: probe.model,
    key: probe.key,
    mode,
    mechanism,
    expected: probe.expected,
    base,
    interp,
    distinguishable,
    baseInterpolates,
    targetValue,
    afterX,
    afterReload,
    afterPull,
    afterPullStale,
    outcomes: {
      afterX: classify(afterX, base, interp),
      afterReload: classify(afterReload, base, interp),
      afterPull: classify(afterPull, base, interp),
      afterPullStale: classify(afterPullStale, base, interp),
    },
    note: probe.note,
  };
}

// ---------------------------------------------------------------------------
// Sondy
// ---------------------------------------------------------------------------

const PROBES: Probe[] = [
  {
    category: "zaproszenia",
    label: "A6 jednostronne, bez składania, 32 szt.",
    model: "P",
    key: "zaproszenia-a6-single-normal-32",
    lo: 24,
    mid: 32,
    hi: 50,
    expected: "interpolacja",
    read: async (qty) => {
      const { calculateZaproszeniaKreda } = await import("../src/categories/zaproszenia-kreda");
      return calculateZaproszeniaKreda({
        format: "A6",
        qty,
        sides: 1,
        isFolded: false,
        isSatin: false,
        isModigliani: false,
        express: false,
      }).basePrice;
    },
  },
  {
    category: "ulotki",
    label: "Jednostronne A6, 60 szt.",
    model: "P",
    key: "ulotki-jed-a6-60",
    lo: 50,
    mid: 60,
    hi: 70,
    expected: "interpolacja",
    read: async (qty) => {
      const m = await import("../src/categories/ulotki-cyfrowe-jednostronne");
      return m.quoteJednostronne({ qty, format: "A6", express: false }).basePrice;
    },
  },
  {
    category: "wizytowki",
    label: "85x55 bez folii, 150 szt.",
    model: "P",
    key: "wizytowki-85x55-none-150szt",
    lo: 100,
    mid: 150,
    hi: 200,
    expected: "interpolacja",
    read: async (qty) => {
      const m = await import("../src/categories/wizytowki-druk-cyfrowy");
      return m.quoteWizytowki({ format: "85x55", folia: "none", qty, express: false }).basePrice;
    },
  },
  {
    category: "dyplomy",
    label: "Płaska drabina A4, 15 szt.",
    model: "P",
    key: "dyplomy-qty-15",
    lo: 10,
    mid: 15,
    hi: 20,
    expected: "interpolacja",
    read: async (qty) => {
      const m = await import("../src/categories/dyplomy");
      return m.calculateDyplomy({ qty, isSatin: false, express: false }).basePrice;
    },
  },
  {
    category: "dyplomy-eko",
    label: "Eko A4, 30 szt.",
    model: "P",
    key: "dyplomy-eko-A4-qty-30",
    lo: 20,
    mid: 30,
    hi: 40,
    expected: "interpolacja",
    read: async (qty) => {
      const m = await import("../src/categories/dyplomy");
      return m.calculateDyplomyEko({ format: "A4", qty, isSatin: false, express: false }).basePrice;
    },
  },
  {
    category: "plakaty-a4-a3",
    label: "Duży Canon A4 kreda 200g, 60 szt.",
    model: "P",
    key: "plakaty-duzy-canon-a4-200-kreda-200-60",
    lo: 50,
    mid: 60,
    hi: 70,
    expected: "interpolacja",
    read: async (qty) => {
      const m = await import("../src/categories/plakaty");
      return m.calculatePlakatyDuzyCanon({ variantId: "a4-200-kreda-200", qty }).basePrice;
    },
  },
  {
    category: "vouchery",
    label: "Jednostronne, 15 szt.",
    model: "P",
    key: "vouchery-15-jed",
    lo: 10,
    mid: 15,
    hi: 20,
    expected: "fabryczna",
    read: async (qty) => {
      const m = await import("../src/categories/vouchery");
      return m.getVoucheryPriceForQuantity(qty, true);
    },
  },
  {
    category: "wlepki",
    label: "Tabela szt. papier SRA3, 5 szt.",
    model: "P",
    key: "wlepki-szt-papier-sra3-5",
    lo: 4,
    mid: 5,
    hi: 6,
    expected: "fabryczna",
    note: "tabela statyczna: ilość zaokrąglana w górę do progu, nie interpolacja",
    read: async (qty) => {
      const m = await import("../src/categories/wlepki-naklejki");
      return m.calculateWlepkiSzt({ tableId: "papier-sra3", qty }).basePrice;
    },
  },
  {
    category: "druk-a4-a3",
    label: "Druk BW A4, 10 str. (zakres 6-20)",
    model: "Z",
    key: "druk-bw-a4-6-20",
    mid: 10,
    expected: "fabryczna",
    read: async (pages) => {
      const m = await import("../src/core/compat-logic");
      return m.calculateSimplePrint({
        mode: "bw",
        format: "A4",
        pages,
        email: false,
        ink25: false,
        ink25Qty: 0,
      }).unitPrice;
    },
  },
  {
    category: "laminowanie",
    label: "Format A4, 70 szt. (zakres 51-100)",
    model: "Z",
    key: "laminowanie-a4-51-100",
    mid: 70,
    expected: "fabryczna",
    read: async (qty) => {
      const m = await import("../src/categories/laminowanie");
      return m.quoteLaminowanie({ qty, format: "A4", express: false }).tierPrice;
    },
  },
  {
    category: "solwent",
    label: "150g, 15 m² (zakres 10-20)",
    model: "Z",
    key: "solwent-150g-10-20",
    mid: 15,
    expected: "fabryczna",
    read: async (areaM2) => {
      const m = await import("../src/categories/solwent-plakaty");
      return m.calculateSolwentPlakaty({ material: "150g", areaM2 }).tierPrice;
    },
  },
  {
    category: "banner",
    label: "Powlekany, 30 m² (zakres 26-50)",
    model: "Z",
    key: "banner-powlekany-26-50",
    mid: 30,
    expected: "fabryczna",
    read: async (areaM2) => {
      const m = await import("../src/categories/banner");
      return m.calculateBanner({ material: "powlekany", areaM2, oczkowanie: false }).tierPrice;
    },
  },
  {
    category: "rollup",
    label: "100x200, 8 szt. (zakres 6-10; tylko 2 progi)",
    model: "Z",
    key: "rollup-100x200-6-10",
    mid: 8,
    expected: "fabryczna",
    read: async (qty) => {
      const m = await import("../src/categories/roll-up");
      return m.calculateRollUp({ format: "100x200", qty, isReplacement: false, express: false })
        .tierPrice;
    },
  },
  {
    category: "folia",
    label: "Szroniona — sam wydruk, 10 m² (zakres 6-25)",
    model: "Z",
    key: "folia-szroniona-wydruk-6-25",
    mid: 10,
    expected: "fabryczna",
    read: async (areaM2) => {
      const m = await import("../src/categories/folia-szroniona");
      return m.calculateFoliaSzroniona({
        serviceId: "material-only",
        widthMm: 1000,
        heightMm: areaM2 * 1000,
        express: false,
      }).tierPrice;
    },
  },
  {
    category: "wlepki",
    label: "Grupa m² folia standard, 10 m² (zakres 6-25)",
    model: "Z",
    key: "wlepki-standard-folia-6-25",
    mid: 10,
    expected: "fabryczna",
    read: async (area) => {
      const m = await import("../src/categories/wlepki-naklejki");
      return m.calculateWlepki({ groupId: "wlepki_standard_folia", area, modifiers: [] }).tierPrice;
    },
  },
  {
    category: "wycinanie-folii",
    label: "Kolorowa, 2 m² (próg ≥1 m²; tylko 2 progi)",
    model: "płaski",
    key: "wycinanie-folii-kolorowa",
    mid: 2,
    expected: "—",
    read: async (areaM2) => {
      const m = await import("../src/categories/wycinanie-folii");
      return m.calculateWycinanieFolii({
        variantId: "kolorowa",
        widthMm: 1000,
        heightMm: areaM2 * 1000,
        express: false,
      }).tierPrice;
    },
  },
  {
    category: "canvas",
    label: "Z oprawą 70x50 (klucz rozmiaru, nie próg)",
    model: "płaski",
    key: "canvas-framed-70x50",
    mid: 1,
    expected: "—",
    read: async (quantity) => {
      const m = await import("../src/categories/canvas");
      return m.calculateCanvas({ modeId: "framed", formatId: "70x50", quantity, express: false })
        .basePrice;
    },
  },
];

const TARGETS: Record<string, Target> = {
  "zaproszenia-a6-single-normal-32": { kind: "interpolacja" },
  "wizytowki-85x55-none-150szt": { kind: "interpolacja" },
  "dyplomy-qty-15": { kind: "interpolacja" },
  "dyplomy-eko-A4-qty-30": { kind: "interpolacja" },
  "plakaty-duzy-canon-a4-200-kreda-200-60": { kind: "interpolacja" },
  "vouchery-15-jed": { kind: "interpolacja" },
  // D-249 pkt 4: Ulotki — interpolacja liniowa między sąsiednimi progami (było: schodkowo w górę).
  "ulotki-jed-a6-60": { kind: "interpolacja" },
  // Schodkowo w górę do następnego progu.
  "wlepki-szt-papier-sra3-5": { kind: "sąsiad", at: 6 },
  // Zakresy: następny wyższy zakres, a gdy go brak — ostatni niższy (findSimpleTier).
  "druk-bw-a4-6-20": { kind: "sąsiad", at: 50 },
  "laminowanie-a4-51-100": { kind: "sąsiad", at: 150 },
  "solwent-150g-10-20": { kind: "sąsiad", at: 30 },
  "banner-powlekany-26-50": { kind: "sąsiad", at: 60 },
  "rollup-100x200-6-10": { kind: "sąsiad", at: 3 },
  "folia-szroniona-wydruk-6-25": { kind: "sąsiad", at: 30 },
  "wlepki-standard-folia-6-25": { kind: "sąsiad", at: 30 },
  // Wycinanie: drugi z dwóch zakresów (<1 m²).
  "wycinanie-folii-kolorowa": { kind: "sąsiad", at: 0.5 },
  // Canvas: wariant (format) ma jeden klucz — brak sąsiedniego progu → „—" (D-102).
  "canvas-framed-70x50": { kind: "brak" },
};

const NOT_TESTABLE: NotTestable[] = [
  { category: "druk-cad", reason: "model R×F: cena zależy od formatu, brak progów ilościowych" },
  { category: "plakaty-wf", reason: "model R×F: cena zależy od formatu, brak progów ilościowych" },
  { category: "artykuly", reason: "model F: cena jednostkowa, brak progów" },
  { category: "uslugi", reason: "model F: cena jednostkowa, brak progów" },
  { category: "koperty", reason: "model F: litery a–g, brak progów" },
  { category: "modifiers", reason: "dopłaty procentowe, brak progów" },
  { category: "offset", reason: "0 kluczy fabrycznych — nie ma progu fabrycznego do ✕" },
  { category: "broszury-katalogi", reason: "0 kluczy fabrycznych — nie ma progu fabrycznego do ✕" },
];

// ---------------------------------------------------------------------------
// Raport
// ---------------------------------------------------------------------------

const rows: Row[] = [];

function fmt(r: Reading): string {
  if (r.value === null) return r.threw ? "— (wyjątek)" : "—";
  if (r.value <= 0) return `— (${r.value})`;
  return String(r.value);
}

function renderMarkdown(): string {
  const lines: string[] = [];
  const cell = (r: Row, k: keyof Row["outcomes"], reading: Reading) =>
    r.outcomes[k] === "—" ? fmt(reading) : `${r.outcomes[k]} (${fmt(reading)})`;
  for (const mode of ["handler", "nagrobek-wymuszony"] as Mode[]) {
    lines.push(
      `### Tryb: ${mode === "handler" ? "handler dziś" : "nagrobek wymuszony (kontrfaktyczny)"}`,
      "",
      "| Kategoria | Próg (klucz) | Model | Mechanizm | Oczekiwane (macierz) | Baza | Baza interpoluje? | Interp. sąsiadów | Po ✕ | Po przeładowaniu | Po pobraniu arkusza | Po pobraniu starego arkusza |",
      "| --- | --- | --- | --- | --- | ---: | --- | ---: | --- | --- | --- | --- |"
    );
    for (const r of rows.filter((x) => x.mode === mode)) {
      lines.push(
        `| \`${r.category}\` | \`${r.key}\` | ${r.model} | ${r.mechanism} | ${r.expected} | ${r.base} | ${r.baseInterpolates === null ? "n/d" : r.baseInterpolates ? "tak" : "NIE (schodkowa)"} | ${
          r.interp === null ? "—" : r.distinguishable ? r.interp : `${r.interp} (nierozróżnialne)`
        } | ${cell(r, "afterX", r.afterX)} | ${cell(r, "afterReload", r.afterReload)} | ${cell(
          r,
          "afterPull",
          r.afterPull
        )} | ${cell(r, "afterPullStale", r.afterPullStale)} |`
      );
    }
    lines.push("");
  }
  if (NOT_TESTABLE.length > 0) {
    lines.push(
      "### Nie testowalne",
      "",
      "| Kategoria | Powód |",
      "| --- | --- |",
      ...NOT_TESTABLE.map((n) => `| \`${n.category}\` | ${n.reason} |`),
      ""
    );
  }
  return lines.join("\n");
}

afterAll(() => {
  if (rows.length === 0) return;
  const md = renderMarkdown();
  console.info(`\n${md}`);
  const out = process.env.KONTRAKT_USUWANIE_OUT;
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(
      join(out, "kontrakt-usuwanie.json"),
      JSON.stringify({ rows, NOT_TESTABLE }, null, 2)
    );
    writeFileSync(join(out, "kontrakt-usuwanie.md"), md);
  }
});

describe("Kontrakt ✕ — cena po progu fabrycznym", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  for (const probe of PROBES) {
    for (const mode of ["handler", "nagrobek-wymuszony"] as Mode[]) {
      it(`${probe.category}: ${probe.key} [${mode}]`, async () => {
        const row = await measure(probe, mode);
        rows.push(row);
        expect(Number.isFinite(row.base)).toBe(true);
        if (mode !== "handler") return;
        expect(row.mechanism, "✕ ma zapisać nagrobek").toBe("nagrobek");
        const stages: Array<[string, Reading]> = [
          ["po ✕", row.afterX],
          ["po przeładowaniu", row.afterReload],
          ["po pobraniu arkusza", row.afterPull],
          ["po pobraniu starego arkusza", row.afterPullStale],
        ];
        for (const [stage, reading] of stages) {
          if (row.targetValue === null) {
            expect(reading.value === null || reading.value <= 0, `${stage}: oczekiwano „—"`).toBe(
              true
            );
          } else {
            expect(reading.value, `${stage}: oczekiwano ${row.targetValue}`).not.toBeNull();
            expect(close(reading.value as number, row.targetValue), `${stage}`).toBe(true);
          }
        }
      });
    }
  }
});

/**
 * Przebieg po WSZYSTKICH fabrycznych kluczach progów: węższy regex niż realne
 * klucze = ciche zwykłe delete = wskrzeszenie progu po przeładowaniu.
 */
const THRESHOLD_FAMILIES: Record<string, RegExp> = {
  zaproszenia: /^zaproszenia-/,
  ulotki: /^ulotki-(?:jed|dwu)-/,
  dyplomy: /^dyplomy-qty-/,
  "dyplomy-eko": /^dyplomy-eko-/,
  "plakaty-a4-a3": /^plakaty-duzy-canon-/,
  wizytowki: /^wizytowki-/,
  vouchery: /^vouchery-\d+-(?:jed|dwu)$/,
  wlepki: /^wlepki-(?!modifier)/,
  "druk-a4-a3": /^druk-(?:bw|kolor)-a[34]-/,
  laminowanie: /^laminowanie-a[3-6]-\d+-\d+$/,
  solwent: /^solwent-/,
  banner: /^banner-(?:powlekany|blockout)-/,
  rollup: /^rollup-\d+x\d+-\d+-\d+$/,
  folia: /^folia-szroniona-(?:owv-)?(?:wydruk|oklejanie)-/,
  "wycinanie-folii": /^wycinanie-folii-/,
  canvas: /^canvas-/,
};

describe("Bramka nagrobka obejmuje wszystkie fabryczne progi", () => {
  beforeEach(() => {
    stubStorage();
  });
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("każdy fabryczny klucz progu przechodzi bramkę, a modifier-* nigdy", async () => {
    const s = await newSession();
    const factory = Object.keys(s.op.getFactoryDefaultPricesMap() as PriceMap);
    const missed: string[] = [];
    for (const [category, family] of Object.entries(THRESHOLD_FAMILIES)) {
      const keys = factory.filter((k) => family.test(k));
      expect(keys.length, `kategoria ${category} ma klucze fabryczne`).toBeGreaterThan(0);
      for (const key of keys) {
        if (!s.ts.isTombstoneAllowedForCategory(category)) missed.push(`${category}: bramka`);
        else if (!s.ts.isTombstoneSuppressedKey(category, key)) missed.push(`${category}: ${key}`);
      }
    }
    expect(missed).toEqual([]);
    for (const category of Object.keys(THRESHOLD_FAMILIES)) {
      // D-232: zadruk >25% i rabat Zaproszeń to świadomie usuwalne opcje doliczane.
      const removable = ["modifier-druk-zadruk25", "modifier-zaproszenia-rabat"];
      for (const key of factory.filter(
        (k) => k.startsWith("modifier-") && !removable.includes(k)
      )) {
        expect(s.ts.isTombstoneSuppressedKey(category, key), `${category} ${key}`).toBe(false);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// „Dodaj ponownie” po ✕ (prompt 17, A3): ta sama ścieżka co kreator — klucz
// budowany builderami handlera, zdjęcie nagrobka (LIFT) i zapis ceny.
// ---------------------------------------------------------------------------

interface WizardKey {
  mode: "qty" | "name";
  prefix: string;
  input: string;
}

/** Jak handler dobiera tryb i prefiks (ustawienia.ts ~7503). Brak wpisu = klucz zapisywany wprost. */
const WIZARD_KEYS: Record<string, WizardKey> = {
  "zaproszenia-a6-single-normal-32": {
    mode: "qty",
    prefix: "zaproszenia-a6-single-normal-",
    input: "32",
  },
  "ulotki-jed-a6-60": { mode: "qty", prefix: "ulotki-jed-a6-", input: "60" },
  "wizytowki-85x55-none-150szt": { mode: "qty", prefix: "wizytowki-85x55-none-", input: "150" },
  "dyplomy-qty-15": { mode: "qty", prefix: "dyplomy-qty-", input: "15" },
  "dyplomy-eko-A4-qty-30": { mode: "qty", prefix: "dyplomy-eko-A4-qty-", input: "30" },
  "plakaty-duzy-canon-a4-200-kreda-200-60": {
    mode: "qty",
    prefix: "plakaty-duzy-canon-a4-200-kreda-200-",
    input: "60",
  },
  "vouchery-15-jed": { mode: "qty", prefix: "vouchery-jed-", input: "15" },
  "druk-bw-a4-6-20": { mode: "name", prefix: "druk-bw-a4-", input: "6-20" },
  "laminowanie-a4-51-100": { mode: "name", prefix: "laminowanie-a4-", input: "51-100" },
  "solwent-150g-10-20": { mode: "name", prefix: "solwent-150g-", input: "10-20" },
  "banner-powlekany-26-50": { mode: "name", prefix: "banner-powlekany-", input: "26-50" },
  "rollup-100x200-6-10": { mode: "name", prefix: "rollup-100x200-", input: "6-10" },
  "folia-szroniona-wydruk-6-25": { mode: "name", prefix: "folia-szroniona-wydruk-", input: "6-25" },
  "wycinanie-folii-kolorowa": { mode: "name", prefix: "wycinanie-folii-", input: "kolorowa" },
  "canvas-framed-70x50": { mode: "name", prefix: "canvas-framed-", input: "70x50" },
};

const readdMismatches: string[] = [];

describe("Dodaj ponownie po ✕ — cena z klucza po reload i po arkuszu (16 kategorii)", () => {
  beforeEach(() => {
    stubStorage();
  });
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  afterAll(() => {
    if (readdMismatches.length > 0) {
      console.info(`Kreator buduje inny klucz niż fabryczny:\n${readdMismatches.join("\n")}`);
    }
  });

  for (const probe of PROBES) {
    it(`${probe.category}: ${probe.key}`, async () => {
      storage = {};
      let s = await newSession();
      const factory = s.op.getFactoryDefaultPricesMap() as PriceMap;
      const factoryValue = factory[probe.key] as number;
      expect(typeof factoryValue).toBe("number");
      const base = (await read(probe, probe.mid)).value as number;

      simulateDelete(s, probe, "handler");

      // Ścieżka kreatora: klucz z builderów handlera na mapie po ✕.
      const afterCross: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
      const wiz = WIZARD_KEYS[probe.key];
      const builtKey = wiz
        ? wiz.mode === "qty"
          ? buildUniqueQuantityKey(probe.category, wiz.prefix, wiz.input, afterCross)
          : buildUniquePriceKey(wiz.prefix, wiz.input, afterCross)
        : probe.key;
      if (builtKey !== probe.key)
        readdMismatches.push(`${probe.category}: ${probe.key} → ${builtKey}`);
      expect(builtKey, `kreator buduje klucz ${probe.key}`).toBe(probe.key);

      const entered = factoryValue + 7;
      const readd: PriceMap = { ...afterCross };
      readd[builtKey] = entered;
      delete readd[s.ts.buildTombstoneKey(builtKey)];
      s.ps.setPrice("defaultPrices", readd);
      const saved: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };

      const afterReadd = await read(probe, probe.mid);
      expect(afterReadd.value, "po dodaniu ponownie").not.toBeNull();
      expect(afterReadd.value as number).toBeGreaterThan(0);
      expect(close(afterReadd.value as number, base), "cena z wpisanego klucza ≠ fabryczna").toBe(
        false
      );

      s = await newSession();
      const afterReload = await read(probe, probe.mid);
      expect(close(afterReload.value as number, afterReadd.value as number), "po reload").toBe(
        true
      );

      const pull = await s.cs.applyCatalogState(makeRemote(saved));
      expect(pull.ok).toBe(true);
      const afterPull = await read(probe, probe.mid);
      expect(close(afterPull.value as number, afterReadd.value as number), "po arkuszu").toBe(true);

      // Sanity: ta sama ścieżka z wartością fabryczną wraca dokładnie do bazy.
      const restore: PriceMap = { ...saved, [builtKey]: factoryValue };
      s.ps.setPrice("defaultPrices", restore);
      expect(close((await read(probe, probe.mid)).value as number, base), "wartość fabryczna").toBe(
        true
      );
    });
  }
});

// ---------------------------------------------------------------------------
// Siatka regresji (prompt 17): kwoty w stanie czystym (bez ✕, bez dodanych
// kluczy) dla szerokiej siatki ilości. Uruchamiana tylko z SIATKA_OUT=<plik>;
// wynik „przed” (origin/main) i „po” (gałąź) porównuje się diffem JSON.
// ---------------------------------------------------------------------------
describe.skipIf(!process.env.SIATKA_OUT)("Siatka regresji — stan czysty", () => {
  beforeEach(() => {
    stubStorage();
  });
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("zrzut kwot", async () => {
    await newSession();
    const grid: number[] = [];
    for (let x = 1; x <= 60; x++) grid.push(x);
    for (const x of [75, 100, 150, 200, 250, 300, 500, 750, 999, 1000, 1500, 2000, 5000, 7500]) {
      grid.push(x);
    }
    const out: Record<string, Array<[number, number | null | string]>> = {};
    for (const probe of PROBES) {
      const id = `${probe.category}|${probe.key}`;
      out[id] = [];
      for (const x of grid) {
        const r = await read(probe, x);
        out[id].push([x, r.threw ? `ERR:${r.threw}` : r.value]);
      }
    }
    writeFileSync(process.env.SIATKA_OUT as string, JSON.stringify(out, null, 1));
  });
});
