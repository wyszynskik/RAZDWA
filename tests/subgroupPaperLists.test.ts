import { describe, it, expect } from "vitest";
import {
  SUBGROUP_LIST_OTHER_VALUE,
  getSubgroupMaterialSizeLists,
  resolveListSelection,
  describePaperTableHint,
} from "../src/core/subgroupPaperLists";
import { parseDyplomyPaperOption } from "../src/core/dyplomyPaperTables";
import { parseVoucheryPaperVariant } from "../src/core/voucheryPaperTables";
import { buildMaterialSizeOptionsFromInputs } from "../src/ui/views/ustawienia";

describe("listy materiał/format (D-241)", () => {
  it("kategorie spoza dyplomy/vouchery nie mają list", () => {
    expect(getSubgroupMaterialSizeLists("banner")).toBeNull();
    expect(getSubgroupMaterialSizeLists("ulotki")).toBeNull();
    expect(getSubgroupMaterialSizeLists("dyplomy")).not.toBeNull();
    expect(getSubgroupMaterialSizeLists("vouchery")).not.toBeNull();
  });

  it("KAŻDA kombinacja z listy Dyplomów przechodzi przez parseDyplomyPaperOption", () => {
    const lists = getSubgroupMaterialSizeLists("dyplomy")!;
    expect(lists.materials.length).toBeGreaterThan(0);
    for (const m of lists.materials) {
      for (const s of lists.sizes) {
        expect(parseDyplomyPaperOption({ material: m.value, size: s.value })).not.toBeNull();
      }
    }
  });

  it("KAŻDA kombinacja z listy Voucherów przechodzi przez parseVoucheryPaperVariant", () => {
    const lists = getSubgroupMaterialSizeLists("vouchery")!;
    for (const m of lists.materials) {
      for (const s of lists.sizes) {
        const parsed = parseVoucheryPaperVariant({
          materialSizeOptions: [{ material: m.value, size: s.value }],
          subgroupLabel: "Dowolna nazwa",
        });
        expect(parsed).not.toBeNull();
        expect(parsed!.format).toBe(s.value);
      }
    }
  });

  it("lista Voucherów zawiera kredę, satynę i modigliani", () => {
    const values = getSubgroupMaterialSizeLists("vouchery")!.materials.map((o) => o.value);
    expect(values).toContain("250g");
    expect(values).toContain("satyna 250g");
    expect(values).toContain("modigliani");
  });

  it("wartości spoza listy → „Inne”, puste → pusta opcja, wartość z listy → ta opcja", () => {
    const { materials, sizes } = getSubgroupMaterialSizeLists("dyplomy")!;
    expect(resolveListSelection(materials, "")).toBe("");
    expect(resolveListSelection(materials, "   ")).toBe("");
    expect(resolveListSelection(materials, "250g")).toBe("250g");
    expect(resolveListSelection(materials, "Kreda 250g")).toBe(SUBGROUP_LIST_OTHER_VALUE);
    expect(resolveListSelection(materials, "satyna 250g")).toBe(SUBGROUP_LIST_OTHER_VALUE);
    expect(resolveListSelection(sizes, "a4")).toBe(SUBGROUP_LIST_OTHER_VALUE);
    expect(resolveListSelection(sizes, "A4")).toBe("A4");
  });

  it("dopisanie progu bez zmiany wyboru: materialSizeOptions identyczne z zapisanymi", () => {
    const stored = [{ material: "Kreda 250g", size: "a4" }];
    const { materials, sizes } = getSubgroupMaterialSizeLists("dyplomy")!;
    // Obie listy pokazują „Inne”, pola tekstowe zostają z oryginalnym tekstem.
    expect(resolveListSelection(materials, stored[0].material)).toBe(SUBGROUP_LIST_OTHER_VALUE);
    expect(resolveListSelection(sizes, stored[0].size)).toBe(SUBGROUP_LIST_OTHER_VALUE);
    expect(buildMaterialSizeOptionsFromInputs(stored[0].material, stored[0].size)).toEqual(stored);
  });
});

