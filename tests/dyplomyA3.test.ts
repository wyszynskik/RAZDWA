import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { calculateDyplomy } from "../src/categories/dyplomy";
import {
  resetPrices,
  setPrice,
  setVariantDefinitions,
  type VariantDefinition,
} from "../src/services/priceService";

let storageData: Record<string, string> = {};
beforeEach(() => {
  storageData = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storageData[k] ?? null,
    setItem: (k: string, v: string) => {
      storageData[k] = v;
    },
    removeItem: (k: string) => {
      delete storageData[k];
    },
    clear: () => {
      storageData = {};
    },
  });
  resetPrices();
  setVariantDefinitions([]);
});
afterEach(() => {
  resetPrices();
  setVariantDefinitions([]);
});

type Paper = {
  name: string;
  opt: { gramatura?: number; isSatin: boolean; isModigliani: boolean };
};
const papers: Paper[] = [
  { name: "kreda200", opt: { gramatura: 200, isSatin: false, isModigliani: false } },
  { name: "kreda250", opt: { gramatura: 250, isSatin: false, isModigliani: false } },
  { name: "kreda350", opt: { gramatura: 350, isSatin: false, isModigliani: false } },
  { name: "satyna250", opt: { gramatura: 250, isSatin: true, isModigliani: false } },
  { name: "modigliani", opt: { isSatin: false, isModigliani: true } },
];
const qtys = [1, 10, 25, 50];

function matrix(): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const fmt of ["A4", "A5"] as const) {
    for (const p of papers) {
      for (const q of qtys) {
        const r = calculateDyplomy({ format: fmt, qty: q, express: false, ...p.opt });
        out[`${fmt}|${p.name}|${q}`] = r.totalPrice;
      }
    }
  }
  return out;
}

function paperSubgroupDefs(
  format: "a4" | "a5" | "a3",
  gramatura: number,
  points: Array<{ qty: number; price: number }>
): VariantDefinition[] {
  const subcategoryPrefix = `dyplomy-dyplomy-${format}-${gramatura}g-`;
  return points.map(({ qty, price }, index) => {
    setPrice(`defaultPrices.${subcategoryPrefix}${qty}`, price);
    return {
      key: `${subcategoryPrefix}${qty}`,
      categoryId: "dyplomy",
      subcategoryPrefix,
      subgroupLabel: `Dyplomy (${format.toUpperCase()}) ${gramatura}g`,
      label: `Dyplomy (${format.toUpperCase()}) ${gramatura}g`,
      legend: "",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: index,
      createdAt: "2026-11-13T00:00:00.000Z",
      updatedAt: "2026-11-13T00:00:00.000Z",
      subgroupSortOrder: 0,
      calcScheme: "interpolated",
      materialSizeOptions: [{ material: `${gramatura}g`, size: format }],
    } as VariantDefinition;
  });
}

// Liczby zamrożone z origin/main (NIEZMIENIONY calculateDyplomy) PRZED dodaniem
// A3 — dowód, że wprowadzenie A3 nie rusza żadnej kwoty A4/A5. Wygenerowane
// skryptem bazowym dla macierzy A4/A5 × {kreda200/250/350, satyna250,
// Modigliani} × {1,10,25,50}.
const BASELINE_FLAT: Record<string, number | null> = {
  "A4|kreda200|1": 20,
  "A4|kreda200|10": 40,
  "A4|kreda200|25": 53.5,
  "A4|kreda200|50": 75,
  "A4|kreda250|1": 20,
  "A4|kreda250|10": 40,
  "A4|kreda250|25": 53.5,
  "A4|kreda250|50": 75,
  "A4|kreda350|1": 20,
  "A4|kreda350|10": 40,
  "A4|kreda350|25": 53.5,
  "A4|kreda350|50": 75,
  "A4|satyna250|1": 22.4,
  "A4|satyna250|10": 44.8,
  "A4|satyna250|25": 59.92,
  "A4|satyna250|50": 84,
  "A4|modigliani|1": 26.88,
  "A4|modigliani|10": 53.76,
  "A4|modigliani|25": 71.9,
  "A4|modigliani|50": 100.8,
  "A5|kreda200|1": 20,
  "A5|kreda200|10": 40,
  "A5|kreda200|25": 53.5,
  "A5|kreda200|50": 75,
  "A5|kreda250|1": 20,
  "A5|kreda250|10": 40,
  "A5|kreda250|25": 53.5,
  "A5|kreda250|50": 75,
  "A5|kreda350|1": 20,
  "A5|kreda350|10": 40,
  "A5|kreda350|25": 53.5,
  "A5|kreda350|50": 75,
  "A5|satyna250|1": 22.4,
  "A5|satyna250|10": 44.8,
  "A5|satyna250|25": 59.92,
  "A5|satyna250|50": 84,
  "A5|modigliani|1": 26.88,
  "A5|modigliani|10": 53.76,
  "A5|modigliani|25": 71.9,
  "A5|modigliani|50": 100.8,
};

