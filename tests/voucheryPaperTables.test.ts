import { afterEach, beforeEach, describe, it, expect } from "vitest";
import {
  parseVoucheryPaperVariant,
  isVoucheryPaperTableProduct,
  getVoucheryVariantPoints,
} from "../src/core/voucheryPaperTables";
import {
  setPrice,
  setVariantDefinitions,
  type VariantDefinition,
} from "../src/services/priceService";

describe("parseVoucheryPaperVariant", () => {
  it("Material 350g + Rozmiar A6 => A6 kreda_350 (gola gramatura = kreda)", () => {
    expect(
      parseVoucheryPaperVariant({ materialSizeOptions: [{ material: "350g", size: "A6" }] })
    ).toEqual({ format: "A6", paper: "kreda_350" });
  });

  it("Material kreda 250g => kreda_250", () => {
    expect(
      parseVoucheryPaperVariant({ materialSizeOptions: [{ material: "kreda 250g", size: "a5" }] })
    ).toEqual({ format: "A5", paper: "kreda_250" });
  });

  it("Material satyna 250g => satyna_250", () => {
    expect(
      parseVoucheryPaperVariant({ materialSizeOptions: [{ material: "satyna 250g", size: "dl" }] })
    ).toEqual({ format: "DL", paper: "satyna_250" });
  });

  it("Material Modigliani => modigliani", () => {
    expect(
      parseVoucheryPaperVariant({ materialSizeOptions: [{ material: "Modigliani", size: "a4" }] })
    ).toEqual({ format: "A4", paper: "modigliani" });
  });

  it("pola puste + nazwa Voucher 350g (A6) => A6 kreda_350 (etykieta uzupelnia puste pola)", () => {
    expect(
      parseVoucheryPaperVariant({
        materialSizeOptions: [{ material: "", size: "" }],
        subgroupLabel: "Voucher 350g (A6)",
      })
    ).toEqual({ format: "A6", paper: "kreda_350" });
  });

  it("rozmiar pusty + brak formatu w nazwie => A4 (domyslny format)", () => {
    expect(
      parseVoucheryPaperVariant({
        materialSizeOptions: [{ material: "350g", size: "" }],
        subgroupLabel: "Voucher 350g",
      })
    ).toEqual({ format: "A4", paper: "kreda_350" });
  });

  it("rozmiar A3 => null (A3 nie istnieje w Voucherach)", () => {
    expect(
      parseVoucheryPaperVariant({ materialSizeOptions: [{ material: "350g", size: "a3" }] })
    ).toBeNull();
  });

  it("gramatura 280g (spoza zbioru) => null", () => {
    expect(
      parseVoucheryPaperVariant({ materialSizeOptions: [{ material: "kreda 280g", size: "a6" }] })
    ).toBeNull();
  });

  it("material wpisany ale nierozpoznany (280g) NIE bierze papieru z nazwy => null", () => {
    expect(
      parseVoucheryPaperVariant({
        materialSizeOptions: [{ material: "kreda 280g", size: "a6" }],
        subgroupLabel: "Voucher 350g (A6)",
      })
    ).toBeNull();
  });

  it("dwustronne w nazwie => null (grupy sa jednostronne)", () => {
    expect(
      parseVoucheryPaperVariant({
        materialSizeOptions: [{ material: "350g", size: "a6" }],
        subgroupLabel: "Voucher 350g A6 dwustronne",
      })
    ).toBeNull();
  });

  it("gole kreda bez gramatury => null", () => {
    expect(
      parseVoucheryPaperVariant({ materialSizeOptions: [{ material: "kreda", size: "a4" }] })
    ).toBeNull();
  });

  it("brak materialu i brak papieru w etykiecie => null", () => {
    expect(parseVoucheryPaperVariant({ subgroupLabel: "Cos bez papieru" })).toBeNull();
  });
});

describe("isVoucheryPaperTableProduct", () => {
  const base = { categoryId: "vouchery", calcType: "interpolated" as const };

  it("vouchery + interpolated + poprawny papier/format => true", () => {
    expect(
      isVoucheryPaperTableProduct({
        ...base,
        materialSizeOptions: [{ material: "350g", size: "a6" }],
      })
    ).toBe(true);
  });

  it("inna kategoria => false", () => {
    expect(
      isVoucheryPaperTableProduct({
        ...base,
        categoryId: "dyplomy",
        materialSizeOptions: [{ material: "350g", size: "a6" }],
      })
    ).toBe(false);
  });

  it("calcType inny niz interpolated => false", () => {
    expect(
      isVoucheryPaperTableProduct({
        ...base,
        calcType: "flat-per-unit",
        materialSizeOptions: [{ material: "350g", size: "a6" }],
      })
    ).toBe(false);
  });

  it("wiecej niz jedna materialSizeOption => false", () => {
    expect(
      isVoucheryPaperTableProduct({
        ...base,
        materialSizeOptions: [
          { material: "350g", size: "a6" },
          { material: "250g", size: "a5" },
        ],
      })
    ).toBe(false);
  });

  it("niedopasowany papier (A3) => false", () => {
    expect(
      isVoucheryPaperTableProduct({
        ...base,
        materialSizeOptions: [{ material: "350g", size: "a3" }],
      })
    ).toBe(false);
  });
});

