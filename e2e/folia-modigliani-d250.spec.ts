import { test, expect, type Page } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";
import { toggleExpressAndWaitForRemount } from "./helpers/expressRemount";

/**
 * D-250: Folia szroniona / OWV — wycena indywidualna i zakres wpisany powyżej 20 m²;
 * Zaproszenia Modigliani + EXPRESS: formularz = pozycja po włączeniu EXPRESS w koszyku.
 * Ceny w testach są wymyślone. Włączenie EXPRESS nie przemontowuje widoku (D-255): formularz bez EXPRESS, koszyk z EXPRESS.
 */

function parseZl(text: string | null): number {
  return Number.parseFloat((text ?? "").replace(/[\s ]/g, "").replace(",", ".").replace("zł", ""));
}

async function blockGas(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

// Listener autoCalc podpina się w trakcie montażu widoku — pierwszy fill bywa zgubiony.
async function fillFolia(page: Page, area: { w: string; h: string }): Promise<void> {
  await expect(async () => {
    await page.selectOption("#fs-service", "full-service");
    await page.fill("#fs-width", area.w);
    await page.fill("#fs-height", area.h);
    await expect(page.locator("#fs-result-display")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 8000 });
}

test("Folia z oklejaniem 25 m² bez wpisanej ceny: wycena indywidualna, koszyk zablokowany", async ({
  page,
}) => {
  await blockGas(page);
  await blockReloads(page);
  await page.goto("/#/folia-szroniona");
  await fillFolia(page, { w: "5000", h: "5000" });
  await expect(page.locator("#fs-custom-quote")).toBeVisible();
  await expect(page.locator("#fs-custom-limit")).toHaveText("20");
  await expect(page.locator("#fs-add-to-cart")).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("#fs-result-display")).not.toContainText("0,00");
});

test("Folia z oklejaniem 25 m² z zakresem 21-50: kwota i dodanie do koszyka", async ({ page }) => {
  await blockGas(page);
  await blockReloads(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "razdwa_prices",
      JSON.stringify({ "folia-szroniona-oklejanie-21-50": 110 })
    );
    localStorage.setItem("razdwa_prices_ts", String(Date.now()));
  });
  await page.goto("/#/folia-szroniona");
  await fillFolia(page, { w: "5000", h: "5000" });
  await expect(page.locator("#fs-total-price")).toContainText("2750,00");
  await expect(page.locator("#fs-add-to-cart")).not.toHaveAttribute("aria-disabled", "true");
  await page.click("#fs-add-to-cart");
  await expect
    .poll(async () => parseZl(await page.locator("#basketTotal").textContent()))
    .toBeCloseTo(2750, 2);

  // 60 m² = powyżej ostatniego zakresu: wycena indywidualna z granicą z cennika.
  await fillFolia(page, { w: "6000", h: "10000" });
  await expect(page.locator("#fs-custom-quote")).toBeVisible();
  await expect(page.locator("#fs-custom-limit")).toHaveText("50");
  await expect(page.locator("#fs-add-to-cart")).toHaveAttribute("aria-disabled", "true");
});

test("Zaproszenia Modigliani A6 100 szt.: formularz zawsze bez EXPRESS, koszyk z EXPRESS (D-255)", async ({
  page,
}) => {
  await blockGas(page);
  await blockReloads(page);
  await page.goto("/#/zaproszenia-kreda");
  const fill = async (): Promise<void> => {
    await page.selectOption("#zapFormat", "A6");
    await page.selectOption("#zapSides", "1");
    await page.selectOption("#zapPaper", "modigliani");
    await page.fill("#zapQty", "100");
    await page.locator("#zapQty").dispatchEvent("input");
  };
  await fill();
  const total = async (): Promise<number> =>
    parseZl(await page.locator("#resTotalPrice").textContent());
  await expect.poll(total).toBeGreaterThan(0);
  const noExpress = await total();
  await page.click("#addToCartBtn");
  const basket = async (): Promise<number> =>
    parseZl(await page.locator("#basketTotal").textContent());
  await expect.poll(basket).toBeCloseTo(noExpress, 2);

  await toggleExpressAndWaitForRemount(page, true, "#zapQty");
  await expect.poll(basket).toBeCloseTo(Math.round(noExpress * 1.2 * 100) / 100, 2);
  // Formularz nadal pokazuje cenę bez EXPRESS, wpisane dane zostają.
  await fill();
  await expect.poll(total).toBeCloseTo(noExpress, 2);
  await page.locator("#globalExpress").uncheck();
  await expect(page.locator("#zapQty")).toHaveValue("100");
  await expect.poll(basket).toBeCloseTo(noExpress, 2);
});
