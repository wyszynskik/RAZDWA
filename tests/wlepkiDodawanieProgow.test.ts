import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  calculateWlepki,
  calculateWlepkiSzt,
  getWlepkiM2Groups,
  getWlepkiSztTables,
} from "../src/categories/wlepki-naklejki";
import {
  setPrice,
  resetPrices,
  setVariantDefinitions,
  type VariantDefinition,
} from "../src/services/priceService";
import { MATERIAL_ASSIGNMENT_PREFIX } from "../src/core/variantKeys";
import {
  WLEPKI_NEW_M2_VALUE,
  WLEPKI_NEW_SZT_VALUE,
  buildWlepkiNewMaterialWrite,
  evaluateWlepkiTierInput,
  getWlepkiNativeSztPrefixOptions,
  getWlepkiReservedPrefixes,
  hasWithinCategoryReservedPrefixCollision,
} from "../src/core/wlepkiWizard";
import {
  computeAddDisabledReason,
  getAutoPriceLabel,
  getNativePrefixValues,
  resolveVariantLabel,
} from "../src/ui/views/ustawienia";
import { buildTombstoneKey } from "../src/core/tombstones";

const SZT_PREFIXES = [
  "wlepki-szt-papier-sra3-",
  "wlepki-szt-folia-sra3-",
  "wlepki-szt-plotowane-papier-",
  "wlepki-szt-plotowane-folia-",
];

