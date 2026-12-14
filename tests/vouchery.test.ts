import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  quoteVouchery,
  getVoucheryTiers,
  getVoucheryLegendRows,
  getVoucheryVariantSource,
} from "../src/categories/vouchery";
import {
  getPrice,
  resetPrices,
  setPrice,
  setVariantDefinitions,
  type VariantDefinition,
} from "../src/services/priceService";
import { buildSurchargeVariant, surchargeRateKey } from "../src/core/dynamicSurcharges";

afterEach(() => {
  resetPrices();
  setVariantDefinitions([]);
  vi.unstubAllGlobals();
  // Testy w "D-102: brak ceny bazowej" stubują globalThis.localStorage na
  // świeży mock w swoim beforeEach i nie odstubowują go przed TYM afterEach —
  // więc powyższy resetPrices() woła applyStorageOverrides() na TYM mocku
  // (nie na prawdziwym localStorage), merge'ując jego zrzut defaultPrices do
  // modułowego `_prices`. unstubAllGlobals() przywraca prawdziwy
  // localStorage, ale `_prices` zostaje z wartościami wymieszanymi z mocka.
  // Drugi resetPrices() PO unstubAllGlobals() resynchronizuje `_prices` z
  // prawdziwym localStorage — inaczej kolejny test w tym pliku (poza tym
  // describe) czytałby zanieczyszczone `_prices.defaultPrices`.
  resetPrices();
});

