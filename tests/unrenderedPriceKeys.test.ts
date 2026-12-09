import { describe, it, expect } from "vitest";
import { computeUnrenderedDeletableKeys } from "../src/core/unrenderedPriceKeys";
import { getFactoryDefaultPriceKeys } from "../src/core/orphanedPriceKeys";
import { filterPlakatyA4A3SettingsKeys, sortCadCategoryKeys } from "../src/ui/views/ustawienia";
import { buildSurchargeAssignmentKey } from "../src/core/dynamicSurcharges";
import { classifyVariantsIntoProducts } from "../src/core/productModel";
import type { VariantDefinition } from "../src/services/priceService";

const MALY_CANON_GENERIC = "plakaty-maly-canon-margin-170-ekonomiczne-a4-130g-10-szt";
const MALY_CANON_FORMAT = "plakaty-maly-canon-margin-170-A4-130g-10";
const DUZY_CANON = "plakaty-duzy-canon-a4-200-kreda-200-10";

describe("filterPlakatyA4A3SettingsKeys — mechanizm render-nowhere", () => {
  it("wycina ogólny klucz maly-canon (bez wielkiego -A4-/-A3-)", () => {
    expect(filterPlakatyA4A3SettingsKeys([MALY_CANON_GENERIC])).toEqual([]);
  });

  it("zostawia maly-canon z jawnym formatem -A4-/-A3-", () => {
    expect(filterPlakatyA4A3SettingsKeys([MALY_CANON_FORMAT])).toEqual([MALY_CANON_FORMAT]);
    expect(filterPlakatyA4A3SettingsKeys(["plakaty-maly-canon-no-margin-200-A3-200g-20"])).toEqual([
      "plakaty-maly-canon-no-margin-200-A3-200g-20",
    ]);
  });

  it("nie dotyka kluczy spoza maly-canon", () => {
    expect(filterPlakatyA4A3SettingsKeys([DUZY_CANON, "solwent-115g-1"])).toEqual([
      DUZY_CANON,
      "solwent-115g-1",
    ]);
  });

  describe("2. argument sellableLegacyKeys (D-208: Plakaty ekonomiczne legacy, ale sprzedawalne)", () => {
    const LEGACY_PREFIX = "plakaty-maly-canon-margin-170-ekonomiczne-z-marginesem-a4-130g-10-szt-";

    function legacyVariant(qty: string): VariantDefinition {
      const now = "2026-12-01T00:00:00.000Z";
      return {
        key: `${LEGACY_PREFIX}${qty}`,
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: LEGACY_PREFIX,
        subgroupLabel: "Plakaty ekonomiczne A4",
        label: `${qty} szt.`,
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
        calcScheme: "interpolated",
      };
    }

    it("sufiks czysto numeryczny → classifyVariantsIntoProducts migruje go (sprzedawalny)", () => {
      const variants = [legacyVariant("1"), legacyVariant("2"), legacyVariant("5")];
      const prices = {
        [`${LEGACY_PREFIX}1`]: 10,
        [`${LEGACY_PREFIX}2`]: 18,
        [`${LEGACY_PREFIX}5`]: 40,
      };
      const report = classifyVariantsIntoProducts(variants, prices);
      expect(report.needsReview).toHaveLength(0);
      expect(report.migrated).toHaveLength(1);
      const sellable = new Set(report.migrated[0].entries.map((e) => e.key));
      expect(sellable.has(`${LEGACY_PREFIX}5`)).toBe(true);

      // Bez 2. argumentu — stare zachowanie (wycięty, jak dotąd).
      expect(filterPlakatyA4A3SettingsKeys([`${LEGACY_PREFIX}5`])).toEqual([]);
      // Z 2. argumentem (sprzedawalny) — zostaje, renderuje się pod swoją podgrupą.
      expect(filterPlakatyA4A3SettingsKeys([`${LEGACY_PREFIX}5`], sellable)).toEqual([
        `${LEGACY_PREFIX}5`,
      ]);
    });

    it("martwy klucz z sufiksem nie-numerycznym (np. '-10-szt') → needsReview, NIE sprzedawalny", () => {
      const deadKey = `${LEGACY_PREFIX}10-szt`;
      const deadVariant: VariantDefinition = {
        ...legacyVariant("1"),
        key: deadKey,
      };
      const report = classifyVariantsIntoProducts([deadVariant], { [deadKey]: 85 });
      expect(report.migrated).toHaveLength(0);
      expect(report.needsReview).toHaveLength(1);
      const sellable = new Set(report.migrated.flatMap((p) => p.entries.map((e) => e.key)));
      expect(sellable.has(deadKey)).toBe(false);
      // Martwy klucz: nawet z (puustym) sellable setem, nadal wycięty → "Pozycje bez zakładki".
      expect(filterPlakatyA4A3SettingsKeys([deadKey], sellable)).toEqual([]);
    });
  });
});

