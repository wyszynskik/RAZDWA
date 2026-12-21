/**
 * D-233: skanowanie CAD — jedna stawka (klucz cad-skanowanie) w Druku CAD i CAD Upload;
 * etykieta „+X%” zadruku >25% czytana z klucza modifier-druk-zadruk25.
 */
import { readFileSync } from "node:fs";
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
  const ts = await import("../src/core/tombstones");
  return { ps, ts };
}

function override(s: Awaited<ReturnType<typeof session>>, key: string, value: number): void {
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  prices[key] = value;
  s.ps.setPrice("defaultPrices", prices);
}

function tombstone(s: Awaited<ReturnType<typeof session>>, key: string): void {
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  delete prices[key];
  prices[s.ts.buildTombstoneKey(key)] = 1;
  s.ps.setPrice("defaultPrices", prices);
}

async function wfScan(lengthMm: number, qty: number): Promise<number> {
  const m = await import("../src/core/compat-logic");
  return m.calculateWfScan({ lengthMm, qty }).total;
}

async function cadUploadScan(lengthMm: number, qty: number): Promise<number> {
  const m = await import("../src/categories/cad-upload");
  return m.calculateCadScanningPrice(lengthMm, 300, true, qty);
}

describe("D-233 — skan CAD: jedna stawka cad-skanowanie", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("nadpisanie 0,1 → 110 cm × 2 szt. = 22,00 w Druku CAD", async () => {
    const s = await session();
    override(s, "cad-skanowanie", 0.1);
    expect(await wfScan(1100, 2)).toBe(22);
  });

  it.each([
    ["fabryczna", null],
    ["0,1", 0.1],
    ["0,137", 0.137],
  ])("Druk CAD i CAD Upload liczą to samo (%s)", async (_n, rate) => {
    const s = await session();
    if (rate !== null) override(s, "cad-skanowanie", rate);
    const a = await wfScan(1100, 3);
    const b = await cadUploadScan(1100, 3);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeCloseTo(b, 6);
  });

  it("stan fabryczny: 0,08 zł/cm (kwoty bez zmian)", async () => {
    await session();
    expect(await wfScan(1100, 2)).toBe(17.6);
  });

  it("✕ cad-skanowanie → 0 w obu ścieżkach", async () => {
    const s = await session();
    tombstone(s, "cad-skanowanie");
    expect(await wfScan(1100, 2)).toBe(0);
    expect(await cadUploadScan(1100, 2)).toBe(0);
  });
});

describe("D-233 — etykieta zadruku >25% z klucza", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("0,5 → „50”, 0,6 → „60”, ✕ → „—”", async () => {
    const s = await session();
    const rl = await import("../src/core/rateLabels");
    expect(rl.formatZadruk25Percent()).toBe("50");
    override(s, "modifier-druk-zadruk25", 0.6);
    expect(rl.formatZadruk25Percent()).toBe("60");
    tombstone(s, "modifier-druk-zadruk25");
    expect(rl.formatZadruk25Percent()).toBe("—");
  });

  it.each(["docs/categories/cad-upload.html", "docs/categories/druk-a4-a3-skan.html"])(
    "szablon %s: zadruk z data-rate-key, bez literału +50%",
    (file) => {
      const html = readFileSync(file, "utf8");
      expect(html).toMatch(/data-rate-key="modifier-druk-zadruk25" data-rate-default="0\.5"/);
      expect(html).not.toMatch(/Zapełnienie &gt;25% \(\+50%\)/);
      expect(html).not.toMatch(/z dopłatą \+50%/);
    }
  );

  it.each(["src/ui/views/druk-cad.ts", "src/ui/views/druk-a4-a3-skan-view.ts"])(
    "widok %s: brak literału +50%/× 50% przy zadruku",
    (file) => {
      const src = readFileSync(file, "utf8");
      expect(src).not.toMatch(/Zadruk >25% \(\+50%\)/);
      expect(src).not.toMatch(/× 50%/);
    }
  );
});
