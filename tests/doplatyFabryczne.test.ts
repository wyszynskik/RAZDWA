/**
 * D-232: dopłaty fabryczne i opcje doliczane — trwałe ✕ dla 5 kluczy
 * (zadruk >25%, 3 opcje Wlepek, rabat Zaproszeń za sztukę), ochrona stawek
 * papieru/EXPRESS przed ✕ oraz przywracanie usuniętych pozycji z Ustawień.
 *
 * Macierz jak w D-231: {✕ fabryczna, ✕ nadpisana} × {po ✕, reload, pobranie
 * arkusza, stary arkusz} + „dodaj ponownie”. Bramkę ✕ z Ustawień odwzorowuje
 * para isTombstoneAllowedForCategory + isTombstoneSuppressedKey.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let storage: Record<string, string> = {};

function stubStorage(): void {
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
}

type PriceMap = Record<string, number | null>;

interface Session {
  ps: typeof import("../src/services/priceService");
  ts: typeof import("../src/core/tombstones");
  cs: typeof import("../src/services/catalogSync");
  op: typeof import("../src/core/orphanedPriceKeys");
  fs: typeof import("../src/core/factorySurcharges");
}

async function newSession(): Promise<Session> {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  const ts = await import("../src/core/tombstones");
  const cs = await import("../src/services/catalogSync");
  const op = await import("../src/core/orphanedPriceKeys");
  const fs = await import("../src/core/factorySurcharges");
  return { ps, ts, cs, op, fs };
}

function makeRemote(prices: PriceMap) {
  return {
    prices,
    variants: [],
    catalogRevision: 9,
    catalogUpdatedAt: "2026-12-20T00:00:00.000Z",
  };
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

interface Probe {
  /** Zakładki Ustawień, w których klucz jest widoczny (każda ma ✕). */
  categories: string[];
  key: string;
  /** Dopłata/rabat widoczny w kalkulatorze; 0 = opcja niedostępna / brak dopłaty. */
  read: () => Promise<number>;
  /** Wartość „dodaj ponownie” (inna niż fabryczna; dla rabatu musi być w (0; 1)). */
  readd: number;
  override: number;
}

const zadruk = async (): Promise<number> => {
  const m = await import("../src/core/compat-logic");
  const base = { mode: "bw", format: "A4", pages: 10, email: false } as const;
  const on = m.calculateSimplePrint({ ...base, ink25: true, ink25Qty: 10 }).grandTotal as number;
  const off = m.calculateSimplePrint({ ...base, ink25: false, ink25Qty: 0 }).grandTotal as number;
  return parseFloat((on - off).toFixed(2));
};
const zadrukRate = async (): Promise<number> => {
  const m = await import("../src/core/compat");
  return m.resolveZadruk25Rate();
};
const wlepkiMod = (modId: string) => async (): Promise<number> => {
  const m = await import("../src/categories/wlepki-naklejki");
  const base = m.calculateWlepki({ groupId: "wlepki_obrys_folia", area: 2, modifiers: [] });
  const withMod = m.calculateWlepki({ groupId: "wlepki_obrys_folia", area: 2, modifiers: [modId] });
  return parseFloat(((withMod.totalPrice as number) - (base.totalPrice as number)).toFixed(2));
};
const zaprRabat = async (): Promise<number> => {
  const m = await import("../src/categories/zaproszenia-kreda");
  return m.resolveZaproszeniaSztDiscountRate();
};

const PROBES: Probe[] = [
  {
    categories: ["druk-a4-a3", "modifiers"],
    key: "modifier-druk-zadruk25",
    read: zadruk,
    override: 0.8,
    readd: 0.7,
  },
  {
    categories: ["druk-a4-a3", "modifiers"],
    key: "modifier-druk-zadruk25",
    read: zadrukRate,
    override: 0.8,
    readd: 0.7,
  },
  {
    categories: ["wlepki"],
    key: "wlepki-modifier-mocny-klej",
    read: wlepkiMod("mocny_klej"),
    override: 0.3,
    readd: 0.2,
  },
  {
    categories: ["wlepki"],
    key: "wlepki-modifier-arkusze",
    read: wlepkiMod("arkusze"),
    override: 5,
    readd: 4,
  },
  {
    categories: ["wlepki"],
    key: "wlepki-modifier-pojedyncze",
    read: wlepkiMod("pojedyncze"),
    override: 15,
    readd: 12,
  },
  {
    categories: ["modifiers"],
    key: "modifier-zaproszenia-rabat",
    read: zaprRabat,
    override: 0.25,
    readd: 0.15,
  },
];

