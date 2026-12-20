/**
 * D-231 (Plan E, reszta): trwałe ✕ w pozostałych kategoriach i pozycjach płaskich.
 *
 * Dla każdej sondy macierz {✕ fabrycznej, ✕ dodanej (nadpisanej), dodaj ponownie}
 * × {po ✕, po reload, po applyCatalogState, stary arkusz z drugiego stanowiska}.
 * Oczekiwanie po ✕ to albo „brak ceny" (0 — widok pokazuje „—", D-102), albo
 * cena sąsiedniego zakresu (D-224) odczytana z bazy PRZED ✕. Bramkę ✕ (handler
 * w ustawienia.ts) odwzorowuje para isTombstoneAllowedForCategory +
 * isTombstoneSuppressedKey; test wymusza, że obie przepuszczają klucz.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

type PriceMap = Record<string, number | null>;

interface Session {
  ps: typeof import("../src/services/priceService");
  ts: typeof import("../src/core/tombstones");
  cs: typeof import("../src/services/catalogSync");
  op: typeof import("../src/core/orphanedPriceKeys");
}

/** Nowa „sesja przeglądarki": świeży import modułów na tym samym localStorage. */
async function newSession(): Promise<Session> {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  const ts = await import("../src/core/tombstones");
  const cs = await import("../src/services/catalogSync");
  const op = await import("../src/core/orphanedPriceKeys");
  return { ps, ts, cs, op };
}

function makeRemote(prices: PriceMap) {
  return {
    prices,
    variants: [],
    catalogRevision: 7,
    catalogUpdatedAt: "2026-12-20T00:00:00.000Z",
  };
}

export interface Probe {
  /** Id kategorii zakładki Ustawień (BASE_PRICE_CATEGORIES). */
  category: string;
  key: string;
  /** Liczba z kalkulatora dla tej pozycji (kwota/stawka); 0 = „brak ceny". */
  read: () => Promise<number>;
  /**
   * Czego oczekujemy po ✕: "brak" (0) albo funkcja zwracająca kwotę sąsiedniego
   * zakresu — wywoływana PRZED ✕ (na bazie), wynik porównywany po ✕.
   */
  neighbor?: () => Promise<number>;
}

// ---------------------------------------------------------------------------
// Sondy: każda czyta kalkulator PO świeżym imporcie (po newSession), więc ta
// sama sonda działa w każdym stanie sesji.
// ---------------------------------------------------------------------------
const scanUnit = (type: "auto" | "manual", pages: number) => async (): Promise<number> => {
  const m = await import("../src/core/compat-logic");
  return m.calculateSimpleScan({ type, pages }).unitPrice;
};
const wf = (formatKey: string) => async (): Promise<number> => {
  const m = await import("../src/categories/plakaty");
  return m.calculatePlakatyFormat({ materialId: "120g-formatowe", formatKey, qty: 1 }).totalPrice;
};
const emailFee = async (): Promise<number> => {
  const m = await import("../src/core/compat-logic");
  return m.calculateSimplePrint({
    mode: "bw",
    format: "A4",
    pages: 10,
    email: true,
    ink25: false,
    ink25Qty: 0,
  }).emailTotal;
};
const druk = (extra: Record<string, unknown>, field: string) => async (): Promise<number> => {
  const m = await import("../src/categories/druk-a4-a3-skan");
  const r = m.calculateDrukA4A3Skan({
    mode: "bw",
    format: "A4",
    printQty: 10,
    email: false,
    surcharge: false,
    surchargeQty: 0,
    scanType: "none",
    scanQty: 0,
    express: false,
    ...extra,
  } as never) as unknown as Record<string, number>;
  return r[field];
};
const cad =
  (mode: "bw" | "color", format: string, lengthMm: number) => async (): Promise<number> => {
    const m = await import("../src/core/compat-logic");
    return m.calculateCad({ mode, format, lengthMm, qty: 1 }).total;
  };
const cadFold = (format: string) => async (): Promise<number> => {
  const m = await import("../src/core/compat-logic");
  return m.calculateCadFold({ format, qty: 1 }).total;
};
/**
 * Skanowanie CAD z cad-upload (czyta klucz cad-skanowanie). Formularz skanu w
 * Druku CAD (calculateWfScan) nadpisania tego klucza dziś nie czyta — to
 * istniejące odstępstwo, nietykane bez ✕; ✕ sprawdza osobny test poniżej.
 */
