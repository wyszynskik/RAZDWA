import { describe, it, expect } from "vitest";
import fixture from "./fixtures/plakaty-ekonomiczne-legacy-cleanup.synthetic.json";
import {
  planCleanup,
  assertScope,
  CONFIRMED_QTYS,
  buildLegacyKey,
  buildCleanKey,
  LEGACY_PREFIX,
  LEGACY_CATEGORY_ID,
  B_PREFIX,
  B_CATEGORY_ID,
  B_SUBGROUP_LABEL,
  type CatalogState,
} from "../src/core/migrations/plakatyEkonomiczneLegacyPrefixCleanup";
import type { VariantDefinition } from "../src/services/priceService";

/**
 * Fixture syntetyczny (tests/fixtures/plakaty-ekonomiczne-legacy-cleanup.synthetic.json)
 * — NIE jest to plik klientki. 6 progów (1,2,5,7,10,13 szt) pod LEGACY_PREFIX
 * z syntetycznymi cenami + garść neutralnych rekordów kontrolnych (inna
 * podgrupa plakaty-a4-a3, Mały Canon, usługi).
 */
function loadFixture(): CatalogState {
  const data = fixture.data as unknown as {
    prices: Record<string, number | null>;
    priceLabels: Record<string, string>;
    variants: VariantDefinition[];
    subgroups: CatalogState["subgroups"];
  };
  return {
    prices: { ...data.prices },
    priceLabels: { ...data.priceLabels },
    variants: data.variants.map((v) => ({ ...v })),
    subgroups: JSON.parse(JSON.stringify(data.subgroups)),
  };
}

const NOW = () => "2026-12-07T00:00:00.000Z";
const EXPECTED_LEGACY_KEYS = CONFIRMED_QTYS.map(buildLegacyKey);
const EXPECTED_CLEAN_KEYS = CONFIRMED_QTYS.map(buildCleanKey);

describe("plakatyEkonomiczneLegacyPrefixCleanup — preflight na fixturze", () => {
  it("fixture ma dokladnie 6 legacy wariantow pod LEGACY_PREFIX", () => {
    const before = loadFixture();
    const legacy = before.variants.filter((v) => v.subcategoryPrefix === LEGACY_PREFIX);
    expect(legacy.length).toBe(6);
    expect(legacy.map((v) => v.key).sort()).toEqual([...EXPECTED_LEGACY_KEYS].sort());
  });

  it("fixture nie zawiera jeszcze zadnego rekordu pod czystym B_PREFIX", () => {
    const before = loadFixture();
    expect(before.variants.some((v) => v.subcategoryPrefix === B_PREFIX)).toBe(false);
  });
});

describe("plakatyEkonomiczneLegacyPrefixCleanup — dry-run", () => {
  it("planCleanup zwraca ok:true i poprawny diff", () => {
    const before = loadFixture();
    const result = planCleanup(before, NOW);

    expect(result.validationReport.ok).toBe(true);
    expect(result.validationReport.issues).toEqual([]);
    expect(result.validationReport.legacyRemovalWasNoop).toBe(false);
    expect(result.validationReport.bCreationWasNoop).toBe(false);

    expect(result.diff.prices.removed.sort()).toEqual([...EXPECTED_LEGACY_KEYS].sort());
    expect(result.diff.prices.added.sort()).toEqual([...EXPECTED_CLEAN_KEYS].sort());
    expect(result.diff.prices.modified).toEqual([]);

    expect(result.diff.variants.removed.sort()).toEqual([...EXPECTED_LEGACY_KEYS].sort());
    expect(result.diff.variants.added.sort()).toEqual([...EXPECTED_CLEAN_KEYS].sort());

    expect(result.diff.subgroups.removed).toEqual([
      { categoryId: LEGACY_CATEGORY_ID, prefix: LEGACY_PREFIX },
    ]);
    expect(result.diff.subgroups.added).toEqual([{ categoryId: B_CATEGORY_ID, prefix: B_PREFIX }]);
    expect(result.diff.touchedCategories).toEqual(["plakaty-a4-a3"]);
  });

  it("scope guard nie zglasza naruszenia dla poprawnego diffu", () => {
    const before = loadFixture();
    const result = planCleanup(before, NOW);
    expect(assertScope(result.diff, EXPECTED_LEGACY_KEYS)).toBeNull();
  });
});

