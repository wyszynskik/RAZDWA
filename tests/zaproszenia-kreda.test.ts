import { describe, it, expect, vi } from "vitest";
import {
  calculateZaproszeniaKreda,
  resolveZaproszeniaPricing,
} from "../src/categories/zaproszenia-kreda";
import {
  getPrice,
  resetPrices,
  setPrice,
  setVariantDefinitions,
} from "../src/services/priceService";
import { buildSurchargeVariant, surchargeRateKey } from "../src/core/dynamicSurcharges";
import { buildTombstoneKey } from "../src/core/tombstones";

describe("Zaproszenia KREDA logic", () => {
  it("should calculate A6 Double-sided 10szt correctly", () => {
    // A6 Double-sided Normal 10szt = 35.00
    const result = calculateZaproszeniaKreda({
      format: "A6",
      qty: 10,
      sides: 2,
      isFolded: false,
      isSatin: false,
      isModigliani: false,
      express: false,
    });
    expect(result.totalPrice).toBe(35.0);
  });

  it("should calculate A5 Folded Double-sided 50szt correctly", () => {
    // A5 Double-sided Folded 50szt = 149.00
    const result = calculateZaproszeniaKreda({
      format: "A5",
      qty: 50,
      sides: 2,
      isFolded: true,
      isSatin: false,
      isModigliani: false,
      express: false,
    });
    expect(result.totalPrice).toBe(149.0);
  });

  it("should calculate A5 Normal Double-sided 50szt correctly", () => {
    // A5 Double-sided Normal 50szt = 79.00
    const result = calculateZaproszeniaKreda({
      format: "A5",
      qty: 50,
      sides: 2,
      isFolded: false,
      isSatin: false,
      isModigliani: false,
      express: false,
    });
    expect(result.totalPrice).toBe(79.0);
  });

  it("should use corrected CSV value for A6 Folded Double-sided 10szt", () => {
    const result = calculateZaproszeniaKreda({
      format: "A6",
      qty: 10,
      sides: 2,
      isFolded: true,
      isSatin: false,
      isModigliani: false,
      express: false,
    });
    expect(result.totalPrice).toBe(55.0);
  });

  it("should use corrected CSV value for A5 Normal Double-sided 100szt", () => {
    const result = calculateZaproszeniaKreda({
      format: "A5",
      qty: 100,
      sides: 2,
      isFolded: false,
      isSatin: false,
      isModigliani: false,
      express: false,
    });
    expect(result.totalPrice).toBe(125.0);
  });

  it("should use corrected CSV value for DL Normal Single-sided 50szt", () => {
    const result = calculateZaproszeniaKreda({
      format: "DL",
      qty: 50,
      sides: 1,
      isFolded: false,
      isSatin: false,
      isModigliani: false,
      express: false,
    });
    expect(result.totalPrice).toBe(62.0);
  });

  it("should use SATYNA table price from CSV", () => {
    // SATYNA: A6 Double-sided Normal 10szt = 40.00
    const result = calculateZaproszeniaKreda({
      format: "A6",
      qty: 10,
      sides: 2,
      isFolded: false,
      isSatin: true,
      isModigliani: false,
      express: false,
    });
    expect(result.basePrice).toBe(40.0);
    expect(result.totalPrice).toBe(40.0);
  });

  it("should apply Express modifier (+20%)", () => {
    // A6 Double-sided Normal 10szt = 35.00. 35 + 20% = 42.00
    const result = calculateZaproszeniaKreda({
      format: "A6",
      qty: 10,
      sides: 2,
      isFolded: false,
      isSatin: false,
      isModigliani: false,
      express: true,
    });
    expect(result.totalPrice).toBe(42.0);
  });

  it("should apply Express on SATYNA table price", () => {
    // SATYNA A6 Double-sided Normal 10szt = 40.00. EXPRESS +20% => 48.00
    const result = calculateZaproszeniaKreda({
      format: "A6",
      qty: 10,
      sides: 2,
      isFolded: false,
      isSatin: true,
      isModigliani: false,
      express: true,
    });
    expect(result.totalPrice).toBe(48.0);
  });

  it("should apply Modigliani modifier (+20%) on SATYNA base", () => {
    // SATYNA A6 Double-sided Normal 10szt = 40.00. MODIGLIANI +20% => 48.00
    const result = calculateZaproszeniaKreda({
      format: "A6",
      qty: 10,
      sides: 2,
      isFolded: false,
      isSatin: false,
      isModigliani: true,
      express: false,
    });
    expect(result.basePrice).toBe(40.0);
    expect(result.totalPrice).toBe(48.0);
  });

  it("dopłata globalna (Dwustronne +40%) dolicza się do totalPrice", () => {
    const storage: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });

    try {
      setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["zaproszenia"])]);
      setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);

      const base = calculateZaproszeniaKreda({
        format: "A6",
        qty: 10,
        sides: 2,
        isFolded: false,
        isSatin: false,
        isModigliani: false,
        express: false,
      });
      const withSurcharge = calculateZaproszeniaKreda({
        format: "A6",
        qty: 10,
        sides: 2,
        isFolded: false,
        isSatin: false,
        isModigliani: false,
        express: false,
        checkedSurchargeIds: ["dwustronne"],
      });
      expect(base.totalPrice).not.toBeNull();
      expect(withSurcharge.totalPrice).toBeCloseTo((base.totalPrice ?? 0) * 1.4, 2);
    } finally {
      vi.unstubAllGlobals();
      resetPrices();
      setVariantDefinitions([]);
    }
  });
});

