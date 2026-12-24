/**
 * D-249 pkt 3, 4, 5: Wlepki plotowane papier 20 szt., Ulotki (interpolacja,
 * także przez próg usunięty ✕) i rabat Plakatów WF powyżej 300 szt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let storage: Record<string, string> = {};

describe("D-249 pkt 3, 4, 5", () => {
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

  it("pkt 3: Wlepki plotowane papier — 20 szt. = 169 zł (wpisana cena), 15 szt. = 189 zł", async () => {
    const wl = await import("../src/categories/wlepki-naklejki");
    const at = (qty: number) =>
      wl.calculateWlepkiSzt({ tableId: "plotowane-papier", qty, express: false }).totalPrice;
    expect(at(15)).toBe(189);
    expect(at(20)).toBe(169);
  });

  it("pkt 4: Ulotki A4 — 60 szt. jednostronne = 145,40; 700 szt. dwustronne = 999,60", async () => {
    const uj = await import("../src/categories/ulotki-cyfrowe-jednostronne");
    const ud = await import("../src/categories/ulotki-cyfrowe-dwustronne");
    const j = (qty: number) =>
      uj.quoteJednostronne({ qty, format: "A4", express: false }).totalPrice;
    const d = (qty: number) =>
      ud.quoteUlotkiDwustronne({ qty, format: "A4", express: false }).totalPrice;
    expect(j(60)).toBe(145.4);
    expect(d(700)).toBe(999.6);
    // próg bez zmian co do grosza i powyżej ostatniego progu cena sztuki × ilość
    expect(j(50)).toBe(138);
    expect(j(100)).toBe(175);
    expect(j(1500)).toBe(1099);
    expect(j(3000)).toBe(2198);
  });

  it("pkt 4: próg usunięty ✕ — ilość liczona interpolacją między sąsiednimi progami", async () => {
    const ps = await import("../src/services/priceService");
    const { buildTombstoneKey } = await import("../src/core/tombstones");
    const current = ps.getPrice("defaultPrices") as Record<string, number | null>;
    ps.setPrice("defaultPrices", { ...current, [buildTombstoneKey("ulotki-jed-a4-100")]: 1 });
    const uj = await import("../src/categories/ulotki-cyfrowe-jednostronne");
    const j = (qty: number) =>
      uj.quoteJednostronne({ qty, format: "A4", express: false }).totalPrice;
    // 50 szt. = 138, 200 szt. = 290
    expect(j(100)).toBe(188.67);
    expect(j(60)).toBe(148.13);
  });

  it("pkt 5: Plakaty WF 120g formatowe 297×420 — 301 szt. ma rabat 13% jak 300 szt.", async () => {
    const pl = await import("../src/categories/plakaty");
    const at = (qty: number) =>
      pl.calculatePlakatyFormat({ materialId: "120g-formatowe", formatKey: "297x420", qty })
        .totalPrice;
    expect(at(300)).toBe(3132);
    expect(at(301)).toBe(3142.44);
    expect(at(1000)).toBe(10440);
  });
});
