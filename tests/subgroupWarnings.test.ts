import { describe, it, expect } from "vitest";
import { classifyVariantsIntoProducts } from "../src/core/productModel";
import { getFactoryDefaultPricesMap } from "../src/core/orphanedPriceKeys";
import { buildSurchargeVariant } from "../src/core/dynamicSurcharges";
import {
  filterSubgroupWarnings,
  formatSubgroupWarningHeadline,
  describeSubgroupProblem,
  type SubgroupWarningContext,
} from "../src/core/subgroupWarnings";
import { getNativePrefixValues } from "../src/ui/views/ustawienia";
import type { VariantDefinition } from "../src/services/priceService";

function makeVariant(overrides: Partial<VariantDefinition>): VariantDefinition {
  return {
    key: "cat-prefix-10",
    categoryId: "cat",
    subcategoryPrefix: "cat-prefix-",
    subgroupLabel: "Grupa",
    label: "Wariant",
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

/** Wpis rejestru, jaki zostawia kreator przy dodaniu progu do natywnej grupy (bez calcScheme). */
function nativeTier(categoryId: string, subcategoryPrefix: string, key: string): VariantDefinition {
  return makeVariant({ key, categoryId, subcategoryPrefix, subgroupLabel: "", label: key });
}

// Odtworzenie 18 klastrów z żywego ostrzeżenia (prefiksy z diagnozy; klucze
// reprezentatywne — kształt, jaki buduje kreator przez buildQuantityKey).
const PLAKATY_EKO_PREFIX = "plakaty-a4-a3-plakaty-ekonomiczne-a4-";
function liveRegistry(): VariantDefinition[] {
  const out: VariantDefinition[] = [
    nativeTier("dyplomy", "dyplomy-qty-", "dyplomy-qty-7777"),
    buildSurchargeVariant("e2e-doplata", "Dopłata", ["ulotki"]),
    nativeTier("wizytowki", "wizytowki-85x55-matt_gloss-", "wizytowki-85x55-matt_gloss-7777szt"),
    nativeTier("wizytowki", "wizytowki-90x50-softtouch-", "wizytowki-90x50-softtouch-7777szt"),
    nativeTier("wlepki", "wlepki-standard-folia-", "wlepki-standard-folia-1-5"),
    nativeTier("wlepki", "wlepki-standard-folia-", "wlepki-standard-folia-6-25"),
    nativeTier("wycinanie-folii", "wycinanie-folii-kolorowa", "wycinanie-folii-kolorowa"),
    nativeTier("wycinanie-folii", "wycinanie-folii-kolorowa", "wycinanie-folii-kolorowa-ponizej"),
    nativeTier("vouchery", "vouchery-jed-", "vouchery-7777-jed"),
    makeVariant({
      key: `${PLAKATY_EKO_PREFIX}10`,
      categoryId: "plakaty-a4-a3",
      subcategoryPrefix: PLAKATY_EKO_PREFIX,
      subgroupLabel: "Plakaty ekonomiczne A4",
      label: "10 szt",
    }),
    makeVariant({
      key: `${PLAKATY_EKO_PREFIX}20`,
      categoryId: "plakaty-a4-a3",
      subcategoryPrefix: PLAKATY_EKO_PREFIX,
      subgroupLabel: "Plakaty eko A4",
      label: "20 szt",
      visibleInCalculator: false,
    }),
  ];
  for (const side of ["dwu", "jed"]) {
    for (const fmt of ["a5", "a6", "dl"]) {
      out.push(nativeTier("ulotki", `ulotki-${side}-${fmt}-`, `ulotki-${side}-${fmt}-7777`));
    }
  }
  for (const sides of ["double", "single"]) {
    for (const fold of ["normal", "skladane"]) {
      const prefix = `zaproszenia-a6-${sides}-${fold}-`;
      out.push(nativeTier("zaproszenia", prefix, `${prefix}7777`));
    }
  }
  return out;
}

function realContext(variants: VariantDefinition[]): SubgroupWarningContext {
  return {
    variants,
    factoryPrices: getFactoryDefaultPricesMap(),
    isNativePrefix: (categoryId, prefix) => getNativePrefixValues(categoryId).includes(prefix),
  };
}

function warningsFor(variants: VariantDefinition[]) {
  const report = classifyVariantsIntoProducts(variants, {});
  return { report, warnings: filterSubgroupWarnings(report, realContext(variants)) };
}

describe("filterSubgroupWarnings — 18 klastrów z żywego ostrzeżenia", () => {
  it("odtwarza raport 16 pominiętych + 2 do przeglądu", () => {
    const { report } = warningsFor(liveRegistry());
    expect(report.skipped).toHaveLength(16);
    expect(report.needsReview.map((c) => c.subcategoryPrefix).sort()).toEqual([
      PLAKATY_EKO_PREFIX,
      "vouchery-jed-",
    ]);
  });

  it("(a) zostaje tylko realny problem: podgrupa Plakatów ekonomicznych A4", () => {
    const { warnings } = warningsFor(liveRegistry());
    expect(warnings).toHaveLength(1);
    const [w] = warnings;
    expect(w.categoryId).toBe("plakaty-a4-a3");
    expect(w.subcategoryPrefix).toBe(PLAKATY_EKO_PREFIX);
    expect(w.keys).toEqual([
      {
        key: `${PLAKATY_EKO_PREFIX}10`,
        label: "10 szt",
        subgroupLabel: "Plakaty ekonomiczne A4",
        visibleInCalculator: true,
      },
      {
        key: `${PLAKATY_EKO_PREFIX}20`,
        label: "20 szt",
        subgroupLabel: "Plakaty eko A4",
        visibleInCalculator: false,
      },
    ]);
    expect(w.problem).toBe(
      "2 progi tej podgrupy mają różne nazwy podgrupy i różną widoczność w kalkulatorze, więc kalkulator jej nie pokazuje."
    );
    expect(w.action).toContain("ujednolić nazwę i widoczność");
  });

  it("(b) martwy klucz z natywnym prefiksem, którego kalkulator nie czyta, zostaje", () => {
    const dead = nativeTier("dyplomy", "dyplomy-qty-", "dyplomy-qty-abc");
    const { warnings } = warningsFor([dead]);
    expect(warnings.map((w) => w.subcategoryPrefix)).toEqual(["dyplomy-qty-"]);
    expect(warnings[0].problem).toContain("Kalkulator nie czyta");
  });

  it("(b) dopisany, niefabryczny próg Wlepek standard folia zostaje (kalkulator czyta tylko fabryczne progi)", () => {
    const variants = [
      nativeTier("wlepki", "wlepki-standard-folia-", "wlepki-standard-folia-1-5"),
      nativeTier("wlepki", "wlepki-standard-folia-", "wlepki-standard-folia-999"),
    ];
    const { warnings } = warningsFor(variants);
    expect(warnings.map((w) => w.subcategoryPrefix)).toEqual(["wlepki-standard-folia-"]);
  });

  it("(b) dopisany zakres m² w natywnej grupie Wlepek nie daje ostrzeżenia", () => {
    const variants = [
      nativeTier("wlepki", "wlepki-standard-folia-", "wlepki-standard-folia-1-5"),
      nativeTier("wlepki", "wlepki-standard-folia-", "wlepki-standard-folia-6-10"),
      nativeTier("wlepki", "wlepki-polipropylen-", "wlepki-polipropylen-30+"),
    ];
    const { warnings } = warningsFor(variants);
    expect(warnings).toEqual([]);
  });

  it("(b) martwy zakres m² Wlepek (od 0 albo odwrócony) zostaje w ostrzeżeniu", () => {
    for (const key of ["wlepki-standard-folia-0-5", "wlepki-standard-folia-5-5"]) {
      const { warnings } = warningsFor([
        nativeTier("wlepki", "wlepki-standard-folia-", "wlepki-standard-folia-1-5"),
        nativeTier("wlepki", "wlepki-standard-folia-", key),
      ]);
      expect(
        warnings.map((w) => w.subcategoryPrefix),
        key
      ).toEqual(["wlepki-standard-folia-"]);
    }
  });

  it("(b) klaster needs-review Voucherów z kluczem spoza formatu bazowego zostaje", () => {
    const variants = [
      nativeTier("vouchery", "vouchery-jed-", "vouchery-7777-jed"),
      nativeTier("vouchery", "vouchery-jed-", "vouchery-jed-x"),
    ];
    const { report, warnings } = warningsFor(variants);
    expect(report.needsReview).toHaveLength(1);
    expect(warnings).toHaveLength(1);
  });

  // Natywne prefiksy, których kalkulator NIE scala nowej ilości: Solwent i
  // Plakaty WF czytają tylko istniejące progi/formaty (overrideTiersWithStoredPrices,
  // klucz formatu w plakaty.ts), banner — klucz z etykiety złożonej z cyfr.
  it.each([
    ["solwent", "solwent-115g-", "solwent-115g-7777"],
    ["plakaty-wf", "plakaty-format-120g-formatowe-", "plakaty-format-120g-formatowe-5"],
    ["banner", "banner-powlekany-", "banner-powlekany-100"],
  ])("(b) %s: próg z samą liczbą pod natywnym prefiksem zostaje", (categoryId, prefix, key) => {
    const { report, warnings } = warningsFor([nativeTier(categoryId, prefix, key)]);
    expect(report.skipped.map((c) => c.subcategoryPrefix)).toEqual([prefix]);
    expect(warnings.map((w) => w.subcategoryPrefix)).toEqual([prefix]);
  });

  it("(b) same klucze fabryczne w kategorii bez testu odczytu (banner) zostają", () => {
    const factory = getFactoryDefaultPricesMap();
    const keys = ["banner-powlekany-1-25", "banner-powlekany-26-50"];
    for (const key of keys)
      expect(Object.prototype.hasOwnProperty.call(factory, key), key).toBe(true);
    const variants = keys.map((key) => nativeTier("banner", "banner-powlekany-", key));
    const { report, warnings } = warningsFor(variants);
    // Klaster pominięty (skipped) — o jego losie decyduje wyłącznie sygnał fabryczny.
    expect(report.skipped.map((c) => c.subcategoryPrefix)).toEqual(["banner-powlekany-"]);
    expect(warnings.map((w) => w.subcategoryPrefix)).toEqual(["banner-powlekany-"]);
  });

  it("(c) prawdziwa podgrupa custom z błędem zostaje", () => {
    const variants = [
      makeVariant({
        key: "ulotki-moja-podgrupa-10",
        categoryId: "ulotki",
        subcategoryPrefix: "ulotki-moja-podgrupa-",
        subgroupLabel: "Moja podgrupa",
      }),
    ];
    const { warnings } = warningsFor(variants);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].subgroupLabel).toBe("Moja podgrupa");
  });

  it("czysty rejestr → brak ostrzeżeń", () => {
    expect(warningsFor([]).warnings).toEqual([]);
  });

  it("wynik nie zależy od kolejności wejścia", () => {
    const reg = liveRegistry();
    expect(warningsFor([...reg].reverse()).warnings).toEqual(warningsFor(reg).warnings);
  });
});

