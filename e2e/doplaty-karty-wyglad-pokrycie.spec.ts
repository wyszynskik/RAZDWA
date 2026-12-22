import { test, expect, type Page } from "@playwright/test";

/**
 * D-243: (1) wygląd — krótka karta dopłaty nie rozciąga się do wysokości długiej,
 * tekst nie jest ucięty, cel dotykowy ≥ 44 px (390 i 1280 px); (2) pokrycie —
 * formularze Laminowania, które dotąd nie miały kart (Bindowanie, Oprawy, pozycje
 * płaskie): trzy typy dopłat zmieniają kwotę o oczekiwaną wartość, nazwa trafia
 * do koszyka, a bez zaznaczenia kwota jest identyczna jak bez dopłat.
 */
const LONG = "rozłożenie WIELU PROJEKTÓW - PŁATNE 5 zł każdy plik";
const SHORT = "Łatwo zmywalny klej";

test.beforeEach(async ({ page }) => {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );
  await page.addInitScript(
    ([longLabel, shortLabel]) => {
      const base = {
        categoryId: "modifiers",
        subcategoryPrefix: "__surcharge__",
        subgroupLabel: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        appliesToCategoryIds: ["laminowanie", "wlepki"],
      };
      const custom = (key: string, prefix: string, label: string) => ({
        categoryId: "laminowanie",
        key,
        label,
        subcategoryPrefix: prefix,
        subgroupLabel: "",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      });
      localStorage.setItem(
        "razdwa_variants",
        JSON.stringify([
          { ...base, key: "__surcharge__procent", label: shortLabel, legend: "" },
          {
            ...base,
            key: "__surcharge__sztuki",
            label: longLabel,
            legend: "surcharge-cats:laminowanie|perqty:Liczba%20plik%C3%B3w",
          },
          {
            ...base,
            key: "__surcharge__kwota",
            label: "Rozłożenie projektów",
            legend: "surcharge-cats:laminowanie|amount:20-50",
          },
          custom("laminowanie-bindowanie-custom-t1", "laminowanie-bindowanie-custom-", "Bind poz"),
          custom("laminowanie-oprawa-custom-t1", "laminowanie-oprawa-custom-", "Opr poz"),
        ])
      );
      localStorage.setItem(
        "razdwa_prices",
        JSON.stringify({
          "modifier-dyn-procent": 0.4,
          "modifier-dyn-sztuki": 5,
          "modifier-dyn-kwota": 20,
          "laminowanie-bindowanie-custom-t1": 10,
          "laminowanie-oprawa-custom-t1": 10,
        })
      );
      localStorage.setItem("razdwa_prices_ts", String(Date.now()));
    },
    [LONG, SHORT]
  );
});