const cadScan = async (): Promise<number> => {
  const m = await import("../src/categories/cad-upload");
  return m.updateCadFileEntry(
    {
      format: "A3",
      widthMm: 297,
      heightMm: 420,
      isFormatowy: true,
      pageCount: 1,
      scanning: true,
    } as never,
    "bw"
  ).scanPrice;
};
/** CAD Upload (druga implementacja) — ma dawać ten sam wynik co calculateCad. */
const cadUpload =
  (mode: "bw" | "color", format: string, widthMm: number, heightMm: number, isFormatowy: boolean) =>
  async (): Promise<number> => {
    const m = await import("../src/categories/cad-upload");
    return m.updateCadFileEntry(
      { format, widthMm, heightMm, isFormatowy, pageCount: 1, mode } as never,
      mode
    ).printPrice;
  };
const cadUploadFold = (format: string) => async (): Promise<number> => {
  const m = await import("../src/categories/cad-upload");
  return m.updateCadFileEntry(
    {
      format,
      widthMm: 297,
      heightMm: 420,
      isFormatowy: true,
      pageCount: 1,
      folding: true,
    } as never,
    "bw"
  ).foldingPrice;
};

const PROBES: Probe[] = [
  // Grupa 1: Plakaty WF
  { category: "plakaty-wf", key: "plakaty-format-120g-formatowe-420x594", read: wf("420x594") },
  { category: "plakaty-wf", key: "plakaty-format-120g-formatowe-841x1189", read: wf("841x1189") },
  // Grupa 2: Druk A4/A3 — zakresy skanowania (sąsiedni zakres) i dodatki
  {
    category: "druk-a4-a3",
    key: "skan-auto-10-49",
    read: scanUnit("auto", 20),
    neighbor: scanUnit("auto", 50),
  },
  {
    category: "druk-a4-a3",
    key: "skan-auto-100+",
    read: scanUnit("auto", 150),
    neighbor: scanUnit("auto", 60),
  },
  {
    category: "druk-a4-a3",
    key: "skan-reczne-5+",
    read: scanUnit("manual", 8),
    neighbor: scanUnit("manual", 2),
  },
  { category: "druk-a4-a3", key: "druk-email", read: emailFee },
  {
    category: "druk-a4-a3",
    key: "druk-label-sticker",
    read: druk({ labelSticker: true }, "stickerPrice"),
  },
  {
    category: "druk-a4-a3",
    key: "druk-koszulka",
    read: druk({ sleeve: true, sleeveQty: 3 }, "sleevePrice"),
  },
  // Grupa 3: Druk CAD — Druk CAD i CAD Upload liczą ten sam klucz
  { category: "druk-cad", key: "druk-cad-bw-fmt-a3", read: cad("bw", "A3", 420) },
  { category: "druk-cad", key: "druk-cad-kolor-mb-a2", read: cad("color", "A2", 1000) },
  { category: "druk-cad", key: "druk-cad-bw-fmt-a3", read: cadUpload("bw", "A3", 297, 420, true) },
  {
    category: "druk-cad",
    key: "druk-cad-kolor-mb-a2",
    read: cadUpload("color", "A2", 420, 1000, false),
  },
  { category: "druk-cad", key: "cad-fold-a3", read: cadFold("A3") },
  { category: "druk-cad", key: "cad-fold-a3", read: cadUploadFold("A3") },
  { category: "druk-cad", key: "cad-skanowanie", read: cadScan },
];