function simulateX(s: Session, probe: Probe): void {
  for (const category of probe.categories) {
    expect(s.ts.isTombstoneAllowedForCategory(category), `kategoria ${category} dozwolona`).toBe(
      true
    );
    expect(
      s.ts.isTombstoneSuppressedKey(category, probe.key),
      `rodzina nagrobka (${category}) łapie ${probe.key}`
    ).toBe(true);
  }
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  delete prices[probe.key];
  prices[s.ts.buildTombstoneKey(probe.key)] = 1;
  s.ps.setPrice("defaultPrices", prices);
}

function overrideKey(s: Session, key: string, value: number): void {
  const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
  prices[key] = value;
  s.ps.setPrice("defaultPrices", prices);
}

describe("D-232 — trwałe ✕ pięciu dopłat fabrycznych (macierz)", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  const run = (probe: Probe, variant: "fabryczna" | "nadpisana", idx: number): void => {
    it(`#${idx} ${probe.key} — ✕ ${variant}`, async () => {
      storage = {};
      let s = await newSession();
      const factory = s.op.getFactoryDefaultPricesMap() as PriceMap;
      const factoryValue = factory[probe.key];
      expect(typeof factoryValue, `klucz fabryczny ${probe.key}`).toBe("number");

      const base = await probe.read();
      expect(base, `baza ${probe.key}`).toBeGreaterThan(0);
      if (variant === "nadpisana") {
        overrideKey(s, probe.key, probe.override);
        expect(close(await probe.read(), base), "nadpisanie zmienia wynik").toBe(false);
      }

      simulateX(s, probe);
      expect(await probe.read(), "po ✕ — opcja niedostępna, nic nie dolicza").toBe(0);
      const saved: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
      const savedStorage = { ...storage };

      s = await newSession();
      expect(await probe.read(), "po reload").toBe(0);

      const pull = await s.cs.applyCatalogState(makeRemote(saved));
      expect(pull.ok).toBe(true);
      expect(await probe.read(), "po pobraniu arkusza").toBe(0);

      storage = { ...savedStorage };
      s = await newSession();
      const stale = await s.cs.applyCatalogState(
        makeRemote({ ...saved, [probe.key]: factoryValue as number })
      );
      expect(stale.ok).toBe(true);
      expect(await probe.read(), "po starym arkuszu").toBe(0);

      // Dodaj ponownie: LIFT + nowa wartość → dopłata wraca z NOWĄ stawką.
      const readd: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
      delete readd[s.ts.buildTombstoneKey(probe.key)];
      readd[probe.key] = probe.readd;
      s.ps.setPrice("defaultPrices", readd);
      const back = await probe.read();
      expect(back, "po dodaniu ponownie").toBeGreaterThan(0);
      expect(close(back, base), "wraca z nową stawką, nie fabryczną").toBe(false);
      const savedReadd: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
      s = await newSession();
      expect(close(await probe.read(), back), "po reload").toBe(true);
      await s.cs.applyCatalogState(makeRemote(savedReadd));
      expect(close(await probe.read(), back), "po arkuszu").toBe(true);
    });
  };

  PROBES.forEach((probe, i) => {
    run(probe, "fabryczna", i);
    run(probe, "nadpisana", i);
  });

  it("bez ✕ kwoty bez zmian (zadruk 50% ceny strony, mocny klej +12%)", async () => {
    await newSession();
    const m = await import("../src/core/compat-logic");
    const on = m.calculateSimplePrint({
      mode: "bw",
      format: "A4",
      pages: 10,
      email: false,
      ink25: true,
      ink25Qty: 10,
    });
    const off = m.calculateSimplePrint({
      mode: "bw",
      format: "A4",
      pages: 10,
      email: false,
      ink25: false,
      ink25Qty: 0,
    });
    expect(
      close(
        (on.grandTotal as number) - (off.grandTotal as number),
        0.5 * 10 * (on.unitPrice as number)
      )
    ).toBe(true);
    const w = await import("../src/categories/wlepki-naklejki");
    expect(
      w.calculateWlepki({ groupId: "wlepki_obrys_folia", area: 1, modifiers: ["mocny_klej"] })
        .totalPrice
    ).toBeCloseTo(75.04);
  });
});

