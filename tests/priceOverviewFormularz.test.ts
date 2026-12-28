/**
 * D-254: kwoty podglądu dla kategorii liczonych za m² i za komplet (Bannery, Roll-up, Canvas,
 * Wlepki) porównane komórka po komórce z tym, co liczy formularz, oraz grupy dodane oknem
 * „Dodaj nową rzecz” (D-253) w każdej jego kategorii. Ceny fabryczne albo zmyślone.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { setStoredPrices, stubStorage } from "./helpers/previewEnv";
import { ADD_ITEM_CATEGORIES } from "../src/config/addItemCategories";
import { calculateBanner, resolveStaticBannerTiers } from "../src/categories/banner";
import {
  calculateCanvas,
  formatCanvasSizeLabel,
  getCanvasFormatOptions,
} from "../src/categories/canvas";
import {
  calculateRollUp,
  getRollUpFormats,
  isFactoryRollUpFormat,
} from "../src/categories/roll-up";
import {
  calculateWlepki,
  calculateWlepkiSzt,
  getWlepkiM2Groups,
  getWlepkiSztTables,
  resolveWlepkiGroupTiers,
  resolveWlepkiSztTiers,
} from "../src/categories/wlepki-naklejki";
import { getRenderedArtykulyBiuroweCategories } from "../src/categories/artykuly-biurowe";
import { getRenderedUslugiCategories } from "../src/categories/uslugi";
import {
  overlayPlan,
  planAddItem,
  validateDraft,
  type AddItemDraft,
  type AddItemScheme,
} from "../src/core/addItem";
import { CATEGORY_REGISTRY } from "../src/core/categoryRegistry";
import { getCombinedMaterials } from "../src/core/dynamicMaterials";
import { getCategoryTileIds } from "../src/core/homeTiles";
import { ENVELOPE_TYPES } from "../src/core/priceOverview/common";
import { buildCategoryOverview } from "../src/core/priceOverview/registry";
import type { OverviewGroup, OverviewRow } from "../src/core/priceOverview/types";
import { buildQuantityKey, hasNativeSubgroupRenderer } from "../src/core/variantKeys";
import {
  getPrice,
  setPrice,
  setPriceSubgroups,
  setVariantDefinitions,
} from "../src/services/priceService";
import { resolveNewSubgroupBasePrefix } from "../src/ui/views/ustawienia";

beforeEach(() => {
  stubStorage();
  setVariantDefinitions([]);
});

const grosze = (value: number): number => Math.round(value * 100) / 100;

function group(id: string, title: string): OverviewGroup {
  const g = buildCategoryOverview(id).groups.find((x) => x.title.startsWith(title));
  if (!g) throw new Error(`Brak grupy: ${title}`);
  return g;
}
function rowOf(g: OverviewGroup, label: string): OverviewRow {
  const r = g.rows.find((x) => x.label === label);
  if (!r) throw new Error(`Brak wiersza: ${label} (${g.rows.map((x) => x.label).join("; ")})`);
  return r;
}
const amounts = (r: OverviewRow): Array<number | null> => r.cells.map((c) => c.amount);

/** Sprawdza całą listę także po zmianie cen, żeby kwota nie mogła być wpisana na stałe. */
function withFactoryAndChanged(changed: Record<string, number>, check: () => void): void {
  check();
  setStoredPrices(changed);
  check();
}

describe("podgląd = formularz: Bannery", () => {
  it("każdy materiał i zakres, oczkowanie jako dopłata za m²", () => {
    withFactoryAndChanged({ "banner-powlekany-1-25": 71, "banner-oczkowanie": 3.3 }, () => {
      const g = group("banner", "Materiały");
      const pool = getCombinedMaterials("banner", undefined, resolveStaticBannerTiers);
      expect(g.rows).toHaveLength(pool.length);
      for (const m of pool) {
        expect(amounts(rowOf(g, m.name))).toEqual(
          m.tiers.map((t) =>
            grosze(
              calculateBanner({
                material: m.id,
                areaM2: t.min,
                oczkowanie: false,
                express: false,
              }).totalPrice / t.min
            )
          )
        );
      }
      const base = { material: pool[0].id, areaM2: 2, express: false };
      const diff =
        calculateBanner({ ...base, oczkowanie: true }).totalPrice -
        calculateBanner({ ...base, oczkowanie: false }).totalPrice;
      expect(amounts(group("banner", "Dopłaty").rows[0])).toEqual([grosze(diff / 2)]);
    });
  });
});