function close(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

function simulateX(s: Session, probe: Probe): void {
  expect(
    s.ts.isTombstoneAllowedForCategory(probe.category),
    `kategoria ${probe.category} dozwolona`
  ).toBe(true);
  expect(
    s.ts.isTombstoneSuppressedKey(probe.category, probe.key),
    `rodzina nagrobka łapie ${probe.key}`
  ).toBe(true);
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  delete prices[probe.key];
  prices[s.ts.buildTombstoneKey(probe.key)] = 1;
  s.ps.setPrice("defaultPrices", prices);
}

function overrideKey(s: Session, key: string, value: number): void {
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  prices[key] = value;
  s.ps.setPrice("defaultPrices", prices);
}

async function checkAfter(probe: Probe, expected: number | null, label: string): Promise<void> {
  const v = await probe.read();
  if (expected === null) expect(v, `${probe.key}: ${label} → brak ceny`).toBe(0);
  else expect(close(v, expected), `${probe.key}: ${label} → ${expected}, jest ${v}`).toBe(true);
}

describe("D-231 — trwałe ✕ (macierz kontraktu)", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  const runProbe = (probe: Probe, variant: "fabryczna" | "dodana"): void => {
    it(`${probe.category}: ${probe.key} — ✕ ${variant}`, async () => {
      storage = {};
      let s = await newSession();
      const factory = s.op.getFactoryDefaultPricesMap() as PriceMap;
      const factoryValue = factory[probe.key];
      expect(typeof factoryValue, `klucz fabryczny ${probe.key}`).toBe("number");

      const base = await probe.read();
      expect(base, `baza ${probe.key}`).toBeGreaterThan(0);
      const neighborValue = probe.neighbor ? await probe.neighbor() : null;
      if (neighborValue !== null) expect(neighborValue).toBeGreaterThan(0);

      if (variant === "dodana") {
        // ✕ pozycji z nadpisaną przez admina ceną: nadpisanie nie może przeżyć.
        overrideKey(s, probe.key, (factoryValue as number) + 11);
        expect(close(await probe.read(), base), "nadpisanie zmienia cenę").toBe(false);
      }

      simulateX(s, probe);
      await checkAfter(probe, neighborValue, "po ✕");
      const saved: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
      const savedStorage = { ...storage };

      s = await newSession();
      await checkAfter(probe, neighborValue, "po reload");

      const pull = await s.cs.applyCatalogState(makeRemote(saved));
      expect(pull.ok).toBe(true);
      await checkAfter(probe, neighborValue, "po pobraniu arkusza");

      // Drugie stanowisko: arkusz nadal zna klucz (nie widział ✕).
      storage = { ...savedStorage };
      s = await newSession();
      const stale = await s.cs.applyCatalogState(
        makeRemote({ ...saved, [probe.key]: factoryValue as number })
      );
      expect(stale.ok).toBe(true);
      await checkAfter(probe, neighborValue, "po starym arkuszu");

      // Dodaj ponownie: LIFT + nowa cena → pozycja wraca z NOWĄ ceną (po reload i po arkuszu).
      const readd: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
      delete readd[s.ts.buildTombstoneKey(probe.key)];
      readd[probe.key] = (factoryValue as number) + 7;
      s.ps.setPrice("defaultPrices", readd);
      const afterReadd = await probe.read();
      expect(afterReadd, `${probe.key}: po dodaniu ponownie`).toBeGreaterThan(0);
      expect(close(afterReadd, base), "wraca z nową ceną, nie fabryczną").toBe(false);
      const savedReadd: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
      s = await newSession();
      expect(close(await probe.read(), afterReadd), "po reload").toBe(true);
      await s.cs.applyCatalogState(makeRemote(savedReadd));
      expect(close(await probe.read(), afterReadd), "po arkuszu").toBe(true);
    });
  };

  for (const probe of PROBES) {
    runProbe(probe, "fabryczna");
    runProbe(probe, "dodana");
  }
});

describe("D-231 — Druk CAD: skan WF i składanie po ✕ (formularze Druku CAD)", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("calculateWfScan: ✕ cad-skanowanie → 0, bez ✕ kwota bez zmian", async () => {
    const s = await newSession();
    const m = await import("../src/core/compat-logic");
    const base = m.calculateWfScan({ lengthMm: 1000, qty: 2 }).total;
    expect(base).toBeGreaterThan(0);
    simulateX(s, { category: "druk-cad", key: "cad-skanowanie", read: async () => 0 });
    expect(m.calculateWfScan({ lengthMm: 1000, qty: 2 }).total).toBe(0);
    expect(m.isCadFoldUnavailable("A3")).toBe(false);
  });

  it("isCadFoldUnavailable: ✕ cad-fold-a3 → true, inne formaty bez zmian", async () => {
    const s = await newSession();
    const m = await import("../src/core/compat-logic");
    simulateX(s, { category: "druk-cad", key: "cad-fold-a3", read: async () => 0 });
    expect(m.isCadFoldUnavailable("A3")).toBe(true);
    expect(m.isCadFoldUnavailable("A2")).toBe(false);
  });

  it("Druk CAD i CAD Upload: ✕ stawki fmt daje to samo — brak ceny w obu", async () => {
    const s = await newSession();
    simulateX(s, { category: "druk-cad", key: "druk-cad-bw-fmt-a3", read: async () => 0 });
    expect(await cad("bw", "A3", 420)()).toBe(0);
    expect(await cadUpload("bw", "A3", 297, 420, true)()).toBe(0);
    const up = await import("../src/categories/cad-upload");
    expect(up.isCadPrintRateUnavailable("A3", true, "bw")).toBe(true);
    // kolor tego samego formatu i stawka mb — nietknięte (inne klucze)
    expect(up.isCadPrintRateUnavailable("A3", true, "color")).toBe(false);
    expect(up.isCadPrintRateUnavailable("A3", false, "bw")).toBe(false);
    expect(await cad("color", "A3", 420)()).toBeGreaterThan(0);
  });
});