describe("podpowiedź, gdzie cena zadziała (D-241)", () => {
  const base = { categoryId: "dyplomy", scheme: "interpolated" as const, name: "Moja podgrupa" };

  it("Dyplomy: 250g + A4, progowy → formularz Dyplomy", () => {
    const hint = describePaperTableHint({ ...base, material: "250g", size: "A4" });
    expect(hint).toEqual({
      fitsForm: true,
      text: "Cena zadziała w formularzu Dyplomy: A4, kreda 250g.",
    });
  });

  it("Dyplomy: satyna 250g + A4 → osobna karta", () => {
    expect(describePaperTableHint({ ...base, material: "satyna 250g", size: "A4" })).toEqual({
      fitsForm: false,
      text: "Ta podgrupa będzie osobną kartą pod formularzem.",
    });
  });

  it("Dyplomy: 250g bez formatu → osobna karta (parser wymaga A3/A4/A5)", () => {
    expect(describePaperTableHint({ ...base, material: "250g", size: "" })?.fitsForm).toBe(false);
  });

  it("Vouchery: 250g bez formatu → formularz, format A4 (domyślny)", () => {
    const hint = describePaperTableHint({
      categoryId: "vouchery",
      scheme: "interpolated",
      name: "Voucher",
      material: "250g",
      size: "",
    });
    expect(hint).toEqual({
      fitsForm: true,
      text: "Cena zadziała w formularzu Vouchery: A4, kreda 250g.",
    });
  });

  it("Vouchery: satyna 250g + DL oraz modigliani + A6", () => {
    const common = { categoryId: "vouchery", scheme: "interpolated" as const, name: "V" };
    expect(describePaperTableHint({ ...common, material: "satyna 250g", size: "DL" })?.text).toBe(
      "Cena zadziała w formularzu Vouchery: DL, satyna 250g."
    );
    expect(describePaperTableHint({ ...common, material: "modigliani", size: "A6" })?.text).toBe(
      "Cena zadziała w formularzu Vouchery: A6, Modigliani."
    );
  });

  it("Vouchery: „dwustronne” w nazwie → osobna karta", () => {
    const hint = describePaperTableHint({
      categoryId: "vouchery",
      scheme: "interpolated",
      name: "Voucher dwustronne",
      material: "250g",
      size: "A4",
    });
    expect(hint?.fitsForm).toBe(false);
  });

  it("schemat ryczałtowy / za sztukę → osobna karta w obu kategoriach", () => {
    for (const scheme of ["flat-rate", "flat-per-unit"] as const) {
      expect(
        describePaperTableHint({ ...base, scheme, material: "250g", size: "A4" })?.fitsForm
      ).toBe(false);
      expect(
        describePaperTableHint({
          categoryId: "vouchery",
          scheme,
          name: "V",
          material: "250g",
          size: "A4",
        })?.fitsForm
      ).toBe(false);
    }
  });

  it("nieobsługiwana kategoria → brak podpowiedzi; brak schematu → brak podpowiedzi", () => {
    expect(
      describePaperTableHint({ ...base, categoryId: "banner", material: "250g", size: "A4" })
    ).toBeNull();
    expect(
      describePaperTableHint({ ...base, scheme: undefined, material: "250g", size: "A4" })
    ).toBeNull();
  });

  it("zapisany inaczej tekst, który parser czyta („Kreda 250g”, „a4”), też działa w Dyplomach", () => {
    expect(describePaperTableHint({ ...base, material: "Kreda 250g", size: "a4" })?.text).toBe(
      "Cena zadziała w formularzu Dyplomy: A4, kreda 250g."
    );
  });
});

describe("describePaperTableHint — pusta cena (D-246 P1)", () => {
  const base = { scheme: "interpolated" as const, name: "Test" };
  it("nie obiecuje karty ani działającej ceny", () => {
    expect(
      describePaperTableHint({
        ...base,
        categoryId: "dyplomy",
        material: "250g",
        size: "A4",
        price: "empty",
      })?.text
    ).toBe(
      "Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny zadziała w formularzu Dyplomy: A4, kreda 250g."
    );
    expect(
      describePaperTableHint({
        ...base,
        categoryId: "vouchery",
        material: "",
        size: "",
        price: "empty",
      })?.text
    ).toBe(
      "Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny pojawi się jako osobna karta pod formularzem."
    );
  });
});
