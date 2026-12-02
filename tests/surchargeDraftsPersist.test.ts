/**
 * Trwałość niezapisanych dopłat globalnych przy scaleniu katalogu.
 *
 * applyCatalogState pełną podmianą rejestru wariantów gubiło lokalną, jeszcze
 * nie zsynchronizowaną dopłatę (i osierocał stawkę modifier-dyn-*). Teraz
 * re-projektuje ją z trwałego magazynu surchargeDrafts:
 *  - draft (nieznany arkuszowi) ZOSTAJE, a jego stawka wraca do mapy cen,
 *  - dopłata usunięta na innym stanowisku (NIE w draftach) nadal znika
 *    (propagacja usunięć, D-214).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const fetchStateFromAppsScript = vi.fn();
const fetchCatalogRevision = vi.fn();

vi.mock("../src/services/orderExportService", () => ({
  fetchStateFromAppsScript: (...args: unknown[]) => fetchStateFromAppsScript(...args),
  fetchCatalogRevision: (...args: unknown[]) => fetchCatalogRevision(...args),
}));

import { applyCatalogState } from "../src/services/catalogSync";
import {
  getPrice,
  getVariantDefinitions,
  setVariantDefinitions,
} from "../src/services/priceService";
import { getFactoryDefaultPricesMap } from "../src/core/orphanedPriceKeys";
import {
  buildSurchargeVariant,
  surchargeRateKey,
  buildSurchargeAssignmentKey,
} from "../src/core/dynamicSurcharges";
import {
  upsertSurchargeDraft,
  clearSurchargeDrafts,
  getSurchargeDrafts,
} from "../src/core/surchargeDrafts";
import type { RemoteCatalogState } from "../src/services/orderExportService";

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

function fullSheet(extra: Record<string, number | null> = {}): Record<string, number | null> {
  return { ...getFactoryDefaultPricesMap(), ...extra };
}

function makeRemote(overrides: Partial<RemoteCatalogState> = {}): RemoteCatalogState {
  return {
    prices: fullSheet(),
    variants: [
      {
        key: "banner-inny",
        categoryId: "banner",
        subcategoryPrefix: "banner-",
        subgroupLabel: "",
        label: "Inny wariant arkusza",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        appliesToCategoryIds: [],
      },
    ],
    catalogRevision: 7,
    catalogUpdatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("applyCatalogState — trwałość niezapisanych dopłat", () => {
  beforeEach(() => {
    stubStorage();
  });
  afterEach(() => {
    clearSurchargeDrafts();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("zachowuje draftową dopłatę i przywraca jej stawkę, mimo że arkusz jej nie zna", async () => {
    const variant = buildSurchargeVariant("dwustronne", "Dwustronne", ["laminowanie", "wlepki"]);
    upsertSurchargeDraft({ id: "dwustronne", percent: 0.4, variant });

    const result = await applyCatalogState(makeRemote());
    expect(result.ok).toBe(true);

    const keys = getVariantDefinitions().map((v) => v.key);
    expect(keys).toContain(buildSurchargeAssignmentKey("dwustronne")); // nie zginęła
    expect(keys).toContain("banner-inny"); // arkusz nadal wygrywa per klucz
    // Stawka wróciła do mapy cen → dopłata to +40%, nie +0%.
    expect(getPrice(`defaultPrices.${surchargeRateKey("dwustronne")}`)).toBe(0.4);
    // Draft nadal trwały (czyszczony dopiero po udanym zapisie).
    expect(getSurchargeDrafts().map((d) => d.id)).toEqual(["dwustronne"]);
  });

  it("NIE zachowuje lokalnej dopłaty, której nie ma w draftach (usunięta gdzie indziej → znika)", async () => {
    // Lokalnie w rejestrze jest dopłata, ale NIE w draftach (była już
    // zsynchronizowana, potem usunięta na innym stanowisku) → arkusz jej nie ma.
    const ghost = buildSurchargeVariant("stara", "Stara", ["laminowanie"]);
    setVariantDefinitions([ghost]);

    const result = await applyCatalogState(makeRemote());
    expect(result.ok).toBe(true);

    const keys = getVariantDefinitions().map((v) => v.key);
    expect(keys).not.toContain(buildSurchargeAssignmentKey("stara")); // propagacja usunięcia
    expect(keys).toContain("banner-inny");
  });
});