describe("plakatyEkonomiczneLegacyPrefixCleanup — nowe klucze maja cene null, NIE kopiuja starej", () => {
  it("kazdy nowy klucz pod B_PREFIX ma cene null (do uzupelnienia), nie wartosc z legacy", () => {
    const before = loadFixture();
    const { after } = planCleanup(before, NOW);

    for (const qty of CONFIRMED_QTYS) {
      const cleanKey = buildCleanKey(qty);
      expect(Object.prototype.hasOwnProperty.call(after.prices, cleanKey)).toBe(true);
      expect(after.prices[cleanKey]).toBeNull();
    }
  });

  it("legacy klucze i ich ceny sa fizycznie nieobecne po migracji", () => {
    const before = loadFixture();
    const { after } = planCleanup(before, NOW);

    for (const qty of CONFIRMED_QTYS) {
      const legacyKey = buildLegacyKey(qty);
      expect(Object.prototype.hasOwnProperty.call(after.prices, legacyKey)).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(after.priceLabels, legacyKey)).toBe(false);
    }
    expect(after.variants.some((v) => v.subcategoryPrefix === LEGACY_PREFIX)).toBe(false);
    expect(after.subgroups[LEGACY_CATEGORY_ID]?.[LEGACY_PREFIX]).toBeUndefined();
  });

  it("etykieta/legenda/materialSizeOptions sa skopiowane 1:1 z legacy wariantu, nie zgadywane", () => {
    const before = loadFixture();
    const { after } = planCleanup(before, NOW);

    const clean10 = after.variants.find((v) => v.key === buildCleanKey(10));
    expect(clean10).toBeDefined();
    expect(clean10?.label).toBe("10 szt.");
    expect(clean10?.materialSizeOptions).toEqual([{ material: "130", size: "A4" }]);
    expect(clean10?.categoryId).toBe(B_CATEGORY_ID);
    expect(clean10?.subcategoryPrefix).toBe(B_PREFIX);
    expect(clean10?.subgroupLabel).toBe(B_SUBGROUP_LABEL);
    expect(clean10?.calcScheme).toBe("interpolated");

    expect(after.subgroups[B_CATEGORY_ID]?.[B_PREFIX]).toEqual({
      label: B_SUBGROUP_LABEL,
      sortOrder: 0,
    });
  });

  it("cala reszta cennika (inne kategorie/produkty kontrolne) jest bit-identyczna", () => {
    const before = loadFixture();
    const { after } = planCleanup(before, NOW);

    expect(after.prices["plakaty-a4-a3-inny-kontrolny-produkt-1"]).toBe(15);
    expect(after.prices["maly-canon-kontrolny-produkt-1"]).toBe(20);
    expect(after.prices["uslugi-kontrolna-uslugą-1"]).toBe(5);
    expect(after.subgroups["maly-canon"]).toEqual(before.subgroups["maly-canon"]);
  });
});