describe("Vouchery Category", () => {
  it("should calculate 5 szt dwustronne without modifiers", () => {
    const result = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: false,
      modigliani: false,
      express: false,
    });
    expect(result.totalPrice).toBe(43);
  });

  it("should calculate 5 szt dwustronne with satin (+12%)", () => {
    const result = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: true,
      modigliani: false,
      express: false,
    });
    // 43 * 1.12 = 48.16
    expect(result.totalPrice).toBe(48.16);
  });

  it("satyna + EXPRESS: EXPRESS mnożnikiem na końcu (D-113)", () => {
    const result = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: true,
      modigliani: false,
      express: true,
    });
    // 43 * 1.12 (satyna) = 48,16; * 1.20 (EXPRESS) = 57,792 -> 57,79
    expect(result.totalPrice).toBe(57.79);
  });

  it("should interpolate for qty between tiers (11 szt between 10→52 and 15→60)", () => {
    // t = (11-10)/(15-10) = 0.2 → 52 + 0.2*8 = 53.60
    const result = quoteVouchery({
      qty: 11,
      sides: "single",
      satin: false,
      modigliani: false,
      express: false,
    });
    expect(result.totalPrice).toBe(53.6);
  });

  it("should calculate with Modigliani as Satin +20%", () => {
    const result = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: false,
      modigliani: true,
      express: false,
    });
    // 43 * 1.12 = 48.16; 48.16 * 1.20 = 57.792 -> 57.79
    expect(result.totalPrice).toBe(57.79);
  });

  it("Modigliani + EXPRESS: EXPRESS mnożnikiem na końcu, modifiersTotal tylko materiał (D-113)", () => {
    const result = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: false,
      modigliani: true,
      express: true,
    });
    // materiał: 43 * 1.12 * 1.20 = 57,792 (baza + 14,79 dopłaty materiałowej)
    expect(result.modifiersTotal).toBe(14.79);
    // EXPRESS na końcu: 57,792 * 1.20 = 69,3504 -> 69,35
    expect(result.totalPrice).toBe(69.35);
  });

  describe("Interpolacja liniowa", () => {
    it("qty=12 single: między 10→52 a 15→60, t=0.4 → 55.2 zł", () => {
      const result = quoteVouchery({
        qty: 12,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(result.totalPrice).toBe(55.2);
    });

    it("qty=17 single: między 15→60 a 20→67, t=0.4 → 62.8 zł", () => {
      const result = quoteVouchery({
        qty: 17,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(result.totalPrice).toBe(62.8);
    });

    it("qty=35 single: powyżej max (30→84) → per-unit 35×84/30 = 98 zł (D-110)", () => {
      const result = quoteVouchery({
        qty: 35,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      // D-110: powyżej ostatniego progu cena/szt tego progu × ilość,
      // nie płaska kwota progu. 84/30 = 2,80 zł/szt × 35 = 98,00.
      expect(result.totalPrice).toBe(98);
    });

    it("qty=0 single: poniżej min (1→20) → clamp do 20 zł", () => {
      const result = quoteVouchery({
        qty: 0,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(result.totalPrice).toBe(20);
    });
  });

  describe("Powyżej najwyższego progu: per-unit (D-110)", () => {
    it("qty=30 single: granica (najwyższy próg) → 84,00 zł bez zmiany", () => {
      const result = quoteVouchery({
        qty: 30,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      // Na granicy per-unit = cena progu: 30×84/30 = 84.
      expect(result.totalPrice).toBe(84);
    });

    it("qty=31 single: tuż powyżej max → 31×84/30 = 86,80 zł", () => {
      const result = quoteVouchery({
        qty: 31,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(result.totalPrice).toBe(86.8);
    });

    it("qty=50 double: powyżej max (30→120) → 50×120/30 = 200,00 zł", () => {
      const result = quoteVouchery({
        qty: 50,
        sides: "double",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(result.totalPrice).toBe(200);
    });

    it("qty=50 single + satyna: baza per-unit 140 → +12% = 156,80 zł", () => {
      const result = quoteVouchery({
        qty: 50,
        sides: "single",
        satin: true,
        modigliani: false,
        express: false,
      });
      // baza = 50×84/30 = 140; satyna 140×1,12 = 156,80.
      expect(result.basePrice).toBe(140);
      expect(result.totalPrice).toBe(156.8);
    });

    it("najwyższy próg wyzerowany → per-unit od najwyższego DODATNIEGO progu", () => {
      // Override bazy przez localStorage (resolveStoredPrice czyta LS, nie mapę
      // defaultPrices dla kluczy bazowych vouchery-{qty}-jed).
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
      setPrice("defaultPrices.vouchery-30-jed", 0);

      // Warunek wstępny: najwyższy próg (qty=30) single faktycznie wyzerowany,
      // a próg 25 (74 zł) pozostaje dodatni — inaczej test przechodziłby próżno.
      const tiers = getVoucheryTiers();
      expect(tiers.find((t) => t.qty === 30)?.single).toBe(0);
      expect(tiers.find((t) => t.qty === 25)?.single).toBe(74);

      const result = quoteVouchery({
        qty: 50,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      // Próg 30 wycięty (0 zł); per-unit od najwyższego dodatniego = 25→74:
      // 50×74/25 = 148,00.
      expect(result.basePrice).toBe(148);
      expect(result.totalPrice).toBe(148);
    });
  });

  it("should use a newly added 50 szt voucher tier from stored prices", () => {
    // Realny klucz bazowy dodany przez kreator (prefiks "vouchery-jed-" +
    // buildQuantityKey → "vouchery-{qty}-jed", patrz ustawienia.ts). D-207:
    // getResolvedBaseTiers czyta WYŁĄCZNIE ten kształt — dawny test pisał
    // dowolnie nazwany klucz ("vouchery-1-jed-50szt-180zl") sparsowany
    // heurystyką tekstową, czyli właśnie ten mechanizm, który D-207 zawęża,
    // żeby podkategoria custom nie mogła przypadkiem nadpisać ceny bazowej.
    const prices = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", {
      ...prices,
      "vouchery-50-jed": 180,
    });

    const result = quoteVouchery({
      qty: 50,
      sides: "single",
      satin: false,
      modigliani: false,
      express: false,
    });

    expect(result.tierQty).toBe(50);
    expect(result.totalPrice).toBe(180);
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

    setVariantDefinitions([buildSurchargeVariant("dwustronne", "Dwustronne", ["vouchery"])]);
    setPrice("defaultPrices." + surchargeRateKey("dwustronne"), 0.4);

    const base = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: false,
      modigliani: false,
      express: false,
    });
    const withSurcharge = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: false,
      modigliani: false,
      express: false,
      checkedSurchargeIds: ["dwustronne"],
    });
    expect(withSurcharge.totalPrice).toBeCloseTo(base.totalPrice * 1.4, 2);
  });

  describe("Kolejność D-113 (baza → satyna/Modigliani → dopłaty globalne → EXPRESS)", () => {
    // Baza 100 wymaga trwałego override w localStorage: resolveStoredPrice
    // (klucz "vouchery-30-jed") czyta cache/localStorage, nie mapę defaultPrices.
    beforeEach(() => {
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
    });

    it("baza 100, dopłata globalna 30%, EXPRESS 20% → 156,00", () => {
      setPrice("defaultPrices.vouchery-30-jed", 100);
      setVariantDefinitions([buildSurchargeVariant("globalna", "Globalna", ["vouchery"])]);
      setPrice("defaultPrices." + surchargeRateKey("globalna"), 0.3);
      const result = quoteVouchery({
        qty: 30,
        sides: "single",
        satin: false,
        modigliani: false,
        express: true,
        checkedSurchargeIds: ["globalna"],
      });
      expect(result.basePrice).toBe(100);
      expect(result.totalPrice).toBe(156); // 100 * 1.30 * 1.20
    });

    it("satyna + dopłata globalna + EXPRESS: EXPRESS najbardziej zewnętrzny → 174,72", () => {
      setPrice("defaultPrices.vouchery-30-jed", 100);
      setVariantDefinitions([buildSurchargeVariant("globalna", "Globalna", ["vouchery"])]);
      setPrice("defaultPrices." + surchargeRateKey("globalna"), 0.3);
      const result = quoteVouchery({
        qty: 30,
        sides: "single",
        satin: true,
        modigliani: false,
        express: true,
        checkedSurchargeIds: ["globalna"],
      });
      expect(result.basePrice).toBe(100);
      // 100 * 1.12 (satyna) * 1.30 (dopłata) * 1.20 (EXPRESS) = 174,72
      expect(result.totalPrice).toBe(174.72);
    });

    it("bez dopłat i bez EXPRESS: wynik = baza bez zmiany", () => {
      setPrice("defaultPrices.vouchery-30-jed", 100);
      const result = quoteVouchery({
        qty: 30,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(result.totalPrice).toBe(100);
    });
  });

  describe("D-102: brak ceny bazowej → null (nigdy 0)", () => {
    const BASE_TIERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30];

    beforeEach(() => {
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
    });

    it("pusta tabela (wszystkie progi wyzerowane, obie strony) → basePrice i totalPrice = null", () => {
      for (const qty of BASE_TIERS) {
        setPrice(`defaultPrices.vouchery-${qty}-jed`, 0);
        setPrice(`defaultPrices.vouchery-${qty}-dwu`, 0);
      }
      const result = quoteVouchery({
        qty: 5,
        sides: "double",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(result.basePrice).toBeNull();
      expect(result.totalPrice).toBeNull();
      expect(result.modifiersTotal).toBe(0);
    });

    it("powyżej max + wszystkie progi jednostronne wyzerowane → null (brak dodatnich progów)", () => {
      // D-110 + D-102: powyżej najwyższego progu per-unit kotwiczy na najwyższym
      // DODATNIM progu; gdy żaden nie jest dodatni, cena to "—" (null), nie 0 zł.
      for (const qty of BASE_TIERS) {
        setPrice(`defaultPrices.vouchery-${qty}-jed`, 0);
      }
      const result = quoteVouchery({
        qty: 50,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(result.basePrice).toBeNull();
      expect(result.totalPrice).toBeNull();
      expect(result.modifiersTotal).toBe(0);
    });

    it("brak ceny tylko strony dwustronnej → double=null, single liczy się normalnie", () => {
      // Jawnie ustawiamy obie strony progu qty=1 (nie tylko "dwu"): setPrice na
      // ścieżce "defaultPrices.*" serializuje CAŁY obiekt defaultPrices do
      // localStorage, więc bez tego test byłby wrażliwy na wyciek z innych
      // testów w tym pliku (afterEach robi resetPrices() PRZED unstubAllGlobals()).
      setPrice("defaultPrices.vouchery-1-jed", 20);
      for (const qty of BASE_TIERS) {
        setPrice(`defaultPrices.vouchery-${qty}-dwu`, 0);
      }
      const double = quoteVouchery({
        qty: 1,
        sides: "double",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(double.basePrice).toBeNull();
      expect(double.totalPrice).toBeNull();

      const single = quoteVouchery({
        qty: 1,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      expect(single.basePrice).toBe(20);
      expect(single.totalPrice).toBe(20);
    });

    it("próg środkowy z ceną 0 → interpolacja między sąsiednimi DODATNIMI progami (nie z 0)", () => {
      // Jawnie ustawiamy też sąsiadów (9, 15): setPrice na "defaultPrices.*"
      // serializuje CAŁY obiekt do localStorage, więc test musi być
      // samodzielny wobec wycieku z poprzednich testów w tym pliku.
      setPrice("defaultPrices.vouchery-9-jed", 48);
      setPrice("defaultPrices.vouchery-10-jed", 0);
      setPrice("defaultPrices.vouchery-15-jed", 60);
      const result = quoteVouchery({
        qty: 12,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      // Próg 10 wycięty jako nieuzupełniony: interpolacja 9→48 i 15→60,
      // t=(12-9)/(15-9)=0.5 → 48 + 0.5*(60-48) = 54 (nie 24, jak przy 0 wliczonym).
      expect(result.basePrice).toBe(54);
      expect(result.totalPrice).toBe(54);
    });

    it("próg 0 na dokładnej ilości → interpolacja z sąsiadów, nie placeholder", () => {
      setPrice("defaultPrices.vouchery-9-jed", 48);
      setPrice("defaultPrices.vouchery-10-jed", 0);
      setPrice("defaultPrices.vouchery-15-jed", 60);
      const result = quoteVouchery({
        qty: 10,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
      });
      // t=(10-9)/(15-9)=1/6 → 48 + (1/6)*(60-48) = 50.
      expect(result.basePrice).toBe(50);
      expect(result.totalPrice).toBe(50);
    });

    it("brak ceny + satyna/Modigliani/EXPRESS zaznaczone → wciąż null, nic się nie liczy na null", () => {
      for (const qty of BASE_TIERS) {
        setPrice(`defaultPrices.vouchery-${qty}-dwu`, 0);
      }
      const result = quoteVouchery({
        qty: 5,
        sides: "double",
        satin: true,
        modigliani: true,
        express: true,
      });
      expect(result.basePrice).toBeNull();
      expect(result.totalPrice).toBeNull();
      expect(result.modifiersTotal).toBe(0);
    });
  });

  // Replikuje wzory wierszy rozbicia z src/ui/views/vouchery.ts (renderBreakdown):
  // base + satyna + [Modigliani] + EXPRESS(wstecznie od sumy) musi równać się
  // "Razem" z quoteVouchery (bez kopert). Brak infrastruktury DOM dla widoku —
  // testujemy tożsamość arytmetyczną tego samego rozkładu.
  describe("Rozbicie ceny — suma wierszy = Razem (bez dopłat globalnych)", () => {
    const round2 = (n: number) => parseFloat(n.toFixed(2));
    const satinRate = 0.12;
    const modiglianiRate = 0.2;
    const expressRate = 0.2;

    it("satyna + EXPRESS: 43,00 + 5,16 + 9,63 = 57,79", () => {
      const quote = quoteVouchery({
        qty: 5,
        sides: "double",
        satin: true,
        modigliani: false,
        express: true,
      });
      const base = quote.basePrice;
      const satinAmount = round2(base * satinRate);
      const expressAmount = round2(quote.totalPrice - quote.totalPrice / (1 + expressRate));
      expect(base).toBe(43);
      expect(satinAmount).toBe(5.16);
      expect(expressAmount).toBe(9.63);
      expect(round2(base + satinAmount + expressAmount)).toBe(quote.totalPrice);
      expect(quote.totalPrice).toBe(57.79);
    });

    it("Modigliani + EXPRESS: 43,00 + 5,16 + 9,63 + 11,56 = 69,35", () => {
      const quote = quoteVouchery({
        qty: 5,
        sides: "double",
        satin: false,
        modigliani: true,
        express: true,
      });
      const base = quote.basePrice;
      const satinAmount = round2(base * satinRate);
      const modiglianiAmount = round2((base + satinAmount) * modiglianiRate);
      const expressAmount = round2(quote.totalPrice - quote.totalPrice / (1 + expressRate));
      expect(base).toBe(43);
      expect(satinAmount).toBe(5.16);
      expect(modiglianiAmount).toBe(9.63);
      expect(expressAmount).toBe(11.56);
      expect(round2(base + satinAmount + modiglianiAmount + expressAmount)).toBe(quote.totalPrice);
      expect(quote.totalPrice).toBe(69.35);
    });
  });
});

describe("Vouchery — grupy cen format x papier (D-221)", () => {
  const now = "2026-12-01T00:00:00.000Z";

  beforeEach(() => {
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
  });

  function makeGroup(
    prefix: string,
    material: string,
    size: string,
    points: Record<number, number>
  ): { variants: VariantDefinition[]; prices: Record<string, number> } {
    const variants: VariantDefinition[] = Object.keys(points).map((q) => ({
      key: `${prefix}${q}`,
      categoryId: "vouchery",
      subcategoryPrefix: prefix,
      subgroupLabel: `Voucher ${material} (${size})`,
      label: "",
      legend: "",
      calcScheme: "interpolated",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
      materialSizeOptions: [{ material, size }],
    }));
    const prices: Record<string, number> = {};
    for (const [q, p] of Object.entries(points)) prices[`${prefix}${q}`] = p;
    return { variants, prices };
  }

  function seed(groups: ReturnType<typeof makeGroup>[]): void {
    setVariantDefinitions(groups.flatMap((g) => g.variants));
    const base = getPrice("defaultPrices") as Record<string, number>;
    const merged = { ...base };
    for (const g of groups) Object.assign(merged, g.prices);
    setPrice("defaultPrices", merged);
  }

  const A6_350 = () =>
    makeGroup("vouchery-a6-kreda350-", "350g", "a6", {
      1: 30,
      5: 37,
      10: 43,
      20: 49,
      40: 64,
      50: 80,
      70: 105,
      100: 130,
      150: 170,
      200: 199,
    });

  const A6_250 = () =>
    makeGroup("vouchery-a6-kreda250-", "kreda 250g", "a6", {
      1: 30,
      5: 35,
      10: 40,
      20: 45,
      40: 60,
      50: 80,
      70: 90,
      100: 113,
      150: 149,
      200: 180,
    });

  const single = (format: any, paper: string, qty: number, extra: any = {}) =>
    quoteVouchery({
      qty,
      sides: "single",
      satin: false,
      modigliani: false,
      express: false,
      format,
      paper,
      ...extra,
    });

  it("A6 kreda_350 qty 10 = 43,00 (punkt grupy), variantSource grupa", () => {
    seed([A6_350()]);
    const r = single("A6", "kreda_350", 10);
    expect(r.basePrice).toBe(43);
    expect(r.totalPrice).toBe(43);
    expect(r.variantSource).toBe("grupa");
    expect(r.modifiersTotal).toBe(0);
  });

  it("A6 kreda_350 qty 15 = interpolacja 10->43 i 20->49 = 46,00", () => {
    seed([A6_350()]);
    expect(single("A6", "kreda_350", 15).totalPrice).toBe(46);
  });

  it("A6 kreda_350 qty 300 = per-unit 199/200*300 = 298,50 (D-110)", () => {
    seed([A6_350()]);
    expect(single("A6", "kreda_350", 300).totalPrice).toBe(298.5);
  });

  it("A6 kreda_250 qty 15 = interpolacja 10->40 i 20->45 = 42,50 (druga tabela)", () => {
    seed([A6_350(), A6_250()]);
    expect(single("A6", "kreda_250", 15).totalPrice).toBe(42.5);
    // Nie miesza tabel: 350g przy tej samej ilosci dalej 46,00.
    expect(single("A6", "kreda_350", 15).totalPrice).toBe(46);
  });

  it("A6 kreda_200 (bez grupy) = cena A4 kreda_200, grosz w grosz", () => {
    seed([A6_350()]);
    const a6 = single("A6", "kreda_200", 10);
    const a4 = quoteVouchery({
      qty: 10,
      sides: "single",
      satin: false,
      modigliani: false,
      express: false,
    });
    expect(a6.totalPrice).toBe(a4.totalPrice);
    expect(a6.variantSource).toBe("a4");
  });

  it("A6 kreda_350 DWUSTRONNE = cena A4 dwustronna (grupa tylko jednostronna)", () => {
    seed([A6_350()]);
    const dwu = quoteVouchery({
      qty: 10,
      sides: "double",
      satin: false,
      modigliani: false,
      express: false,
      format: "A6",
      paper: "kreda_350",
    });
    const a4 = quoteVouchery({
      qty: 10,
      sides: "double",
      satin: false,
      modigliani: false,
      express: false,
    });
    expect(dwu.totalPrice).toBe(a4.totalPrice);
    expect(dwu.variantSource).toBe("a4");
  });

  it("A5 bez grup = cena A4", () => {
    seed([A6_350()]);
    const a5 = single("A5", "kreda_350", 10);
    const a4 = quoteVouchery({
      qty: 10,
      sides: "single",
      satin: false,
      modigliani: false,
      express: false,
    });
    expect(a5.totalPrice).toBe(a4.totalPrice);
  });

  it("A6 satyna_350 bez grupy satyny = A4 satyna_350 (dopłata satyny jak dziś)", () => {
    seed([A6_350()]);
    const grp = quoteVouchery({
      qty: 10,
      sides: "single",
      satin: true,
      modigliani: false,
      express: false,
      format: "A6",
      paper: "satyna_350",
    });
    const a4 = quoteVouchery({
      qty: 10,
      sides: "single",
      satin: true,
      modigliani: false,
      express: false,
    });
    expect(grp.totalPrice).toBe(a4.totalPrice);
    expect(grp.variantSource).toBe("a4");
  });

  it("dodanie grupy A5 300g przełącza tylko A5 kreda_300 jednostronne; usuniecie (0) wraca do A4", () => {
    const a5grp = makeGroup("vouchery-a5-kreda300-", "kreda 300g", "a5", { 10: 55, 20: 90 });
    seed([a5grp]);
    const a4 = quoteVouchery({
      qty: 10,
      sides: "single",
      satin: false,
      modigliani: false,
      express: false,
    });
    // Przełączone tylko A5 kreda_300 single:
    expect(single("A5", "kreda_300", 10).totalPrice).toBe(55);
    // Inne kombinacje nietkniete:
    expect(single("A5", "kreda_300", 10).totalPrice).not.toBe(a4.totalPrice);
    expect(single("A4", "kreda_300", 10).totalPrice).toBe(a4.totalPrice);
    expect(single("A5", "kreda_250", 10).totalPrice).toBe(a4.totalPrice);
    expect(
      quoteVouchery({
        qty: 10,
        sides: "double",
        satin: false,
        modigliani: false,
        express: false,
        format: "A5",
        paper: "kreda_300",
      }).totalPrice
    ).toBe(
      quoteVouchery({ qty: 10, sides: "double", satin: false, modigliani: false, express: false })
        .totalPrice
    );

    // Usuniecie grupy (ceny 0) => powrot do A4.
    const base = getPrice("defaultPrices") as Record<string, number>;
    setPrice("defaultPrices", {
      ...base,
      "vouchery-a5-kreda300-10": 0,
      "vouchery-a5-kreda300-20": 0,
    });
    expect(single("A5", "kreda_300", 10).totalPrice).toBe(a4.totalPrice);
    expect(single("A5", "kreda_300", 10).variantSource).toBe("a4");
  });

  it("A4 bez formatu w options i A4 jawnie = identyczne (brak regresji)", () => {
    seed([A6_350()]);
    const noFormat = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: false,
      modigliani: false,
      express: false,
    });
    const a4 = quoteVouchery({
      qty: 5,
      sides: "double",
      satin: false,
      modigliani: false,
      express: false,
      format: "A4",
      paper: "kreda_200",
    });
    expect(noFormat.totalPrice).toBe(43);
    expect(a4.totalPrice).toBe(43);
  });

  it("dopłata globalna i EXPRESS liczone na bazie z grupy (D-113)", () => {
    seed([A6_350()]);
    setVariantDefinitions([
      ...A6_350().variants,
      buildSurchargeVariant("globalna", "Globalna", ["vouchery"]),
    ]);
    setPrice("defaultPrices." + surchargeRateKey("globalna"), 0.3);
    const r = quoteVouchery({
      qty: 10,
      sides: "single",
      satin: false,
      modigliani: false,
      express: true,
      format: "A6",
      paper: "kreda_350",
      checkedSurchargeIds: ["globalna"],
    });
    // 43 * 1.30 * 1.20 = 67,08
    expect(r.basePrice).toBe(43);
    expect(r.totalPrice).toBe(67.08);
  });

  it("legenda grupy = basePrice z quoteVouchery dla kazdego progu", () => {
    seed([A6_350()]);
    const rows = getVoucheryLegendRows("A6", "kreda_350", "single");
    expect(rows.map((r) => r.qty)).toEqual([1, 5, 10, 20, 40, 50, 70, 100, 150, 200]);
    for (const row of rows) {
      const q = quoteVouchery({
        qty: row.qty,
        sides: "single",
        satin: false,
        modigliani: false,
        express: false,
        format: "A6",
        paper: "kreda_350",
      });
      expect(row.price).toBe(q.basePrice);
    }
    // Konkretny prog:
    expect(rows.find((r) => r.qty === 10)?.price).toBe(43);
  });

  it("legenda A4 (bez grupy) = progi A4 jak dziś (baza + satyna)", () => {
    seed([A6_350()]);
    const rows = getVoucheryLegendRows("A6", "kreda_200", "single");
    // Te same progi co getVoucheryTiers (A4), nie progi grupy A6.
    expect(rows.map((r) => r.qty)).toEqual(getVoucheryTiers().map((t) => t.qty));
  });

  it("getVoucheryVariantSource: jednostronne+grupa=grupa; dwustronne=a4; brak papieru=a4", () => {
    seed([A6_350()]);
    expect(getVoucheryVariantSource("A6", "kreda_350", "single")).toBe("grupa");
    expect(getVoucheryVariantSource("A6", "kreda_350", "double")).toBe("a4");
    expect(getVoucheryVariantSource("A6", undefined, "single")).toBe("a4");
    expect(getVoucheryVariantSource("A6", "kreda_200", "single")).toBe("a4");
  });
});