describe("Zaproszenia KREDA — trwałe usunięcie progu (tombstone)", () => {
  const opts = (qty: number) => ({
    format: "A6",
    qty,
    sides: 1,
    isFolded: false,
    isSatin: false,
    isModigliani: false,
    express: false,
  });

  function tombstone(originalKey: string): void {
    const current = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", { ...current, [buildTombstoneKey(originalKey)]: 1 });
  }

  it("(a) bez znaczników wynik identyczny jak dotychczas (A6 single normal 50)", () => {
    try {
      const r = calculateZaproszeniaKreda(opts(50));
      expect(r.interpolated).toBe(false);
      expect(typeof r.basePrice).toBe("number");
    } finally {
      resetPrices();
    }
  });

  it("(b) po oznaczeniu progu 50 interpolacja liczy bez niego", () => {
    try {
      const before = calculateZaproszeniaKreda(opts(50));
      expect(before.interpolated).toBe(false); // trafia dokładnie w próg 50

      tombstone("zaproszenia-a6-single-normal-50");

      const after = calculateZaproszeniaKreda(opts(50));
      // Próg 50 zniknął → 50 szt wpada między sąsiednie progi → interpolacja.
      expect(after.interpolated).toBe(true);
      expect(after.basePrice).not.toBeNull();
      expect(after.basePrice).not.toBe(before.basePrice);
    } finally {
      resetPrices();
    }
  });

  it("(c) po oznaczeniu wszystkich progów wariantu wynik to brak ceny, bez wyjątku", () => {
    try {
      const formats = getPrice("zaproszeniaKreda") as {
        formats: Record<string, { single: { normal: Record<string, number> } }>;
      };
      const qtys = Object.keys(formats.formats.A6.single.normal);
      for (const q of qtys) tombstone(`zaproszenia-a6-single-normal-${q}`);

      expect(() => calculateZaproszeniaKreda(opts(50))).not.toThrow();
      const r = calculateZaproszeniaKreda(opts(50));
      expect(r.basePrice).toBeNull();
      expect(r.totalPrice).toBeNull();
    } finally {
      resetPrices();
    }
  });

  it("brak znacznika na innym wariancie — ceny nienaruszone", () => {
    try {
      tombstone("zaproszenia-a6-single-normal-50");
      // Inny wariant (double) nietknięty.
      const other = calculateZaproszeniaKreda({ ...opts(10), sides: 2 });
      expect(other.basePrice).not.toBeNull();
    } finally {
      resetPrices();
    }
  });
});

