import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const html = readFileSync(
  fileURLToPath(new URL("../docs/categories/vouchery.html", import.meta.url)),
  "utf8"
);

function optionValues(selectId: string): string[] {
  const block = new RegExp(`<select id="${selectId}"[^>]*>([\\s\\S]*?)</select>`).exec(html);
  if (!block) return [];
  return [...block[1].matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]);
}

describe("vouchery.html — niezmienniki formularza (D-221)", () => {
  it("naglowek to Vouchery (bez A4)", () => {
    expect(/<h2>\s*Vouchery\s*<\/h2>/.test(html)).toBe(true);
  });

  it("#v-paper ma dokladnie 13 opcji w tej samej kolejnosci i z tymi samymi value", () => {
    expect(optionValues("v-paper")).toEqual([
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

  it("#v-format ma DL/A4/A5/A6, domyslnie A4", () => {
    expect(optionValues("v-format")).toEqual(["DL", "A4", "A5", "A6"]);
    expect(/<option value="A4" selected>/.test(html)).toBe(true);
  });

  it("#v-qty nie ma juz max (minimum 1 szt.)", () => {
    const qty = /<input type="number" id="v-qty"[^>]*>/.exec(html)?.[0] ?? "";
    expect(qty).not.toContain("max=");
    expect(qty).toContain('min="1"');
  });
});
