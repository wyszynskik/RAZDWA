/**
 * Prompt 17 — domknięcie kontraktu ✕ / dodaj próg.
 *  A1: Druk A4/A3 po ✕ wszystkich zakresów trybu×formatu → brak ceny (null), bez wyjątku.
 *  A2: Canvas po ✕ rozmiaru → rozmiar znika z wyboru (decyzja Karola 2026-12-20, D-230).
 *  B : nowy zakres w Solwent/Banner/Rollup/Folia/Druk jest czytany regułą „sąsiedni zakres”;
 *      nachodzący zakres nie liczy ceny i jest odrzucany w kreatorze.
 * Kwoty podane w testach są syntetyczne (wejście testu), nie ceny biznesowe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  vi.unstubAllGlobals();
  vi.resetModules();
});

type PriceMap = Record<string, number | null>;

/** „Zapisz cennik”: mutuje mapę defaultPrices, potem świeża sesja (= przeładowanie). */
async function save(mutate: (prices: PriceMap, tomb: (key: string) => string) => void) {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  const ts = await import("../src/core/tombstones");
  const prices: PriceMap = { ...(ps.getPrice("defaultPrices") as PriceMap) };
  mutate(prices, ts.buildTombstoneKey);
  ps.setPrice("defaultPrices", prices);
  vi.resetModules();
  await import("../src/services/priceService");
}

/** ✕ jak handler: usuń klucz, dopisz nagrobek. */
function cross(prices: PriceMap, tomb: (k: string) => string, ...keys: string[]) {
  for (const key of keys) {
    delete prices[key];
    prices[tomb(key)] = 1;
  }
}

const drukBase = {
  mode: "bw" as const,
  format: "A4" as const,
  pages: 10,
  email: false,
  ink25: false,
  ink25Qty: 0,
};

describe("A1 — Druk A4/A3: ✕ wszystkich zakresów", () => {
  it("calculateSimplePrint zwraca brak ceny (null), nie wyjątek; kolor A4 liczy dalej", async () => {
    await save((p, tomb) =>
      cross(p, tomb, ...Object.keys(p).filter((k) => /^druk-bw-a4-/.test(k)))
    );
    const m = await import("../src/core/compat-logic");
    const bw = m.calculateSimplePrint(drukBase);
    expect(bw.unitPrice).toBeNull();
    expect(bw.printTotal).toBeNull();
    expect(bw.grandTotal).toBeNull();
    const color = m.calculateSimplePrint({ ...drukBase, mode: "color" });
    expect(color.unitPrice).toBeGreaterThan(0);
    expect(color.grandTotal).toBeGreaterThan(0);
  });

  it("calculateDrukA4A3Skan: druk bez ceny → totalPrice null, bez wyjątku; sam skan liczy się dalej", async () => {
    await save((p, tomb) =>
      cross(p, tomb, ...Object.keys(p).filter((k) => /^druk-bw-a4-/.test(k)))
    );
    const { calculateDrukA4A3Skan } = await import("../src/categories/druk-a4-a3-skan");
    const opts = {
      mode: "bw" as const,
      format: "A4" as const,
      printQty: 10,
      email: false,
      surcharge: false,
      surchargeQty: 0,
      scanType: "none" as const,
      scanQty: 0,
      express: false,
    };
    const blocked = calculateDrukA4A3Skan(opts);
    expect(blocked.totalPrice).toBeNull();
    const scanOnly = calculateDrukA4A3Skan({
      ...opts,
      printQty: 0,
      scanType: "auto",
      scanQty: 5,
    });
    expect(scanOnly.totalPrice).toBeGreaterThan(0);
  });

  it("bez nagrobka ścieżka bez zmian (cena > 0)", async () => {
    const m = await import("../src/core/compat-logic");
    expect(m.calculateSimplePrint(drukBase).unitPrice).toBeGreaterThan(0);
  });
});

