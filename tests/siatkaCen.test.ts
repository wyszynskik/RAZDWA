/**
 * Siatka cen (D-249): kwoty cennika fabrycznego liczone produkcyjnymi
 * funkcjami kontra wzorzec tests/fixtures/siatka-cen.txt + reguły spójności.
 * Wzorzec odświeża WYŁĄCZNIE `npm run siatka:odswiez` (ręcznie, nigdy test/CI).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildGrid, fmtAmount, renderLine, type GridLine } from "./helpers/siatkaCen";
import { getCalculatorCategoryIds } from "../src/core/calculatorCategories";

let storage: Record<string, string> = {};

type Rule = "entered" | "monotonic" | "grows" | "interpolates";
interface Exception {
  rule: Rule;
  /** Dopasowanie po początku id linii. */
  idStartsWith: string;
  why: string;
  /** Tymczasowy wyjątek: zniknie po naprawie (nieużyty = błąd testu). */
  temporary: boolean;
}

const EXCEPTIONS: Exception[] = [
  {
    rule: "monotonic",
    idStartsWith: "wlepki|szt|plotowane-papier",
    why: "zamierzone: 15 szt. = 189 zł, 20 szt. = 169 zł (D-249 pkt 3)",
    temporary: false,
  },
  {
    rule: "grows",
    idStartsWith: "zaproszenia|stare|",
    why: "pkt 1: powyżej ostatniego progu cena sztuki × ilość",
    temporary: true,
  },
  {
    rule: "grows",
    idStartsWith: "wlepki|szt|",
    why: "pkt 1: powyżej ostatniego progu cena sztuki × ilość",
    temporary: true,
  },
  {
    rule: "interpolates",
    idStartsWith: "ulotki|",
    why: "pkt 4: ilość między progami = interpolacja liniowa",
    temporary: true,
  },
  {
    rule: "grows",
    idStartsWith: "ulotki|",
    why: "pkt 4: powyżej ostatniego progu cena sztuki × ilość",
    temporary: true,
  },
];

/** Kategorie z rejestru bez kalkulatora w siatce — jawnie, z powodem. */
const NOT_IN_GRID: Record<string, string> = {
  offset: "pusta kategoria bez cennika fabrycznego (D-220)",
  "broszury-katalogi": "brak kluczy w cenniku fabrycznym (ceny wpisuje admin, D-218)",
};
/** Kategorie wspólne z inną rodziną siatki. */
const GRID_ALIAS: Record<string, string> = {};

function parseFixture(text: string): Map<string, Map<number, string>> {
  const out = new Map<string, Map<number, string>>();
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    if (!raw.trim()) continue;
    const [id, rest] = raw.split(" :: ");
    const cells = new Map<number, string>();
    for (const cell of (rest ?? "").trim().split(" ")) {
      const [q, v] = cell.split("=");
      cells.set(Number(q), v);
    }
    out.set(id, cells);
  }
  return out;
}

function violations(line: GridLine): Array<{ rule: Rule; detail: string }> {
  const out: Array<{ rule: Rule; detail: string }> = [];
  const amount = (q: number) => line.calc(q);
  if (line.entered) {
    for (const [q, price] of Object.entries(line.entered)) {
      const got = amount(Number(q));
      if (got === null || Math.abs(got - price) > 0.005) {
        out.push({
          rule: "entered",
          detail: `${q} szt.: wpisano ${price.toFixed(2)}, jest ${fmtAmount(got)}`,
        });
      }
    }
  }
  if (line.interpolates && line.entered) {
    const tiers = Object.entries(line.entered)
      .map(([q, p]) => ({ q: Number(q), p }))
      .sort((a, b) => a.q - b.q);
    for (const q of line.qtys) {
      const hi = tiers.findIndex((t) => t.q > q);
      if (hi <= 0 || tiers.some((t) => t.q === q)) continue;
      const lo = tiers[hi - 1];
      const up = tiers[hi];
      const want = Math.round((lo.p + ((q - lo.q) / (up.q - lo.q)) * (up.p - lo.p)) * 100) / 100;
      const got = amount(q);
      if (got === null || Math.abs(got - want) > 0.011) {
        out.push({
          rule: "interpolates",
          detail: `${q} szt.: oczekiwano ${want.toFixed(2)} (interpolacja ${lo.q}–${up.q}), jest ${fmtAmount(got)}`,
        });
      }
    }
  }
  if (line.monotonic) {
    let prev: { q: number; v: number } | null = null;
    for (const q of line.qtys) {
      const v = amount(q);
      if (v === null) continue;
      if (prev && v + 0.005 < prev.v) {
        out.push({
          rule: "monotonic",
          detail: `${q} szt. kosztuje mniej (${v.toFixed(2)}) niż ${prev.q} szt. (${prev.v.toFixed(2)})`,
        });
      }
      prev = { q, v };
    }
  }
  if (line.growsAboveLast && line.lastTier !== undefined) {
    const at = amount(line.lastTier);
    for (const q of line.qtys.filter((x) => x > line.lastTier!)) {
      const v = amount(q);
      if (at === null || v === null || v <= at + 0.005) {
        out.push({
          rule: "grows",
          detail: `${q} szt. (${fmtAmount(v)}) nie kosztuje więcej niż ostatni próg ${line.lastTier} szt. (${fmtAmount(at)})`,
        });
      }
    }
  }
  return out;
}