describe("getVoucheryVariantPoints", () => {
  const mockStorage: Record<string, string> = {};

  function variant(partial: Partial<VariantDefinition> & { key: string }): VariantDefinition {
    const now = "2026-12-01T00:00:00.000Z";
    return {
      categoryId: "vouchery",
      subcategoryPrefix: partial.key,
      subgroupLabel: "",
      label: "",
      legend: "",
      calcScheme: "interpolated",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
      ...partial,
    };
  }

  beforeEach(() => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
    (globalThis as any).localStorage = {
      getItem: (k: string) => mockStorage[k] ?? null,
      setItem: (k: string, v: string) => {
        mockStorage[k] = v;
      },
      removeItem: (k: string) => {
        delete mockStorage[k];
      },
    };
  });

  afterEach(() => {
    setVariantDefinitions([]);
    delete (globalThis as any).localStorage;
  });

  function setup(variants: VariantDefinition[], prices: Record<string, number | null>): void {
    setVariantDefinitions(variants);
    setPrice("defaultPrices", prices as Record<string, number>);
  }

  it("zwraca posortowane punkty >0 dla dopasowanej pary format x papier", () => {
    const prefix = "vouchery-a6-kreda350-";
    setup(
      [
        variant({
          key: `${prefix}10`,
          subcategoryPrefix: prefix,
          subgroupLabel: "Voucher 350g (A6)",
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
        variant({
          key: `${prefix}5`,
          subcategoryPrefix: prefix,
          subgroupLabel: "Voucher 350g (A6)",
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
      ],
      { [`${prefix}5`]: 37, [`${prefix}10`]: 43 }
    );
    expect(getVoucheryVariantPoints("A6", "kreda_350")).toEqual([
      { qty: 5, price: 37 },
      { qty: 10, price: 43 },
    ]);
  });

  it("pomija ceny <=0 (D-102)", () => {
    const prefix = "vouchery-a6-kreda350-";
    setup(
      [
        variant({
          key: `${prefix}5`,
          subcategoryPrefix: prefix,
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
        variant({
          key: `${prefix}10`,
          subcategoryPrefix: prefix,
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
      ],
      { [`${prefix}5`]: 0, [`${prefix}10`]: 43 }
    );
    expect(getVoucheryVariantPoints("A6", "kreda_350")).toEqual([{ qty: 10, price: 43 }]);
  });

  it("pomija klucz ze znacznikiem usuniecia __deleted__ (D-216)", () => {
    const prefix = "vouchery-a6-kreda350-";
    setVariantDefinitions([
      variant({
        key: `${prefix}5`,
        subcategoryPrefix: prefix,
        materialSizeOptions: [{ material: "350g", size: "a6" }],
      }),
      variant({
        key: `${prefix}10`,
        subcategoryPrefix: prefix,
        materialSizeOptions: [{ material: "350g", size: "a6" }],
      }),
    ]);
    // Cena nadal w mapie, ale znacznik __deleted__ wycina klucz z getDefaultPricesMap.
    setPrice("defaultPrices", {
      [`${prefix}5`]: 37,
      [`${prefix}10`]: 43,
      [`__deleted__${prefix}5`]: 1,
    } as Record<string, number>);
    expect(getVoucheryVariantPoints("A6", "kreda_350")).toEqual([{ qty: 10, price: 43 }]);
  });

  it("nie miesza par: inny format / inny papier nie wchodzi do wyniku", () => {
    const a6 = "vouchery-a6-kreda350-";
    const a5 = "vouchery-a5-kreda350-";
    setup(
      [
        variant({
          key: `${a6}10`,
          subcategoryPrefix: a6,
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
        variant({
          key: `${a5}10`,
          subcategoryPrefix: a5,
          materialSizeOptions: [{ material: "350g", size: "a5" }],
        }),
      ],
      { [`${a6}10`]: 43, [`${a5}10`]: 99 }
    );
    expect(getVoucheryVariantPoints("A6", "kreda_350")).toEqual([{ qty: 10, price: 43 }]);
  });

  it("dwie grupy tej samej pary: punkty scalone, przy tej samej ilosci wygrywa nizszy sortOrder", () => {
    const a = "vouchery-a6-kreda350-a-";
    const b = "vouchery-a6-kreda350-b-";
    setup(
      [
        variant({
          key: `${a}10`,
          subcategoryPrefix: a,
          subgroupSortOrder: 1,
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
        variant({
          key: `${a}20`,
          subcategoryPrefix: a,
          subgroupSortOrder: 1,
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
        variant({
          key: `${b}10`,
          subcategoryPrefix: b,
          subgroupSortOrder: 5,
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
        variant({
          key: `${b}40`,
          subcategoryPrefix: b,
          subgroupSortOrder: 5,
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
      ],
      { [`${a}10`]: 43, [`${a}20`]: 49, [`${b}10`]: 999, [`${b}40`]: 64 }
    );
    // qty 10 obecne w obu — wygrywa grupa a (sortOrder 1) => 43, nie 999.
    expect(getVoucheryVariantPoints("A6", "kreda_350")).toEqual([
      { qty: 10, price: 43 },
      { qty: 20, price: 49 },
      { qty: 40, price: 64 },
    ]);
  });

  it("grupa ukryta w kalkulatorze nie wchodzi do punktow", () => {
    const prefix = "vouchery-a6-kreda350-";
    setup(
      [
        variant({
          key: `${prefix}10`,
          subcategoryPrefix: prefix,
          visibleInCalculator: false,
          materialSizeOptions: [{ material: "350g", size: "a6" }],
        }),
      ],
      { [`${prefix}10`]: 43 }
    );
    expect(getVoucheryVariantPoints("A6", "kreda_350")).toEqual([]);
  });
});
