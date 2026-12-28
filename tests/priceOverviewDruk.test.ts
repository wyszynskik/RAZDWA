/**
 * D-254: adaptery podglądu cennika dla Druku A4/A3, Druku CAD, CAD Upload,
 * Introligatorni (Laminowanie) i Broszur. Kwoty muszą pochodzić z funkcji liczących
 * kalkulatorów, a brak ceny to null, nigdy 0.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { setStoredPrices, stubStorage } from "./helpers/previewEnv";
import type { CategoryOverview, OverviewGroup, OverviewRow } from "../src/core/priceOverview/types";

beforeEach(() => {
  vi.resetModules();
  stubStorage();
});

function htmlValues(file: string, selectId: string): string[] {
  const html = readFileSync(`docs/categories/${file}.html`, "utf8");
  const start = html.indexOf(`<select id="${selectId}"`);
  expect(start, `${file}#${selectId}`).toBeGreaterThan(-1);
  const sel = html.slice(start, html.indexOf("</select>", start));
  return [...sel.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
}

type Overview = Omit<CategoryOverview, "categoryId" | "surchargeNotes">;

function group(o: Overview, title: string): OverviewGroup {
  const g = o.groups.find((x) => x.title.startsWith(title));
  expect(g, `grupa „${title}” wśród: ${o.groups.map((x) => x.title).join(" | ")}`).toBeTruthy();
  return g as OverviewGroup;
}

function row(g: OverviewGroup, label: string): OverviewRow {
  const r = g.rows.find((x) => x.label.includes(label));
  expect(r, `wiersz „${label}” wśród: ${g.rows.map((x) => x.label).join(" | ")}`).toBeTruthy();
  return r as OverviewRow;
}

const amountOf = (r: OverviewRow, qty: string): number | null => {
  const c = r.cells.find((x) => x.qty === qty);
  expect(c, `komórka „${qty}” wśród: ${r.cells.map((x) => x.qty).join(" | ")}`).toBeTruthy();
  return c!.amount;
};

async function druk(): Promise<Overview> {
  return (await import("../src/core/priceOverview/drukA4A3")).drukA4A3Adapter();
}
async function cad(): Promise<Overview> {
  return (await import("../src/core/priceOverview/cad")).drukCadAdapter();
}
async function upload(): Promise<Overview> {
  return (await import("../src/core/priceOverview/cad")).cadUploadAdapter();
}
async function lam(): Promise<Overview> {
  return (await import("../src/core/priceOverview/laminowanie")).laminowanieAdapter();
}
async function brosz(): Promise<Overview> {
  return (await import("../src/core/priceOverview/broszury")).broszuryAdapter();
}

function expectNoZero(o: Overview, name: string): void {
  for (const g of o.groups)
    for (const r of g.rows)
      for (const c of r.cells)
        expect(
          c.amount === null || (Number.isFinite(c.amount) && c.amount > 0),
          `${name}/${g.title}/${r.label}/${c.qty}`
        ).toBe(true);
}

describe("podgląd cennika: listy opcji z formularzy HTML", () => {
  it("Druk A4/A3", async () => {
    const m = await import("../src/core/priceOverview/drukA4A3");
    expect([...m.DRUK_A4A3_MODES]).toEqual(htmlValues("druk-a4-a3-skan", "d-mode"));
    expect([...m.DRUK_A4A3_FORMATS]).toEqual(htmlValues("druk-a4-a3-skan", "d-format"));
    expect([...m.DRUK_A4A3_SCAN_VALUES]).toEqual(htmlValues("druk-a4-a3-skan", "d-scan-type"));
  });

  it("Druk CAD", async () => {
    const m = await import("../src/core/priceOverview/cad");
    expect([...m.DRUK_CAD_MODES]).toEqual(htmlValues("druk-cad", "cad-mode"));
    expect(m.DRUK_CAD_STATIC_FORMATS).toEqual(htmlValues("druk-cad", "cad-format"));
    expect(m.DRUK_CAD_FOLD_FORMATS).toEqual(htmlValues("druk-cad", "cad-fold-format"));
  });

  it("Laminowanie (oprawy i zakładki)", async () => {
    const m = await import("../src/core/priceOverview/laminowanie");
    expect([...m.LAMINOWANIE_OPR_TYPES]).toEqual(htmlValues("laminowanie", "opr-type"));
    expect([...m.LAMINOWANIE_OPR_COLORS]).toEqual(htmlValues("laminowanie", "opr-color"));
    expect([...m.LAMINOWANIE_OPR_FORMATS]).toEqual(htmlValues("laminowanie", "opr-format"));
    expect([...m.LAMINOWANIE_OPR_DOC_SOURCES]).toEqual(htmlValues("laminowanie", "opr-doc-source"));
    const html = readFileSync("docs/categories/laminowanie.html", "utf8");
    const tabs = [...html.matchAll(/class="tab-btn lam-tab-btn[^"]*" data-tab="([^"]+)"/g)].map(
      (x) => x[1]
    );
    expect([...m.LAMINOWANIE_TABS]).toEqual(tabs);
  });

  it("Broszury", async () => {
    const m = await import("../src/core/priceOverview/broszury");
    expect([...m.BROSZURY_FORM_FORMATS]).toEqual(htmlValues("broszury-katalogi", "bk-format"));
    expect([...m.BROSZURY_FORM_PAPERS]).toEqual(htmlValues("broszury-katalogi", "bk-paper"));
    expect(m.BROSZURY_FORM_PAGES.map(String)).toEqual(htmlValues("broszury-katalogi", "bk-pages"));
  });

  it("każda opcja formularza ma dokładnie jeden wiersz w grupie (Druk A4/A3, Druk CAD, oprawy)", async () => {
    const d = await druk();
    for (const t of ["Druk czarno-biały", "Druk kolorowy"]) {
      const g = group(d, t);
      for (const f of htmlValues("druk-a4-a3-skan", "d-format"))
        expect(g.rows.filter((r) => r.label === f)).toHaveLength(1);
    }
    expect(group(d, "Skanowanie").rows).toHaveLength(
      htmlValues("druk-a4-a3-skan", "d-scan-type").filter((v) => v !== "none").length
    );
    const c = await cad();
    for (const t of ["Druk CAD czarno-biały", "Druk CAD kolorowy"])
      expect(group(c, t).rows).toHaveLength(htmlValues("druk-cad", "cad-format").length);
    const l = await lam();
    expect(
      group(l, "Oprawy").rows.filter(
        (r) => r.label.startsWith("Oprawa") || r.label.startsWith("Skoroszyt")
      )
    ).toHaveLength(htmlValues("laminowanie", "opr-type").length);
  });
});

describe("podgląd cennika: Druk A4/A3 — kwoty z funkcji liczących", () => {
  it("cena za stronę z zakresu = calculateSimplePrint / calculateSimpleScan", async () => {
    const o = await druk();
    const logic = await import("../src/core/compat-logic");
    const bw = group(o, "Druk czarno-biały");
    for (const format of ["A4", "A3"] as const) {
      for (const c of row(bw, format).cells) {
        const from = Number.parseInt(c.qty, 10);
        const direct = logic.calculateSimplePrint({
          mode: "bw",
          format,
          pages: from,
          email: false,
          ink25: false,
          ink25Qty: 0,
        });
        expect(c.amount, `${format} ${c.qty}`).toBe(direct.unitPrice);
      }
    }
    const color = group(o, "Druk kolorowy");
    expect(amountOf(row(color, "A4"), "1–10 str.")).toBe(
      logic.calculateSimplePrint({
        mode: "color",
        format: "A4",
        pages: 1,
        email: false,
        ink25: false,
        ink25Qty: 0,
      }).unitPrice
    );
    const scan = group(o, "Skanowanie");
    for (const c of row(scan, "automatyczne").cells)
      expect(c.amount).toBe(
        logic.calculateSimpleScan({ type: "auto", pages: Number.parseInt(c.qty, 10) }).unitPrice
      );
    for (const c of row(scan, "ręczne").cells)
      expect(c.amount).toBe(
        logic.calculateSimpleScan({ type: "manual", pages: Number.parseInt(c.qty, 10) }).unitPrice
      );
  });

  it("dodatki: e-mail, naklejka, koszulka = wynik calculateDrukA4A3Skan", async () => {
    const o = await druk();
    const { calculateDrukA4A3Skan } = await import("../src/categories/druk-a4-a3-skan");
    const base = {
      mode: "bw" as const,
      format: "A4" as const,
      printQty: 1,
      email: false,
      surcharge: false,
      surchargeQty: 0,
      scanType: "none" as const,
      scanQty: 0,
      express: false,
    };
    const g = group(o, "Dodatki");
    expect(row(g, "e-mail").cells[0].amount).toBe(
      calculateDrukA4A3Skan({ ...base, email: true }).emailPrice
    );
    expect(row(g, "Naklejka").cells[0].amount).toBe(
      calculateDrukA4A3Skan({ ...base, labelSticker: true }).stickerPrice
    );
    expect(row(g, "Koszulka").cells[0].amount).toBe(
      calculateDrukA4A3Skan({ ...base, sleeve: true, sleeveQty: 1 }).sleevePrice
    );
  });

  it("zmiana ceny źródłowej zmienia kwotę i przepis", async () => {
    setStoredPrices({
      "druk-bw-a4-1-5": 1.25,
      "druk-email": 2,
      "skan-auto-1-9": 3.5,
      "modifier-druk-zadruk25": 0.3,
    });
    const o = await druk();
    expect(amountOf(row(group(o, "Druk czarno-biały"), "A4"), "1–5 str.")).toBe(1.25);
    expect(row(group(o, "Dodatki"), "e-mail").cells[0].amount).toBe(2);
    expect(amountOf(row(group(o, "Skanowanie"), "automatyczne"), "1–9 str.")).toBe(3.5);
    expect(row(group(o, "Dodatki"), "Zadruk").recipe).toContain("+30%");
  });

  it("cena usunięta albo zerowa = null / brak ceny, nigdy 0", async () => {
    setStoredPrices({
      "__deleted__druk-email": 1,
      "__deleted__druk-label-sticker": 1,
      "druk-koszulka": 0,
      "__deleted__modifier-druk-zadruk25": 1,
    });
    const o = await druk();
    const g = group(o, "Dodatki");
    for (const label of ["e-mail", "Naklejka", "Koszulka", "Zadruk"]) {
      expect(row(g, label).source).toBe("none");
      expect(row(g, label).recipe).toBe("Klient nie doda do koszyka.");
    }
    expectNoZero(o, "druk");
  });

  it("usunięty zakres druku znika z wiersza (kalkulator liczy go z sąsiedniego)", async () => {
    setStoredPrices({ "__deleted__druk-bw-a4-1-5": 1 });
    const r = row(group(await druk(), "Druk czarno-biały"), "A4");
    expect(r.cells.map((c) => c.qty)).not.toContain("1–5 str.");
  });
});

describe("podgląd cennika: Druk CAD i CAD Upload", () => {
  it("cały arkusz i cena za mb = calculateCad", async () => {
    const o = await cad();
    const logic = await import("../src/core/compat-logic");
    const { getCombinedCadBase } = await import("../src/core/dynamicCadFormats");
    const base = getCombinedCadBase();
    for (const [title, mode] of [
      ["Druk CAD czarno-biały", "bw"],
      ["Druk CAD kolorowy", "color"],
    ] as const) {
      const g = group(o, title);
      for (const [id, b] of Object.entries(base)) {
        const r = g.rows[Object.keys(base).indexOf(id)];
        const sheet = logic.calculateCad({ mode, format: id, lengthMm: b.l, qty: 1 }).total;
        expect(amountOf(r, "cały arkusz"), `${mode} ${id}`).toBe(sheet);
        const meter = logic.calculateCad({ mode, format: id, lengthMm: b.l + 1000.5, qty: 1 });
        expect(amountOf(r, "1 mb"), `${mode} ${id} mb`).toBe(meter.rate);
      }
    }
  });

  it("dopłaty: składanie, skan, stałe usługi = funkcje liczące", async () => {
    const o = await cad();
    const logic = await import("../src/core/compat-logic");
    const g = group(o, "Dopłaty");
    expect(amountOf(row(g, "Składanie A2"), "1 szt.")).toBe(
      logic.calculateCadFold({ format: "A2", qty: 1 }).total
    );
    expect(amountOf(row(g, "Składanie A3-poprzeczne"), "1 szt.")).toBe(
      logic.calculateCadFold({ format: "A3L", qty: 1 }).total
    );
    expect(amountOf(row(g, "Skanowanie"), "100 cm")).toBe(
      logic.calculateWfScan({ lengthMm: 1000, qty: 1 }).total
    );
    expect(row(g, "Składanie od klienta").cells[0].amount).toBe(4);
  });

  it("zmiana ceny źródłowej zmienia kwotę; usunięta cena = brak, nie 0", async () => {
    setStoredPrices({
      "druk-cad-bw-fmt-a2": 7,
      "druk-cad-kolor-mb-a3": 11,
      "cad-skanowanie": 0.1,
      "cad-fold-a2": 2.2,
    });
    const o = await cad();
    expect(amountOf(row(group(o, "Druk CAD czarno-biały"), "A2"), "cały arkusz")).toBe(7);
    expect(amountOf(row(group(o, "Druk CAD kolorowy"), "A3"), "1 mb")).toBe(11);
    expect(amountOf(row(group(o, "Dopłaty"), "Skanowanie"), "1 cm")).toBe(0.1);
    expect(amountOf(row(group(o, "Dopłaty"), "Składanie A2"), "1 szt.")).toBe(2.2);

    vi.resetModules();
    stubStorage();
    setStoredPrices({
      "__deleted__druk-cad-bw-fmt-a2": 1,
      "__deleted__cad-fold-a2": 1,
      "__deleted__cad-skanowanie": 1,
    });
    const gone = await cad();
    expect(amountOf(row(group(gone, "Druk CAD czarno-biały"), "A2"), "cały arkusz")).toBeNull();
    expect(row(group(gone, "Dopłaty"), "Składanie A2").source).toBe("none");
    expect(row(group(gone, "Dopłaty"), "Skanowanie").source).toBe("none");
    expectNoZero(gone, "cad");
  });

  it("CAD Upload: kwota formatu = calculateCadUpload, ‘tyle samo co Druk CAD’ z danych", async () => {
    const o = await upload();
    const { calculateCadUpload } = await import("../src/categories/cad-upload");
    const logic = await import("../src/core/compat-logic");
    const { getCombinedCadBase } = await import("../src/core/dynamicCadFormats");
    const base = getCombinedCadBase();
    const g = group(o, "Format rozpoznany z pliku, kolorowy");
    const ids = Object.keys(base);
    ids.forEach((id, i) => {
      const r = g.rows[i];
      const b = base[id];
      const direct = calculateCadUpload({ wMm: b.w as number, hMm: b.l, mode: "color", qty: 1 });
      expect(r.cells[0].amount, id).toBe(direct.totalPrice);
      const druk = logic.calculateCad({ mode: "color", format: id, lengthMm: b.l, qty: 1 }).total;
      expect(r.source, id).toBe(druk === direct.totalPrice ? "same" : "computed");
    });
    expect(g.rows[ids.indexOf("A2")].source).toBe("same");
  });

  it("CAD Upload idzie za zmianą ceny w Druku CAD i nie ma 0", async () => {
    setStoredPrices({ "druk-cad-bw-fmt-a2": 9 });
    const o = await upload();
    expect(group(o, "Format rozpoznany z pliku, czarno-biały").rows[4].cells[0].amount).toBe(9);
    expectNoZero(o, "upload");
  });
});

describe("podgląd cennika: Laminowanie / Introligatornia", () => {
  it("laminowanie, bindowanie, oprawy, usługi = funkcje liczące", async () => {
    const o = await lam();
    const cat = await import("../src/categories/laminowanie");
    const view = await import("../src/ui/views/laminowanie");

    const lg = group(o, "Laminowanie");
    expect(amountOf(row(lg, "A4"), "1–50 szt.")).toBe(
      cat.quoteLaminowanie({ qty: 1, format: "A4", express: false }).totalPrice
    );
    const big = cat.quoteLaminowanie({ qty: 51, format: "A4", express: false });
    expect((amountOf(row(lg, "A4"), "51–100 szt.") as number) * 51).toBeCloseTo(big.totalPrice, 2);

    expect(
      amountOf(row(group(o, "Bindowanie plastikowe, spirala"), "do 50 kartek"), "51–100 szt.")
    ).toBe(view.getBindingUnitPrice("plastik", "spirala", 51, 50));
    expect(
      amountOf(row(group(o, "Bindowanie plastikowe, listwa"), "do 50 kartek"), "do 50 szt.")
    ).toBe(view.getBindingUnitPrice("plastik", "listwa", 1, 50));
    expect(amountOf(row(group(o, "Bindowanie metalowe"), "41–80"), "od 101 szt.")).toBe(
      view.getBindingUnitPrice("metal", "spirala", 101, 80)
    );

    const og = group(o, "Oprawy");
    expect(amountOf(row(og, "grzbietowa"), "A3, 61–90 str.")).toBe(
      view.getOprUnitPrice("grzbietowa", "A3", 90, "")
    );
    expect(amountOf(row(og, "kanałowa"), "bez napisu Standard")).toBe(
      view.getOprUnitPrice("kanałowa", "A4", 1, "bezNapisu")
    );
    expect(row(og, "THERMO").cells[0].amount).toBe(view.getOprUnitPrice("thermo", "A4", 1, ""));

    const ig = group(o, "Introligatornia");
    expect(row(ig, "Cięcie na gilotynie").cells[0].amount).toBe(
      cat.quoteIntroligatornia({ serviceId: "gilotyna", qty: 1, express: false }).totalPrice
    );
    expect(row(ig, "Zszywanie").label).toBe("Zszywanie kartek");
  });

  it("foliowanie: przedziały z zapisanych cen, bez przedziałów brak ceny", async () => {
    expect(row(group(await lam(), "Foliowanie"), "Foliowanie").source).toBe("none");

    vi.resetModules();
    stubStorage();
    setStoredPrices({ "laminowanie-foliowanie-10": 2, "laminowanie-foliowanie-50": 1.5 });
    const o = await lam();
    const cat = await import("../src/categories/laminowanie");
    const r = row(group(o, "Foliowanie"), "Foliowanie");
    expect(r.source).toBe("own");
    expect(amountOf(r, "do 10 szt.")).toBe(cat.quoteFoliowanie({ qty: 10 })?.unitPrice);
    expect(amountOf(r, "do 50 szt.")).toBe(1.5);
  });

  it("zmiana ceny źródłowej zmienia kwotę; usunięta usługa to brak ceny", async () => {
    setStoredPrices({
      "laminowanie-a4-1-50": 5.5,
      "laminowanie-bindowanie-plastik-1-50-21-100": 9,
      "laminowanie-intro-gilotyna": 0.1,
      "laminowanie-oprawa-zaciskowa-miekka": 16,
    });
    const o = await lam();
    expect(amountOf(row(group(o, "Laminowanie"), "A4"), "1–50 szt.")).toBe(5.5);
    expect(
      amountOf(row(group(o, "Bindowanie plastikowe, spirala"), "do 50 kartek"), "51–100 szt.")
    ).toBe(9);
    expect(row(group(o, "Introligatornia"), "Cięcie na gilotynie").cells[0].amount).toBe(0.1);
    expect(row(group(o, "Oprawy"), "zaciskowa").cells[0].amount).toBe(16);

    vi.resetModules();
    stubStorage();
    setStoredPrices({
      "__deleted__laminowanie-intro-gilotyna": 1,
      "__deleted__laminowanie-oprawa-zaciskowa-miekka": 1,
      "__deleted__laminowanie-bindowanie-plastik-1-50-21-100": 1,
    });
    const gone = await lam();
    expect(row(group(gone, "Introligatornia"), "Cięcie na gilotynie").source).toBe("none");
    expect(row(group(gone, "Oprawy"), "zaciskowa").source).toBe("none");
    expect(
      amountOf(row(group(gone, "Bindowanie plastikowe, spirala"), "do 50 kartek"), "51–100 szt.")
    ).toBeNull();
    expectNoZero(gone, "lam");
  });
});

describe("podgląd cennika: Broszury i katalogi", () => {
  const K = (paper: string, format: string, pages: number, qty: number) =>
    `broszury-katalogi-${paper}-${format}-${pages}str-${qty}`;

  it("bez cennika każda opcja to brak ceny (nie 0)", async () => {
    const o = await brosz();
    for (const g of o.groups.filter((x) => x.title.startsWith("Format"))) {
      expect(g.rows).toHaveLength(3);
      for (const r of g.rows) expect(r.source).toBe("none");
    }
    expectNoZero(o, "broszury");
  });

  it("kwoty = quoteBroszury, każdy papier (także satyna) ma własne ceny", async () => {
    setStoredPrices({
      [K("satyna120", "a4", 12, 50)]: 300,
      [K("satyna120", "a4", 12, 100)]: 500,
      [K("kreda170", "a4", 12, 50)]: 250,
      [K("kreda170", "a4", 12, 100)]: 400,
      [K("kreda250", "a5", 8, 50)]: 150,
    });
    const o = await brosz();
    const { quoteBroszury } = await import("../src/core/broszuryCennik");
    const a4 = group(o, "Format A4");
    for (const [paperLabel, paper] of [
      ["Satyna 120g", "satyna120"],
      ["Kreda 170g", "kreda170"],
    ] as const) {
      const r = row(a4, `${paperLabel}, 12 stron`);
      expect(r.source).toBe("own");
      for (const c of r.cells)
        expect(c.amount).toBe(
          quoteBroszury({
            paper,
            format: "a4",
            pages: 12,
            qty: Number.parseInt(c.qty, 10),
            express: false,
            surchargeIds: [],
          }).totalPrice
        );
    }
    expect(amountOf(row(a4, "Satyna 120g, 12 stron"), "50 szt.")).toBe(300);
    expect(amountOf(row(a4, "Kreda 170g, 12 stron"), "100 szt.")).toBe(400);
    expect(amountOf(row(group(o, "Format A5"), "Kreda 250g, 8 stron"), "50 szt.")).toBe(150);
    // pozostałe liczby stron tego papieru to jeden wiersz „brak ceny”
    expect(a4.rows.filter((r) => r.source === "none").length).toBeGreaterThan(0);
  });

  it("zmiana ceny zmienia kwotę, usunięty punkt znika, a cena 0 nie daje 0", async () => {
    setStoredPrices({ [K("kreda170", "a4", 12, 50)]: 250, [K("kreda170", "a4", 12, 100)]: 0 });
    const r = row(group(await brosz(), "Format A4"), "Kreda 170g, 12 stron");
    expect(r.cells.map((c) => c.qty)).toEqual(["50 szt."]);
    expect(r.cells[0].amount).toBe(250);

    vi.resetModules();
    stubStorage();
    setStoredPrices({
      [K("kreda170", "a4", 12, 50)]: 260,
      [`__deleted__${K("kreda170", "a4", 12, 50)}`]: 1,
    });
    const gone = await brosz();
    expect(group(gone, "Format A4").rows.some((x) => x.label === "Kreda 170g, 12 stron")).toBe(
      false
    );
    expectNoZero(gone, "broszury");
  });
});

describe("podgląd cennika: Introligatornia, pozycje z formularza bez własnej ceny i z Ustawień", () => {
  it("kolory bindowania i opraw = lista z formularza, bez kwoty i bez „Brak ceny”", async () => {
    const m = await import("../src/core/priceOverview/laminowanie");
    const html = readFileSync("docs/categories/laminowanie.html", "utf8");
    const bind = [...html.matchAll(/class="bind-color-check" value="([^"]+)"/g)].map((x) => x[1]);
    expect([...m.LAMINOWANIE_BIND_COLORS]).toEqual(bind);
    expect([...m.LAMINOWANIE_OPR_GRZBIET_COLORS]).toEqual(
      htmlValues("laminowanie", "opr-grzbiet-color")
    );
    expect([...m.LAMINOWANIE_OPR_ZACISK_COLORS]).toEqual(
      htmlValues("laminowanie", "opr-zacisk-color")
    );
    const o = await lam();
    const r = group(o, "Bindowanie, kolor").rows[0];
    expect(r.label).toBe("Kolor: czarny, biały");
    expect(r.source).toBe("free");
    expect(r.cells).toEqual([]);
    expect(o.groups.some((g) => g.title.includes("w Ustawieniach"))).toBe(false);
  });

  it("własne bindowanie i oprawy: cena za sztukę z Ustawień, bez ceny „Brak ceny”", async () => {
    const ps = await import("../src/services/priceService");
    const now = "2026-12-01T00:00:00.000Z";
    const def = (prefix: string, id: string, label: string) => ({
      key: `${prefix}${id}`,
      categoryId: "laminowanie",
      subcategoryPrefix: prefix,
      label,
      legend: "",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    });
    const bind = "laminowanie-bindowanie-custom-";
    const opr = "laminowanie-oprawa-custom-";
    ps.setVariantDefinitions([
      def(bind, "zlote", "Bindowanie złote"),
      def(opr, "skora", "Oprawa skóra"),
      def(opr, "len", "Oprawa len"),
    ] as never);
    ps.setPrice("defaultPrices", { [`${bind}zlote`]: 7.7, [`${opr}skora`]: 88 } as never);
    const o = await lam();
    const b = group(o, "Bindowanie, pozycje dodane w Ustawieniach");
    expect(b.rows.map((r) => [r.label, r.cells[0].amount])).toEqual([["Bindowanie złote", 7.7]]);
    const g = group(o, "Oprawy dodane w Ustawieniach");
    expect(g.rows.map((r) => [r.label, r.source, r.cells[0]?.amount ?? null])).toEqual([
      ["Oprawa skóra", "own", 88],
      ["Oprawa len", "none", null],
    ]);
    // Ta sama pozycja nie może wystąpić drugi raz jako osobna karta.
    expect(o.groups.some((x) => x.title.startsWith("Osobne karty"))).toBe(false);
  });
});
