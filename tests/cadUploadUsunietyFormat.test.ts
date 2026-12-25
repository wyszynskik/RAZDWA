/**
 * D-251: wiersz z formatem własnym, który zniknął z cennika, liczy się jak bez
 * własnego formatu (nie 0 zł, nie składanie za darmo). Ceny zmyślone.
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
  const cad = await import("../src/categories/cad-upload");
  return { ps, dyn, cad };
}
type S = Awaited<ReturnType<typeof session>>;

const ID = "rolka-1372";

function addFormat(s: S): void {
  s.ps.setVariantDefinitions([s.dyn.buildCadFormatVariant(ID, "Rolka 1372")]);
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  prices[s.dyn.cadBaseLengthKey(ID)] = 1000;
  prices[s.dyn.cadBaseWidthKey(ID)] = 1372;
  prices[s.dyn.cadRateKey("color", "mb", ID)] = 20;
  s.ps.setPrice("defaultPrices", prices);
}

function removeFormat(s: S): void {
  s.ps.setVariantDefinitions([]);
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  for (const k of Object.keys(prices)) if (k.includes(ID)) delete prices[k];
  s.ps.setPrice("defaultPrices", prices);
}

function recalc(
  s: S,
  stale: { format: string; isFormatowy: boolean; isStandardWidth: boolean },
  folding: boolean
) {
  return s.cad.updateCadFileEntry(
    {
      widthMm: 1372,
      heightMm: 2000,
      pageCount: 1,
      folding,
      format: stale.format,
      isFormatowy: stale.isFormatowy,
      isStandardWidth: stale.isStandardWidth,
    },
    "color"
  );
}

describe("D-251 — format usunięty z cennika, wiersz zostaje", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
  });

  it("przeliczenie liczy jak bez formatu własnego: kwota i składanie jak dziś, nigdy 0 zł", async () => {
    const ref = await session();
    const refFmt = ref.cad.detectFormatFromDimensions(1372, 2000, true);
    const refPlain = recalc(ref, refFmt, false);
    const refFold = recalc(ref, refFmt, true);
    expect(refPlain.printPrice).toBeGreaterThan(0);

    stubStorage();
    const s = await session();
    addFormat(s);
    const custom = s.cad.detectFormatFromDimensions(1372, 2000, true);
    expect(custom.format).toBe(ID);
    removeFormat(s);

    const plain = recalc(s, custom, false);
    expect(plain.format).toBe(refPlain.format);
    expect(plain.printPrice).toBe(refPlain.printPrice);
    expect(plain.totalPrice).toBe(refPlain.totalPrice);

    const fold = recalc(s, custom, true);
    expect(fold.foldingPrice).toBe(refFold.foldingPrice);
  });
});

describe("D-251 — nazwa usuniętego formatu znika z opisu pozycji", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
  });

  it("przyrostek [nazwa] w pozycji z pliku wielostronicowego przelicza się po usunięciu formatu, kwoty bez zmian", async () => {
    const ref = await session();
    const refFmt = ref.cad.detectFormatFromDimensions(1372, 2000, true);
    const refEntry = recalc(ref, refFmt, false);

    stubStorage();
    const s = await session();
    addFormat(s);
    const custom = s.cad.detectFormatFromDimensions(1372, 2000, true);
    const before = s.cad.updateCadFileEntry(
      {
        widthMm: 1372,
        heightMm: 2000,
        pageCount: 1,
        format: custom.format,
        isFormatowy: custom.isFormatowy,
        isStandardWidth: custom.isStandardWidth,
        baseName: "plik.pdf",
        name: "plik.pdf [Rolka 1372]",
      },
      "color"
    );
    expect(before.name).toBe("plik.pdf [Rolka 1372]");

    removeFormat(s);
    const after = s.cad.updateCadFileEntry(before, "color");
    expect(after.name).not.toContain("Rolka 1372");
    expect(after.name).not.toContain(ID);
    expect(after.name).toBe(`plik.pdf [${refEntry.format}]`);
    expect(after.printPrice).toBe(refEntry.printPrice);
    expect(after.totalPrice).toBe(refEntry.totalPrice);
    expect(s.cad.getCadFormatDisplayLabel(after.format)).not.toContain("Rolka 1372");
  });
});

describe("D-251 — PDF wielostronicowy: strony własnego formatu grupują się też po rodzaju stawki", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
  });

  const MM_TO_PT = 72 / 25.4;
  async function pdfFile(pagesMm: Array<[number, number]>): Promise<File> {
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    for (const [w, h] of pagesMm) doc.addPage([w * MM_TO_PT, h * MM_TO_PT]);
    const bytes = await doc.save();
    return new File([new Uint8Array(bytes)], "plik.pdf", { type: "application/pdf" });
  }

  it("strona „oba boki” (za format) i „tylko szerokość” (za metr) to osobne pozycje", async () => {
    const s = await session();
    s.ps.setVariantDefinitions([s.dyn.buildCadFormatVariant(ID, "Rolka 1372")]);
    const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    prices[s.dyn.cadBaseLengthKey(ID)] = 2000;
    prices[s.dyn.cadBaseWidthKey(ID)] = 1372;
    prices[s.dyn.cadRateKey("color", "fmt", ID)] = 50;
    prices[s.dyn.cadRateKey("color", "mb", ID)] = 20;
    s.ps.setPrice("defaultPrices", prices);

    const rows = await s.cad.updateCadFileEntry(
      await pdfFile([
        [1372, 2000],
        [1372, 3000],
      ]),
      true
    );
    expect(rows).toHaveLength(2);
    const byFmt = rows.find((r) => r.isFormatowy)!;
    const byMb = rows.find((r) => !r.isFormatowy)!;
    expect(byFmt.format).toBe(ID);
    expect(byMb.format).toBe(ID);
    expect(byFmt.printPrice).toBe(50);
    expect(byMb.printPrice).toBeCloseTo(60, 1);
    expect(byFmt.name).toContain("[Rolka 1372]");
  });

  it("formaty fabryczne grupują się jak dotąd (po samym formacie)", async () => {
    const s = await session();
    const dims: Array<[number, number]> = [
      [297, 420],
      [297, 1200],
    ];
    const distinct = new Set(
      dims.map(([w, h]) => s.cad.detectFormatFromDimensions(w, h, true).format)
    );
    const rows = await s.cad.updateCadFileEntry(await pdfFile(dims), true);
    expect(rows).toHaveLength(distinct.size);
  });
});