describe("Wlepki — dodawanie progów i rodzajów w Ustawieniach", () => {
  let storage: Record<string, string> = {};
  beforeEach(() => {
    storage = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
      clear: () => {
        storage = {};
      },
    });
  });
  afterEach(() => {
    storage = {};
    resetPrices();
    setVariantDefinitions([]);
    vi.unstubAllGlobals();
  });

  describe("ścieżka A — tabele szt.", () => {
    it("kreator oferuje 4 natywne tabele szt. z polskimi etykietami", () => {
      const options = getWlepkiNativeSztPrefixOptions();
      expect(options.map((o) => o.value)).toEqual(SZT_PREFIXES);
      for (const o of options) {
        expect(o.label).toMatch(/^Naklejki .+ – nowy próg \(szt\.\)$/);
        expect(o.label).not.toContain("wlepki-");
      }
      expect(getNativePrefixValues("wlepki")).toEqual(expect.arrayContaining(SZT_PREFIXES));
    });

    it("nowa ilość w tabeli fabrycznej jest czytana przez kalkulator", () => {
      const before = calculateWlepkiSzt({ tableId: "papier-sra3", qty: 12 });
      expect(before.chargedQty).toBe(15);
      setPrice("defaultPrices.wlepki-szt-papier-sra3-12", 88);
      const after = calculateWlepkiSzt({ tableId: "papier-sra3", qty: 12 });
      expect(after.chargedQty).toBe(12);
      expect(after.totalPrice).toBe(88);
    });
  });

  describe("ścieżka B — nowy rodzaj naklejki", () => {
    function applyWrite(
      kind: "szt" | "m2",
      name: string,
      tier: { min: number; max: number | null }
    ) {
      const write = buildWlepkiNewMaterialWrite(kind, name, tier, 5);
      expect(write).not.toBeNull();
      const def: VariantDefinition = {
        key: write!.variantKey,
        categoryId: write!.categoryId,
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: name,
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      };
      setVariantDefinitions([def]);
      setPrice(`defaultPrices.${write!.tierKey}`, 5);
      return write!;
    }

    it("nowa tabela szt. trafia do listy kalkulatora i liczy cenę", () => {
      const write = applyWrite("szt", "Hologram", { min: 10, max: null });
      expect(write.tierKey).toMatch(/^wlepki-szt-tabela-hologram-/);
      const tables = getWlepkiSztTables();
      expect(tables.some((t) => t.id === "hologram" && t.name === "Hologram")).toBe(true);
      expect(calculateWlepkiSzt({ tableId: "hologram", qty: 10 }).totalPrice).toBe(5);
    });

    it("nowa grupa m² trafia do listy kalkulatora i liczy cenę", () => {
      const write = applyWrite("m2", "Lustrzana", { min: 1, max: 10 });
      expect(write.tierKey).toMatch(/^wlepki-grupa-lustrzana-/);
      expect(getWlepkiM2Groups().some((g) => g.id === "lustrzana")).toBe(true);
      expect(calculateWlepki({ groupId: "lustrzana", area: 2, modifiers: [] }).totalPrice).toBe(10);
    });

    it("zwraca null dla pustej nazwy i niepoprawnego zakresu", () => {
      expect(buildWlepkiNewMaterialWrite("szt", "   ", { min: 1, max: null }, 5)).toBeNull();
      expect(buildWlepkiNewMaterialWrite("m2", "X", { min: 5, max: 3 }, 5)).toBeNull();
    });

    it("kreator odrzuca nazwę równą tabeli fabrycznej jako nowy rodzaj", () => {
      const target = { kind: "szt" as const, source: "new" as const, prefix: WLEPKI_NEW_SZT_VALUE };
      const result = evaluateWlepkiTierInput({
        target,
        nameRaw: "Papier SRA3",
        fromRaw: "5",
        toRaw: "",
        price: { state: "ok", value: 10 },
        existingSztQtys: [],
        existingM2Tiers: [],
        takenMaterialIds: [],
      });
      expect(result.error).toMatch(/już istnieje/);
    });

    it("sentinele opcji kreatora są różne", () => {
      expect(WLEPKI_NEW_M2_VALUE).not.toBe(WLEPKI_NEW_SZT_VALUE);
    });
  });

  describe("blokada kolizji prefiksu w obrębie kategorii", () => {
    it("nazwa zaczynająca się jak natywny prefiks tabeli jest blokowana", () => {
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Szt papier SRA3 mat")).toBe(true);
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "szt-folia-sra3")).toBe(true);
    });

    it("nie ostrzega o ogólnych segmentach, blokuje prefiks istniejącego rodzaju", () => {
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Grupa promocyjna")).toBe(false);
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Szt tabela x")).toBe(false);
      const materials = [{ kind: "m2" as const, id: "folia", name: "Folia" }];
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Grupa Folia 5", materials)).toBe(
        true
      );
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Grupa Inna", materials)).toBe(
        false
      );
    });

    it("zwykłe nazwy i inne kategorie nie są ostrzegane", () => {
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Holograficzne")).toBe(false);
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Szt")).toBe(false);
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "")).toBe(false);
      expect(hasWithinCategoryReservedPrefixCollision("dyplomy", "Szt papier SRA3 mat")).toBe(
        false
      );
      expect(getWlepkiReservedPrefixes()).toEqual(expect.arrayContaining(SZT_PREFIXES));
    });

    it("dlaczego: klucz custom pod natywnym prefiksem wciągałby ilość do tabeli fabrycznej", () => {
      setPrice("defaultPrices.wlepki-szt-papier-sra3-mat-100", 1);
      const r = calculateWlepkiSzt({ tableId: "papier-sra3", qty: 100 });
      expect(r.chargedQty).toBe(100);
    });

    it("kreator wyłącza „Dodaj” z krótkim komunikatem po polsku", () => {
      const base = {
        guardReason: null,
        mode: "qty" as const,
        isCustomSubgroup: true,
        categoryId: "wlepki",
        duplicateSubgroup: false,
        qtyRaw: "10",
        labelRaw: "",
        priceState: "ok" as const,
      };
      const blocked = computeAddDisabledReason({ ...base, subgroupNameRaw: "Szt papier SRA3 mat" });
      expect(blocked).toMatch(/nazwa|Nazwa/);
      expect(blocked).toMatch(/istniejąca tabela/);
      expect(computeAddDisabledReason({ ...base, subgroupNameRaw: "Holograficzne" })).toBeNull();
    });
  });

  describe("polskie etykiety nowych progów i rodzajów", () => {
    const keys = [
      "wlepki-szt-papier-sra3-12",
      "wlepki-szt-plotowane-folia-40",
      "wlepki-szt-tabela-hologram-10+",
      "wlepki-szt-tabela-hologram-10",
      "wlepki-szt-tabela-hologram-5-10",
      "wlepki-grupa-lustrzana-1-10",
      "wlepki-grupa-lustrzana-11+",
      "wlepki-grupa-folia-matowa-6-25",
      "wlepki-holograficzne-10",
      "wlepki-holograficzne-mat-100",
    ];

    it("żaden klucz nie zostaje surowy, także przez resolveVariantLabel", () => {
      for (const key of keys) {
        const label = getAutoPriceLabel(key);
        expect(label, key).toMatch(/^Naklejki /);
        expect(label, key).not.toContain("wlepki");
        expect(resolveVariantLabel("", "", false, "", label), key).toBe(label);
      }
    });

    it("próg zwykłej podgrupy custom dostaje czytelną nazwę", () => {
      expect(getAutoPriceLabel("wlepki-holograficzne-10")).toBe("Naklejki holograficzne – 10 szt.");
    });

    it("formaty: szt. i m²", () => {
      expect(getAutoPriceLabel("wlepki-szt-papier-sra3-12")).toBe("Naklejki papier SRA3 – 12 szt.");
      expect(getAutoPriceLabel("wlepki-szt-tabela-hologram-10+")).toBe(
        "Naklejki hologram – 10 szt."
      );
      expect(getAutoPriceLabel("wlepki-grupa-lustrzana-1-10")).toBe("Naklejki lustrzana – 1–10 m²");
      expect(getAutoPriceLabel("wlepki-grupa-lustrzana-11+")).toBe("Naklejki lustrzana – 11+ m²");
    });

    it("nazwa rodzaju pochodzi z zapisanej definicji materiału", () => {
      setVariantDefinitions([
        {
          key: "mat__wlepkiSzt__hologram",
          categoryId: "wlepkiSzt",
          subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
          subgroupLabel: "",
          label: "Hologram tęczowy",
          legend: "",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ]);
      setPrice("defaultPrices.wlepki-szt-tabela-hologram-10+", 5);
      expect(getAutoPriceLabel("wlepki-szt-tabela-hologram-10+")).toBe(
        "Naklejki Hologram tęczowy – 10 szt."
      );
    });

    it("etykiety fabryczne z PRICE_LABELS zostają bez zmian", () => {
      expect(getAutoPriceLabel("wlepki-szt-papier-sra3-5")).toBe("Naklejki papier SRA3 – 5 szt.");
      expect(getAutoPriceLabel("wlepki-obrys-folia-6-25")).toBe(
        "Naklejki wycinane po obrysie – 6–25 m²"
      );
    });
  });

  describe("✕ na nowych progach (D-224)", () => {
    it("nowa ilość w tabeli fabrycznej: nagrobek wraca do kroku w górę", () => {
      setPrice("defaultPrices.wlepki-szt-papier-sra3-12", 88);
      expect(calculateWlepkiSzt({ tableId: "papier-sra3", qty: 12 }).chargedQty).toBe(12);
      setPrice(`defaultPrices.${buildTombstoneKey("wlepki-szt-papier-sra3-12")}`, 1);
      const after = calculateWlepkiSzt({ tableId: "papier-sra3", qty: 12 });
      expect(after.chargedQty).toBe(15);
      expect(after.totalPrice).not.toBeNull();
    });

    it("dopisanie progu zdejmuje nagrobek tej samej ilości", () => {
      setPrice(`defaultPrices.${buildTombstoneKey("wlepki-szt-papier-sra3-5")}`, 1);
      expect(calculateWlepkiSzt({ tableId: "papier-sra3", qty: 5 }).chargedQty).toBe(6);
    });

    it("kreator nie wykrywa usuniętej ilości jako istniejącej", async () => {
      const { getWlepkiExistingSztQtys } = await import("../src/core/wlepkiWizard");
      const prices = {
        "wlepki-szt-papier-sra3-12": 88,
        [buildTombstoneKey("wlepki-szt-papier-sra3-5")]: 1,
      };
      const qtys = getWlepkiExistingSztQtys("wlepki-szt-papier-sra3-", prices);
      expect(qtys).toContain(12);
      expect(qtys).toContain(4);
      expect(qtys).not.toContain(5);
    });
  });
});
