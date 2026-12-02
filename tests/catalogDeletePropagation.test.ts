/**
 * Propagacja usunięć cennika między stanowiskami (D-214).
 *
 * applyCatalogState scala stan na bazie PRISTINE fabryki + arkusz, nie lokalnej
 * mapy, więc klucz lokalny spoza arkusza i spoza fabryki znika. Dodatkowo:
 *  - klucz fabryczny nieobecny w arkuszu przetrwa (wraca z fabryki),
 *  - etykieta zniknięta z finalnej mapy jest przycinana,
 *  - próg bezpieczeństwa (floor(prevAppliedNonTombstone*0.5), trwały licznik)
 *    odrzuca drastycznie uboższy arkusz; brak zapisanej wartości = próg wyłączony,
 *  - acceptSafetyLoss pozwala zastosować świadomie,
 *  - maybeRunOneShotCleanup czyści zbłąkane klucze przy zgodnej rewizji.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const fetchStateFromAppsScript = vi.fn();
const fetchCatalogRevision = vi.fn();

vi.mock("../src/services/orderExportService", () => ({
  fetchStateFromAppsScript: (...args: unknown[]) => fetchStateFromAppsScript(...args),
  fetchCatalogRevision: (...args: unknown[]) => fetchCatalogRevision(...args),
}));

import {
  applyCatalogState,
  maybeRunOneShotCleanup,
  CATALOG_CLEANUP_FLAG_KEY,
} from "../src/services/catalogSync";
import {
  CATALOG_REVISION_STORAGE_KEY,
  CATALOG_APPLIED_COUNT_STORAGE_KEY,
} from "../src/services/catalogRevision";
import { CONFIG_DIRTY_AT_KEY } from "../src/services/configSyncState";
import { getPrice, setPrice, getPriceLabels, setPriceLabels } from "../src/services/priceService";
import { getFactoryDefaultPricesMap } from "../src/core/orphanedPriceKeys";
import type { RemoteCatalogState } from "../src/services/orderExportService";

const FACTORY_KEY = "ulotki-jed-a6-10"; // istnieje w prices.json
const STRAY_KEY = "ulotki-ulotki-stray-999"; // NIE istnieje w prices.json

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

function makeRemote(
  prices: Record<string, number | null>,
  overrides: Partial<RemoteCatalogState> = {}
): RemoteCatalogState {
  return {
    prices,
    variants: [],
    catalogRevision: 5,
    catalogUpdatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

/** Realistyczny arkusz = pełna mapa fabryczna (przechodzi próg). */
function fullSheetPrices(extra: Record<string, number | null> = {}): Record<string, number | null> {
  return { ...getFactoryDefaultPricesMap(), ...extra };
}