describe("Zaproszenia KREDA — tryb per-unit (cena za sztukę × ilość, D-212)", () => {
  const opts = (
    qty: number,
    over: Partial<Parameters<typeof calculateZaproszeniaKreda>[0]> = {}
  ) => ({
    format: "A6",
    qty,
    sides: 1,
    isFolded: false,
    isSatin: false,
    isModigliani: false,
    express: false,
    ...over,
  });

  function setUnitPrice(key: string, value: number): void {
    const current = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", { ...current, [key]: value });
  }

  function tombstone(originalKey: string): void {
    const current = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", { ...current, [buildTombstoneKey(originalKey)]: 1 });
  }

  it("(a) klucz -1 = 5 liczy 5 × ilość dla 10, 37, 150", () => {
    try {
      setUnitPrice("zaproszenia-a6-single-normal-1", 5);
      for (const [qty, expected] of [
        [10, 50],
        [37, 185],
        [150, 750],
      ] as const) {
        const r = calculateZaproszeniaKreda(opts(qty));
        expect(r.mode).toBe("per-unit");
        expect(r.unitPrice).toBe(5);
        expect(r.basePrice).toBe(expected);
        expect(r.totalPrice).toBe(expected);
        expect(r.interpolated).toBe(false);
      }
    } finally {
      resetPrices();
    }
  });

  it("(b) pozostałe progi tego wariantu są ignorowane w trybie per-unit", () => {
    try {
      // Dodaj absurdalny próg 10 = 999, który w trybie tiers by zdominował wynik.
      setUnitPrice("zaproszenia-a6-single-normal-10", 999);
      setUnitPrice("zaproszenia-a6-single-normal-1", 5);
      const r = calculateZaproszeniaKreda(opts(10));
      expect(r.mode).toBe("per-unit");
      expect(r.basePrice).toBe(50);
    } finally {
      resetPrices();
    }
  });

  it("(c) sąsiedni wariant bez klucza -1 liczy po staremu", () => {
    try {
      setUnitPrice("zaproszenia-a6-single-normal-1", 5);
      // Wariant double nie ma -1 → tryb tiers, wynik jak przed zmianą.
      const other = calculateZaproszeniaKreda(opts(10, { sides: 2 }));
      expect(other.mode).toBe("tiers");
      expect(other.basePrice).toBe(35);
    } finally {
      resetPrices();
    }
  });

  it("(d) kreda i satyna mają niezależne tryby", () => {
    try {
      // Tylko kreda dostaje cenę za sztukę; satyna zostaje na tabeli.
      setUnitPrice("zaproszenia-a6-single-normal-1", 5);
      const kreda = calculateZaproszeniaKreda(opts(10));
      const satyna = calculateZaproszeniaKreda(opts(10, { isSatin: true }));
      expect(kreda.mode).toBe("per-unit");
      expect(kreda.basePrice).toBe(50);
      expect(satyna.mode).toBe("tiers");
      expect(satyna.basePrice).not.toBe(50);

      // Odwrotnie: tylko satyna.
      resetPrices();
      setUnitPrice("zaproszenia-satyna-a6-single-normal-1", 7);
      const kreda2 = calculateZaproszeniaKreda(opts(10));
      const satyna2 = calculateZaproszeniaKreda(opts(10, { isSatin: true }));
      expect(satyna2.mode).toBe("per-unit");
      expect(satyna2.basePrice).toBe(70);
      expect(kreda2.mode).toBe("tiers");
    } finally {
      resetPrices();
    }
  });

  it("(e) Modigliani/EXPRESS/dopłata globalna liczone po bazie per-unit (D-113)", () => {
    const storage: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    });
    try {
      // EXPRESS na bazie per-unit (kreda 5 × 10 = 50 → +20% = 60).
      setUnitPrice("zaproszenia-a6-single-normal-1", 5);
      const express = calculateZaproszeniaKreda(opts(10, { express: true }));
      expect(express.basePrice).toBe(50);
      expect(express.totalPrice).toBe(60);

      // Modigliani na bazie per-unit satyny (7 × 10 = 70 → +20% = 84).
      setUnitPrice("zaproszenia-satyna-a6-single-normal-1", 7);
      const modi = calculateZaproszeniaKreda(opts(10, { isModigliani: true }));
      expect(modi.mode).toBe("per-unit");
      expect(modi.basePrice).toBe(70);
      expect(modi.totalPrice).toBe(84);

      // Dopłata globalna ×1.4 po bazie per-unit.
      setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["zaproszenia"])]);
      setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);
      const base = calculateZaproszeniaKreda(opts(10));
      const withSurcharge = calculateZaproszeniaKreda(
        opts(10, { checkedSurchargeIds: ["dwustronne"] })
      );
      expect(base.basePrice).toBe(50);
      expect(withSurcharge.totalPrice).toBeCloseTo((base.totalPrice ?? 0) * 1.4, 2);
    } finally {
      vi.unstubAllGlobals();
      resetPrices();
      setVariantDefinitions([]);
    }
  });

  it("(f) brak progów i brak -1 = brak ceny, bez wyjątku", () => {
    try {
      const formats = getPrice("zaproszeniaKreda") as {
        formats: Record<string, { single: { normal: Record<string, number> } }>;
      };
      for (const q of Object.keys(formats.formats.A6.single.normal)) {
        tombstone(`zaproszenia-a6-single-normal-${q}`);
      }
      expect(() => calculateZaproszeniaKreda(opts(10))).not.toThrow();
      const r = calculateZaproszeniaKreda(opts(10));
      expect(r.mode).toBe("missing");
      expect(r.basePrice).toBeNull();
      expect(r.totalPrice).toBeNull();
    } finally {
      resetPrices();
    }
  });

  it("(g) cena 0 lub ujemna pod -1 jest ignorowana (liczy po staremu)", () => {
    try {
      // Baseline bez klucza -1 (czysty stan).
      const expected = calculateZaproszeniaKreda(opts(10)).basePrice;
      expect(typeof expected).toBe("number");

      setUnitPrice("zaproszenia-a6-single-normal-1", 0);
      const zero = calculateZaproszeniaKreda(opts(10));
      expect(zero.mode).toBe("tiers");
      expect(zero.basePrice).toBe(expected);

      resetPrices();
      setUnitPrice("zaproszenia-a6-single-normal-1", -5);
      const neg = calculateZaproszeniaKreda(opts(10));
      expect(neg.mode).toBe("tiers");
      expect(neg.basePrice).toBe(expected);
    } finally {
      resetPrices();
    }
  });

  it("znacznik __deleted__ na kluczu -1 nie włącza trybu per-unit", () => {
    try {
      setUnitPrice("zaproszenia-a6-single-normal-1", 5);
      tombstone("zaproszenia-a6-single-normal-1");
      const r = resolveZaproszeniaPricing("A6", 10, 1, false, "kreda");
      expect(r.mode).toBe("tiers");
    } finally {
      resetPrices();
    }
  });
});
