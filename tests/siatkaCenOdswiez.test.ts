/**
 * Ręczne odświeżanie wzorca siatki cen (D-249). Uruchamiane WYŁĄCZNIE komendą
 * `npm run siatka:odswiez` — zwykły `npm test` i CI pomijają ten plik.
 */
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderGrid } from "./helpers/siatkaCen";

let storage: Record<string, string> = {};

describe.skipIf(!process.env.SIATKA_CEN_ODSWIEZ)("Odświeżenie wzorca siatki cen", () => {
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
  });
  afterEach(() => vi.unstubAllGlobals());

  it("zapisuje tests/fixtures/siatka-cen.txt", async () => {
    const text = await renderGrid();
    writeFileSync(resolve(__dirname, "fixtures", "siatka-cen.txt"), text, "utf-8");
  }, 120000);
});