describe("applyCatalogState — propagacja usunięć (D-214)", () => {
  beforeEach(() => {
    stubStorage();
    fetchStateFromAppsScript.mockReset();
    fetchCatalogRevision.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("klucz lokalny spoza arkusza i spoza fabryki znika", async () => {
    setPrice("defaultPrices", { [STRAY_KEY]: 123, [FACTORY_KEY]: 30 });

    await applyCatalogState(makeRemote({ [FACTORY_KEY]: 31 }));

    const after = getPrice("defaultPrices") as Record<string, number | null>;
    expect(STRAY_KEY in after).toBe(false);
  });

  it("klucz fabryczny nieobecny w arkuszu zostaje z wartością fabryczną", async () => {
    const factoryValue = getFactoryDefaultPricesMap()[FACTORY_KEY];
    setPrice("defaultPrices", { [STRAY_KEY]: 1 });

    // Arkusz NIE zawiera FACTORY_KEY, ale zawiera inny fabryczny klucz.
    await applyCatalogState(makeRemote({ "ulotki-jed-a6-20": 36 }));

    const after = getPrice("defaultPrices") as Record<string, number | null>;
    expect(after[FACTORY_KEY]).toBe(factoryValue);
    expect(after["ulotki-jed-a6-20"]).toBe(36);
  });

  it("etykieta zniknętego klucza jest przycinana, etykieta zachowanego zostaje", async () => {
    setPrice("defaultPrices", { [STRAY_KEY]: 1, [FACTORY_KEY]: 30 });
    setPriceLabels({ [STRAY_KEY]: "Zbłąkana", [FACTORY_KEY]: "Ulotka A6" });

    await applyCatalogState(makeRemote({ [FACTORY_KEY]: 30 }));

    const labels = getPriceLabels();
    expect(STRAY_KEY in labels).toBe(false);
    expect(labels[FACTORY_KEY]).toBe("Ulotka A6");
  });

  it("etykieta klucza spoza poprzedniej mapy (syntetyzowany) NIE jest przycinana", async () => {
    const SYNTH_KEY = "zaproszenia-synth-only-tier-xyz"; // nigdy w defaultPrices ani arkuszu
    setPrice("defaultPrices", { [FACTORY_KEY]: 30 });
    setPriceLabels({ [SYNTH_KEY]: "Nazwa od klientki" });

    await applyCatalogState(makeRemote({ [FACTORY_KEY]: 30 }));

    const labels = getPriceLabels();
    expect(labels[SYNTH_KEY]).toBe("Nazwa od klientki");
  });

  it("zapisuje trwały licznik non-tombstone po udanym apply", async () => {
    await applyCatalogState(makeRemote({ [FACTORY_KEY]: 30 }));
    const count = Number(storage[CATALOG_APPLIED_COUNT_STORAGE_KEY]);
    // final = fabryka (764) ∪ arkusz — co najmniej tyle co fabryka
    expect(count).toBeGreaterThanOrEqual(Object.keys(getFactoryDefaultPricesMap()).length);
  });
});

describe("applyCatalogState — próg bezpieczeństwa", () => {
  beforeEach(() => {
    stubStorage();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("brak zapisanego licznika (pierwsze uruchomienie) => mały arkusz przechodzi", async () => {
    const result = await applyCatalogState(makeRemote({ [FACTORY_KEY]: 30 }));
    expect(result.ok).toBe(true);
  });

  it("arkusz poniżej 50% ostatniego apply => odrzucony, stan lokalny nietknięty", async () => {
    storage[CATALOG_APPLIED_COUNT_STORAGE_KEY] = "100";
    setPrice("defaultPrices", { [FACTORY_KEY]: 30, [STRAY_KEY]: 7 });

    // 49 < floor(100*0.5)=50 => odrzucenie
    const prices: Record<string, number | null> = {};
    for (let i = 0; i < 49; i++) prices[`k-${i}`] = i + 1;
    const result = await applyCatalogState(makeRemote(prices));

    expect(result.ok).toBe(false);
    expect(result.belowSafetyThreshold).toBe(true);
    expect(result.safety).toMatchObject({ remoteCount: 49, prevCount: 100, dropPercent: 51 });

    const after = getPrice("defaultPrices") as Record<string, number | null>;
    expect(after[STRAY_KEY]).toBe(7); // nic nie ruszone
  });

  it("arkusz równo na progu (50%) => przechodzi", async () => {
    storage[CATALOG_APPLIED_COUNT_STORAGE_KEY] = "100";
    const prices: Record<string, number | null> = {};
    for (let i = 0; i < 50; i++) prices[`k-${i}`] = i + 1;
    const result = await applyCatalogState(makeRemote(prices));
    expect(result.ok).toBe(true);
  });

  it("acceptSafetyLoss stosuje mimo progu", async () => {
    storage[CATALOG_APPLIED_COUNT_STORAGE_KEY] = "100";
    const result = await applyCatalogState(makeRemote({ [FACTORY_KEY]: 30 }), {
      acceptSafetyLoss: true,
    });
    expect(result.ok).toBe(true);
  });

  it("pusty arkusz => twardy guard niezależnie od licznika", async () => {
    storage[CATALOG_APPLIED_COUNT_STORAGE_KEY] = "100";
    const result = await applyCatalogState(makeRemote({}), { acceptSafetyLoss: true });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Arkusz nie zwrócił cen");
  });
});

describe("maybeRunOneShotCleanup — jednorazowe samoleczenie", () => {
  beforeEach(() => {
    stubStorage();
    fetchStateFromAppsScript.mockReset();
    fetchCatalogRevision.mockReset();
    storage[CATALOG_REVISION_STORAGE_KEY] = "5";
    fetchCatalogRevision.mockResolvedValue(5); // => state "current"
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("current + zbłąkany klucz => czyści, ustawia flagę", async () => {
    setPrice("defaultPrices", { [STRAY_KEY]: 1, [FACTORY_KEY]: 30 });
    delete storage[CONFIG_DIRTY_AT_KEY]; // seed przez setPrice zapala dirty — czyścimy
    fetchStateFromAppsScript.mockResolvedValue({
      ok: true,
      state: makeRemote(fullSheetPrices({ [FACTORY_KEY]: 30 })),
    });

    const result = await maybeRunOneShotCleanup();

    expect(result.cleaned).toBe(true);
    expect(storage[CATALOG_CLEANUP_FLAG_KEY]).toBe("1");
    const after = getPrice("defaultPrices") as Record<string, number | null>;
    expect(STRAY_KEY in after).toBe(false);
  });

  it("drugie wywołanie po ustawieniu flagi => no-op, bez pobrania", async () => {
    storage[CATALOG_CLEANUP_FLAG_KEY] = "1";
    const result = await maybeRunOneShotCleanup();
    expect(result.cleaned).toBe(false);
    expect(fetchStateFromAppsScript).not.toHaveBeenCalled();
  });

  it("dirty => nic nie robi i NIE ustawia flagi", async () => {
    storage[CONFIG_DIRTY_AT_KEY] = "2026-12-01T00:00:00.000Z";
    const result = await maybeRunOneShotCleanup();
    expect(result.cleaned).toBe(false);
    expect(storage[CATALOG_CLEANUP_FLAG_KEY]).toBeUndefined();
    expect(fetchStateFromAppsScript).not.toHaveBeenCalled();
  });

  it("behind => nie czyści (obsługuje watcher), bez pobrania", async () => {
    fetchCatalogRevision.mockResolvedValue(6); // applied=5, remote=6 => behind
    const result = await maybeRunOneShotCleanup();
    expect(result.cleaned).toBe(false);
    expect(fetchStateFromAppsScript).not.toHaveBeenCalled();
  });
});
