/**
 * Trwałe usunięcie (tombstone): fabryczny klucz oznaczony znacznikiem
 * __deleted__ NIE wraca po applyCatalogState, mimo że arkusz nadal zwraca
 * jego cenę i getDefaultPricesMap nadal zna fabryczny domyślny. Sam znacznik
 * zostaje, żeby usunięcie przetrwało kolejny zapis do arkusza.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { applyCatalogState } from "../src/services/catalogSync";
import { getPrice, setPrice } from "../src/services/priceService";
import { buildTombstoneKey } from "../src/core/tombstones";
import type { RemoteCatalogState } from "../src/services/orderExportService";

function makeRemote(overrides: Partial<RemoteCatalogState> = {}): RemoteCatalogState {
  return {
    prices: {},
    variants: [],
    catalogRevision: 7,
    catalogUpdatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("applyCatalogState — tombstone", () => {
  const mockStorage: Record<string, string> = {};
  const originalLocalStorage = (globalThis as any).localStorage;

  beforeEach(() => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
    (globalThis as any).localStorage = {
      getItem: (k: string) => mockStorage[k] ?? null,
      setItem: (k: string, v: string) => {
        mockStorage[k] = v;
      },
      removeItem: (k: string) => {
        delete mockStorage[k];
      },
    };
  });

  afterEach(() => {
    (globalThis as any).localStorage = originalLocalStorage;
  });

  it("fabryczny klucz oznaczony znacznikiem nie wraca; znacznik zostaje", async () => {
    const original = "zaproszenia-a6-single-normal-50";
    const marker = buildTombstoneKey(original);

    // Lokalnie: znacznik obecny, oryginał już usunięty.
    setPrice("defaultPrices", { [marker]: 1, "zaproszenia-a6-single-normal-10": 12 });

    // Arkusz nadal zwraca cenę oryginału (sprzed usunięcia) + znacznik.
    const remote = makeRemote({
      prices: { [original]: 20, [marker]: 1, "zaproszenia-a6-single-normal-10": 12 },
    });

    const result = await applyCatalogState(remote);
    expect(result.ok).toBe(true);

    const after = getPrice("defaultPrices") as Record<string, number | null>;
    expect(original in after).toBe(false);
    expect(after[marker]).toBe(1);
    expect(after["zaproszenia-a6-single-normal-10"]).toBe(12);
  });

  it("bez znacznika klucz z arkusza przechodzi normalnie", async () => {
    setPrice("defaultPrices", { "zaproszenia-a6-single-normal-10": 12 });
    const remote = makeRemote({
      prices: { "zaproszenia-a6-single-normal-10": 12, "zaproszenia-a6-single-normal-50": 20 },
    });

    await applyCatalogState(remote);

    const after = getPrice("defaultPrices") as Record<string, number | null>;
    expect(after["zaproszenia-a6-single-normal-50"]).toBe(20);
  });
});
