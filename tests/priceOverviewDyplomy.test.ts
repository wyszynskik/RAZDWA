import { beforeEach, describe, expect, it } from "vitest";
import { setStoredPrices, stubStorage } from "./helpers/previewEnv";
import { readFileSync } from "node:fs";
import { buildCategoryOverview } from "../src/core/priceOverview/registry";
import { DYPLOMY_EKO_PAPER_VALUES, DYPLOMY_PAPER_VALUES } from "../src/core/priceOverview/dyplomy";
import { calculateDyplomy } from "../src/categories/dyplomy";

function htmlValues(selectId: string): string[] {
  const html = readFileSync("docs/categories/dyplomy.html", "utf8");
  const start = html.indexOf(`<select id="${selectId}">`);
  const sel = html.slice(start, html.indexOf("</select>", start));
  return [...sel.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
}

describe("podgląd cennika: Dyplomy (D-254)", () => {
  beforeEach(() => stubStorage());

  it("listy papierów w adapterze = lista z formularza HTML", () => {
    expect(DYPLOMY_PAPER_VALUES).toEqual(htmlValues("dypPaper"));
    expect(DYPLOMY_EKO_PAPER_VALUES).toEqual(htmlValues("ekoPaper"));
  });

  it("kwoty wierszy = calculateDyplomy dla tej samej opcji", () => {
    const o = buildCategoryOverview("dyplomy");
    expect(o.failed).toBeUndefined();
    const g = o.groups.find((x) => x.title === "Dyplomy A4")!;
    const row = g.rows.find((r) => r.label.includes("250g") && r.label.startsWith("Kreda"))!;
    for (const c of row.cells) {
      const qty = Number.parseInt(c.qty, 10);
      expect(c.amount).toBe(
        calculateDyplomy({ format: "A4", qty, isSatin: false, gramatura: 250, express: false })
          .totalPrice
      );
    }
  });

  it("zmiana stawki satyny zmienia przepis i kwoty", () => {
    const sat = (o: ReturnType<typeof buildCategoryOverview>) =>
      o.groups
        .find((x) => x.title === "Dyplomy A4")!
        .rows.find((r) => r.label.startsWith("Satyna"))!;
    const before = sat(buildCategoryOverview("dyplomy"));
    expect(before.source).toBe("percent");
    setStoredPrices({ "modifier-satyna": 0.5 });
    const after = sat(buildCategoryOverview("dyplomy"));
    expect(after.recipe).toContain("+50%");
    expect(after.cells[0].amount).not.toBe(before.cells[0].amount);
  });

  it("A3 bez tabeli = brak ceny, nigdy 0,00", () => {
    const g = buildCategoryOverview("dyplomy").groups.find((x) => x.title === "Dyplomy A3")!;
    for (const r of g.rows) {
      if (r.source === "none") expect(r.recipe).toBe("Klient nie doda do koszyka.");
      for (const c of r.cells) expect(c.amount === null || c.amount > 0).toBe(true);
    }
  });
});