describe("getNativePrefixValues — tylko natywne opcje kreatora", () => {
  it("nie zwraca opcji „Nowa, niezależna podkategoria…”", () => {
    expect(getNativePrefixValues("ulotki")).not.toContain("__custom_prefix__");
    expect(getNativePrefixValues("ulotki")).toContain("ulotki-jed-a5-");
    expect(getNativePrefixValues("vouchery")).toContain("vouchery-jed-");
    // Testy (b) Solwent/Plakaty WF/banner mają sens tylko, gdy prefiks jest natywny.
    expect(getNativePrefixValues("solwent")).toContain("solwent-115g-");
    expect(getNativePrefixValues("plakaty-wf")).toContain("plakaty-format-120g-formatowe-");
    expect(getNativePrefixValues("banner")).toContain("banner-powlekany-");
    expect(getNativePrefixValues("wlepki")).toEqual([
      "wlepki-szt-papier-sra3-",
      "wlepki-szt-folia-sra3-",
      "wlepki-szt-plotowane-papier-",
      "wlepki-szt-plotowane-folia-",
      "wlepki-obrys-folia-",
      "wlepki-polipropylen-",
      "wlepki-standard-folia-",
    ]);
    expect(getNativePrefixValues("nieistniejaca")).toEqual([]);
  });
});

