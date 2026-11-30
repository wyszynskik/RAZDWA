/**
 * Integracja: startCatalogWatcher + auto-zastosowanie katalogu w tle.
 *
 * Pokrywa reguły, których czysta shouldAutoApply nie widzi:
 *  - znacznik behindSince (ustawienie przy pierwszym "behind", brak resetu przy
 *    nowszej rewizji, kasowanie po zastosowaniu),
 *  - firstRun (świeży profil — cicho, bez banera i bez toastu),
 *  - bramki 72 h: dirty / variantsRemoved > 0 zostawiają baner,
 *  - limit ponawiania getState (throttle) i reset limitu nowszą rewizją,
 *  - pominięcie 72 h, gdy aktywna trasa to Ustawienia (firstRun — nie pomija).
 *
 * Czas kontrolujemy wartością behindSince w localStorage (realna stała
 * AUTO_APPLY_AFTER_MS), zamiast przewijać 72 h przez zegar watchera.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const fetchStateFromAppsScript = vi.fn();
const fetchCatalogRevision = vi.fn();

vi.mock("../src/services/orderExportService", () => ({
  fetchStateFromAppsScript: (...args: unknown[]) => fetchStateFromAppsScript(...args),
  fetchCatalogRevision: (...args: unknown[]) => fetchCatalogRevision(...args),
}));

import {
  startCatalogWatcher,
  CATALOG_POLL_INTERVAL_MS,
  CATALOG_BEHIND_SINCE_STORAGE_KEY,
  CATALOG_AUTOAPPLY_ATTEMPT_STORAGE_KEY,
  AUTO_APPLY_AFTER_MS,
  readBehindSince,
  type AutoApplyResult,
  type CatalogStatus,
} from "../src/services/catalogSync";
import { readAppliedRevision, CATALOG_REVISION_STORAGE_KEY } from "../src/services/catalogRevision";
import { CONFIG_DIRTY_AT_KEY } from "../src/services/configSyncState";
import { VARIANTS_STORAGE_KEY } from "../src/services/priceService";

const NOW = 1_700_000_000_000;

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

function stubWindowRoute(hash: string): void {
  vi.stubGlobal("window", {
    location: { hash },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
}

function remoteState(revision: number, variants: Array<{ key: string }> = []) {
  return {
    prices: { "banner-powlekany-1-9": 12.5 },
    variants,
    catalogRevision: revision,
    catalogUpdatedAt: "2026-09-12T10:00:00.000Z",
  };
}

function makeHandlers() {
  return {
    onBehind: vi.fn<(s: CatalogStatus) => void>(),
    onCurrent: vi.fn<(s: CatalogStatus) => void>(),
    onAutoApplied: vi.fn<(s: CatalogStatus, r: AutoApplyResult) => void>(),
  };
}

describe("auto-zastosowanie katalogu — watcher", () => {
  let stop: (() => void) | null = null;

  beforeEach(() => {
    stubStorage();
    stubWindowRoute("#/banner");
    fetchStateFromAppsScript.mockReset();
    fetchCatalogRevision.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    stop?.();
    stop = null;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("firstRun + czysto => stosuje cicho (firstRun=true), bez banera", async () => {
    // brak razdwa_catalog_revision => appliedRevision null => firstRun
    fetchCatalogRevision.mockResolvedValue(5);
    fetchStateFromAppsScript.mockResolvedValue({ ok: true, state: remoteState(5) });

    const h = makeHandlers();
    stop = startCatalogWatcher(h);
    await vi.advanceTimersByTimeAsync(0);

    expect(h.onAutoApplied).toHaveBeenCalledTimes(1);
    const result = h.onAutoApplied.mock.calls[0][1] as AutoApplyResult;
    expect(result.firstRun).toBe(true); // => main.ts nie pokazuje toastu
    expect(h.onBehind).not.toHaveBeenCalled();
    expect(readAppliedRevision()).toBe(5);
    expect(readBehindSince()).toBeNull();
  });

  it("firstRun + variantsRemoved > 0 => baner zostaje, brak zastosowania", async () => {
    storage[VARIANTS_STORAGE_KEY] = JSON.stringify([{ key: "lokalny-nieznany" }]);
    fetchCatalogRevision.mockResolvedValue(5);
    fetchStateFromAppsScript.mockResolvedValue({
      ok: true,
      state: remoteState(5, [{ key: "arkuszowy" }]),
    });

    const h = makeHandlers();
    stop = startCatalogWatcher(h);
    await vi.advanceTimersByTimeAsync(0);

    expect(h.onAutoApplied).not.toHaveBeenCalled();
    expect(h.onBehind).toHaveBeenCalledTimes(1);
    expect(readAppliedRevision()).toBeNull();
  });

  it("72 h + czysto => stosuje z toastem (firstRun=false), kasuje behindSince", async () => {
    storage[CATALOG_REVISION_STORAGE_KEY] = "1";
    storage[CATALOG_BEHIND_SINCE_STORAGE_KEY] = String(NOW - (AUTO_APPLY_AFTER_MS + 1));
    fetchCatalogRevision.mockResolvedValue(5);
    fetchStateFromAppsScript.mockResolvedValue({ ok: true, state: remoteState(5) });

    const h = makeHandlers();
    stop = startCatalogWatcher(h);
    await vi.advanceTimersByTimeAsync(0);

    expect(h.onAutoApplied).toHaveBeenCalledTimes(1);
    const result = h.onAutoApplied.mock.calls[0][1] as AutoApplyResult;
    expect(result.firstRun).toBe(false); // => main.ts pokazuje dyskretny toast
    expect(readAppliedRevision()).toBe(5);
    expect(readBehindSince()).toBeNull();
  });

  it("72 h + dirty => baner zostaje, nie pobiera getState", async () => {
    storage[CATALOG_REVISION_STORAGE_KEY] = "1";
    storage[CATALOG_BEHIND_SINCE_STORAGE_KEY] = String(NOW - (AUTO_APPLY_AFTER_MS + 1));
    storage[CONFIG_DIRTY_AT_KEY] = "2026-09-10T00:00:00.000Z";
    fetchCatalogRevision.mockResolvedValue(5);

    const h = makeHandlers();
    stop = startCatalogWatcher(h);
    await vi.advanceTimersByTimeAsync(0);

    expect(h.onAutoApplied).not.toHaveBeenCalled();
    expect(h.onBehind).toHaveBeenCalledTimes(1);
    expect(fetchStateFromAppsScript).not.toHaveBeenCalled();
  });

  it("behindSince: ustawia przy pierwszym 'behind', NIE resetuje przy nowszej rewizji", async () => {
    storage[CATALOG_REVISION_STORAGE_KEY] = "1";
    // bez behindSince — watcher ma go dopisać; 72 h jeszcze nie minie (teraz=NOW)
    fetchCatalogRevision.mockResolvedValue(5);

    const h = makeHandlers();
    stop = startCatalogWatcher(h);
    await vi.advanceTimersByTimeAsync(0);

    expect(h.onBehind).toHaveBeenCalledTimes(1);
    expect(readBehindSince()).toBe(NOW);
    expect(fetchStateFromAppsScript).not.toHaveBeenCalled(); // 72 h nie minęło

    // nowsza rewizja w arkuszu — znacznik ma NIE drgnąć
    fetchCatalogRevision.mockResolvedValue(6);
    await vi.advanceTimersByTimeAsync(CATALOG_POLL_INTERVAL_MS);
    expect(readBehindSince()).toBe(NOW);
  });

  it("72 h + variantsRemoved > 0 => throttle: kolejne sprawdzenie w ciągu godziny nie pobiera getState", async () => {
    storage[CATALOG_REVISION_STORAGE_KEY] = "1";
    storage[CATALOG_BEHIND_SINCE_STORAGE_KEY] = String(NOW - (AUTO_APPLY_AFTER_MS + 1));
    storage[VARIANTS_STORAGE_KEY] = JSON.stringify([{ key: "lokalny-nieznany" }]);
    fetchCatalogRevision.mockResolvedValue(5);
    fetchStateFromAppsScript.mockResolvedValue({
      ok: true,
      state: remoteState(5, [{ key: "arkuszowy" }]),
    });

    const h = makeHandlers();
    stop = startCatalogWatcher(h);
    await vi.advanceTimersByTimeAsync(0);

    expect(h.onAutoApplied).not.toHaveBeenCalled();
    expect(fetchStateFromAppsScript).toHaveBeenCalledTimes(1); // pierwsza próba
    expect(storage[CATALOG_AUTOAPPLY_ATTEMPT_STORAGE_KEY]).toBeDefined();

    // drugi i trzeci poll w ciągu godziny: ta sama rewizja => brak kolejnego getState
    fetchCatalogRevision.mockResolvedValue(5);
    await vi.advanceTimersByTimeAsync(CATALOG_POLL_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(CATALOG_POLL_INTERVAL_MS);
    expect(fetchStateFromAppsScript).toHaveBeenCalledTimes(1);
  });

  it("throttle: nowsza rewizja arkusza odblokowuje ponowne pobranie getState", async () => {
    storage[CATALOG_REVISION_STORAGE_KEY] = "1";
    storage[CATALOG_BEHIND_SINCE_STORAGE_KEY] = String(NOW - (AUTO_APPLY_AFTER_MS + 1));
    storage[VARIANTS_STORAGE_KEY] = JSON.stringify([{ key: "lokalny-nieznany" }]);
    fetchCatalogRevision.mockResolvedValue(5);
    fetchStateFromAppsScript.mockResolvedValue({
      ok: true,
      state: remoteState(5, [{ key: "arkuszowy" }]),
    });

    const h = makeHandlers();
    stop = startCatalogWatcher(h);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchStateFromAppsScript).toHaveBeenCalledTimes(1);

    // arkusz przeskoczył na 6 — throttle (zapisany dla rewizji 5) nie obowiązuje
    fetchCatalogRevision.mockResolvedValue(6);
    fetchStateFromAppsScript.mockResolvedValue({
      ok: true,
      state: remoteState(6, [{ key: "arkuszowy" }]),
    });
    await vi.advanceTimersByTimeAsync(CATALOG_POLL_INTERVAL_MS);
    expect(fetchStateFromAppsScript).toHaveBeenCalledTimes(2);
  });

  it("firstRun + variantsRemoved > 0 => throttle: kolejne sprawdzenia w ciągu godziny nie pobierają getState", async () => {
    // brak razdwa_catalog_revision => firstRun; lokalny wariant nieznany arkuszowi
    storage[VARIANTS_STORAGE_KEY] = JSON.stringify([{ key: "lokalny-nieznany" }]);
    fetchCatalogRevision.mockResolvedValue(5);
    fetchStateFromAppsScript.mockResolvedValue({
      ok: true,
      state: remoteState(5, [{ key: "arkuszowy" }]),
    });

    const h = makeHandlers();
    stop = startCatalogWatcher(h);
    await vi.advanceTimersByTimeAsync(0);

    expect(h.onAutoApplied).not.toHaveBeenCalled();
    expect(fetchStateFromAppsScript).toHaveBeenCalledTimes(1); // pierwsza próba przechodzi
    expect(storage[CATALOG_AUTOAPPLY_ATTEMPT_STORAGE_KEY]).toBeDefined();

    // kolejne polle w ciągu godziny: ta sama rewizja => brak kolejnego getState
    fetchCatalogRevision.mockResolvedValue(5);
    await vi.advanceTimersByTimeAsync(CATALOG_POLL_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(CATALOG_POLL_INTERVAL_MS);
    expect(fetchStateFromAppsScript).toHaveBeenCalledTimes(1);

    // nowsza rewizja arkusza odblokowuje próbę firstRun
    fetchCatalogRevision.mockResolvedValue(6);
    fetchStateFromAppsScript.mockResolvedValue({
      ok: true,
      state: remoteState(6, [{ key: "arkuszowy" }]),
    });
    await vi.advanceTimersByTimeAsync(CATALOG_POLL_INTERVAL_MS);
    expect(fetchStateFromAppsScript).toHaveBeenCalledTimes(2);
  });

  it("trasa Ustawień blokuje 72 h (brak getState), ale firstRun stosuje mimo to", async () => {
    stubWindowRoute("#/ustawienia");

    // 72 h, nie-firstRun, na trasie Ustawień => pomija, baner zostaje
    storage[CATALOG_REVISION_STORAGE_KEY] = "1";
    storage[CATALOG_BEHIND_SINCE_STORAGE_KEY] = String(NOW - (AUTO_APPLY_AFTER_MS + 1));
    fetchCatalogRevision.mockResolvedValue(5);
    fetchStateFromAppsScript.mockResolvedValue({ ok: true, state: remoteState(5) });

    const h1 = makeHandlers();
    stop = startCatalogWatcher(h1);
    await vi.advanceTimersByTimeAsync(0);
    expect(h1.onAutoApplied).not.toHaveBeenCalled();
    expect(h1.onBehind).toHaveBeenCalledTimes(1);
    expect(fetchStateFromAppsScript).not.toHaveBeenCalled();
    stop();
    stop = null;

    // ten sam hash, ale firstRun (brak rewizji) => stosuje
    delete storage[CATALOG_REVISION_STORAGE_KEY];
    delete storage[CATALOG_BEHIND_SINCE_STORAGE_KEY];
    fetchCatalogRevision.mockResolvedValue(5);
    fetchStateFromAppsScript.mockResolvedValue({ ok: true, state: remoteState(5) });

    const h2 = makeHandlers();
    stop = startCatalogWatcher(h2);
    await vi.advanceTimersByTimeAsync(0);
    expect(h2.onAutoApplied).toHaveBeenCalledTimes(1);
    expect((h2.onAutoApplied.mock.calls[0][1] as AutoApplyResult).firstRun).toBe(true);
    expect(readAppliedRevision()).toBe(5);
  });
});
