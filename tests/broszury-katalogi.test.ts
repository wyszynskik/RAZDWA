import { beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BroszuryKatalogiView,
  buildBroszuryBreakdownRows,
  buildBroszuryLegendHtml,
  buildBroszuryPagesOptions,
} from "../src/ui/views/broszury-katalogi";
import { buildBroszuryKey, quoteBroszury } from "../src/core/broszuryCennik";
import { buildTombstoneKey } from "../src/core/tombstones";
import { getDefaultPricesMap } from "../src/core/compat";
import { resetPrices, setPrice } from "../src/services/priceService";

let storageData: Record<string, string> = {};

beforeEach(() => {
  storageData = {};
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storageData[key] ?? null,
    setItem: (key: string, value: string) => {
      storageData[key] = value;
    },
    removeItem: (key: string) => {
      delete storageData[key];
    },
    clear: () => {
      storageData = {};
    },
  });
  resetPrices();
});

const html = readFileSync(resolve(__dirname, "../docs/categories/broszury-katalogi.html"), "utf8");

function optionsOf(id: string): Array<[string, string]> {
  const select = html.match(new RegExp(`<select id="${id}"[^>]*>([\\s\\S]*?)</select>`));
  expect(select, id).not.toBeNull();
  return [...select![1].matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map((m) => [
    m[1],
    m[2],
  ]);
}

describe("BroszuryKatalogiView", () => {
  it("has the correct route id matching sidebar href and router tile", () => {
    expect(BroszuryKatalogiView.id).toBe("broszury-katalogi");
  });
});

describe("formularz Broszur — kolejność i opcje", () => {
  it("Format → Papier → Liczba stron → Nakład", () => {
    const order = ["bk-format", "bk-paper", "bk-pages", "bk-qty"].map((id) =>
      html.indexOf(`id="${id}"`)
    );
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("Format A4/A5/DL i Liczba stron 8–64 zostają z tymi samymi value", () => {
    expect(optionsOf("bk-format").map(([v]) => v)).toEqual(["a4", "a5", "dl"]);
    expect(optionsOf("bk-pages").map(([v]) => v)).toEqual([
      "8",
      "12",
      "16",
      "20",
      "24",
      "32",
      "48",
      "64",
    ]);
  });

  it("Papier: 3 opcje, domyślnie Satyna 120g", () => {
    expect(optionsOf("bk-paper")).toEqual([
      ["satyna120", "Satyna 120g"],
      ["kreda170", "Kreda 170g"],
      ["kreda250", "Kreda 250g"],
    ]);
  });

  it("#bk-pages = 8–64 plus liczby stron z cennika (unia, rosnąco)", () => {
    const prices = {
      [buildBroszuryKey("kreda170", "a4", 36, 50)]: 1,
      [buildBroszuryKey("satyna120", "dl", 12, 50)]: 1,
      [buildBroszuryKey("kreda250", "a5", 100, 50)]: 1,
    };
    expect(buildBroszuryPagesOptions(prices)).toEqual([8, 12, 16, 20, 24, 32, 36, 48, 64, 100]);
    expect(buildBroszuryPagesOptions({})).toEqual([8, 12, 16, 20, 24, 32, 48, 64]);
  });
});

describe("kalkulator Broszur czyta cennik (setPrice → quoteBroszury)", () => {
  it("Kreda 170g A4 12 stron: punkty 50/100, interpolacja i per-unit", () => {
    setPrice(`defaultPrices.${buildBroszuryKey("kreda170", "a4", 12, 50)}`, 100);
    setPrice(`defaultPrices.${buildBroszuryKey("kreda170", "a4", 12, 100)}`, 160);
    const q = (qty: number, pages = 12, paper: "kreda170" | "satyna120" = "kreda170") =>
      quoteBroszury({ paper, format: "a4", pages, qty, surchargeIds: [], express: false })
        .totalPrice;
    expect(q(50)).toBe(100);
    expect(q(75)).toBe(130);
    expect(q(200)).toBe(320);
    expect(q(50, 16)).toBeNull();
    expect(q(50, 12, "satyna120")).toBeNull();
  });

  it("prices.json nie ma już starych kluczy broszury-katalogi-{format}-{min}-{max}", () => {
    const keys = Object.keys(getDefaultPricesMap()).filter((k) =>
      k.startsWith("broszury-katalogi-")
    );
    expect(keys).toEqual([]);
  });
});

describe("legenda Broszur — wybrany papier i format", () => {
  const prices = {
    [buildBroszuryKey("kreda170", "a4", 12, 50)]: 100,
    [buildBroszuryKey("kreda170", "a4", 12, 100)]: 160,
    [buildBroszuryKey("kreda170", "a4", 24, 10)]: 50,
    [buildBroszuryKey("kreda170", "a5", 12, 50)]: 70,
  };

  it("tabela na każdą liczbę stron: Nakład | Cena za nakład | Cena za szt.", () => {
    const out = buildBroszuryLegendHtml(prices, "kreda170", "a4");
    expect(out).toContain("Kreda 170g A4");
    expect(out).toContain("12 stron");
    expect(out).toContain("24 strony");
    expect(out).toContain("<th>Nakład</th><th>Cena za nakład</th><th>Cena za szt.</th>");
    expect(out).toContain("<td>100 szt.</td>");
    expect(out).toContain("1,60");
    expect(out).not.toContain("70,00");
    expect(out).toContain('data-rate-key="modifier-express"');
    expect(out).not.toContain("bez uwzględnienia liczby stron");
  });

  it("pusty stan i punkt z nagrobkiem pominięty", () => {
    expect(buildBroszuryLegendHtml(prices, "satyna120", "dl")).toContain(
      "Brak cen dla Satyna 120g DL — ceny dodaje się w Ustawieniach."
    );
    const tomb = {
      [buildBroszuryKey("kreda250", "a4", 8, 10)]: 5,
      [buildTombstoneKey(buildBroszuryKey("kreda250", "a4", 8, 10))]: 1,
    };
    expect(buildBroszuryLegendHtml(tomb, "kreda250", "a4")).toContain("Brak cen dla Kreda 250g A4");
  });
});

describe("„Jak liczona jest cena”", () => {
  const prices = { [buildBroszuryKey("kreda170", "a4", 12, 50)]: 100 };

  it("EXPRESS osobną linią od ceny po dopłatach; Razem = po dopłatach + EXPRESS", () => {
    const quote = quoteBroszury(
      { paper: "kreda170", format: "a4", pages: 12, qty: 50, surchargeIds: ["x"], express: true },
      { prices, expressRate: 0.2, applySurcharges: (b) => b * 1.1 }
    );
    const rows = buildBroszuryBreakdownRows({
      paper: "kreda170",
      format: "a4",
      pages: 12,
      qty: 50,
      quote,
      express: true,
    });
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.value.replace(/\s/g, " ")]));
    expect(rows.map((r) => r.label)).toEqual([
      "Format",
      "Papier",
      "Liczba stron",
      "Nakład",
      "Cena bazowa (z cennika)",
      "EXPRESS",
      "Razem",
    ]);
    expect(byLabel["Papier"]).toBe("Kreda 170g");
    expect(byLabel["Cena bazowa (z cennika)"]).toBe("100,00 zł");
    expect(byLabel["EXPRESS"]).toBe("+20% × 110,00 zł = 22,00 zł");
    expect(byLabel["Razem"]).toBe("132,00 zł");
  });

  it("bez EXPRESS brak linii EXPRESS; brak ceny → „—”", () => {
    const quote = quoteBroszury(
      { paper: "kreda170", format: "a4", pages: 16, qty: 50, surchargeIds: [], express: false },
      { prices }
    );
    const rows = buildBroszuryBreakdownRows({
      paper: "kreda170",
      format: "a4",
      pages: 16,
      qty: 50,
      quote,
      express: false,
    });
    expect(rows.some((r) => r.label === "EXPRESS")).toBe(false);
    expect(rows.find((r) => r.label === "Razem")!.value).toBe("—");
    expect(rows.find((r) => r.label === "Cena bazowa (z cennika)")!.value).toBe("—");
  });
});
