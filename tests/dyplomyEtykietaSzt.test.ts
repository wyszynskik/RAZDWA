/**
 * Etykieta progu Dyplomów nie pokazuje ilości dwa razy („… 20 szt – 20 szt.”).
 * Zwijanie działa tylko przy wyświetlaniu (zapisana etykieta zostaje bez zmian).
 */
import { describe, it, expect } from "vitest";
import { collapseDuplicatedQtySuffix, resolveVariantLabel } from "../src/ui/views/ustawienia";

describe("collapseDuplicatedQtySuffix", () => {
  it.each([
    ["Dyplomy (A4) 250g - 20 szt – 20 szt.", "Dyplomy (A4) 250g - 20 szt"],
    ["Dyplomy (A4) 250g - 20 szt. – 20 szt.", "Dyplomy (A4) 250g - 20 szt."],
    ["Dyplomy 250g 50szt - 50 szt.", "Dyplomy 250g 50szt"],
    ["10 szt – 10 szt.", "10 szt"],
  ])("zwija „%s”", (input, expected) => {
    expect(collapseDuplicatedQtySuffix(input)).toBe(expected);
  });

  it.each([
    "Dyplomy (A4) 250g – 20 szt.",
    "Dyplomy – 50 szt.",
    "Dyplomy Ekonomiczny A4 – 100 szt.",
    "Dyplomy (A4) 250g - 10 szt – 20 szt.",
    "Dyplomy 120 szt – 20 szt.",
    "Dyplomy A4 – Kreda 250g – 1–9 szt.",
    "",
  ])("nie zmienia „%s”", (input) => {
    expect(collapseDuplicatedQtySuffix(input)).toBe(input);
  });

  it("wynik resolveVariantLabel dla nazwy „… 20 szt” wyświetla się bez dubla", () => {
    const stored = resolveVariantLabel("", "Dyplomy (A4) 250g - 20 szt", true, "20", "fallback");
    expect(collapseDuplicatedQtySuffix(stored)).not.toMatch(/szt\.?\s*[–-]\s*\d+\s*szt/);
    expect(collapseDuplicatedQtySuffix(stored)).toBe("Dyplomy (A4) 250g - 20 szt");
  });
});