describe("A2 — Canvas: pozycja z nagrobkiem znika z wyboru", () => {
  const ids = (list: Array<{ id: string }>) => list.map((o) => o.id);

  it("✕ rozmiaru unframed: znika z listy trybu (także jako wyszarzony) i z legendy; framed bez zmian", async () => {
    await save((p, tomb) => cross(p, tomb, "canvas-unframed-50x30"));
    const c = await import("../src/categories/canvas");
    const { getPrice } = await import("../src/services/priceService");
    const data = getPrice("canvas") as any;
    expect(ids(c.getCanvasFormatOptions("unframed", data))).not.toContain("50x30");
    const framed = c.getCanvasFormatOptions("framed", data).find((o) => o.id === "50x30");
    expect(framed?.available).toBe(true);
    const unframedMode = data.modes.find((m: any) => m.id === "unframed");
    expect(ids(c.getCanvasMaterials("unframed", unframedMode))).not.toContain("50x30");
    expect(ids(c.getCanvasMaterials("unframed", unframedMode))).toContain("50x40");
  });

  it("inne rozmiary bez zmian po ✕ jednego", async () => {
    const before = await import("../src/categories/canvas");
    const ref = before.calculateCanvas({
      modeId: "unframed",
      formatId: "50x40",
      quantity: 2,
      express: false,
    }).totalPrice;
    await save((p, tomb) => cross(p, tomb, "canvas-unframed-50x30"));
    const c = await import("../src/categories/canvas");
    expect(
      c.calculateCanvas({ modeId: "unframed", formatId: "50x40", quantity: 2, express: false })
        .totalPrice
    ).toBe(ref);
  });

  it("wybrany rozmiar po ✕: calculateCanvas nie rzuca, zwraca brak ceny (0)", async () => {
    await save((p, tomb) => cross(p, tomb, "canvas-unframed-50x30"));
    const c = await import("../src/categories/canvas");
    const r = c.calculateCanvas({
      modeId: "unframed",
      formatId: "50x30",
      quantity: 1,
      express: false,
    });
    expect(r.totalPrice).toBe(0);
  });

  it("✕ stawki własnego rozmiaru: znika opcja „Własny rozmiar” tylko w tym trybie", async () => {
    await save((p, tomb) => cross(p, tomb, "canvas-framed-custom-m2"));
    const c = await import("../src/categories/canvas");
    const { getPrice } = await import("../src/services/priceService");
    const data = getPrice("canvas") as any;
    const framed = data.modes.find((m: any) => m.id === "framed");
    const unframed = data.modes.find((m: any) => m.id === "unframed");
    expect(c.isCanvasCustomSizeAvailable("framed", framed)).toBe(false);
    expect(c.isCanvasCustomSizeAvailable("unframed", unframed)).toBe(true);
  });

  it("✕ stawki ramki (z oprawą) też chowa „Własny rozmiar” z oprawą", async () => {
    await save((p, tomb) => cross(p, tomb, "canvas-framed-custom-border"));
    const c = await import("../src/categories/canvas");
    const { getPrice } = await import("../src/services/priceService");
    const data = getPrice("canvas") as any;
    const framed = data.modes.find((m: any) => m.id === "framed");
    expect(c.isCanvasCustomSizeAvailable("framed", framed)).toBe(false);
  });

  it("✕ wszystkich rozmiarów trybu: lista pusta (widok pokaże „Brak dostępnych rozmiarów”)", async () => {
    await save((p, tomb) =>
      cross(p, tomb, ...Object.keys(p).filter((k) => /^canvas-unframed-\d+x\d+$/.test(k)))
    );
    const c = await import("../src/categories/canvas");
    const { getPrice } = await import("../src/services/priceService");
    const data = getPrice("canvas") as any;
    expect(c.getCanvasFormatOptions("unframed", data)).toEqual([]);
  });

  it("dodaj ponownie: zdjęcie nagrobka + zapis klucza przywraca rozmiar z ceną z klucza", async () => {
    await save((p, tomb) => cross(p, tomb, "canvas-unframed-50x30"));
    await save((p, tomb) => {
      delete p[tomb("canvas-unframed-50x30")];
      p["canvas-unframed-50x30"] = 41;
    });
    const c = await import("../src/categories/canvas");
    const { getPrice } = await import("../src/services/priceService");
    const data = getPrice("canvas") as any;
    expect(
      c.getCanvasFormatOptions("unframed", data).find((o) => o.id === "50x30")?.available
    ).toBe(true);
    expect(
      c.calculateCanvas({ modeId: "unframed", formatId: "50x30", quantity: 1, express: false })
        .tierPrice
    ).toBe(41);
  });
});

