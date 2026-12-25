import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  detectFormatFromDimensions,
  updateCadFileEntry,
  isCadPrintRateUnavailable,
  isCadFoldRateUnavailable,
} from "../src/categories/cad-upload";
import { resetPrices } from "../src/services/priceService";

// Wzorzec wyników CAD Upload BEZ własnych formatów (D-251): każda zmiana
// rozpoznawania musi dawać 0 różnic względem zapisanej siatki.
const FIXTURE = "tests/fixtures/cad-upload-wzorzec.txt";

function buildRows(): string[] {
  const anchors = [297, 420, 594, 610, 841, 914, 1067];
  const widths = new Set<number>();
  for (let w = 100; w <= 1500; w += 50) widths.add(w);
  for (const a of anchors) for (const d of [-4, -3, -1, 0, 1, 3, 4]) widths.add(a + d);
  const lengths = [210, 297, 300, 420, 423, 594, 841, 844, 914, 1000, 1189, 1292, 1500, 2000, 3000];
  const rows: string[] = [];
  for (const w of [...widths].sort((a, b) => a - b)) {
    for (const l of lengths) {
      for (const [a, b] of [
        [w, l],
        [l, w],
      ]) {
        const fmt = detectFormatFromDimensions(a, b, true);
        const parts: Array<string | number> = [
          a,
          b,
          fmt.format,
          +fmt.isFormatowy,
          +fmt.isStandardWidth,
        ];
        for (const mode of ["bw", "color"] as const) {
          const e = updateCadFileEntry(
            {
              widthMm: a,
              heightMm: b,
              format: fmt.format,
              isFormatowy: fmt.isFormatowy,
              pageCount: 2,
              folding: true,
            },
            mode
          );
          parts.push(
            e.printPrice.toFixed(2),
            e.foldingPrice.toFixed(2),
            +isCadPrintRateUnavailable(fmt.format, fmt.isFormatowy, mode)
          );
        }
        parts.push(+isCadFoldRateUnavailable(fmt.format));
        rows.push(parts.join(";"));
      }
    }
  }
  return rows;
}

describe("CAD Upload — wzorzec bez własnych formatów (D-251)", () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = String(v)),
      removeItem: (k: string) => void delete store[k],
      clear: () => {},
    });
    resetPrices();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("siatka wymiarów × tryby = zapisany wzorzec", () => {
    const actual = buildRows().join("\n") + "\n";
    if (process.env.WRITE_CAD_BASELINE === "1" || !existsSync(FIXTURE)) {
      writeFileSync(FIXTURE, actual);
    }
    expect(actual).toBe(readFileSync(FIXTURE, "utf8"));
  });
});
