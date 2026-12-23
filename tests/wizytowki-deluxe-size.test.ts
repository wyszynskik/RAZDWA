import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { quoteWizytowki } from "../src/categories/wizytowki-druk-cyfrowy";
import { setPrice, resetPrices } from "../src/services/priceService";
import {
  buildDeluxeOptionsHint,
  buildWizytowkiBreakdownRows,
} from "../src/ui/views/wizytowki-druk-cyfrowy";

const PRICES_STORAGE_KEY = "razdwa_prices";

function stubLocalStorage(): void {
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
}

describe("Wizytówki DELUXE — rozmiar jako wybór (D)", () => {
  it("cena DELUXE jest niezależna od rozmiaru (85x55 == 90x50)", () => {
    stubLocalStorage();
    try {
      setPrice("defaultPrices.wizytowki-deluxe_uv3d_softtouch-50szt", 180);
      const p8555 = quoteWizytowki({
        family: "deluxe",
        deluxeOpt: "uv3d_softtouch",
        format: "85x55",
        qty: 50,
        express: false,
      }).totalPrice;
      const p9050 = quoteWizytowki({
        family: "deluxe",
        deluxeOpt: "uv3d_softtouch",
        format: "90x50",
        qty: 50,
        express: false,
      }).totalPrice;
      expect(p8555).toBe(180);
      expect(p9050).toBe(180);
      expect(p9050).toBe(p8555);
    } finally {
      vi.unstubAllGlobals();
      resetPrices();
    }
  });

  it("rozmiar trafia do opisu pozycji koszyka (buildDeluxeOptionsHint)", () => {
    expect(
      buildDeluxeOptionsHint({ qty: 100, size: "85x55", express: false, surchargeNames: null })
    ).toBe("100 szt, 85x55 mm");
    // inny rozmiar → inny opis, reszta bez zmian
    expect(
      buildDeluxeOptionsHint({ qty: 100, size: "90x50", express: true, surchargeNames: null })
    ).toBe("100 szt, 90x50 mm, EXPRESS (+20%)");
  });

  it("rozmiar trafia do rozbicia ceny DELUXE, ale nie zmienia żadnej kwoty", () => {
    const common = {
      basePrice: 180,
      totalPrice: 180,
      qty: 50,
      family: "deluxe",
      isSatin: false,
      express: false,
      satinRate: 0.12,
      expressRate: 0.2,
    };
    const rows8555 = buildWizytowkiBreakdownRows({ ...common, size: "85x55" });
    const rows9050 = buildWizytowkiBreakdownRows({ ...common, size: "90x50" });

    // wiersz „Rozmiar" obecny i zgodny z wyborem
    expect(rows8555).toContainEqual({ label: "Rozmiar", value: "85x55 mm" });
    expect(rows9050).toContainEqual({ label: "Rozmiar", value: "90x50 mm" });

    // wszystkie kwoty (Cena, Razem) identyczne niezależnie od rozmiaru
    const amounts = (rows: typeof rows8555) =>
      rows.filter((r) => r.label !== "Rozmiar").map((r) => `${r.label}:${r.value}`);
    expect(amounts(rows9050)).toEqual(amounts(rows8555));
  });

  it("standard nie dostaje wiersza „Rozmiar” w rozbiciu (bez regresji)", () => {
    const rows = buildWizytowkiBreakdownRows({
      basePrice: 65,
      totalPrice: 65,
      qty: 50,
      family: "standard",
      size: "85x55",
      isSatin: false,
      express: false,
      satinRate: 0.12,
      expressRate: 0.2,
    });
    expect(rows.some((r) => r.label === "Rozmiar")).toBe(false);
  });

  it("foliowane: wiersz „Folia: mat/błysk” w rozbiciu, kwoty bez zmian (D-247)", () => {
    const common = {
      basePrice: 65,
      totalPrice: 65,
      qty: 50,
      family: "standard",
      size: "85x55",
      isSatin: false,
      express: false,
      satinRate: 0.12,
      expressRate: 0.2,
    };
    const bez = buildWizytowkiBreakdownRows(common);
    const mat = buildWizytowkiBreakdownRows({ ...common, folia: "mat" });
    const blysk = buildWizytowkiBreakdownRows({ ...common, folia: "blysk" });

    expect(bez.some((r) => r.label === "Folia")).toBe(false);
    expect(mat).toContainEqual({ label: "Folia", value: "mat" });
    expect(blysk).toContainEqual({ label: "Folia", value: "błysk" });
    const amounts = (rows: typeof mat) =>
      rows.filter((r) => r.label !== "Folia").map((r) => `${r.label}:${r.value}`);
    expect(amounts(mat)).toEqual(amounts(bez));
    expect(amounts(blysk)).toEqual(amounts(bez));
  });

  it("reset wraca do pierwszego rozmiaru: szablon ma 85x55 jako pierwszą opcję, bez selected", () => {
    const html = readFileSync(
      fileURLToPath(new URL("../docs/categories/wizytowki-druk-cyfrowy.html", import.meta.url)),
      "utf8"
    );
    const match = html.match(/<select id="w-deluxe-size"[^>]*>([\s\S]*?)<\/select>/);
    expect(match).not.toBeNull();
    const selectInner = match![1];
    // performReset (main.ts) ustawia selectedIndex 0, gdy brak atrybutu selected.
    expect(selectInner).not.toMatch(/selected/);
    const firstOption = selectInner.match(/<option value="([^"]+)"/);
    expect(firstOption?.[1]).toBe("85x55");
  });
});
