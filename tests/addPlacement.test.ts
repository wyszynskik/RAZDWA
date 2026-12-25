import { describe, expect, it } from "vitest";
import { describePlacement } from "../src/core/addItem";
import { resolveAddPlacement, type AddPlacementInput } from "../src/core/addPlacement";

const base: AddPlacementInput = {
  categoryId: "ulotki",
  categoryLabel: "Ulotki",
  prefix: "ulotki-jed-a5-",
  isCustomSubgroup: false,
  scheme: undefined,
  useQtyMode: true,
  qty: 60,
  probeKey: "ulotki-jed-a5-60",
  rangeEvaluation: { ok: true },
  subgroupName: "",
  material: "",
  size: "",
};

const text = (p: ReturnType<typeof resolveAddPlacement>) => (p ? describePlacement(p) : null);

describe("resolveAddPlacement (D-246 F)", () => {
  it("Ulotki czytają każdy dopisany nakład", () => {
    expect(text(resolveAddPlacement(base))).toEqual({
      text: "Pojawi się w formularzu Ulotki.",
      blocks: false,
    });
  });

  it("Duży Canon kreda: od 10 szt., poniżej nikt nie czyta", () => {
    const canon = {
      ...base,
      categoryId: "plakaty-a4-a3",
      categoryLabel: "Plakaty A4-A3",
      prefix: "plakaty-duzy-canon-a4-170-kreda-130-170-",
    };
    expect(text(resolveAddPlacement({ ...canon, qty: 10 }))?.blocks).toBe(false);
    expect(text(resolveAddPlacement({ ...canon, qty: 9 }))?.blocks).toBe(true);
    expect(resolveAddPlacement({ ...canon, qty: null })).toBeNull();
  });

  it("Duży Canon satyna: tylko 11 własnych progów", () => {
    const satyna = {
      ...base,
      categoryId: "plakaty-a4-a3",
      categoryLabel: "Plakaty A4-A3",
      prefix: "plakaty-duzy-canon-a4-200-satyna-200-",
    };
    expect(text(resolveAddPlacement({ ...satyna, qty: 250 }))?.blocks).toBe(false);
    const bad = text(resolveAddPlacement({ ...satyna, qty: 60 }));
    expect(bad?.blocks).toBe(true);
    expect(bad?.text).toContain("10, 20, 30");
  });

  it("Solwent: ilość w sztukach w grupie zakresów m² = kalkulator nie użyje", () => {
    const placement = resolveAddPlacement({
      ...base,
      categoryId: "solwent",
      categoryLabel: "Solwent - Plakaty",
      prefix: "solwent-150g-",
      probeKey: "solwent-150g-60",
    });
    const described = text(placement);
    expect(described?.blocks).toBe(true);
    expect(described?.text).toContain("Kalkulator nie użyje tej ceny.");
    expect(described?.text).toContain("tabeli cennika");
  });

  it("zakres m² nakładający się na istniejący: blokada z komunikatem oceny zakresu", () => {
    const placement = resolveAddPlacement({
      ...base,
      categoryId: "solwent",
      categoryLabel: "Solwent - Plakaty",
      prefix: "solwent-150g-",
      useQtyMode: false,
      probeKey: "solwent-150g-41-50",
      rangeEvaluation: { ok: false, message: "Ten zakres nakłada się z istniejącym progiem." },
    });
    expect(text(placement)).toEqual({
      text: "Kalkulator nie użyje tej ceny. Ten zakres nakłada się z istniejącym progiem.",
      blocks: true,
    });
  });

  it("podgrupa własna: osobna karta; Artykuły (własny kalkulator): formularz", () => {
    expect(
      text(
        resolveAddPlacement({
          ...base,
          categoryId: "offset",
          categoryLabel: "OFFSET",
          prefix: "__custom_prefix__",
          isCustomSubgroup: true,
          scheme: "interpolated",
          probeKey: "offset-teczki-60",
        })
      )?.text
    ).toBe("Pojawi się jako osobna karta pod formularzem.");
    expect(
      text(
        resolveAddPlacement({
          ...base,
          categoryId: "artykuly",
          categoryLabel: "Artykuły biurowe",
          prefix: "__custom_prefix__",
          isCustomSubgroup: true,
          probeKey: "artykuly-x",
        })
      )?.text
    ).toBe("Pojawi się w formularzu Artykuły biurowe.");
  });

  it("nieznane pozycje: bez blokady", () => {
    const placement = resolveAddPlacement({
      ...base,
      categoryId: "wizytowki",
      categoryLabel: "Wizytówki",
      prefix: "wizytowki-85x55-none-",
      probeKey: "wizytowki-85x55-none-60szt",
    });
    expect(text(placement)).toEqual({
      text: "Dodano do cennika. Sprawdź wynik w kalkulatorze.",
      blocks: false,
    });
  });
});