describe("podgląd = formularz: Roll-up", () => {
  it("każdy format: komplet i wymiana wkładu", () => {
    withFactoryAndChanged({ "rollup-85x200-1-5": 333, "rollup-wymiana-labor": 61 }, () => {
      const komplet = group("roll-up", "Komplet");
      const wymiana = group("roll-up", "Wymiana");
      const formats = getRollUpFormats();
      expect(komplet.rows).toHaveLength(formats.length);
      expect(wymiana.rows).toHaveLength(formats.filter((f) => isFactoryRollUpFormat(f.id)).length);
      for (const f of formats) {
        const calc = (qty: number, isReplacement: boolean) =>
          calculateRollUp({ format: f.id, qty, isReplacement, express: false }).totalPrice;
        expect(amounts(rowOf(komplet, f.name))).toEqual(
          f.tiers.map((t) => grosze(calc(t.min, false) / t.min))
        );
        if (isFactoryRollUpFormat(f.id))
          expect(amounts(rowOf(wymiana, f.name))).toEqual([calc(1, true)]);
      }
    });
  });
});

describe("podgląd = formularz: Canvas", () => {
  it("każdy rozmiar w obu trybach i własny rozmiar", () => {
    withFactoryAndChanged({ "canvas-framed-100x70": 311, "canvas-unframed-custom-m2": 199 }, () => {
      for (const modeId of ["framed", "unframed"] as const) {
        const g = group("canvas", modeId === "framed" ? "Płótno z oprawą" : "Płótno bez oprawy");
        const options = getCanvasFormatOptions(modeId, getPrice("canvas"));
        expect(options.length).toBeGreaterThan(0);
        for (const opt of options) {
          const r = rowOf(g, `${formatCanvasSizeLabel(opt.name)} cm`);
          if (!opt.available) {
            expect(r.source).toBe("none");
            continue;
          }
          expect(amounts(r)).toEqual([
            calculateCanvas({ modeId, formatId: opt.id, quantity: 1, express: false }).totalPrice,
          ]);
        }
        const custom = calculateCanvas({
          modeId,
          formatId: "custom",
          quantity: 1,
          widthMm: 1000,
          heightMm: 700,
          express: false,
        });
        expect(rowOf(g, "Własny rozmiar").cells.slice(-1)[0]).toEqual({
          qty: "przykład 100×70 cm",
          amount: custom.totalPrice,
        });
      }
    });
  });
});

describe("podgląd = formularz: Wlepki", () => {
  it("każdy rodzaj m², każda dopłata i każda tabela na arkusze", () => {
    withFactoryAndChanged(
      {
        "wlepki-standard-folia-6-25": 57,
        "wlepki-modifier-mocny-klej": 0.17,
        "wlepki-modifier-arkusze": 3.1,
      },
      () => {
        const m2 = group("wlepki-naklejki", "Wlepki i naklejki");
        const pool = getWlepkiM2Groups();
        expect(m2.rows).toHaveLength(pool.length);
        const calc = (groupId: string, area: number, modifiers: string[] = []): number =>
          calculateWlepki({ groupId, area, modifiers, express: false }).totalPrice as number;
        for (const g of pool)
          expect(amounts(rowOf(m2, g.name))).toEqual(
            resolveWlepkiGroupTiers(g).map((t) => {
              const area = Math.max(t.min, 1);
              return grosze(calc(g.id, area) / area);
            })
          );

        const options = group("wlepki-naklejki", "Opcje dodatkowe (tryb m²)");
        const [klej, arkusze, pojedyncze] = options.rows;
        expect(klej.cells).toEqual(
          pool.map((g) => ({
            qty: g.name,
            amount: grosze(calc(g.id, 1, ["mocny_klej"]) - calc(g.id, 1)),
          }))
        );
        for (const g of pool) {
          expect(amounts(arkusze)).toEqual([grosze(calc(g.id, 1, ["arkusze"]) - calc(g.id, 1))]);
          expect(amounts(pojedyncze)).toEqual([
            grosze(calc(g.id, 1, ["pojedyncze"]) - calc(g.id, 1)),
          ]);
        }

        const szt = group("wlepki-naklejki", "Naklejki na arkusze");
        const tables = getWlepkiSztTables();
        expect(szt.rows).toHaveLength(tables.length);
        for (const t of tables)
          expect(amounts(rowOf(szt, t.name))).toEqual(
            resolveWlepkiSztTiers(t)
              .map((x) => x.qty)
              .sort((a, b) => a - b)
              .map((qty) => calculateWlepkiSzt({ tableId: t.id, qty, express: false }).totalPrice)
          );
      }
    );
  });

  it("kolor i wykończenie folii oraz papieru mają własne wiersze bez dopłaty", () => {
    const labels = (title: string) =>
      group("wlepki-naklejki", title)
        .rows.filter((r) => r.source === "free")
        .map((r) => r.label);
    expect(labels("Opcje dodatkowe (tryb m²)")).toEqual([
      "Kolor folii: biała, transparentna",
      "Wykończenie folii: mat, błysk",
    ]);
    expect(labels("Opcje dodatkowe (tryb na arkusze)")).toEqual([
      "Wykończenie papieru: mat, błysk",
      "Rodzaj folii: biała, transparentna",
    ]);
  });
});

