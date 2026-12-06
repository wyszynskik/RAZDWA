import { describe, it, expect } from "vitest";
import {
  resolveUseQtyMode,
  resolveFormCalcScheme,
  defaultCalcSchemeForCategory,
  categorySupportsCustomSubgroups,
} from "../src/ui/views/ustawienia";
import type { VariantDefinition } from "../src/services/priceService";

function makeVariant(overrides: Partial<VariantDefinition>): VariantDefinition {
  return {
    key: "banner-eco-10",
    categoryId: "banner",
    subcategoryPrefix: "banner-eco-",
    subgroupLabel: "Eco",
    label: "10 szt.",
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

/**
 * Regression test for the originally reported customer problem: creating a
 * NEW custom subgroup ("Nowa podkategoria…") for artykuly/uslugi showed an
 * "ilość" field and built a quantity-tiered key, even though neither
 * category's rendering has any concept of a quantity tier (both are always
 * price * quantity per individual product — see
 * legacyFlowCharacterization.test.ts). Root cause: isCustomSubgroupSelection()
 * is true for a new subgroup in ANY category, and the old formula treated
 * that alone as sufficient evidence for quantity mode.
 */
describe("resolveUseQtyMode", () => {
  it("BUG REPRODUCTION (now fixed): a new custom subgroup in artykuly must NOT use quantity mode", () => {
    // isCustomSubgroupSelected=true is exactly what happens when an admin
    // picks "Nowa podkategoria…" for artykuly — the old formula returned
    // true here, wrongly showing an "ilość" field instead of "nazwa produktu".
    expect(resolveUseQtyMode("artykuly", true)).toBe(false);
  });

  it("BUG REPRODUCTION (now fixed): a new custom subgroup in uslugi must NOT use quantity mode", () => {
    expect(resolveUseQtyMode("uslugi", true)).toBe(false);
  });

  it("adding to an EXISTING hardcoded prefix (not a custom subgroup) never forces quantity mode by itself", () => {
    expect(resolveUseQtyMode("artykuly", false)).toBe(false);
  });

  it("natively quantity-based categories (isQuantityBasedCategory) always use quantity mode, regardless of custom subgroup status", () => {
    expect(resolveUseQtyMode("vouchery", false)).toBe(true);
    expect(resolveUseQtyMode("vouchery", true)).toBe(true);
    expect(resolveUseQtyMode("wizytowki", false)).toBe(true);
    expect(resolveUseQtyMode("broszury-katalogi", false)).toBe(true);
    // plakaty-a4-a3 / solwent (Plakaty A3-A0) have zero native VariantDefinition
    // prefixes — every prefix is a custom subgroup — so in practice they're
    // always reached via isCustomSubgroupSelected=true, but they're now in
    // QUANTITY_BASED_CATEGORIES so the identity check alone is sufficient too.
    expect(resolveUseQtyMode("plakaty-a4-a3", false)).toBe(true);
    expect(resolveUseQtyMode("plakaty-a4-a3", true)).toBe(true);
    expect(resolveUseQtyMode("solwent", false)).toBe(true);
    expect(resolveUseQtyMode("solwent", true)).toBe(true);
  });

  it("an unrelated category with no custom subgroup and no native qty basis never uses quantity mode", () => {
    expect(resolveUseQtyMode("banner", false)).toBe(false);
    expect(resolveUseQtyMode("banner", true)).toBe(false); // legacy 2-arg: falls back to identity (banner isn't qty-tiered)
  });

  it("an explicit scheme drives qty mode for a custom subgroup in any category", () => {
    expect(resolveUseQtyMode("banner", true, "interpolated")).toBe(true);
    expect(resolveUseQtyMode("banner", true, "flat-per-unit")).toBe(false);
    expect(resolveUseQtyMode("banner", true, "flat-rate")).toBe(false);
  });

  it("native qty categories ignore the scheme argument (always qty mode)", () => {
    expect(resolveUseQtyMode("vouchery", true, "flat-rate")).toBe(true);
  });

  it("picker prefix laminowanie-foliowanie- wymusza tryb ilościowy mimo że laminowanie nie jest qty-based", () => {
    // laminowanie nie jest quantity-based, a prefiks nie jest custom-subgroup →
    // bez bramki poszedłby w tryb nazwy. 4. argument (prefix) to zmienia.
    expect(resolveUseQtyMode("laminowanie", false, undefined, "laminowanie-foliowanie-")).toBe(
      true
    );
    // inne prefiksy laminowania pozostają w trybie nazwy
    expect(resolveUseQtyMode("laminowanie", false, undefined, "laminowanie-oprawa-custom-")).toBe(
      false
    );
    expect(resolveUseQtyMode("laminowanie", false, undefined, "laminowanie-bindowanie-")).toBe(
      false
    );
    // bez prefiksu zachowanie niezmienione
    expect(resolveUseQtyMode("laminowanie", false)).toBe(false);
  });
});

describe("defaultCalcSchemeForCategory", () => {
  it("defaults every category to progowy (interpolated)", () => {
    expect(defaultCalcSchemeForCategory("banner")).toBe("interpolated");
    expect(defaultCalcSchemeForCategory("druk-a4-a3")).toBe("interpolated");
    expect(defaultCalcSchemeForCategory("plakaty-a4-a3")).toBe("interpolated");
  });
});

describe("categorySupportsCustomSubgroups", () => {
  it("supports the quantity-based categories (fully-wired + nakład/próg ilościowy)", () => {
    for (const id of [
      "plakaty-a4-a3",
      "artykuly",
      "uslugi",
      "druk-a4-a3",
      "vouchery",
      "wizytowki",
      "dyplomy",
      "dyplomy-eko",
      "ulotki",
      "zaproszenia",
      "broszury-katalogi",
      // solwent (Plakaty A3-A0): jego natywna wycena (format+rabat%) jest
      // hardkodowana w plakaty.ts, ale — tak jak plakaty-a4-a3 — nie ma
      // ŻADNYCH natywnych, ilościowych prefiksów VariantDefinition, więc
      // "Nowa podkategoria…" jest dla niego bezpieczna: nowy próg zawsze
      // ląduje jako osobny, addytywny custom subgroup, nigdy nie koliduje
      // z natywnym flow.
      "solwent",
    ]) {
      expect(categorySupportsCustomSubgroups(id)).toBe(true);
    }
  });

  it("excludes area/length categories the generic qty→price card can't reproduce", () => {
    for (const id of ["banner", "folia", "wycinanie-folii", "canvas", "druk-cad", "rollup"]) {
      expect(categorySupportsCustomSubgroups(id)).toBe(false);
    }
  });

  // Naprawa: wlepki jest m²-cenioną kategorią (grupy/tabele z
  // getCombinedMaterials), ALE to nie wyklucza qty-cenionych DODATKÓW (np.
  // "laminowanie wielkoformatowe") jako osobnego, addytywnego custom
  // subgroup — identyczny wzorzec co "solwent" powyżej. Router montuje
  // generyczny renderer dla wlepki bezwarunkowo (nie jest w
  // NATIVE_SUBGROUP_RENDERER_CATEGORIES ani VIEW_SELF_MOUNTS_SUBGROUPS), więc
  // nowy custom subgroup nie staje się osieroconym kluczem.
  it("wlepki wspiera custom subgroups (dodatki qty, np. laminowanie wielkoformatowe)", () => {
    expect(categorySupportsCustomSubgroups("wlepki")).toBe(true);
  });

  it("excludes the modifiers pseudo-category", () => {
    expect(categorySupportsCustomSubgroups("modifiers")).toBe(false);
  });
});

describe("resolveFormCalcScheme", () => {
  it("returns undefined for native-renderer categories (artykuly/uslugi)", () => {
    expect(
      resolveFormCalcScheme("artykuly", "__custom_prefix__", "interpolated", [])
    ).toBeUndefined();
    expect(
      resolveFormCalcScheme("uslugi", "__custom_prefix__", "flat-per-unit", [])
    ).toBeUndefined();
  });

  it("uses the dropdown value when creating a NEW custom subgroup", () => {
    expect(resolveFormCalcScheme("banner", "__custom_prefix__", "flat-rate", [])).toBe("flat-rate");
  });

  it("falls back to the category default when the dropdown value is invalid", () => {
    expect(resolveFormCalcScheme("banner", "__custom_prefix__", "", [])).toBe("interpolated");
  });

  it("reads the stored scheme when adding a tier to an EXISTING custom subgroup", () => {
    const existing = [makeVariant({ subcategoryPrefix: "banner-eco-", calcScheme: "flat-rate" })];
    expect(resolveFormCalcScheme("banner", "banner-eco-", "interpolated", existing)).toBe(
      "flat-rate"
    );
  });

  it("returns undefined for a hardcoded (non-custom) prefix", () => {
    expect(resolveFormCalcScheme("banner", "banner-standard-", "interpolated", [])).toBeUndefined();
  });
});