describe("D-232 — stawki papieru i EXPRESS nie mają ✕, nagrobek ignorowany", () => {
  const PROTECTED = [
    "modifier-satyna",
    "modifier-modigliani",
    "modifier-satyna-eko",
    "modifier-express",
  ];
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("żadna kategoria nie ma rodziny nagrobka dla tych kluczy", async () => {
    const s = await newSession();
    for (const key of PROTECTED) {
      for (const cat of s.ts.TOMBSTONE_ALLOWED_CATEGORIES) {
        expect(s.ts.isTombstoneSuppressedKey(cat, key), `${cat} łapie ${key}`).toBe(false);
      }
      expect(s.fs.isProtectedRateKey(key)).toBe(true);
    }
    expect(s.fs.isProtectedRateKey("modifier-druk-zadruk25")).toBe(false);
  });

  it("nagrobek w danych jest ignorowany: stawka dalej liczona (także edytowana), wiersz nie znika", async () => {
    const s = await newSession();
    const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    for (const key of PROTECTED) {
      prices[key] = 0.33;
      prices[s.ts.buildTombstoneKey(key)] = 1;
    }
    s.ps.setPrice("defaultPrices", prices);
    const compat = await import("../src/core/compat");
    for (const key of PROTECTED) {
      expect(compat.resolveStoredPrice(key, 0.99), key).toBe(0.33);
      expect(compat.isStoredPriceTombstoned(key), key).toBe(false);
    }
    const collected = s.ts.collectTombstonedKeys(prices);
    for (const key of PROTECTED) expect(collected.has(key)).toBe(false);
    const stripped = s.ts.stripTombstonedOriginals(prices);
    for (const key of PROTECTED) expect(stripped[key]).toBe(0.33);
    // Wspólna lista przywracania też ich nie pokazuje (nie da się ich „usunąć”).
    expect(s.fs.listRestorableKeys(prices, () => true)).toEqual([]);
  });
});

describe("D-232 — rejestr „Dopłaty i opcje fabryczne”", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("każdy klucz rejestru jest fabryczny, ma jednostkę, a usuwalne mają rodzinę nagrobka", async () => {
    const s = await newSession();
    const factory = s.op.getFactoryDefaultPricesMap() as PriceMap;
    const pc = await import("../src/core/productCat");
    for (const opt of s.fs.FACTORY_OPTIONS) {
      expect(typeof factory[opt.key], `fabryczny ${opt.key}`).toBe("number");
      expect(s.fs.formatFactoryValue(opt.unit, 1)).not.toBe("—");
      if (opt.removable) {
        const cats = pc.BASE_PRICE_CATEGORIES.filter((c) =>
          c.prefixes.some((p) => opt.key.startsWith(p))
        ).map((c) => c.id);
        expect(
          cats.some((id) => s.ts.isTombstoneSuppressedKey(id, opt.key)),
          `${opt.key}: ✕ musi mieć rodzinę nagrobka w swojej zakładce`
        ).toBe(true);
      } else {
        expect(s.fs.isProtectedRateKey(opt.key) || opt.key === "modifier-express").toBe(true);
      }
    }
    // Opcje doliczane z D-231 (reguła 2) są w rejestrze jako usuwalne, kwotowe.
    for (const key of [
      "druk-email",
      "druk-label-sticker",
      "druk-koszulka",
      "banner-oczkowanie",
      "rollup-wymiana-labor",
      "rollup-wymiana-m2",
      "cad-klient-skladanie",
      "cad-nieformatowe-skladanie",
      "cad-paski-wzmacniajace",
      "cad-skanowanie",
    ]) {
      const opt = s.fs.FACTORY_OPTIONS.find((o) => o.key === key);
      expect(opt, key).toBeDefined();
      expect(opt?.removable).toBe(true);
      expect(opt?.unit).not.toBe("percent");
    }
  });

  it("jednostka wlepek: mocny klej = %, arkusze/pojedyncze = zł/m²", async () => {
    const s = await newSession();
    const unit = (k: string) => s.fs.FACTORY_OPTIONS.find((o) => o.key === k)?.unit;
    expect(unit("wlepki-modifier-mocny-klej")).toBe("percent");
    expect(unit("wlepki-modifier-arkusze")).toBe("pln-m2");
    expect(unit("wlepki-modifier-pojedyncze")).toBe("pln-m2");
  });

  it("formatowanie i parsowanie: % wpisywany jako procent, zapisywany jako ułamek", async () => {
    const s = await newSession();
    expect(s.fs.formatFactoryValue("percent", 0.12)).toBe("+12%");
    expect(s.fs.formatFactoryValue("pln-szt", 1)).toBe("1,00 zł/szt.");
    expect(s.fs.formatFactoryValue("pln-m2", 2.5)).toBe("2,50 zł/m²");
    expect(s.fs.parseFactoryInput("percent", "15")).toBeCloseTo(0.15);
    expect(s.fs.parseFactoryInput("percent", "7,5")).toBeCloseTo(0.075);
    expect(s.fs.parseFactoryInput("pln", "3,20")).toBe(3.2);
    expect(s.fs.parseFactoryInput("pln", "0")).toBeNull();
    expect(s.fs.parseFactoryInput("pln", "-1")).toBeNull();
    expect(s.fs.parseFactoryInput("pln", "abc")).toBeNull();
    expect(s.fs.parseFactoryInput("pln", "")).toBeNull();
  });
});

