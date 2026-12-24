/**
 * Siatka cen (D-249): generator kwot dla cennika fabrycznego, liczonych
 * PRODUKCYJNYMI funkcjami kalkulatorów (tymi samymi, które woła formularz).
 * Używa go test (tests/siatkaCen.test.ts) i ręczne odświeżanie wzorca
 * (tests/siatkaCenOdswiez.test.ts, `npm run siatka:odswiez`).
 *
 * Jedna linia wzorca = jedna opcja (papier/format/strony/składanie/wariant),
 * ilości: 1, każdy próg, próg −1 i +1, 2× i 10× ostatni próg.
 */
import { vi } from "vitest";

export type Amount = number | null;

export interface GridLine {
  /** Rodzina = kategoria z rejestru (baseId), do kontroli kompletności. */
  family: string;
  /** Unikalny identyfikator opcji — pierwsza kolumna linii wzorca. */
  id: string;
  /** Ilości (lub pola m²), dla których liczymy kwotę. */
  qtys: number[];
  calc: (qty: number) => Amount;
  /** Wpisane ceny progów (ilość → kwota); kwota progu MUSI być identyczna. */
  entered?: Record<number, number>;
  /** Ilość między progami = interpolacja liniowa wpisanych cen (D-249 pkt 4). */
  interpolates?: boolean;
  /** Większa ilość nie może być tańsza (kategorie z progami kwot za nakład). */
  monotonic?: boolean;
  /** Powyżej ostatniego progu kwota rośnie. */
  growsAboveLast?: boolean;
  /** Ostatni próg (do reguły growsAboveLast). */
  lastTier?: number;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** 1, każdy próg, próg−1, próg+1, 2× i 10× ostatni próg (tylko całkowite > 0). */
export function qtySweep(tiers: number[]): number[] {
  const set = new Set<number>([1]);
  const sorted = [...tiers].filter((t) => Number.isFinite(t) && t > 0).sort((a, b) => a - b);
  for (const t of sorted) {
    for (const q of [t - 1, t, t + 1]) if (Number.isInteger(q) && q > 0) set.add(q);
  }
  if (sorted.length) {
    const last = sorted[sorted.length - 1];
    set.add(Math.ceil(last * 2));
    set.add(Math.ceil(last * 10));
  }
  return [...set].sort((a, b) => a - b);
}

function safe(fn: () => unknown): Amount {
  try {
    const v = fn();
    return typeof v === "number" && Number.isFinite(v) ? round2(v) : null;
  } catch {
    return null;
  }
}

export async function buildGrid(): Promise<GridLine[]> {
  vi.resetModules();
  const ps = await import("../../src/services/priceService");
  void ps;
  const lines: GridLine[] = [];
  const push = (l: GridLine): void => {
    lines.push(l);
  };
  const prices = (await import("../../src/config/prices.json")).default as any;

  // --- Zaproszenia (stare progi: kreda + satyna/Modigliani, strony, składane) ---
  {
    const zk = await import("../../src/categories/zaproszenia-kreda");
    const zs = await import("../../src/core/zaproszeniaSzt");
    const data = prices.zaproszeniaKreda;
    for (const paperBase of ["kreda", "satyna"] as const) {
      const formats = paperBase === "kreda" ? data.formats : data.satynaFormats;
      for (const format of Object.keys(formats)) {
        for (const sides of [1, 2]) {
          for (const folded of [false, true]) {
            const tiersObj =
              formats[format][sides === 1 ? "single" : "double"][folded ? "folded" : "normal"] ??
              formats[format][sides === 1 ? "single" : "double"].skladane;
            if (!tiersObj) continue;
            const tiers = Object.keys(tiersObj).map(Number);
            const variants = paperBase === "kreda" ? [false] : [false, true];
            for (const modigliani of variants) {
              const entered: Record<number, number> = {};
              for (const t of tiers) entered[t] = tiersObj[String(t)];
              push({
                family: "zaproszenia",
                id: `zaproszenia|stare|${paperBase}|${format}|${sides}str|${folded ? "skladane" : "plaskie"}${modigliani ? "|modigliani" : ""}`,
                qtys: qtySweep(tiers),
                calc: (qty) =>
                  safe(
                    () =>
                      zk.calculateZaproszeniaKreda({
                        format,
                        qty,
                        sides,
                        isFolded: folded,
                        isSatin: paperBase === "satyna" && !modigliani,
                        isModigliani: modigliani,
                        express: false,
                      }).totalPrice
                  ),
                entered: modigliani ? undefined : entered,
                monotonic: true,
                growsAboveLast: true,
                lastTier: Math.max(...tiers),
              });
            }
          }
        }
      }
    }
    // Cennik „za sztukę" (nowe klucze): cena = ilość × cena sztuki, rabat od progu.
    for (const material of zs.ZAPROSZENIA_SZT_MATERIALS)
      for (const format of zs.ZAPROSZENIA_SZT_FORMATS)
        for (const sides of [1, 2]) {
          const sidesKey = sides === 1 ? "single" : "double";
          if (!zs.isZaproszeniaSztCombinationAllowed(material, format, sidesKey)) continue;
          const t = [zs.ZAPROSZENIA_SZT_MIN_QTY, zs.ZAPROSZENIA_SZT_DISCOUNT_THRESHOLD];
          push({
            family: "zaproszenia",
            id: `zaproszenia|szt|${material}|${format}|${sides}str`,
            qtys: qtySweep(t),
            calc: (qty) =>
              safe(
                () =>
                  zk.calculateZaproszeniaKreda({
                    format: format.toUpperCase(),
                    qty,
                    sides,
                    isFolded: false,
                    isSatin: false,
                    isModigliani: false,
                    express: false,
                    material,
                  }).totalPrice
              ),
          });
        }
  }

  // --- Wlepki: grupy m² i tabele sztukowe ---
  {
    const wl = await import("../../src/categories/wlepki-naklejki");
    for (const g of wl.getWlepkiM2Groups()) {
      const tiers = (g.tiers as any[]).filter((t) => Number.isFinite(t.min));
      const areas = new Set<number>();
      for (const t of tiers) {
        areas.add(t.min);
        if (t.max !== null && Number.isFinite(t.max)) areas.add(t.max);
      }
      const lastMin = Math.max(...tiers.map((t) => t.min));
      areas.add(lastMin * 2);
      areas.add(lastMin * 10);
      push({
        family: "wlepki",
        id: `wlepki|m2|${g.id}`,
        qtys: [...areas].filter((a) => a > 0).sort((a, b) => a - b),
        calc: (area) =>
          safe(
            () =>
              wl.calculateWlepki({ groupId: g.id, area, modifiers: [], express: false }).totalPrice
          ),
      });
    }
    for (const table of wl.getWlepkiSztTables()) {
      const tiers = wl.resolveWlepkiSztTiers(table);
      const entered: Record<number, number> = {};
      for (const t of tiers) entered[t.qty] = t.price;
      push({
        family: "wlepki",
        id: `wlepki|szt|${table.id}`,
        qtys: qtySweep(tiers.map((t) => t.qty)),
        calc: (qty) =>
          safe(() => wl.calculateWlepkiSzt({ tableId: table.id, qty, express: false }).totalPrice),
        entered,
        monotonic: true,
        growsAboveLast: true,
        lastTier: Math.max(...tiers.map((t) => t.qty)),
      });
    }
  }

  // --- Ulotki jedno- i dwustronne ---
  {
    const uj = await import("../../src/categories/ulotki-cyfrowe-jednostronne");
    const ud = await import("../../src/categories/ulotki-cyfrowe-dwustronne");
    const variants: Array<[string, any, any, any]> = [
      ["jed", prices.ulotkiJednostronne, uj.getUlotkiJednostronneTable, uj.quoteJednostronne],
      ["dwu", prices.ulotkiDwustronne, ud.getUlotkiDwustronneTable, ud.quoteUlotkiDwustronne],
    ];
    for (const [side, data, getTable, quote] of variants) {
      for (const format of Object.keys(data.formats)) {
        const table = getTable(format);
        const tiers: number[] = table.tiers.map((t: any) => t.min);
        const entered: Record<number, number> = {};
        for (const t of table.tiers) entered[t.min] = t.price;
        for (const satin of [false, true]) {
          push({
            family: "ulotki",
            id: `ulotki|${side}|${format}${satin ? "|satyna" : ""}`,
            qtys: qtySweep(tiers),
            calc: (qty) =>
              safe(() => quote({ qty, format, express: false, isSatin: satin }).totalPrice),
            entered: satin ? undefined : entered,
            interpolates: !satin,
            monotonic: true,
            growsAboveLast: true,
            lastTier: Math.max(...tiers),
          });
        }
      }
    }
  }

  // --- Plakaty: WF formatowe, solwent m², Duży Canon ---
  {
    const pl = await import("../../src/categories/plakaty");
    const fm = prices.plakaty.formatowe;
    const tiers = [
      ...new Set<number>(
        Object.values<any[]>(fm.discounts).flatMap((d) =>
          d.flatMap((t) => [t.min, t.max]).filter((x): x is number => typeof x === "number")
        )
      ),
    ];
    for (const m of fm.materials)
      for (const formatKey of Object.keys(m.prices)) {
        push({
          family: "plakaty-wf",
          id: `plakaty-wf|${m.id}|${formatKey}`,
          qtys: qtySweep(tiers),
          calc: (qty) =>
            safe(
              () =>
                pl.calculatePlakatyFormat({ materialId: m.id, formatKey, qty, express: false })
                  .totalPrice
            ),
        });
      }
    for (const m of prices.plakaty.solwent.materials) {
      const t = m.tiers.map((x: any) => x.min);
      push({
        family: "solwent",
        id: `solwent|m2|${m.id}`,
        qtys: qtySweep(t),
        calc: (qty) =>
          safe(
            () =>
              pl.calculatePlakatyM2({ materialId: m.id, areaM2: 1, qty, express: false }).totalPrice
          ),
      });
    }
    for (const v of prices.plakaty.duzyCanon.variants) {
      const t = pl.getDuzyCanonEffectiveTiers(v.id);
      const entered: Record<number, number> = {};
      for (const x of t) entered[x.qty] = x.price;
      push({
        family: "plakaty-a4-a3",
        id: `plakaty-a4-a3|canon|${v.id}`,
        qtys: qtySweep(t.map((x) => x.qty)),
        calc: (qty) =>
          safe(
            () => pl.calculatePlakatyDuzyCanon({ variantId: v.id, qty, express: false }).totalPrice
          ),
      });
    }
  }

  // --- Vouchery (cennik A4: strony × papier) ---
  {
    const vo = await import("../../src/categories/vouchery");
    const tiers: number[] = prices.vouchery.map((t: any) => t.qty);
    for (const sides of ["single", "double"] as const) {
      const entered: Record<number, number> = {};
      for (const t of prices.vouchery) entered[t.qty] = t[sides];
      for (const paper of ["kreda", "satyna", "modigliani"]) {
        push({
          family: "vouchery",
          id: `vouchery|A4|${sides}|${paper}`,
          qtys: qtySweep(tiers),
          calc: (qty) =>
            safe(
              () =>
                vo.quoteVouchery({
                  qty,
                  sides,
                  satin: paper === "satyna",
                  modigliani: paper === "modigliani",
                  express: false,
                }).totalPrice
            ),
          entered: paper === "kreda" ? entered : undefined,
          monotonic: true,
          growsAboveLast: true,
          lastTier: Math.max(...tiers),
        });
      }
    }
  }

  // --- Dyplomy + Dyplomy Eko ---
  {
    const dy = await import("../../src/categories/dyplomy");
    const tiers: number[] = prices.dyplomy.map((t: any) => t.qty);
    const entered: Record<number, number> = {};
    for (const t of prices.dyplomy) entered[t.qty] = t.price;
    for (const format of ["A4", "A5", "A3"] as const)
      for (const satin of [false, true])
        push({
          family: "dyplomy",
          id: `dyplomy|${format}${satin ? "|satyna" : ""}`,
          qtys: qtySweep(tiers),
          calc: (qty) =>
            safe(
              () => dy.calculateDyplomy({ format, qty, isSatin: satin, express: false }).totalPrice
            ),
        });
    void entered;
    for (const format of Object.keys(prices["dyplomy-eko"])) {
      const t = prices["dyplomy-eko"][format].map((x: any) => x.qty);
      push({
        family: "dyplomy-eko",
        id: `dyplomy-eko|${format}`,
        qtys: qtySweep(t),
        calc: (qty) =>
          safe(
            () =>
              dy.calculateDyplomyEko({ format: format as any, qty, isSatin: false, express: false })
                .totalPrice
          ),
      });
    }
  }

  // --- Materiały m² / szt.: banner, folia, wycinanie, roll-up, canvas, laminowanie ---
  {
    const ba = await import("../../src/categories/banner");
    for (const m of prices.banner.materials)
      for (const ocz of [false, true])
        push({
          family: "banner",
          id: `banner|${m.id}${ocz ? "|oczkowanie" : ""}`,
          qtys: qtySweep(m.tiers.map((t: any) => t.min)),
          calc: (areaM2) =>
            safe(
              () =>
                ba.calculateBanner({ material: m.id, areaM2, oczkowanie: ocz, express: false })
                  .totalPrice
            ),
        });
    const fo = await import("../../src/categories/folia-szroniona");
    for (const m of prices.foliaSzroniona.materials)
      push({
        family: "folia",
        id: `folia|${m.id}`,
        qtys: qtySweep(m.tiers.map((t: any) => t.min)),
        calc: (qty) =>
          safe(
            () =>
              fo.calculateFoliaSzroniona({
                widthMm: 1000,
                heightMm: 1000 * qty,
                serviceId: m.id,
                express: false,
              }).totalPrice
          ),
      });
    const wy = await import("../../src/categories/wycinanie-folii");
    for (const m of prices.wycinanieFolii.materials)
      push({
        family: "wycinanie-folii",
        id: `wycinanie-folii|${m.id}`,
        qtys: qtySweep(m.tiers.map((t: any) => t.min)),
        calc: (qty) =>
          safe(
            () =>
              wy.calculateWycinanieFolii({
                variantId: m.id,
                widthMm: 1000,
                heightMm: 1000 * qty,
                express: false,
              }).totalPrice
          ),
      });
    const ru = await import("../../src/categories/roll-up");
    for (const format of Object.keys(prices.rollUp.formats))
      for (const isReplacement of [false, true])
        push({
          family: "rollup",
          id: `rollup|${format}${isReplacement ? "|wymiana" : ""}`,
          qtys: qtySweep(prices.rollUp.formats[format].tiers.map((t: any) => t.min)),
          calc: (qty) =>
            safe(
              () => ru.calculateRollUp({ format, qty, isReplacement, express: false }).totalPrice
            ),
        });
    const ca = await import("../../src/categories/canvas");
    for (const mode of prices.canvas.modes)
      for (const f of mode.formats ?? []) {
        if (f.customSize) continue;
        push({
          family: "canvas",
          id: `canvas|${mode.id}|${f.id}`,
          qtys: qtySweep([1, 5, 10]),
          calc: (quantity) =>
            safe(
              () =>
                ca.calculateCanvas({ modeId: mode.id, formatId: f.id, quantity, express: false })
                  .totalPrice
            ),
        });
      }
    const la = await import("../../src/categories/laminowanie");
    for (const format of Object.keys(prices.laminowanie.formats))
      push({
        family: "laminowanie",
        id: `laminowanie|format|${format}`,
        qtys: qtySweep(prices.laminowanie.formats[format].map((t: any) => t.min)),
        calc: (qty) => safe(() => la.quoteLaminowanie({ qty, format, express: false }).totalPrice),
      });
    for (const item of prices.laminowanie.introligatornia.items)
      push({
        family: "laminowanie",
        id: `laminowanie|intro|${item.id}`,
        qtys: qtySweep([1, 10, 100]),
        calc: (qty) =>
          safe(
            () => la.quoteIntroligatornia({ serviceId: item.id, qty, express: false }).totalPrice
          ),
      });
    push({
      family: "laminowanie",
      id: "laminowanie|foliowanie",
      qtys: qtySweep([1, 10, 50, 100]),
      calc: (qty) => safe(() => la.quoteFoliowanie({ qty })?.totalPrice),
    });
  }

  // --- Bindowanie (widok Laminowania): wiersz × kolumna, kwota = cena sztuki × ilość ---
  {
    const lv = (await import("../../src/ui/views/laminowanie")) as Record<string, any>;
    const sub: Array<["plastik" | "metal", "spirala" | "listwa"]> = [
      ["plastik", "spirala"],
      ["plastik", "listwa"],
      ["metal", "spirala"],
    ];
    for (const [type, subtype] of sub)
      for (const pages of type === "plastik"
        ? [10, 20, 21, 60, 100, 101, 150, 200]
        : [20, 40, 41, 80, 81, 120]) {
        push({
          family: "laminowanie",
          id: `laminowanie|bindowanie|${type}|${subtype}|${pages}kart`,
          qtys: qtySweep([1, 20, 50, 51, 100, 101]),
          calc: (qty) => safe(() => lv.getBindingUnitPrice(type, subtype, qty, pages) * qty),
        });
      }
  }

  // --- Wizytówki, Druk A4/A3 ---
  {
    const wz = await import("../../src/categories/wizytowki-druk-cyfrowy");
    const std = prices.wizytowki.cyfrowe.standardPrices;
    for (const size of Object.keys(std)) {
      const t = Object.keys(std[size].noLam).map(Number);
      push({
        family: "wizytowki",
        id: `wizytowki|standard|${size}|bez-folii`,
        qtys: qtySweep(t),
        calc: (qty) =>
          safe(
            () =>
              wz.quoteWizytowki({
                family: "standard",
                format: size as any,
                folia: "none",
                qty,
                express: false,
              }).totalPrice
          ),
      });
    }
    const dr = await import("../../src/core/compat-logic");
    for (const mode of ["bw", "color"] as const)
      for (const format of ["A4", "A3"] as const)
        push({
          family: "druk-a4-a3",
          id: `druk-a4-a3|${mode}|${format}`,
          qtys: qtySweep([1, 5, 20, 100, 500, 1000, 5000]),
          calc: (pages) =>
            safe(
              () =>
                dr.calculateSimplePrint({
                  mode,
                  format,
                  pages,
                  email: false,
                  ink25: false,
                  ink25Qty: 0,
                }).grandTotal
            ),
        });
  }

  // --- Druk CAD (długość × ilość), skan prosty, Broszury (jeśli fabryka ma cennik) ---
  {
    const cl = await import("../../src/core/compat-logic");
    const cadBase = await import("../../src/core/dynamicCadFormats");
    const base = cadBase.getCombinedCadBase();
    for (const mode of ["bw", "color"] as const)
      for (const format of Object.keys(base))
        for (const lengthMm of [base[format].l, 1500]) {
          push({
            family: "druk-cad",
            id: `druk-cad|${mode}|${format}|${lengthMm}mm`,
            qtys: qtySweep([1, 3, 10]),
            calc: (qty) => safe(() => cl.calculateCad({ mode, format, lengthMm, qty }).total),
          });
        }
    for (const type of ["auto", "manual"] as const)
      push({
        family: "druk-a4-a3",
        id: `druk-a4-a3|skan|${type}`,
        qtys: qtySweep([1, 10, 50, 100, 500]),
        calc: (pages) => safe(() => cl.calculateSimpleScan({ type, pages }).total),
      });
    const br = await import("../../src/core/broszuryCennik");
    const defaults = (await import("../../src/core/compat")).getDefaultPricesMap();
    const seen = new Set<string>();
    for (const key of Object.keys(defaults)) {
      const parsed = br.parseBroszuryKey(key);
      if (!parsed) continue;
      const id = `broszury|${parsed.paper}|${parsed.format}|${parsed.pages}str`;
      if (seen.has(id)) continue;
      seen.add(id);
      const pts = br.getBroszuryPoints(defaults, parsed.paper, parsed.format, parsed.pages);
      push({
        family: "broszury-katalogi",
        id,
        qtys: qtySweep(pts.map((p) => p.qty)),
        calc: (qty) =>
          safe(
            () =>
              br.quoteBroszury({
                paper: parsed.paper,
                format: parsed.format,
                pages: parsed.pages,
                qty,
                express: false,
                surchargeIds: [],
              } as never).totalPrice
          ),
      });
    }
  }

  return lines;
}

/** „—" dla braku ceny (D-102). */
export function fmtAmount(a: Amount): string {
  return a === null ? "—" : a.toFixed(2);
}

/** Linia wzorca: `id :: q=kwota q=kwota …` */
export function renderLine(line: GridLine): string {
  const cells = line.qtys.map((q) => `${q}=${fmtAmount(line.calc(q))}`);
  return `${line.id} :: ${cells.join(" ")}`;
}

export async function renderGrid(): Promise<string> {
  const lines = await buildGrid();
  return lines.map(renderLine).join("\n") + "\n";
}