for (const width of [390, 700, 1280]) {
  test(`karty dopłat: krótka nie ma wysokości długiej, tekst pełny, ≥ 44 px (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/#/wlepki-naklejki");
    await expect(page.locator(".surcharge-option").first()).toBeAttached({ timeout: 15000 });
    await page.waitForLoadState("networkidle");
    const m = await page.evaluate(
      ([longLabel, shortLabel]) => {
        const find = (label: string) =>
          Array.from(document.querySelectorAll<HTMLElement>(".surcharge-option")).find((c) =>
            (c.textContent ?? "").includes(label)
          );
        const l = find(longLabel);
        const s = find(shortLabel);
        const txt = (c: HTMLElement | undefined) =>
          c?.querySelector<HTMLElement>(".surcharge-option-text") ?? null;
        return {
          long: l?.getBoundingClientRect().height ?? 0,
          short: s?.getBoundingClientRect().height ?? 0,
          sameRow:
            !!l &&
            !!s &&
            Math.abs(l.getBoundingClientRect().top - s.getBoundingClientRect().top) < 2,
          shortNatural: (txt(s)?.getBoundingClientRect().height ?? 0) + 22,
          longClipped: (txt(l)?.scrollHeight ?? 0) > (txt(l)?.clientHeight ?? 0) + 1,
          shortClipped: (txt(s)?.scrollHeight ?? 0) > (txt(s)?.clientHeight ?? 0) + 1,
          overflow: l ? getComputedStyle(l).overflow : "",
          fontSize: l ? getComputedStyle(l).fontSize : "",
        };
      },
      [LONG, SHORT]
    );
    expect(m.short).toBeGreaterThanOrEqual(44);
    expect(m.long).toBeGreaterThanOrEqual(44);
    if (m.sameRow) expect(m.short).toBeLessThan(m.long);
    // Krótka karta ma wysokość swojej treści (padding 2×10 + ramka 2×1), nie sąsiedniej długiej.
    expect(m.short).toBeLessThanOrEqual(Math.max(44, m.shortNatural) + 1);
    expect(m.longClipped).toBe(false);
    expect(m.shortClipped).toBe(false);
    expect(m.overflow).toBe("visible");
    expect(m.fontSize).toBe("13px");
    console.log(`karty ${width}px: krótka=${m.short} długa=${m.long} sameRow=${m.sameRow}`);
  });
}

const plnToNumber = (text: string): number =>
  Number.parseFloat(text.replace(/[^\d,.-]/g, "").replace(",", "."));

async function readTotal(page: Page, sel: string): Promise<number> {
  return plnToNumber((await page.locator(sel).innerText()) || "");
}

type Form = {
  name: string;
  tab: string;
  prefix: string;
  fill: (page: Page) => Promise<void>;
  total: string;
  addBtn: string;
};

const FORMS: Form[] = [
  {
    name: "Bindowanie",
    tab: "bindowanie",
    prefix: "bind-",
    fill: async (page) => {
      await page.fill("#bind-qty", "3");
    },
    total: "#bind-total-price",
    addBtn: "#bind-add-to-cart",
  },
  {
    name: "Oprawy",
    tab: "oprawy",
    prefix: "opr-",
    fill: async (page) => {
      await page.selectOption("#opr-type", "thermo");
      await page.fill("#opr-qty", "3");
    },
    total: "#opr-total-price",
    addBtn: "#opr-add-to-cart",
  },
];

for (const form of FORMS) {
  test(`Laminowanie/${form.name}: trzy typy dopłat zmieniają kwotę, nazwa w koszyku`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto("/#/laminowanie");
    await page.click(`.tab-btn[data-tab="${form.tab}"]`);
    const scope = page.locator(`#tab-${form.tab}`);
    await expect(scope.locator(`#${form.prefix}dyn-surcharge-procent`)).toBeAttached();
    await form.fill(page);
    await expect.poll(() => readTotal(page, form.total)).toBeGreaterThan(0);
    const base = await readTotal(page, form.total);

    // Karta bez zaznaczenia nie zmienia kwoty.
    expect(await readTotal(page, form.total)).toBe(base);

    await scope.locator(`#${form.prefix}dyn-surcharge-procent`).check();
    await expect
      .poll(() => readTotal(page, form.total))
      .toBeCloseTo(Math.round(base * 1.4 * 100) / 100, 2);
    await scope.locator(`#${form.prefix}dyn-surcharge-procent`).uncheck();

    await scope.locator(`#${form.prefix}dyn-surcharge-sztuki`).check();
    await scope.locator(`#${form.prefix}dyn-surcharge-qty-sztuki`).fill("2");
    await expect.poll(() => readTotal(page, form.total)).toBeCloseTo(base + 10, 2);
    await scope.locator(`#${form.prefix}dyn-surcharge-sztuki`).uncheck();

    await scope.locator(`#${form.prefix}dyn-surcharge-kwota`).check();
    await expect.poll(() => readTotal(page, form.total)).toBeCloseTo(base + 20, 2);

    await page.click(form.addBtn);
    const meta = page.locator("#basketList .basketItem").first().locator(".basketMeta");
    await expect(meta).toContainText("Rozłożenie projektów");
    expect(errors).toEqual([]);
  });
}

const FLAT: [string, string, string, string, string][] = [
  [
    "Bindowanie — pozycja płaska",
    "bindowanie",
    "bind-custom-add",
    "bind-custom-item",
    "bind-custom-qty",
  ],
  ["Oprawy — pozycja płaska", "oprawy", "opr-custom-add", "opr-custom-item", "opr-custom-qty"],
];
for (const [label, tab, addId, itemId, qtyId] of FLAT) {
  test(`Laminowanie/${label}: dopłaty doliczane przy dodaniu, nazwa w koszyku`, async ({
    page,
  }) => {
    await page.goto("/#/laminowanie");
    await page.click(`.tab-btn[data-tab="${tab}"]`);
    await expect(page.locator(`#${itemId}`)).toBeVisible();
    await page.fill(`#${qtyId}`, "2");
    await page.locator(`#${addId}-dyn-surcharge-procent`).check();
    await page.locator(`#${addId}-dyn-surcharge-kwota`).check();
    await page.click(`#${addId}`);
    const item = page.locator("#basketList .basketItem").first();
    await expect(item.locator(".basketMeta")).toContainText(SHORT);
    // 2 szt. × 10 zł = 20 zł; +40% = 28 zł; + kwota 20 zł = 48 zł
    await expect(item).toContainText("48,00");
  });
}