describe("Siatka cen D-249", () => {
  let lines: GridLine[] = [];
  beforeEach(async () => {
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
    lines = await buildGrid();
  }, 60000);
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("kwoty zgodne ze wzorcem (opcja, ilość, było, jest)", () => {
    const expected = parseFixture(
      readFileSync(resolve(__dirname, "fixtures", "siatka-cen.txt"), "utf-8")
    );
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const line of lines) {
      seen.add(line.id);
      const exp = expected.get(line.id);
      if (!exp) {
        problems.push(`${line.id}: nowa opcja bez wzorca (odśwież: npm run siatka:odswiez)`);
        continue;
      }
      for (const q of line.qtys) {
        const jest = fmtAmount(line.calc(q));
        const bylo = exp.get(q);
        if (bylo !== jest) {
          problems.push(`${line.id} | ${q} szt. | było ${bylo ?? "(brak)"} | jest ${jest}`);
        }
      }
    }
    for (const id of expected.keys()) {
      if (!seen.has(id)) problems.push(`${id}: opcja zniknęła (było we wzorcu)`);
    }
    expect(problems.slice(0, 40).join("\n")).toBe("");
  });

  it("każda kategoria z kalkulatorem ma linie w siatce", () => {
    const families = new Set(lines.map((l) => l.family));
    const missing = [...getCalculatorCategoryIds(), "plakaty-wf"].filter(
      (id) => !families.has(GRID_ALIAS[id] ?? id) && !(id in NOT_IN_GRID)
    );
    expect(missing).toEqual([]);
  });

  it("reguły: próg = wpisana cena, większa ilość nie tańsza, powyżej ostatniego rośnie", () => {
    const used = new Set<Exception>();
    const problems: string[] = [];
    for (const line of lines) {
      for (const v of violations(line)) {
        const ex = EXCEPTIONS.find((e) => e.rule === v.rule && line.id.startsWith(e.idStartsWith));
        if (ex) {
          used.add(ex);
          continue;
        }
        problems.push(`[${v.rule}] ${line.id}: ${v.detail}`);
      }
    }
    for (const ex of EXCEPTIONS) {
      if (ex.temporary && !used.has(ex)) {
        problems.push(`wyjątek tymczasowy nieużyty (usuń): [${ex.rule}] ${ex.idStartsWith}`);
      }
    }
    expect(problems.slice(0, 40).join("\n")).toBe("");
  });

  // D-249 pkt 5: rabat 300 szt. obowiązuje też powyżej (bez górnego limitu).
  // TYMCZASOWO it.fails — krok 4 naprawia i zamienia na zwykły it.
  it.fails("Plakaty WF: 301 szt. ma ten sam rabat co 300 szt.", async () => {
    const pl = await import("../src/categories/plakaty");
    const at = (qty: number) =>
      pl.calculatePlakatyFormat({ materialId: "120g-formatowe", formatKey: "297x420", qty })
        .totalPrice;
    expect(at(300)).toBe(3132);
    expect(at(301)).toBe(3142.44);
  });

  it("renderLine jest deterministyczne", () => {
    expect(renderLine(lines[0])).toBe(renderLine(lines[0]));
  });
});
