import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// CAD Upload: pole ilości w wierszu pliku ma natywne strzałki góra/dół
// (input type="number", min 1, step 1), bez logiki JS do +/-.
describe("CAD Upload — natywne strzałki ilości w wierszu pliku", () => {
  it("renderuje input ilości jako type=number z min=1 i step=1", () => {
    const source = readFileSync(
      join(__dirname, "..", "src", "ui", "views", "cad-upload.ts"),
      "utf-8"
    );
    const qtyInputMatch = source.match(/<input type="number" data-action="qty"[^>]*\/>/);
    expect(qtyInputMatch).not.toBeNull();
    const qtyInputTag = qtyInputMatch![0];
    expect(qtyInputTag).toContain('type="number"');
    expect(qtyInputTag).toContain('min="1"');
    expect(qtyInputTag).toContain('step="1"');
  });

  it("CSS nie ukrywa natywnych strzałek i zostawia miejsce na spinner", () => {
    const html = readFileSync(
      join(__dirname, "..", "docs", "categories", "cad-upload.html"),
      "utf-8"
    );
    const qtyRule = html.match(/td\.col-qty input\[type="number"\] \{[^}]*\}/);
    expect(qtyRule).not.toBeNull();
    expect(qtyRule![0]).not.toContain("textfield");
    expect(html).not.toMatch(/col-qty input\[type="number"\]::-webkit-(?:outer|inner)-spin-button/);
    const width = Number(qtyRule![0].match(/width:\s*(\d+)px/)?.[1]);
    expect(width).toBeGreaterThanOrEqual(52);
    expect(html).toMatch(/\.results-table \.col-qty\s*\{ width: 72px; min-width: 72px; \}/);
  });
});
