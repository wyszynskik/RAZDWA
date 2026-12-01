import { describe, it, expect } from "vitest";
import {
  resolveDuzyCanonLegendPaper,
  applyDuzyCanonLegendVisibility,
} from "../src/ui/views/plakaty-a4-a3";

// Repo nie ma jsdom (patrz catalogSyncWatcherFlow.test.ts), więc lekki shim DOM.
// Odwzorowuje strukturę legendy z plakaty-a4-a3.ts: #pa-dynamic-legend z blokami
// <div data-paper> zawierającymi <h4> nagłówek tabeli.
type FakeBlock = {
  dataset: { paper: string };
  style: { display: string };
  querySelector: (sel: string) => { textContent: string } | null;
};

const BLOCKS: Array<{ paper: string; header: string }> = [
  { paper: "170", header: "Duży Canon 170g" },
  { paper: "200", header: "Duży Canon 200g" },
  { paper: "satyna-200", header: "Duży Canon satyna 200g" },
];

function buildLegend(): { legend: any; blocks: FakeBlock[] } {
  const blocks: FakeBlock[] = BLOCKS.map(({ paper, header }) => ({
    dataset: { paper },
    style: { display: "" },
    querySelector: (sel: string) => (sel === "h4" ? { textContent: header } : null),
  }));
  const legend = {
    querySelectorAll: (sel: string) => (sel === "div[data-paper]" ? blocks : []),
  };
  return { legend, blocks };
}

function visible(blocks: FakeBlock[]): FakeBlock[] {
  return blocks.filter((block) => block.style.display !== "none");
}

describe("resolveDuzyCanonLegendPaper", () => {
  it("200 → 200", () => expect(resolveDuzyCanonLegendPaper("200")).toBe("200"));
  it("satyna-200 → satyna-200", () =>
    expect(resolveDuzyCanonLegendPaper("satyna-200")).toBe("satyna-200"));
  it("170 → 170", () => expect(resolveDuzyCanonLegendPaper("170")).toBe("170"));
  it("130 liczone jako 170", () => expect(resolveDuzyCanonLegendPaper("130")).toBe("170"));
});

describe("applyDuzyCanonLegendVisibility – dokładnie jedna tabela", () => {
  for (const { paper, header } of BLOCKS) {
    it(`papier ${paper} → widoczny tylko „${header}"`, () => {
      const { legend, blocks } = buildLegend();
      applyDuzyCanonLegendVisibility(legend, paper);
      const vis = visible(blocks);
      expect(vis).toHaveLength(1);
      expect(vis[0].dataset.paper).toBe(paper);
      expect(vis[0].querySelector("h4")?.textContent).toBe(header);
    });
  }

  it("przełączanie chowa poprzedni blok", () => {
    const { legend, blocks } = buildLegend();
    applyDuzyCanonLegendVisibility(legend, "200");
    applyDuzyCanonLegendVisibility(legend, "satyna-200");
    const vis = visible(blocks);
    expect(vis).toHaveLength(1);
    expect(vis[0].dataset.paper).toBe("satyna-200");
  });
});
