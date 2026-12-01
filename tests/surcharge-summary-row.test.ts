import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  applySurcharges,
  formatCheckedSurchargeSummary,
  buildSurchargeVariant,
  surchargeRateKey,
} from "../src/core/dynamicSurcharges";
import { setVariantDefinitions, setPrice, resetPrices } from "../src/services/priceService";
import { updateSurchargeSummary } from "../src/ui/viewHelpers";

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

// categoryId, jakie KAŻDY widok z częścią B przekazuje do applySurcharges /
// formatCheckedSurchargeSummary. plakaty-wf.ts i solwent-plakaty.ts oba używają
// "solwent" (wspólna grupa dopłat), więc występuje tu raz.
const PART_B_SURCHARGE_CATEGORY_IDS = [
  "banner",
  "broszury-katalogi",
  "canvas",
  "druk-a4-a3",
  "druk-cad",
  "dyplomy",
  "dyplomy-eko",
  "folia",
  "laminowanie",
  "plakaty-a4-a3",
  "solwent",
  "rollup",
  "ulotki",
  "vouchery",
  "wizytowki",
  "wycinanie-folii",
  "zaproszenia",
] as const;

describe("wiersz dopłaty w podsumowaniu (część B) — parametrycznie po widokach", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  for (const categoryId of PART_B_SURCHARGE_CATEGORY_IDS) {
    it(`${categoryId}: zaznaczenie daje wiersz, odznaczenie usuwa, cena liczona osobno`, () => {
      setVariantDefinitions([
        buildSurchargeVariant("dwustronne", "Dwustronne", [categoryId]),
        buildSurchargeVariant("laminat", "Laminat", [categoryId]),
      ]);
      setPrice(`defaultPrices.${surchargeRateKey("dwustronne")}`, 0.4);
      setPrice(`defaultPrices.${surchargeRateKey("laminat")}`, 0.1);

      // jedna dopłata → jeden wiersz
      expect(formatCheckedSurchargeSummary(categoryId, ["dwustronne"])).toEqual([
        "+ Dwustronne (40%)",
      ]);
      // dwie dopłaty → dwa wiersze
      expect(formatCheckedSurchargeSummary(categoryId, ["dwustronne", "laminat"])).toEqual([
        "+ Dwustronne (40%)",
        "+ Laminat (10%)",
      ]);
      // odznaczenie wszystkiego → brak wiersza
      expect(formatCheckedSurchargeSummary(categoryId, [])).toEqual([]);

      // Wiersz jest tylko prezentacją — cenę liczy applySurcharges, niezależnie.
      expect(applySurcharges(categoryId, 100, ["dwustronne"])).toBeCloseTo(140, 5);
      expect(applySurcharges(categoryId, 100, ["dwustronne", "laminat"])).toBeCloseTo(150, 5);
      // brak zaznaczeń → cena bez zmian
      expect(applySurcharges(categoryId, 100, [])).toBeCloseTo(100, 5);
    });
  }

  it("dopłata przypisana do 'solwent' obsługuje zakładkę plakaty-wf przez wspólną grupę", () => {
    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["solwent"])]);
    setPrice(`defaultPrices.${surchargeRateKey("dwustronne")}`, 0.4);

    // Widok plakaty-wf.ts woła formatCheckedSurchargeSummary("solwent", ...) —
    // dopłata przypisana do "solwent" jest tam widoczna i liczona.
    expect(formatCheckedSurchargeSummary("solwent", ["dwustronne"])).toEqual([
      "+ Dwustronne (40%)",
    ]);
    expect(applySurcharges("solwent", 100, ["dwustronne"])).toBeCloseTo(140, 5);
  });
});

// Repo nie ma jsdom (patrz catalogSyncWatcherFlow.test.ts), więc lekki shim DOM
// odwzorowujący tyle API, ile updateSurchargeSummary dotyka: createElement,
// appendChild, remove, style, textContent (setter czyści dzieci) i
// querySelector(":scope > .surcharge-summary").
class FakeEl {
  className = "";
  style: Record<string, string> = {};
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  private text = "";

  constructor(public tagName: string) {}

  get textContent(): string {
    return this.children.length ? this.children.map((c) => c.textContent).join("") : this.text;
  }
  set textContent(value: string) {
    for (const c of this.children) c.parent = null;
    this.children = [];
    this.text = value;
  }

  appendChild(child: FakeEl): void {
    child.parent = this;
    this.children.push(child);
  }
  remove(): void {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  querySelector(sel: string): FakeEl | null {
    if (sel === ":scope > .surcharge-summary") {
      return this.children.find((c) => c.className === "surcharge-summary") ?? null;
    }
    return null;
  }
}

function rowsOf(host: FakeEl): FakeEl[] {
  const container = host.querySelector(":scope > .surcharge-summary");
  if (!container) return [];
  return container.children.filter((c) => c.className === "surcharge-summary-row");
}

describe("updateSurchargeSummary — osobny wiersz na dopłatę", () => {
  let host: FakeEl;

  beforeEach(() => {
    host = new FakeEl("div");
    vi.stubGlobal("document", {
      createElement: (tag: string) => new FakeEl(tag),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("0 dopłat → brak kontenera i wierszy", () => {
    updateSurchargeSummary(host as unknown as ParentNode, host as unknown as Element, []);
    expect(host.querySelector(":scope > .surcharge-summary")).toBeNull();
    expect(rowsOf(host)).toHaveLength(0);
  });

  it("1 dopłata → 1 wiersz, tekst bez separatora", () => {
    updateSurchargeSummary(host as unknown as ParentNode, host as unknown as Element, [
      "+ Dwustronne (40%)",
    ]);
    const rows = rowsOf(host);
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toBe("+ Dwustronne (40%)");
  });

  it("3 dopłaty → 3 wiersze w kolejności", () => {
    const lines = ["+ Dwustronne (40%)", "+ Laminat (10%)", "+ Satyna (25%)"];
    updateSurchargeSummary(host as unknown as ParentNode, host as unknown as Element, lines);
    const rows = rowsOf(host);
    expect(rows.map((r) => r.textContent)).toEqual(lines);
  });

  it("styl kontenera zachowany (13px, #64748b, 6px od góry)", () => {
    updateSurchargeSummary(host as unknown as ParentNode, host as unknown as Element, ["+ X (5%)"]);
    const container = host.querySelector(":scope > .surcharge-summary");
    expect(container?.style).toMatchObject({
      marginTop: "6px",
      fontSize: "13px",
      color: "#64748b",
    });
  });

  it("powtórne wołanie nie dubluje wierszy", () => {
    const lines = ["+ Dwustronne (40%)", "+ Laminat (10%)", "+ Satyna (25%)"];
    updateSurchargeSummary(host as unknown as ParentNode, host as unknown as Element, lines);
    updateSurchargeSummary(host as unknown as ParentNode, host as unknown as Element, lines);
    expect(rowsOf(host).map((r) => r.textContent)).toEqual(lines);
    expect(host.children.filter((c) => c.className === "surcharge-summary")).toHaveLength(1);
  });

  it("odznaczenie ostatniej dopłaty usuwa kontener (brak sieroty)", () => {
    updateSurchargeSummary(host as unknown as ParentNode, host as unknown as Element, [
      "+ Dwustronne (40%)",
    ]);
    updateSurchargeSummary(host as unknown as ParentNode, host as unknown as Element, []);
    expect(host.querySelector(":scope > .surcharge-summary")).toBeNull();
    expect(host.children).toHaveLength(0);
  });
});