// Tylko tabela A4 250g (bez A3, bez A5): A4 250g liczy z tabeli; A4 350g i
// Modigliani (kreda 350g) spadają na starą płaską tabelę (D-111); A5 nietknięte.
// To dokładnie ścieżka fallbacku, której A3 ma NIE brać.
const BASELINE_A4_250: Record<string, number | null> = {
  "A4|kreda200|1": 30,
  "A4|kreda200|10": 57,
  "A4|kreda200|25": 110.63,
  "A4|kreda200|50": 200,
  "A4|kreda250|1": 30,
  "A4|kreda250|10": 57,
  "A4|kreda250|25": 110.63,
  "A4|kreda250|50": 200,
  "A4|kreda350|1": 20,
  "A4|kreda350|10": 40,
  "A4|kreda350|25": 53.5,
  "A4|kreda350|50": 75,
  "A4|satyna250|1": 33.6,
  "A4|satyna250|10": 63.84,
  "A4|satyna250|25": 123.91,
  "A4|satyna250|50": 224,
  "A4|modigliani|1": 26.88,
  "A4|modigliani|10": 53.76,
  "A4|modigliani|25": 71.9,
  "A4|modigliani|50": 100.8,
  "A5|kreda200|1": 20,
  "A5|kreda200|10": 40,
  "A5|kreda200|25": 53.5,
  "A5|kreda200|50": 75,
  "A5|kreda250|1": 20,
  "A5|kreda250|10": 40,
  "A5|kreda250|25": 53.5,
  "A5|kreda250|50": 75,
  "A5|kreda350|1": 20,
  "A5|kreda350|10": 40,
  "A5|kreda350|25": 53.5,
  "A5|kreda350|50": 75,
  "A5|satyna250|1": 22.4,
  "A5|satyna250|10": 44.8,
  "A5|satyna250|25": 59.92,
  "A5|satyna250|50": 84,
  "A5|modigliani|1": 26.88,
  "A5|modigliani|10": 53.76,
  "A5|modigliani|25": 71.9,
  "A5|modigliani|50": 100.8,
};

describe("Dyplomy A3 — regresja A4/A5 (B1): A3 nie zmienia żadnej kwoty", () => {
  it("płaska tabela (brak cenników papieru) — macierz A4/A5 bez zmian", () => {
    expect(matrix()).toEqual(BASELINE_FLAT);
  });

  it("tylko tabela A4 250g — A4 250g z tabeli, A4 350g/Modigliani fallback D-111, A5 nietknięte", () => {
    setVariantDefinitions(
      paperSubgroupDefs("a4", 250, [
        { qty: 1, price: 30 },
        { qty: 10, price: 57 },
        { qty: 50, price: 200 },
      ])
    );
    expect(matrix()).toEqual(BASELINE_A4_250);
  });
});

describe("Dyplomy — #dypPaper identyczny jak na origin/main (13 opcji)", () => {
  it("pole papieru ma dokładnie 13 opcji w niezmienionej kolejności", () => {
    const html = readFileSync(
      fileURLToPath(new URL("../docs/categories/dyplomy.html", import.meta.url)),
      "utf8"
    );
    const selectMatch = /<select id="dypPaper">([\s\S]*?)<\/select>/.exec(html);
    expect(selectMatch).not.toBeNull();
    const values = [...selectMatch![1].matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
    expect(values).toEqual([
      "kreda_130",
      "kreda_170",
      "kreda_200",
      "kreda_250",
      "kreda_300",
      "kreda_350",
      "satyna_130",
      "satyna_170",
      "satyna_200",
      "satyna_250",
      "satyna_300",
      "satyna_350",
      "modigliani",
    ]);
  });
});