describe("computeUnrenderedDeletableKeys", () => {
  const factory = new Set<string>(["plakaty-duzy-canon-a4-200-kreda-200-10", "solwent-115g-1"]);

  it("flaguje klucz ceny renderowany w żadnej zakładce", () => {
    const rendered = new Set<string>([DUZY_CANON]);
    const out = computeUnrenderedDeletableKeys(
      [DUZY_CANON, MALY_CANON_GENERIC],
      [],
      rendered,
      factory
    );
    expect(out).toEqual([MALY_CANON_GENERIC]);
  });

  it("flaguje wariant bez ceny, jeśli nie renderuje się nigdzie", () => {
    const variantOnly = "plakaty-maly-canon-margin-200-ekonomiczne-a4-130g-20-szt";
    const out = computeUnrenderedDeletableKeys([], [variantOnly], new Set(), new Set());
    expect(out).toEqual([variantOnly]);
  });

  it("NIE flaguje kluczy fabrycznych (prices.json nietknięty)", () => {
    const out = computeUnrenderedDeletableKeys(
      ["plakaty-duzy-canon-a4-200-kreda-200-10", "solwent-115g-1"],
      [],
      new Set(),
      factory
    );
    expect(out).toEqual([]);
  });

  it("NIE flaguje kluczy renderowanych (kreda/satyna/sąsiedzi nietknięci)", () => {
    const rendered = new Set<string>([
      "plakaty-duzy-canon-a4-200-satyna-200-50",
      "plakaty-duzy-canon-a3-170-kreda-130-170-100",
    ]);
    const out = computeUnrenderedDeletableKeys(
      [
        "plakaty-duzy-canon-a4-200-satyna-200-50",
        "plakaty-duzy-canon-a3-170-kreda-130-170-100",
        MALY_CANON_GENERIC,
      ],
      [],
      rendered,
      new Set()
    );
    expect(out).toEqual([MALY_CANON_GENERIC]);
  });

  it("usunięcie JEDNEGO klucza nie rusza innego nierenderowanego sąsiada", () => {
    const a = "plakaty-maly-canon-margin-170-ekonomiczne-a4-130g-10-szt";
    const b = "plakaty-maly-canon-no-margin-200-ekonomiczne-a4-130g-20-szt";
    const before = computeUnrenderedDeletableKeys([a, b], [], new Set(), new Set());
    expect(before).toEqual([a, b].sort((x, y) => x.localeCompare(y)));
    // symulacja delete a: znika z kandydatów → b nietknięty
    const after = computeUnrenderedDeletableKeys([b], [], new Set(), new Set());
    expect(after).toEqual([b]);
  });

  it("deduplikuje klucz obecny i w cenach, i w wariantach", () => {
    const out = computeUnrenderedDeletableKeys(
      [MALY_CANON_GENERIC],
      [MALY_CANON_GENERIC],
      new Set(),
      new Set()
    );
    expect(out).toEqual([MALY_CANON_GENERIC]);
  });

  it("idempotentny i posortowany", () => {
    const keys = ["b-key", "a-key", "c-key"];
    const out = computeUnrenderedDeletableKeys(keys, [], new Set(), new Set());
    expect(out).toEqual(["a-key", "b-key", "c-key"]);
    expect(computeUnrenderedDeletableKeys(keys, [], new Set(), new Set())).toEqual(out);
  });

  it("dopłata globalna (__surcharge__*) bez wpisu w `rendered` fałszywie wygląda na nierenderowaną", () => {
    // Reprodukcja bugu: __surcharge__{id} to wariant BEZ odpowiadającego
    // wpisu w `prices` (sama stawka żyje osobno pod modifier-dyn-{id}), więc
    // getCategoryKeys() (skanujące wyłącznie Object.keys(prices)) nigdy go
    // nie dodaje do `rendered` — mimo że dopłata ma własną, osiągalną sekcję
    // zarządzania w Ustawieniach ("Dopłaty globalne").
    const surchargeKey = buildSurchargeAssignmentKey("dwustronne");
    const out = computeUnrenderedDeletableKeys([], [surchargeKey], new Set(), new Set());
    expect(out).toEqual([surchargeKey]);
  });

  it("dopłata globalna NIE jest flagowana, gdy renderUnrenderedSection dolicza __surcharge__* do `rendered` (fix)", () => {
    const surchargeKey = buildSurchargeAssignmentKey("dwustronne");
    const rendered = new Set<string>([surchargeKey]);
    const out = computeUnrenderedDeletableKeys([], [surchargeKey], rendered, new Set());
    expect(out).toEqual([]);
  });

  it("próg Dyplomów Eko z pustą ceną (brak wpisu w prices po applyCatalogState) fałszywie wygląda na nierenderowany", () => {
    // Reprodukcja bugu: VariantDefinition "dyplomy-eko-A4-qty-77" istnieje
    // (próg dodany w kreatorze), ale po scaleniu z arkuszem GAS
    // (applyCatalogState, src/services/catalogSync.ts) brak ceny = brak
    // klucza w `prices` — getCategoryKeys (skanujące wyłącznie
    // Object.keys(prices)) nigdy go nie dodaje do `rendered`, mimo że klucz
    // realnie matchuje kategorię "Dyplomy Ekonomiczny" po samym stringu.
    const ekoKey = "dyplomy-eko-A4-qty-77";
    const out = computeUnrenderedDeletableKeys([], [ekoKey], new Set(), new Set());
    expect(out).toEqual([ekoKey]);
  });

  it("próg Dyplomów Eko z pustą ceną NIE jest flagowany, gdy renderUnrenderedSection dolicza warianty matchujące kategorię do `rendered` (fix)", () => {
    const ekoKey = "dyplomy-eko-A4-qty-77";
    const rendered = new Set<string>([ekoKey]);
    const out = computeUnrenderedDeletableKeys([], [ekoKey], rendered, new Set());
    expect(out).toEqual([]);
  });
});

describe("guard data-loss: sort kategorii nie dropuje kluczy", () => {
  it("sortCadCategoryKeys zachowuje WSZYSTKIE klucze (też dynamiczny format spoza listy)", () => {
    const input = [
      "druk-cad-kolor-fmt-a0",
      "druk-cad-kolor-fmt-a1",
      "druk-cad-dynfmt-xyz-mb", // dynamiczny, żywy klucz spoza CAD_SETTINGS_ORDER
      "cad-skanowanie",
    ];
    const out = sortCadCategoryKeys(input);
    expect(out).toHaveLength(input.length);
    expect([...out].sort()).toEqual([...input].sort());
  });
});

describe("getFactoryDefaultPriceKeys", () => {
  it("nie zawiera maly-canon (martwy klucz, nie fabryczny)", () => {
    const factoryKeys = getFactoryDefaultPriceKeys();
    const hasMalyCanon = [...factoryKeys].some((k) => k.startsWith("plakaty-maly-canon-"));
    expect(hasMalyCanon).toBe(false);
  });
});
