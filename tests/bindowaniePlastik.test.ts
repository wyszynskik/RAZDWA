/**
 * D-249 pkt 6: Bindowanie plastik — wiersz cennika = liczba KARTEK w egzemplarzu,
 * kolumna = liczba SZTUK (do 50, 51–100, od 101). Etykiety: stara domyślna → nowa
 * przy odczycie, ręcznie zmieniona zostaje.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let storage: Record<string, string> = {};

describe("D-249 pkt 6: Bindowanie plastik", () => {
  beforeEach(() => {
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
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("przykłady z zakresu (spirala)", async () => {
    const lv = (await import("../src/ui/views/laminowanie")) as Record<string, any>;
    const total = (qty: number, pages: number) =>
      lv.getBindingUnitPrice("plastik", "spirala", qty, pages) * qty;
    expect(total(1, 20)).toBe(6);
    expect(total(1, 60)).toBe(9);
    expect(total(1, 150)).toBe(13);
    expect(total(50, 10)).toBe(300);
    expect(total(51, 10)).toBe(255);
    expect(total(101, 10)).toBe(404);
    // powyżej 200 kartek: wiersz 101–200
    expect(total(1, 500)).toBe(13);
  });

  it("listwa i metal bez zmian poza zamianą osi plastiku", async () => {
    const lv = (await import("../src/ui/views/laminowanie")) as Record<string, any>;
    expect(lv.getBindingUnitPrice("plastik", "listwa", 1, 20)).toBe(7);
    expect(lv.getBindingUnitPrice("metal", "spirala", 1, 40)).toBe(11);
    expect(lv.getBindingUnitPrice("metal", "spirala", 60, 100)).toBe(13);
  });

  it("etykieta identyczna ze starą domyślną pokazuje się jako nowa; ręczna zostaje", async () => {
    const ps = await import("../src/services/priceService");
    const key = "laminowanie-bindowanie-plastik-1-50-21-100";
    const keyManual = "laminowanie-bindowanie-plastik-51-100-do20";
    storage[ps.PRICE_LABELS_STORAGE_KEY] = JSON.stringify({
      [key]: "BINDOWANIE PLASTIK • 1–50 szt. • 21–100 kartek",
      [keyManual]: "Moja etykieta",
    });
    const labels = ps.getPriceLabels();
    expect(labels[key]).toBe("BINDOWANIE PLASTIK • 1–50 kartek • 51–100 szt.");
    expect(labels[keyManual]).toBe("Moja etykieta");
    // dane w magazynie nie są migrowane
    expect(JSON.parse(storage[ps.PRICE_LABELS_STORAGE_KEY])[key]).toBe(
      "BINDOWANIE PLASTIK • 1–50 szt. • 21–100 kartek"
    );
  });

  it("domyślne etykiety opisują wiersze jako kartki, a kolumny jako sztuki", async () => {
    const { BINDOWANIE_PLASTIK_DEFAULT_LABELS: L } = await import("../src/core/bindowanieLabels");
    expect(Object.keys(L)).toHaveLength(10);
    expect(L["laminowanie-bindowanie-plastik-1-50-do20-listwa"]).toBe(
      "BINDOWANIE PLASTIK • 1–50 kartek • do 50 szt. • listwa zatrzaskowa"
    );
    expect(L["laminowanie-bindowanie-plastik-101-200-100plus"]).toBe(
      "BINDOWANIE PLASTIK • 101–200 kartek • od 101 szt."
    );
  });
});