describe("A2 — Canvas: dodaj ponownie przez kreator (materiał dynamiczny o tym samym id)", () => {
  it("rozmiar po ✕ wraca z ceną wpisaną w kreatorze; stary nagrobek go nie blokuje", async () => {
    await save((p, tomb) => cross(p, tomb, "canvas-unframed-50x30"));
    vi.resetModules();
    const ps = await import("../src/services/priceService");
    const dm = await import("../src/core/dynamicMaterials");
    const vk = await import("../src/core/variantKeys");
    ps.setVariantDefinitions([
      {
        key: dm.buildMaterialAssignmentKey("canvasUnframed", "50x30"),
        categoryId: "canvasUnframed",
        subcategoryPrefix: vk.MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: "50x30",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    ps.setPrice(`defaultPrices.canvas-unframed-50x30-${vk.buildTierSuffix(1, null)}`, 41);
    const c = await import("../src/categories/canvas");
    const data = ps.getPrice("canvas") as any;
    expect(
      c.getCanvasFormatOptions("unframed", data).find((o) => o.id === "50x30")?.available
    ).toBe(true);
    expect(
      c.calculateCanvas({ modeId: "unframed", formatId: "50x30", quantity: 1, express: false })
        .tierPrice
    ).toBe(41);
    ps.setVariantDefinitions([]);
  });
});

describe("B — nowy zakres czytany regułą „sąsiedni zakres”", () => {
  it("Solwent: po ✕ 41+ nowy zakres 41-60 liczy cenę; powyżej — ostatni niższy", async () => {
    await save((p, tomb) => {
      cross(p, tomb, "solwent-150g-41+");
      p["solwent-150g-41-60"] = 7;
    });
    const m = await import("../src/categories/solwent-plakaty");
    expect(m.calculateSolwentPlakaty({ material: "150g", areaM2: 50 }).tierPrice).toBe(7);
    expect(m.calculateSolwentPlakaty({ material: "150g", areaM2: 80 }).tierPrice).toBe(7);
  });

  it("Solwent: nachodzący zakres nie zmienia ceny istniejącego zakresu", async () => {
    const m0 = await import("../src/categories/solwent-plakaty");
    const ref = m0.calculateSolwentPlakaty({ material: "150g", areaM2: 15 }).tierPrice;
    await save((p) => {
      p["solwent-150g-12-18"] = 1234;
    });
    const m = await import("../src/categories/solwent-plakaty");
    expect(m.calculateSolwentPlakaty({ material: "150g", areaM2: 15 }).tierPrice).toBe(ref);
  });

  it("Banner: po ✕ 51+ zakres 51-80 jest czytany", async () => {
    await save((p, tomb) => {
      cross(p, tomb, "banner-powlekany-51+");
      p["banner-powlekany-51-80"] = 9;
    });
    const m = await import("../src/categories/banner");
    expect(
      m.calculateBanner({ material: "powlekany", areaM2: 60, oczkowanie: false }).tierPrice
    ).toBe(9);
  });

  it("Rollup: zakres 11-20 (poza fabrycznymi 1-5, 6-10) jest czytany; nachodzący 8-12 nie", async () => {
    const m0 = await import("../src/categories/roll-up");
    const ref8 = m0.calculateRollUp({
      format: "100x200",
      qty: 8,
      isReplacement: false,
      express: false,
    }).tierPrice;
    await save((p) => {
      p["rollup-100x200-11-20"] = 11;
      p["rollup-100x200-8-12"] = 777;
    });
    const m = await import("../src/categories/roll-up");
    const calc = (qty: number) =>
      m.calculateRollUp({ format: "100x200", qty, isReplacement: false, express: false }).tierPrice;
    expect(calc(15)).toBe(11);
    expect(calc(8)).toBe(ref8);
  });

  it("Folia szroniona: po ✕ 51+ zakres 51-80 jest czytany", async () => {
    await save((p, tomb) => {
      cross(p, tomb, "folia-szroniona-wydruk-51+");
      p["folia-szroniona-wydruk-51-80"] = 5;
    });
    const m = await import("../src/categories/folia-szroniona");
    expect(
      m.calculateFoliaSzroniona({
        serviceId: "material-only",
        widthMm: 1000,
        heightMm: 60_000,
        express: false,
      }).tierPrice
    ).toBe(5);
  });

  it("Druk A4/A3: po ✕ 5000+ zakres 5000-9000 jest czytany; nachodzący 30-60 nie", async () => {
    const m0 = await import("../src/core/compat-logic");
    const ref = m0.calculateSimplePrint({ ...drukBase, pages: 40 }).unitPrice;
    await save((p, tomb) => {
      cross(p, tomb, "druk-bw-a4-5000+");
      p["druk-bw-a4-5000-9000"] = 0.11;
      p["druk-bw-a4-30-60"] = 9.99;
    });
    const m = await import("../src/core/compat-logic");
    expect(m.calculateSimplePrint({ ...drukBase, pages: 7000 }).unitPrice).toBe(0.11);
    expect(m.calculateSimplePrint({ ...drukBase, pages: 40 }).unitPrice).toBe(ref);
  });

  it("klucz niekanoniczny / z nagrobkiem / cena ≤0 nie liczy się (Solwent)", async () => {
    await save((p, tomb) => {
      cross(p, tomb, "solwent-150g-41+");
      p["solwent-150g-041-60"] = 7;
      p["solwent-150g-41-"] = 7;
      p["solwent-150g-50-40"] = 7;
      p["solwent-150g-41-60"] = 0;
    });
    const m = await import("../src/categories/solwent-plakaty");
    // brak poprawnego zakresu → ostatni niższy zakres fabryczny (21-40)
    const last = m.calculateSolwentPlakaty({ material: "150g", areaM2: 40 }).tierPrice;
    expect(m.calculateSolwentPlakaty({ material: "150g", areaM2: 50 }).tierPrice).toBe(last);
  });
});

describe("B — walidacja nakładania w kreatorze (evaluateRangeKeyAddition)", () => {
  async function evalKey(
    category: string,
    key: string,
    mutate?: (p: PriceMap, t: (k: string) => string) => void
  ) {
    const { evaluateRangeKeyAddition } = await import("../src/core/rangeTiers");
    const ts = await import("../src/core/tombstones");
    const op = await import("../src/core/orphanedPriceKeys");
    const prices: PriceMap = { ...(op.getFactoryDefaultPricesMap() as PriceMap) };
    mutate?.(prices, ts.buildTombstoneKey);
    return evaluateRangeKeyAddition(category, key, prices);
  }

  it("zakres nachodzący na aktywny odrzucony z komunikatem po polsku", async () => {
    const r = await evalKey("solwent", "solwent-150g-15-25");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/nak[łl]ada/i);
  });

  it("zakres wolny po ✕ przechodzi", async () => {
    const r = await evalKey("solwent", "solwent-150g-41-60", (p, t) => {
      delete p["solwent-150g-41+"];
      p[t("solwent-150g-41+")] = 1;
    });
    expect(r.ok).toBe(true);
  });

  it("zakres z nagrobkiem wolno dodać ponownie (nachodzi tylko na nagrobkowany)", async () => {
    const r = await evalKey("solwent", "solwent-150g-10-20", (p, t) => {
      delete p["solwent-150g-10-20"];
      p[t("solwent-150g-10-20")] = 1;
    });
    expect(r.ok).toBe(true);
  });

  it("klucz spoza rodziny zakresów jest pomijany (ok)", async () => {
    expect((await evalKey("solwent", "solwent-150g-cos-innego")).ok).toBe(true);
    expect((await evalKey("artykuly", "artykuly-x-1-5")).ok).toBe(true);
  });

  it("górna granica > 50000 i etykieta 51+ w trybie nazwy są odrzucane", async () => {
    expect((await evalKey("banner", "banner-powlekany-100-60000")).ok).toBe(false);
    const { evaluateRangeKeyAddition } = await import("../src/core/rangeTiers");
    expect(evaluateRangeKeyAddition("banner", "banner-powlekany-51", {}, true).ok).toBe(false);
    expect(evaluateRangeKeyAddition("banner", "banner-powlekany-51", {}, false).ok).toBe(true);
  });

  it("Druk, Banner, Rollup, Folia: nakładanie odrzucone", async () => {
    expect((await evalKey("druk-a4-a3", "druk-bw-a4-10-30")).ok).toBe(false);
    expect((await evalKey("banner", "banner-powlekany-30-40")).ok).toBe(false);
    expect((await evalKey("rollup", "rollup-100x200-4-7")).ok).toBe(false);
    expect((await evalKey("folia", "folia-szroniona-wydruk-10-30")).ok).toBe(false);
    expect((await evalKey("rollup", "rollup-100x200-11-20")).ok).toBe(true);
  });
});