describe("D-232 — przywracanie usuniętej pozycji z Ustawień (lista + wartość)", () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    storage = {};
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("opcja z D-231 (druk-email): ✕ → przywróć z ceną → wraca po reload i po arkuszu", async () => {
    let s = await newSession();
    const emailFee = async () => {
      const m = await import("../src/core/compat-logic");
      return m.calculateSimplePrint({
        mode: "bw",
        format: "A4",
        pages: 10,
        email: true,
        ink25: false,
        ink25Qty: 0,
      }).emailTotal;
    };
    expect(await emailFee()).toBeGreaterThan(0);
    const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    delete prices["druk-email"];
    prices[s.ts.buildTombstoneKey("druk-email")] = 1;
    s.ps.setPrice("defaultPrices", prices);
    expect(await emailFee()).toBe(0);

    const working: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    expect(s.fs.listRestorableKeys(working, (k) => k === "druk-email")).toEqual(["druk-email"]);
    s.fs.restoreTombstonedKey(working, "druk-email", 1.75);
    expect(working["druk-email"]).toBe(1.75);
    expect(s.ts.isTombstoned(working, "druk-email")).toBe(false);
    s.ps.setPrice("defaultPrices", working);
    expect(await emailFee()).toBe(1.75);
    const saved = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };

    s = await newSession();
    expect(await emailFee()).toBe(1.75);
    await s.cs.applyCatalogState(makeRemote(saved));
    expect(await emailFee()).toBe(1.75);
    // Po przywróceniu nie zostaje nagrobek, więc lista przywracania jest pusta.
    expect(s.fs.listRestorableKeys(saved, () => true)).toEqual([]);
  });

  it("pozycja główna z D-231 reguła 1 (artykuly-dugopis) wraca z wpisaną ceną", async () => {
    let s = await newSession();
    const price = async () => {
      const m = await import("../src/categories/artykuly-biurowe");
      for (const c of m.getRenderedArtykulyBiuroweCategories())
        for (const i of c.items) if (i.id === "dugopis") return i.price ?? 0;
      return 0;
    };
    expect(await price()).toBeGreaterThan(0);
    const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    delete prices["artykuly-dugopis"];
    prices[s.ts.buildTombstoneKey("artykuly-dugopis")] = 1;
    s.ps.setPrice("defaultPrices", prices);
    expect(await price()).toBe(0);
    const working: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    expect(s.fs.listRestorableKeys(working, (k) => k.startsWith("artykuly-"))).toContain(
      "artykuly-dugopis"
    );
    s.fs.restoreTombstonedKey(working, "artykuly-dugopis", 2.4);
    s.ps.setPrice("defaultPrices", working);
    s = await newSession();
    expect(await price()).toBe(2.4);
  });

  it("próg D-224 (skan-auto-10-49) wraca z wpisaną ceną i zakres znów jest aktywny", async () => {
    let s = await newSession();
    const unit = async () => {
      const m = await import("../src/core/compat-logic");
      return m.calculateSimpleScan({ type: "auto", pages: 20 }).unitPrice;
    };
    const base = await unit();
    const prices: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    delete prices["skan-auto-10-49"];
    prices[s.ts.buildTombstoneKey("skan-auto-10-49")] = 1;
    s.ps.setPrice("defaultPrices", prices);
    expect(close(await unit(), base)).toBe(false);
    const working: PriceMap = { ...(s.ps.getPrice("defaultPrices") as PriceMap) };
    s.fs.restoreTombstonedKey(working, "skan-auto-10-49", base + 0.11);
    s.ps.setPrice("defaultPrices", working);
    s = await newSession();
    expect(close(await unit(), base + 0.11)).toBe(true);
  });

  it("lista przywracania: każda rodzina SUPPRESSED_KEY_FAMILIES trafia do swojej zakładki", async () => {
    const s = await newSession();
    const pc = await import("../src/core/productCat");
    const factory = Object.keys(s.op.getFactoryDefaultPricesMap());
    for (const category of s.ts.TOMBSTONE_ALLOWED_CATEGORIES) {
      const cat = pc.BASE_PRICE_CATEGORIES.find((c) => c.id === category);
      if (!cat) continue;
      const sample = factory.find(
        (k) =>
          cat.prefixes.some((p) => k.startsWith(p)) &&
          s.ts.isTombstoneSuppressedKey(category, k) &&
          !s.fs.isProtectedRateKey(k)
      );
      if (!sample) continue;
      const prices: PriceMap = { [s.ts.buildTombstoneKey(sample)]: 1 };
      const inTab = s.fs.listRestorableKeys(prices, (k) =>
        cat.prefixes.some((p) => k.startsWith(p))
      );
      expect(inTab, `${category}: ${sample}`).toContain(sample);
    }
  });
});
