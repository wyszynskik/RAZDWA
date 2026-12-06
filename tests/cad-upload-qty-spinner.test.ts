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
});