describe("plakatyEkonomiczneLegacyPrefixCleanup — idempotencja i ochrona recznie wpisanych cen", () => {
  it("drugie uruchomienie na juz-zmigrowanym stanie jest no-opem", () => {
    const before = loadFixture();
    const first = planCleanup(before, NOW);
    expect(first.validationReport.ok).toBe(true);

    const second = planCleanup(first.after, NOW);
    expect(second.validationReport.ok).toBe(true);
    expect(second.validationReport.legacyRemovalWasNoop).toBe(true);
    expect(second.validationReport.bCreationWasNoop).toBe(true);
    expect(second.diff.prices.removed).toEqual([]);
    expect(second.diff.prices.added).toEqual([]);
    expect(second.after).toEqual(first.after);
  });

  it("ponowne uruchomienie NIGDY nie nadpisuje/zeruje ceny juz recznie wpisanej i zapisanej przez wlascicielke", () => {
    const before = loadFixture();
    const { after: migrated } = planCleanup(before, NOW);

    // Symulacja: wlascicielka wpisala i zapisala realne ceny po migracji.
    const withManualPrices: CatalogState = {
      ...migrated,
      prices: { ...migrated.prices, [buildCleanKey(10)]: 58, [buildCleanKey(1)]: 12 },
    };

    const second = planCleanup(withManualPrices, NOW);
    expect(second.validationReport.ok).toBe(true);
    expect(second.validationReport.bCreationWasNoop).toBe(true);
    // no-op dla B: after.prices pozostaje DOKLADNIE tym, co bylo przekazane —
    // reczne ceny nie zostaly tkniete/wyzerowane.
    expect(second.after.prices[buildCleanKey(10)]).toBe(58);
    expect(second.after.prices[buildCleanKey(1)]).toBe(12);
  });

  it("liczba legacy wariantow niezgodna z oczekiwanym zestawem -> ABORT LEGACY_SCOPE_MISMATCH", () => {
    const before = loadFixture();
    const tampered: CatalogState = {
      ...before,
      variants: before.variants.filter((v) => v.key !== buildLegacyKey(13)),
    };
    const result = planCleanup(tampered, NOW);
    expect(result.validationReport.ok).toBe(false);
    expect(result.validationReport.issues[0]?.code).toBe("LEGACY_SCOPE_MISMATCH");
    expect(result.after).toBe(tampered);
  });

  it("nieoczekiwany dodatkowy legacy klucz (np. stary zdeformowany) -> ABORT LEGACY_SCOPE_MISMATCH zamiast zgadywania", () => {
    const before = loadFixture();
    const tampered: CatalogState = {
      ...before,
      variants: [
        ...before.variants,
        {
          key: `${LEGACY_PREFIX}10-szt`,
          categoryId: "plakaty-a4-a3",
          subcategoryPrefix: LEGACY_PREFIX,
          subgroupLabel: "",
          label: "stary zdeformowany",
          legend: "",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 99,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    };
    const result = planCleanup(tampered, NOW);
    expect(result.validationReport.ok).toBe(false);
    expect(result.validationReport.issues[0]?.code).toBe("LEGACY_SCOPE_MISMATCH");
    expect(result.after).toBe(tampered);
  });

  it("istniejacy czysty prefiks niezgodny z modelem -> ABORT B_CONFLICT", () => {
    const before = loadFixture();
    const conflicting: CatalogState = {
      ...before,
      variants: [
        ...before.variants,
        {
          key: buildCleanKey(1),
          categoryId: B_CATEGORY_ID,
          subcategoryPrefix: B_PREFIX,
          subgroupLabel: "Inna etykieta niz oczekiwana",
          label: "1 szt.",
          legend: "",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    };
    const result = planCleanup(conflicting, NOW);
    expect(result.validationReport.ok).toBe(false);
    expect(result.validationReport.issues[0]?.code).toBe("B_CONFLICT");
    expect(result.after).toBe(conflicting);
  });
});

describe("plakatyEkonomiczneLegacyPrefixCleanup — rollback z backupPlan", () => {
  it("backupPlan.data pozwala odtworzyc dokladnie stan `before`", () => {
    const before = loadFixture();
    const { backupPlan } = planCleanup(before, NOW);

    expect(backupPlan.data.prices).toEqual(before.prices);
    expect(backupPlan.data.priceLabels).toEqual(before.priceLabels);
    expect(backupPlan.data.variants).toEqual(before.variants);
    expect(backupPlan.data.subgroups).toEqual(before.subgroups);
  });
});

describe("plakatyEkonomiczneLegacyPrefixCleanup — scope guard odrzuca zmiane spoza zakresu", () => {
  it("odrzuca dodanie ceny spoza prefiksu B", () => {
    const diff = {
      prices: { removed: [], added: ["maly-canon-cos-innego"], modified: [] },
      priceLabels: { removed: [], added: [], modified: [] },
      variants: { removed: [], added: [] },
      subgroups: { removed: [], added: [] },
      touchedCategories: [],
    };
    const issue = assertScope(diff, []);
    expect(issue).toEqual({
      code: "SCOPE_VIOLATION",
      detail: "prices.added: maly-canon-cos-innego",
    });
  });

  it("odrzuca modyfikacje istniejacej ceny", () => {
    const diff = {
      prices: { removed: [], added: [], modified: ["x"] },
      priceLabels: { removed: [], added: [], modified: [] },
      variants: { removed: [], added: [] },
      subgroups: { removed: [], added: [] },
      touchedCategories: [],
    };
    const issue = assertScope(diff, []);
    expect(issue).toEqual({ code: "SCOPE_VIOLATION", detail: "prices.modified: x" });
  });

  it("odrzuca usuniecie klucza spoza przekazanego zestawu legacy", () => {
    const diff = {
      prices: { removed: ["inny-produkt-1"], added: [], modified: [] },
      priceLabels: { removed: [], added: [], modified: [] },
      variants: { removed: [], added: [] },
      subgroups: { removed: [], added: [] },
      touchedCategories: [],
    };
    const issue = assertScope(diff, [buildLegacyKey(1)]);
    expect(issue).toEqual({ code: "SCOPE_VIOLATION", detail: "prices.removed: inny-produkt-1" });
  });
});
