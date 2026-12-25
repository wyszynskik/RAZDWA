/**
 * D-251: CAD Upload rozpoznaje formaty dodane w Ustawieniach (szerokość +
 * długość + stawki). Ceny w testach są zmyślone (repo publiczne).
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

async function session() {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  const dyn = await import("../src/core/dynamicCadFormats");
  const ts = await import("../src/core/tombstones");
  const cad = await import("../src/categories/cad-upload");
  return { ps, dyn, ts, cad };
}
type S = Awaited<ReturnType<typeof session>>;

interface Custom {
  id: string;
  label?: string;
  w: number | null;
  l: number;
  bwFmt?: number;
  bwMb?: number;
  colorFmt?: number;
  colorMb?: number;
}

function addFormats(s: S, formats: Custom[]): void {
  const rows = formats.map((f) => s.dyn.buildCadFormatVariant(f.id, f.label ?? f.id));
  s.ps.setVariantDefinitions(rows);
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  for (const f of formats) {
    prices[s.dyn.cadBaseLengthKey(f.id)] = f.l;
    if (f.w !== null) prices[s.dyn.cadBaseWidthKey(f.id)] = f.w;
    if (f.bwFmt != null) prices[s.dyn.cadRateKey("bw", "fmt", f.id)] = f.bwFmt;
    if (f.bwMb != null) prices[s.dyn.cadRateKey("bw", "mb", f.id)] = f.bwMb;
    if (f.colorFmt != null) prices[s.dyn.cadRateKey("color", "fmt", f.id)] = f.colorFmt;
    if (f.colorMb != null) prices[s.dyn.cadRateKey("color", "mb", f.id)] = f.colorMb;
  }
  s.ps.setPrice("defaultPrices", prices);
}

function entry(s: S, w: number, h: number, mode: "bw" | "color", pages = 1, folding = false) {
  const fmt = s.cad.detectFormatFromDimensions(w, h, true);
  const e = s.cad.updateCadFileEntry(
    {
      widthMm: w,
      heightMm: h,
      format: fmt.format,
      isFormatowy: fmt.isFormatowy,
      pageCount: pages,
      folding,
    },
    mode
  );
  return { fmt, e };
}

const ROLKA: Custom = { id: "rolka-1372", label: "Rolka 1372", w: 1372, l: 1000, colorMb: 20 };

describe("D-251 — rozpoznawanie własnego formatu", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
  });

  it("baseWidthMm: czytane z klucza szerokości, null gdy brak (format sprzed zmiany)", async () => {
    const s = await session();
    addFormats(s, [ROLKA, { id: "stary", w: null, l: 900, colorMb: 5 }]);
    const byId = Object.fromEntries(s.dyn.getDynamicCadFormats().map((f) => [f.id, f]));
    expect(byId["rolka-1372"].baseWidthMm).toBe(1372);
    expect(byId["stary"].baseWidthMm).toBeNull();
    expect(s.dyn.cadBaseWidthKey("rolka-1372")).toBe("druk-cad-baza-szerokosc-rolka-1372");
    expect(s.dyn.getCombinedCadBase()["rolka-1372"]).toMatchObject({ w: 1372, l: 1000 });
  });

  it("C3: krótszy bok = szerokość (nie fabryczna) → własny format, stawka za metr", async () => {
    const s = await session();
    addFormats(s, [ROLKA]);
    const { fmt, e } = entry(s, 1372, 2000, "color", 2);
    expect(fmt.format).toBe("rolka-1372");
    expect(fmt.isFormatowy).toBe(false);
    expect(e.printPrice).toBeCloseTo(2 * 2 * 20, 5);
    // obie orientacje i tolerancja ±3 mm
    expect(s.cad.detectFormatFromDimensions(2000, 1375, true).format).toBe("rolka-1372");
    expect(s.cad.detectFormatFromDimensions(2000, 1376, true).format).toBe("R1067");
  });

  it("C4: krótszy bok > 1067+3 i mieści się w szerokości → najwęższy pasujący format", async () => {
    const s = await session();
    addFormats(s, [
      ROLKA,
      { id: "rolka-1600", w: 1600, l: 1000, colorMb: 30 },
      { id: "rolka-1500", w: 1500, l: 1000, colorMb: 25 },
    ]);
    expect(s.cad.detectFormatFromDimensions(1100, 3000, true).format).toBe("rolka-1372");
    expect(s.cad.detectFormatFromDimensions(1450, 3000, true).format).toBe("rolka-1500");
    expect(s.cad.detectFormatFromDimensions(1700, 3000, true).format).toBe("R1067");
  });

  it("C5: bez własnego formatu / szerszy niż własny / mieści się w 1067 → jak dziś", async () => {
    const s = await session();
    expect(s.cad.detectFormatFromDimensions(1372, 2000, true).format).toBe("R1067");
    addFormats(s, [ROLKA]);
    expect(s.cad.detectFormatFromDimensions(1068, 2000, true).format).toBe("R1067");
    expect(s.cad.detectFormatFromDimensions(1070, 2000, true).format).toBe("R1067");
    expect(s.cad.detectFormatFromDimensions(1071, 2000, true).format).toBe("rolka-1372");
  });

  it("C1: A4 i pełny format fabryczny wygrywają z własnym", async () => {
    const s = await session();
    addFormats(s, [{ id: "a1-dluzszy", w: 594, l: 900, colorMb: 7, colorFmt: 40 }]);
    expect(s.cad.detectFormatFromDimensions(594, 841, true)).toMatchObject({
      format: "A1",
      isFormatowy: true,
    });
    expect(s.cad.detectFormatFromDimensions(210, 297, true).format).toBe("A4");
    // C3 nie przejmuje szerokości pokrywającej się z fabryczną
    expect(s.cad.detectFormatFromDimensions(594, 2000, true).format).toBe("A1");
  });

  it("C2: oba boki pasują → własny format, stawka za format; tylko mb → za metr", async () => {
    const s = await session();
    addFormats(s, [
      { id: "rolka-700", w: 700, l: 1000, colorFmt: 50, colorMb: 10, bwMb: 4 },
      { id: "tylko-mb", w: 720, l: 1000, colorMb: 10 },
    ]);
    const a = entry(s, 700, 1000, "color", 2);
    expect(a.fmt).toMatchObject({ format: "rolka-700", isFormatowy: true });
    expect(a.e.printPrice).toBeCloseTo(100, 5);
    expect(entry(s, 700, 1000, "bw").e.printPrice).toBeCloseTo(1 * 1 * 4, 5);
    const b = entry(s, 720, 1000, "color");
    expect(b.fmt.format).toBe("tylko-mb");
    expect(b.e.printPrice).toBeCloseTo(10, 5);
  });

  it("remis szerokości: pasująca długość, potem najbliższa, potem id", async () => {
    const s = await session();
    addFormats(s, [
      { id: "b-1000", w: 1400, l: 1000, colorMb: 1 },
      { id: "a-2000", w: 1400, l: 2000, colorMb: 2 },
      { id: "c-3000", w: 1400, l: 3000, colorMb: 3 },
    ]);
    expect(s.cad.detectFormatFromDimensions(1400, 2000, true).format).toBe("a-2000");
    expect(s.cad.detectFormatFromDimensions(1400, 2600, true).format).toBe("c-3000");
    expect(s.cad.detectFormatFromDimensions(1400, 1500, true).format).toBe("a-2000");
    addFormats(s, [
      { id: "z-1", w: 1400, l: 1000, colorMb: 1 },
      { id: "m-1", w: 1400, l: 1000, colorMb: 1 },
    ]);
    expect(s.cad.detectFormatFromDimensions(1400, 5000, true).format).toBe("m-1");
  });

  it("format bez szerokości jest pomijany w CAD Upload", async () => {
    const s = await session();
    addFormats(s, [{ id: "stary", w: null, l: 1000, colorMb: 5 }]);
    expect(s.cad.detectFormatFromDimensions(1372, 2000, true).format).toBe("R1067");
  });

  it("fakt 4: brak stawki w trybie → niedostępne, cena 0 (widok pokazuje „—”)", async () => {
    const s = await session();
    addFormats(s, [ROLKA]);
    const { fmt, e } = entry(s, 1372, 2000, "bw");
    expect(s.cad.isCadPrintRateUnavailable(fmt.format, fmt.isFormatowy, "bw")).toBe(true);
    expect(s.cad.isCadPrintRateUnavailable(fmt.format, fmt.isFormatowy, "color")).toBe(false);
    expect(e.printPrice).toBe(0);
  });

  it("fakt 3: stawka własnego formatu idzie kluczem cadRateKey (id z „1p”)", async () => {
    const s = await session();
    addFormats(s, [{ id: "rolka-1p", w: 1372, l: 1000, colorMb: 20 }]);
    const key = s.dyn.cadRateKey("color", "mb", "rolka-1p");
    const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    prices[s.ts.buildTombstoneKey(key)] = 1;
    s.ps.setPrice("defaultPrices", prices);
    expect(s.cad.isCadPrintRateUnavailable("rolka-1p", false, "color")).toBe(true);
    expect(entry(s, 1372, 2000, "color").e.printPrice).toBe(0);
  });

  it("fakt 5: składanie własnego formatu niedostępne, nigdy „za darmo”", async () => {
    const s = await session();
    addFormats(s, [ROLKA]);
    expect(s.cad.isCadFoldRateUnavailable("rolka-1372")).toBe(true);
    expect(s.cad.isCadFoldRateUnavailable("A1")).toBe(false);
  });

  it("nazwa własnego formatu: etykieta z cennika, fabryczne jak dotąd", async () => {
    const s = await session();
    addFormats(s, [ROLKA]);
    expect(s.cad.getCadFormatDisplayLabel("rolka-1372")).toBe("Rolka 1372");
    expect(s.cad.getCadFormatDisplayLabel("A0p")).toBe("A0+");
    expect(s.cad.getCadFormatDisplayLabel("R1067")).toBe("Rolka 1067");
    expect(s.cad.getCadFormatDisplayLabel("A3")).toBe("A3");
  });

  it("id typu „constructor” nie jest brane za format fabryczny", async () => {
    const s = await session();
    expect(s.cad.isCadFoldRateUnavailable("constructor")).toBe(false);
    expect(s.cad.isCadPrintRateUnavailable("constructor", false, "color")).toBe(false);
  });
});
