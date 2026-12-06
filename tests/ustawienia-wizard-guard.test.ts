import { describe, it, expect } from "vitest";
import {
  getWizardGuardedCategoryIds,
  wizardPlaceholderModelForCategory,
  wizardPlaceholdersForCategory,
} from "../src/ui/views/ustawienia";

describe("Kreator — strażnik kategorii bez podgrup (R1 / 2C)", () => {
  const guarded = getWizardGuardedCategoryIds();

  it("obejmuje kategorie powierzchniowe z pustą listą podgrup i bez custom", () => {
    expect(guarded).toContain("wycinanie-folii");
  });

  // Naprawa: wlepki ma teraz custom subgroups (dodatki qty, np. "laminowanie
  // wielkoformatowe"), więc nie jest już "bez podgrup w kreatorze" — patrz
  // CUSTOM_SUBGROUP_CATEGORIES.
  it("NIE obejmuje wlepki (ma custom subgroups dla dodatków qty)", () => {
    expect(guarded).not.toContain("wlepki");
  });

  it("NIE obejmuje kategorii ilościowych (ulotki, dyplomy)", () => {
    expect(guarded).not.toContain("ulotki");
    expect(guarded).not.toContain("dyplomy");
  });

  it("NIE obejmuje kategorii powierzchniowych, które mają prefiksy w pickerze", () => {
    // banner/folia pushują prefiksy, canvas/rollup pushują po 1 — niepuste,
    // więc poza strażnikiem mimo modelu powierzchniowego.
    expect(guarded).not.toContain("banner");
    expect(guarded).not.toContain("folia");
    expect(guarded).not.toContain("canvas");
    expect(guarded).not.toContain("rollup");
  });

  it("zawiera dokładnie wycinanie-folii", () => {
    expect([...guarded].sort()).toEqual(["wycinanie-folii"]);
  });
});

describe("Kreator — model i placeholdery per kategoria (R5)", () => {
  it("klasyfikuje model wyceny", () => {
    expect(wizardPlaceholderModelForCategory("ulotki")).toBe("quantity");
    expect(wizardPlaceholderModelForCategory("dyplomy")).toBe("quantity");
    expect(wizardPlaceholderModelForCategory("wlepki")).toBe("surface");
    expect(wizardPlaceholderModelForCategory("banner")).toBe("surface");
    expect(wizardPlaceholderModelForCategory("artykuly")).toBe("name");
    expect(wizardPlaceholderModelForCategory("koperty")).toBe("name");
    expect(wizardPlaceholderModelForCategory("druk-cad")).toBe("name");
  });

  it("zwraca placeholdery zależne od modelu, bez tekstu z Ulotek", () => {
    const qty = wizardPlaceholdersForCategory("ulotki");
    const surface = wizardPlaceholdersForCategory("wlepki");
    const name = wizardPlaceholdersForCategory("artykuly");

    for (const p of [qty, surface, name]) {
      expect(p.name).not.toMatch(/ulotki/i);
      expect(p.subgroup).not.toMatch(/ulotki/i);
      expect(p.legend).not.toMatch(/ulotki/i);
    }

    expect(surface.name).toMatch(/materia/i);
    expect(name.name).toMatch(/produkt/i);
    expect(qty.subgroup).not.toBe(surface.subgroup);
    expect(surface.subgroup).not.toBe(name.subgroup);
  });
});
