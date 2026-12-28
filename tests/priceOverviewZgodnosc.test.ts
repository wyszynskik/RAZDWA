/**
 * D-253: test zgodności podglądu cennika. Pilnuje, że podgląd nie ma własnego liczenia:
 * kafelki i adaptery idą parami, kwoty są dodatnie albo „—”, a zmiana ceny źródłowej
 * zmienia kwotę i przepis. Ceny fabryczne albo zmyślone.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setStoredPrices, storageState, stubStorage } from "./helpers/previewEnv";

vi.setConfig({ testTimeout: 60000 });

beforeEach(() => {
  vi.resetModules();
  stubStorage();
});

async function load() {
  const registry = await import("../src/core/priceOverview/registry");
  const tiles = await import("../src/core/homeTiles");
  return { registry, tiles };
}

describe("podgląd cennika: pokrycie kafelków", () => {
  it("każdy kafelek (bez zamówień zewnętrznych) ma adapter i odwrotnie", async () => {
    const { registry, tiles } = await load();
    expect(registry.getAdapterIds().sort()).toEqual(tiles.getCategoryTileIds().sort());
    expect(tiles.getCategoryTileIds()).toHaveLength(21);
  });

  it("żaden adapter nie rzuca na cenach fabrycznych, a kwota to liczba dodatnia albo „—”", async () => {
    const { registry, tiles } = await load();
    for (const id of tiles.getCategoryTileIds()) {
      const o = registry.buildCategoryOverview(id);
      expect(o.failed, `kategoria ${id}`).toBeUndefined();
      expect(o.title.length).toBeGreaterThan(0);
      for (const g of o.groups) {
        for (const r of g.rows) {
          expect(r.label.length, `${id}/${g.title}`).toBeGreaterThan(0);
          expect(r.recipe.length, `${id}/${g.title}/${r.label}`).toBeGreaterThan(0);
          for (const c of r.cells) {
            expect(
              c.amount === null || (Number.isFinite(c.amount) && c.amount > 0),
              `${id}/${g.title}/${r.label}/${c.qty}`
            ).toBe(true);
          }
          if (r.source === "none") {
            expect(r.recipe).toBe("Klient nie doda do koszyka.");
            expect(r.cells.every((c) => c.amount === null)).toBe(true);
          } else {
            expect(
              r.cells.length === 0 || r.cells.some((c) => c.amount !== null),
              `${id}/${r.label}`
            ).toBe(true);
          }
        }
      }
    }
  });
});

describe("podgląd cennika: nic nie zapisuje", () => {
  it("render wszystkich kategorii nie woła setItem/removeItem/clear", async () => {
    const { registry, tiles } = await load();
    storageState.writes = 0;
    for (const id of tiles.getCategoryTileIds()) registry.buildCategoryOverview(id);
    expect(storageState.writes).toBe(0);
  });
});

describe("podgląd cennika: błąd jednego adaptera", () => {
  it("rzucający adapter daje komunikat dla tej kategorii, inne działają, błąd idzie do konsoli", async () => {
    const { registry } = await load();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const adapters = {
      ...registry.PRICE_OVERVIEW_ADAPTERS,
      dyplomy: () => {
        throw new Error("test");
      },
    };
    const bad = registry.buildCategoryOverview("dyplomy", adapters);
    expect(bad.failed).toBe(true);
    expect(bad.howItWorks).toBe("Nie udało się pokazać tej kategorii.");
    expect(spy).toHaveBeenCalled();
    const ok = registry.buildCategoryOverview("vouchery", adapters);
    expect(ok.failed).toBeUndefined();
    spy.mockRestore();
  });
});

describe("podgląd cennika: źródło ceny wynika z danych", () => {
  it("Własna cena: zmiana ceny o znaną wartość zmienia kwotę wiersza o tę wartość", async () => {
    const { registry } = await load();
    const row = (o: ReturnType<typeof registry.buildCategoryOverview>) =>
      o.groups.find((g) => g.title === "Ulotki jednostronne A6")!.rows[0];
    const before = row(registry.buildCategoryOverview("ulotki-cyfrowe"));
    expect(before.source).toBe("own");
    const first = before.cells[0];
    expect(first.qty).toBe("10 szt.");
    setStoredPrices({ "ulotki-jed-a6-10": (first.amount as number) + 5 });
    vi.resetModules();
    const reg2 = await import("../src/core/priceOverview/registry");
    const after = row(reg2.buildCategoryOverview("ulotki-cyfrowe"));
    expect(after.cells[0].amount).toBe((first.amount as number) + 5);
  });

  it("Procent od innej ceny: zmiana stawki satyny zmienia przepis i kwotę, zmiana kredy też", async () => {
    const { registry } = await load();
    const sat = (o: ReturnType<typeof registry.buildCategoryOverview>) =>
      o.groups
        .find((g) => g.title === "Ulotki jednostronne A6")!
        .rows.find((r) => r.label.startsWith("Satyna"))!;
    const before = sat(registry.buildCategoryOverview("ulotki-cyfrowe"));
    expect(before.source).toBe("percent");
    expect(before.recipe).toContain("+12%");
    const base = before.cells[0].amount as number;
    setStoredPrices({ "modifier-satyna": 0.5 });
    vi.resetModules();
    const reg2 = await import("../src/core/priceOverview/registry");
    const after = sat(reg2.buildCategoryOverview("ulotki-cyfrowe"));
    expect(after.recipe).toContain("+50%");
    expect(after.cells[0].amount).toBeGreaterThan(base);
  });

  it("usunięty ✕ próg znika z wiersza, nie pojawia się jako 0,00 zł", async () => {
    const { registry } = await load();
    const tomb = (await import("../src/core/tombstones")).buildTombstoneKey("ulotki-jed-a6-10");
    setStoredPrices({ [tomb]: 1 });
    vi.resetModules();
    const reg2 = await import("../src/core/priceOverview/registry");
    const o = reg2.buildCategoryOverview("ulotki-cyfrowe");
    const row = o.groups.find((g) => g.title === "Ulotki jednostronne A6")!.rows[0];
    expect(row.cells.map((c) => c.qty)).not.toContain("10 szt.");
    for (const c of row.cells) expect(c.amount === null || c.amount > 0).toBe(true);
    void registry;
  });

  it("Własna grupa cen Voucherów (format × papier) przełącza oznaczenie na Własna cena", async () => {
    const { registry } = await load();
    const kreda350 = (o: ReturnType<typeof registry.buildCategoryOverview>) =>
      o.groups
        .find((g) => g.title === "Vouchery A6, jednostronne")!
        .rows.find((r) => r.label.includes("350g") && r.label.startsWith("Kreda"))!;
    const before = kreda350(registry.buildCategoryOverview("vouchery"));
    expect(before.source).toBe("same");
    expect(before.recipe).toBe("Tyle samo co cennik A4.");

    vi.resetModules();
    const ps = await import("../src/services/priceService");
    const prefix = "vouchery-a6-kreda350-";
    const now = "2026-12-01T00:00:00.000Z";
    const variants = [10, 50].map((qty) => ({
      key: `${prefix}${qty}`,
      categoryId: "vouchery",
      subcategoryPrefix: prefix,
      subgroupLabel: "Voucher A6 kreda 350g",
      label: `${qty} szt.`,
      legend: "",
      calcScheme: "interpolated" as const,
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
      materialSizeOptions: [{ material: "350g", size: "a6" }],
    }));
    ps.setVariantDefinitions(variants as never);
    ps.setPrice("defaultPrices", { [`${prefix}10`]: 40, [`${prefix}50`]: 120 } as never);
    const reg2 = await import("../src/core/priceOverview/registry");
    const after = kreda350(reg2.buildCategoryOverview("vouchery"));
    expect(after.source).toBe("own");
    expect(after.recipe).toContain("Własna grupa cen");
    expect(after.cells.map((c) => c.amount)).toEqual([40, 120]);
  });
});