describe("podgląd pokazuje grupy dodane oknem „Dodaj nową rzecz”", () => {
  const NOW = "2026-01-02T00:00:00.000Z";

  /** Kafelek podglądu, w którym widać kategorię okna (Solwent i Dyplomy Eko są w cudzym kafelku). */
  function tileFor(categoryId: string, calculatorRoute?: string): string {
    if (categoryId === "solwent") return "plakaty";
    if (calculatorRoute) return calculatorRoute;
    const routes = CATEGORY_REGISTRY.find((c) => c.baseId === categoryId)?.routeIds ?? [];
    return routes.find((r) => getCategoryTileIds().includes(r)) ?? categoryId;
  }

  function addWithWindow(categoryId: string, scheme: AddItemScheme): string {
    const catalog = { prices: {}, definitions: [], subgroups: {} };
    const draft: AddItemDraft = {
      scheme,
      existingPrefix: null,
      name: "Próba okna",
      material: "",
      size: "",
      rows:
        scheme === "named-items"
          ? [{ qty: "Pozycja jeden", price: "4,5" }]
          : [
              { qty: "50", price: "50" },
              { qty: "100", price: "80" },
            ],
      price: "5",
    };
    const checked = validateDraft(draft, { unit: "szt.", nameProblem: () => null });
    if (!checked.ok) throw new Error(JSON.stringify(checked));
    const plan = planAddItem(
      draft,
      checked.values,
      catalog,
      {
        categoryId,
        keyPrefix: resolveNewSubgroupBasePrefix(categoryId),
        defaultScheme: scheme,
        keyForQty: (prefix, qty) => buildQuantityKey(categoryId, prefix, qty),
        createSubgroup: (_prefix, label) => ({ label, sortOrder: 3 }),
        nextSortOrder: () => 0,
        tierLabel: (qty) => `${qty} szt.`,
        fallbackLabel: (key) => key,
        materialSizeOptions: () => undefined,
      },
      NOW
    );
    const overlay = overlayPlan(catalog, plan);
    setPrice("defaultPrices", overlay.prices);
    setVariantDefinitions(overlay.definitions);
    setPriceSubgroups({ [categoryId]: overlay.subgroups });
    return plan.prefix;
  }

  it.each(
    ADD_ITEM_CATEGORIES.filter((c) => !hasNativeSubgroupRenderer(c.categoryId)).map(
      (c) => [c.categoryId, c.calculatorRoute] as const
    )
  )("%s: tabela nakładów, cena za sztukę i stała kwota", (categoryId, calculatorRoute) => {
    for (const [scheme, expected] of [
      ["interpolated", [50, 80]],
      ["flat-per-unit", [5]],
      ["flat-rate", [5]],
    ] as const) {
      addWithWindow(categoryId, scheme);
      const rows = buildCategoryOverview(tileFor(categoryId, calculatorRoute))
        .groups.flatMap((g) => g.rows)
        .filter((r) => r.label.includes("Próba okna"));
      expect(rows, `${categoryId}/${scheme}`).toHaveLength(1);
      expect(amounts(rows[0]), `${categoryId}/${scheme}`).toEqual(expected);
    }
  });

  it.each(["artykuly", "uslugi"])("%s: własna grupa nazwa + cena", (categoryId) => {
    addWithWindow(categoryId, "named-items");
    const rendered =
      categoryId === "artykuly"
        ? getRenderedArtykulyBiuroweCategories()
        : getRenderedUslugiCategories();
    expect(JSON.stringify(rendered)).toContain("Próba okna");
    const o = buildCategoryOverview(tileFor(categoryId));
    const g = o.groups.find((x) => x.title.includes("Próba okna"));
    expect(g?.rows.map((r) => [r.label, r.cells[0].amount])).toEqual([["Pozycja jeden", 4.5]]);
    expect(JSON.stringify(o.groups).split("Pozycja jeden")).toHaveLength(2);
  });
});

describe("podgląd: koperty i scalone nazwy", () => {
  it("koperty są w Voucherach i Zaproszeniach, z listą z obu formularzy", () => {
    for (const [file, select] of [
      ["vouchery", "v-envelope-type"],
      ["zaproszenia-kreda", "zapEnvelopeType"],
    ]) {
      const html = readFileSync(`docs/categories/${file}.html`, "utf8");
      const body = html.split(`id="${select}"`)[1].split("</select>")[0];
      const values = [...body.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
      expect(ENVELOPE_TYPES).toEqual(values);
    }
    setStoredPrices({ "koperty-b": 1.5 });
    for (const id of ["vouchery", "zaproszenia-kreda"]) {
      const g = group(id, "Koperty");
      expect(amounts(rowOf(g, "Koperta B"))).toEqual([1.5]);
      expect(rowOf(g, "Koperta A, C, D, E, F, G").source).toBe("none");
    }
  });

  it("różne papiery w jednym wierszu są pogrupowane", () => {
    const labels = group("wizytowki-druk-cyfrowy", "SoftTouch 85").rows.map((r) => r.label);
    expect(labels).toEqual(["Kreda 300g, 350g; Satyna 300g, 350g"]);
  });
});
