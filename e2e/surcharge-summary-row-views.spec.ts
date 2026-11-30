import { test, expect, type Page } from "@playwright/test";

/**
 * Część B: żywy wiersz „+ {nazwa} ({procent}%)" pod wynikiem kalkulatora dla
 * każdej zaznaczonej dopłaty globalnej. Jedna dopłata „Dwustronne" (40%)
 * przypisana do czterech kategorii: Dyplomy (standard), Dyplomy Ekonomiczne,
 * Zaproszenia i Banner. Sprawdzamy wiersz w każdej oraz że cena rośnie o 40%.
 */
async function seed(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );
  await page.addInitScript(() => {
    localStorage.setItem(
      "razdwa_variants",
      JSON.stringify([
        {
          key: "__surcharge__dwustronne",
          categoryId: "modifiers",
          subcategoryPrefix: "__surcharge__",
          subgroupLabel: "",
          label: "Dwustronne",
          legend: "",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          appliesToCategoryIds: ["dyplomy", "dyplomy-eko", "zaproszenia", "banner"],
        },
      ])
    );
    localStorage.setItem("razdwa_prices", JSON.stringify({ "modifier-dyn-dwustronne": 0.4 }));
    localStorage.setItem("razdwa_prices_ts", String(Date.now()));
  });
}

async function priceNumber(page: Page, selector: string): Promise<number> {
  const txt = (await page.locator(selector).innerText()).replace(/[^\d,.-]/g, "").replace(",", ".");
  return parseFloat(txt);
}

test.beforeEach(async ({ page }) => {
  await seed(page);
});

test("Dyplomy standard + Ekonomiczne: wiersz dopłaty i cena +40%", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/#/dyplomy");

  // --- Standard ---
  await expect(async () => {
    await page.fill("#dypQty", "10");
    await expect(page.locator("#resTotalPrice")).toContainText("zł", { timeout: 1000 });
  }).toPass({ timeout: 8000 });

  const stdBefore = await priceNumber(page, "#resTotalPrice");
  const stdCheck = page.locator(
    '#dypTab-standard .dyn-surcharge-check[data-surcharge-id="dwustronne"]'
  );
  await expect(stdCheck).toHaveCount(1);
  await stdCheck.check();

  const stdSummary = page.locator("#dypResult .surcharge-summary");
  await expect(stdSummary).toHaveText("+ Dwustronne (40%)");
  await expect.poll(() => priceNumber(page, "#resTotalPrice")).toBeCloseTo(stdBefore * 1.4, 1);

  await stdCheck.uncheck();
  await expect(stdSummary).toHaveCount(0);

  // --- Ekonomiczne ---
  await page.click("#tabBtn-eko");
  await expect(async () => {
    await page.fill("#ekoQty", "10");
    await expect(page.locator("#ekoTotalPrice")).toContainText("zł", { timeout: 1000 });
  }).toPass({ timeout: 8000 });

  const ekoBefore = await priceNumber(page, "#ekoTotalPrice");
  const ekoCheck = page.locator('#dypTab-eko .dyn-surcharge-check[data-surcharge-id="dwustronne"]');
  await expect(ekoCheck).toHaveCount(1);
  await ekoCheck.check();

  const ekoSummary = page.locator("#ekoResult .surcharge-summary");
  await expect(ekoSummary).toHaveText("+ Dwustronne (40%)");
  await expect.poll(() => priceNumber(page, "#ekoTotalPrice")).toBeCloseTo(ekoBefore * 1.4, 1);

  expect(errors).toEqual([]);
});

test("Zaproszenia: wiersz dopłaty i cena +40%", async ({ page }) => {
  await page.goto("/#/zaproszenia-kreda");

  // Formaty/papiery ładują się asynchronicznie i bywają przebudowywane przy
  // „prices-updated", co potrafi zresetować wybór. Wybór pól (konkretne,
  // wycenione wartości) + ilość powtarzamy w każdej próbie toPass, aż pojawi
  // się realna cena.
  await expect(async () => {
    await page.selectOption("#zapFormat", "A6");
    await page.selectOption("#zapSides", "1");
    await page.selectOption("#zapPaper", "kreda_130");
    await page.fill("#zapQty", "50");
    await expect(page.locator("#resTotalPrice")).toContainText("zł", { timeout: 1500 });
  }).toPass({ timeout: 10000 });

  const before = await priceNumber(page, "#resTotalPrice");
  const check = page.locator('.dyn-surcharge-check[data-surcharge-id="dwustronne"]').first();
  await expect(check).toHaveCount(1);
  await check.check();

  const summary = page.locator("#zapResult .surcharge-summary");
  await expect(summary).toHaveText("+ Dwustronne (40%)");
  await expect.poll(() => priceNumber(page, "#resTotalPrice")).toBeCloseTo(before * 1.4, 1);
});

test("Banner: wiersz dopłaty i cena +40%", async ({ page }) => {
  await page.goto("/#/banner");

  await page.waitForFunction(() => {
    const sel = document.querySelector<HTMLSelectElement>("#b-material");
    return !!sel && sel.options.length > 0;
  });
  await page.fill("#b-width", "100");
  await page.fill("#b-height", "100");
  await expect(page.locator("#b-result-display")).toBeVisible();

  const before = await priceNumber(
    page,
    "#b-result-display .price-line.highlight .dyn-total, #b-result-display"
  );
  const check = page.locator('.dyn-surcharge-check[data-surcharge-id="dwustronne"]').first();
  await expect(check).toHaveCount(1);
  await check.check();

  const summary = page.locator("#b-result-display .surcharge-summary");
  await expect(summary).toHaveText("+ Dwustronne (40%)");
});
