import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { calculateWlepki } from "../src/categories/wlepki-naklejki";
import { resetPrices, setPrice } from "../src/services/priceService";
import { buildTombstoneKey } from "../src/core/tombstones";
import {
  WLEPKI_RESERVED_PREFIX_MESSAGE,
  evaluateWlepkiTierInput,
  getWlepkiExistingNativeM2Tiers,
  getWlepkiNativeM2PrefixOptions,
  getWlepkiReservedPrefixes,
  hasWithinCategoryReservedPrefixCollision,
  isWlepkiNativeTierPrefix,
  resolveWlepkiWizardTarget,
} from "../src/core/wlepkiWizard";
import { getAutoPriceLabel, getNativePrefixValues } from "../src/ui/views/ustawienia";

const M2_PREFIXES = ["wlepki-obrys-folia-", "wlepki-polipropylen-", "wlepki-standard-folia-"];

describe("Wlepki — nowe zakresy m² w grupach fabrycznych", () => {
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
    vi.unstubAllGlobals();
  });

  const unit = (groupId: string, area: number) =>
    calculateWlepki({ groupId, area, modifiers: [] }).tierPrice;

  describe("odczyt w kalkulatorze", () => {
    it("nowy zakres w miejscu usuniętego (✕) liczy cenę", () => {
      setPrice(`defaultPrices.${buildTombstoneKey("wlepki-standard-folia-6-25")}`, 1);
      setPrice("defaultPrices.wlepki-standard-folia-6-10", 77);
      expect(unit("wlepki_standard_folia", 8)).toBe(77);
    });

    it("nowy zakres otwarty „{od}+” liczy cenę", () => {
      setPrice(`defaultPrices.${buildTombstoneKey("wlepki-obrys-folia-51+")}`, 1);
      setPrice("defaultPrices.wlepki-obrys-folia-60+", 41);
      expect(unit("wlepki_obrys_folia", 70)).toBe(41);
    });

    it("zakres nakładający się na żywy zakres fabryczny jest martwy", () => {
      const before = [2, 6, 8, 10, 30].map((a) => unit("wlepki_standard_folia", a));
      setPrice("defaultPrices.wlepki-standard-folia-6-10", 77);
      setPrice("defaultPrices.wlepki-standard-folia-3-8", 66);
      setPrice("defaultPrices.wlepki-standard-folia-60+", 55);
      const after = [2, 6, 8, 10, 30].map((a) => unit("wlepki_standard_folia", a));
      expect(after).toEqual(before);
    });

    it("nagrobek z wartością 1 nie jest ceną", () => {
      setPrice(`defaultPrices.${buildTombstoneKey("wlepki-standard-folia-6-25")}`, 1);
      expect(unit("wlepki_standard_folia", 10)).not.toBe(1);
      expect(unit("wlepki_standard_folia", 10)).toBe(unit("wlepki_standard_folia", 30));
    });

    it("nowy zakres z nagrobkiem (✕) nie liczy się", () => {
      setPrice(`defaultPrices.${buildTombstoneKey("wlepki-standard-folia-6-25")}`, 1);
      setPrice("defaultPrices.wlepki-standard-folia-6-10", 77);
      setPrice(`defaultPrices.${buildTombstoneKey("wlepki-standard-folia-6-10")}`, 1);
      expect(unit("wlepki_standard_folia", 8)).not.toBe(77);
    });

    it("niepoprawne klucze (goła liczba, odwrócony zakres, zero, ułamek) są martwe", () => {
      setPrice(`defaultPrices.${buildTombstoneKey("wlepki-standard-folia-6-25")}`, 1);
      const before = [2, 8, 30, 999].map((a) => unit("wlepki_standard_folia", a));
      setPrice("defaultPrices.wlepki-standard-folia-999", 9);
      setPrice("defaultPrices.wlepki-standard-folia-10-6", 9);
      setPrice("defaultPrices.wlepki-standard-folia-007-9", 9);
      setPrice("defaultPrices.wlepki-standard-folia-6-10", 0);
      setPrice("defaultPrices.wlepki-standard-folia-1.5-2", 9);
      expect([2, 8, 30, 999].map((a) => unit("wlepki_standard_folia", a))).toEqual(before);
    });

    it("kwoty fabryczne i nadpisania istniejących zakresów bez zmian", () => {
      const areas = [1, 2, 5, 6, 25, 26, 50, 51, 100];
      const groups = ["wlepki_obrys_folia", "wlepki_polipropylen", "wlepki_standard_folia"];
      const before = groups.map((g) => areas.map((a) => unit(g, a)));
      setPrice("defaultPrices.wlepki-standard-folia-100-200", 5);
      setPrice("defaultPrices.wlepki-polipropylen-5-9", 5);
      expect(groups.map((g) => areas.map((a) => unit(g, a)))).toEqual(before);
      setPrice("defaultPrices.wlepki-standard-folia-6-25", 123);
      expect(unit("wlepki_standard_folia", 10)).toBe(123);
    });
  });

  describe("kreator", () => {
    it("oferuje 3 natywne grupy m² z polskimi etykietami", () => {
      const options = getWlepkiNativeM2PrefixOptions();
      expect(options.map((o) => o.value)).toEqual(M2_PREFIXES);
      expect(options.map((o) => o.label)).toEqual([
        "Naklejki wycinane po obrysie – nowy zakres (m²)",
        "Naklejki polipropylenowe – nowy zakres (m²)",
        "Naklejki standardowe folia – nowy zakres (m²)",
      ]);
      for (const prefix of M2_PREFIXES) expect(isWlepkiNativeTierPrefix(prefix)).toBe(true);
    });

    it("natywne prefiksy m² wchodzą do getNativePrefixValues po prefiksach szt.", () => {
      expect(getNativePrefixValues("wlepki")).toEqual([
        "wlepki-szt-papier-sra3-",
        "wlepki-szt-folia-sra3-",
        "wlepki-szt-plotowane-papier-",
        "wlepki-szt-plotowane-folia-",
        ...M2_PREFIXES,
      ]);
    });

    it("rozwiązuje cel natywny m²", () => {
      const options = getWlepkiNativeM2PrefixOptions();
      expect(resolveWlepkiWizardTarget("wlepki-polipropylen-", options, [])).toEqual({
        kind: "m2",
        source: "native",
        prefix: "wlepki-polipropylen-",
      });
    });

    it("istniejące zakresy: fabryczne bez usuniętych, plus dopisane w szkicu", () => {
      const prefix = "wlepki-standard-folia-";
      const sorted = (t: Array<{ min: number; max: number | null }>) =>
        t.map((x) => `${x.min}|${x.max}`).sort();
      expect(sorted(getWlepkiExistingNativeM2Tiers(prefix, {}))).toEqual(
        ["1|5", "6|25", "26|50", "51|null"].sort()
      );
      expect(
        sorted(
          getWlepkiExistingNativeM2Tiers(prefix, {
            [buildTombstoneKey("wlepki-standard-folia-6-25")]: 1,
            "wlepki-standard-folia-6-10": 70,
            "wlepki-standard-folia-999": 3,
          })
        )
      ).toEqual(["1|5", "26|50", "51|null", "6|10"].sort());
    });

    const base = {
      target: { kind: "m2" as const, source: "native" as const, prefix: "wlepki-standard-folia-" },
      nameRaw: "",
      price: { state: "ok" as const, value: 70 },
      existingSztQtys: [],
      takenMaterialIds: [],
    };
    const existing = [
      { min: 1, max: 5 },
      { min: 26, max: 50 },
      { min: 51, max: null },
    ];

    it("wolny zakres → klucz {od}-{do}", () => {
      const ev = evaluateWlepkiTierInput({
        ...base,
        fromRaw: "6",
        toRaw: "10",
        existingM2Tiers: existing,
      });
      expect(ev.error).toBeNull();
      expect(ev.tierKey).toBe("wlepki-standard-folia-6-10");
    });

    it("zakres otwarty → klucz {od}+", () => {
      const ev = evaluateWlepkiTierInput({
        ...base,
        fromRaw: "100",
        toRaw: "",
        existingM2Tiers: existing.slice(0, 2),
      });
      expect(ev.tierKey).toBe("wlepki-standard-folia-100+");
    });

    it("nakładanie blokowane krótkim komunikatem po polsku", () => {
      const ev = evaluateWlepkiTierInput({
        ...base,
        fromRaw: "4",
        toRaw: "8",
        existingM2Tiers: existing,
      });
      expect(ev.error).toBe("Ten zakres nakłada się z istniejącym progiem — wybierz wolny zakres.");
      expect(ev.tierKey).toBeNull();
    });

    it("zakres otwarty nakładający się na „51+” blokowany", () => {
      const ev = evaluateWlepkiTierInput({
        ...base,
        fromRaw: "40",
        toRaw: "",
        existingM2Tiers: existing,
      });
      expect(ev.error).toMatch(/nakłada się/);
    });

    it("duplikat istniejącego zakresu blokowany, nie nadpisywany", () => {
      const ev = evaluateWlepkiTierInput({
        ...base,
        fromRaw: "26",
        toRaw: "50",
        existingM2Tiers: existing,
      });
      expect(ev.error).toBe(
        "Ten zakres już istnieje — zmień jego cenę w tabeli poniżej albo wpisz inny."
      );
    });

    it("zakres po ✕ można dodać ponownie", () => {
      const ev = evaluateWlepkiTierInput({
        ...base,
        fromRaw: "6",
        toRaw: "25",
        existingM2Tiers: existing,
      });
      expect(ev.error).toBeNull();
      expect(ev.tierKey).toBe("wlepki-standard-folia-6-25");
    });

    it("zakres od 0 m² i ułamki odrzucone", () => {
      expect(
        evaluateWlepkiTierInput({ ...base, fromRaw: "0", toRaw: "", existingM2Tiers: [] }).error
      ).not.toBeNull();
      expect(
        evaluateWlepkiTierInput({ ...base, fromRaw: "6.5", toRaw: "", existingM2Tiers: [] }).error
      ).not.toBeNull();
    });
  });

  describe("blokada kolizji nazw podgrup", () => {
    it("rezerwuje 3 prefiksy m²", () => {
      expect(getWlepkiReservedPrefixes()).toEqual(expect.arrayContaining(M2_PREFIXES));
    });

    it("nazwa zaczynająca się jak natywna grupa m² jest blokowana", () => {
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Standard folia mat")).toBe(true);
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Obrys folia")).toBe(true);
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Polipropylen 5")).toBe(true);
      expect(WLEPKI_RESERVED_PREFIX_MESSAGE).toMatch(/^Nazwa zaczyna się/);
    });

    it("inne nazwy nadal wolne", () => {
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Standard")).toBe(false);
      expect(hasWithinCategoryReservedPrefixCollision("wlepki", "Folia standard")).toBe(false);
      expect(hasWithinCategoryReservedPrefixCollision("dyplomy", "Standard folia mat")).toBe(false);
    });
  });

  describe("etykiety", () => {
    it("nowe zakresy po polsku, bez surowego klucza", () => {
      expect(getAutoPriceLabel("wlepki-standard-folia-6-10")).toBe(
        "Naklejki standardowe folia – 6–10 m²"
      );
      expect(getAutoPriceLabel("wlepki-polipropylen-30+")).toBe(
        "Naklejki polipropylenowe – 30+ m²"
      );
      expect(getAutoPriceLabel("wlepki-obrys-folia-100-200")).toBe(
        "Naklejki wycinane po obrysie – 100–200 m²"
      );
    });

    it("etykiety fabryczne bez zmian", () => {
      expect(getAutoPriceLabel("wlepki-standard-folia-6-25")).toBe(
        "Naklejki standardowe folia – 6–25 m²"
      );
      expect(getAutoPriceLabel("wlepki-obrys-folia-51+")).toBe(
        "Naklejki wycinane po obrysie – 51+ m²"
      );
    });
  });
});