describe("opisy po polsku", () => {
  it.each([
    [1, "⚠️ 1 podgrupa wymaga uwagi"],
    [2, "⚠️ 2 podgrupy wymagają uwagi"],
    [4, "⚠️ 4 podgrupy wymagają uwagi"],
    [5, "⚠️ 5 podgrup wymaga uwagi"],
    [12, "⚠️ 12 podgrup wymaga uwagi"],
    [22, "⚠️ 22 podgrupy wymagają uwagi"],
  ])("nagłówek dla %i", (n, text) => {
    expect(formatSubgroupWarningHeadline(n)).toBe(text);
  });

  // Każdy powód z classifyVariantsIntoProducts ma własny polski opis — zmiana
  // angielskiego tekstu w klasyfikatorze wyjdzie tutaj, nie u klientki.
  it("każdy znany powód klasyfikatora ma polski opis (nie tekst zastępczy)", () => {
    const fallback = describeSubgroupProblem("skipped", "nieznany powód", []).problem;
    const reg: VariantDefinition[] = [
      makeVariant({ key: "x-1", categoryId: "ulotki", subcategoryPrefix: "" }),
      makeVariant({ key: "zly-1", categoryId: "ulotki", subcategoryPrefix: "ulotki-a-" }),
      makeVariant({
        key: "ulotki-b-1",
        categoryId: "ulotki",
        subcategoryPrefix: "ulotki-b-",
        calcScheme: "interpolated",
      }),
      makeVariant({
        key: "ulotki-b-2",
        categoryId: "ulotki",
        subcategoryPrefix: "ulotki-b-",
        calcScheme: "flat-rate",
      }),
      makeVariant({
        key: "ulotki-c-1",
        categoryId: "ulotki",
        subcategoryPrefix: "ulotki-c-",
        priceFormula: {
          baseCategoryId: "ulotki",
          basePrefix: "ulotki-jed-a5-",
          op: "percent",
          value: 10,
        },
      }),
      makeVariant({ key: "ulotki-c-2", categoryId: "ulotki", subcategoryPrefix: "ulotki-c-" }),
      makeVariant({
        key: "plakaty-d-x",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-d-",
      }),
      makeVariant({
        key: "plakaty-e-1",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-e-",
        subgroupLabel: "A",
      }),
      makeVariant({
        key: "plakaty-e-2",
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: "plakaty-e-",
        subgroupLabel: "B",
      }),
      makeVariant({ key: "ulotki-f-1", categoryId: "ulotki", subcategoryPrefix: "ulotki-f-" }),
    ];
    const report = classifyVariantsIntoProducts(reg, {});
    const all = [
      ...report.skipped.map((c) => ({ kind: "skipped" as const, reason: c.reason })),
      ...report.needsReview.map((c) => ({ kind: "needs-review" as const, reason: c.reason })),
    ];
    // 7 różnych powodów: pusty prefiks, brak calcScheme, zły prefiks klucza,
    // sprzeczny calcScheme, sprzeczny priceFormula, sufiks nie-liczba, różne etykiety.
    expect(new Set(all.map((a) => a.reason)).size).toBe(7);
    for (const { kind, reason } of all) {
      expect(describeSubgroupProblem(kind, reason, []).problem, reason).not.toBe(fallback);
    }
  });
});
