import { test, expect } from "@playwright/test";

/**
 * Zaproszenia: „Składane" = stary mechanizm (decyzja właścicielki 2026-12-13).
 * Zaznaczone → stare progi `…-skladane-` (legenda „SKŁADANE", wiersz
 * parametrów „, składane"); 15x15/Winietka składane → brak ceny i blokada.
 */

test.describe("Zaproszenia — Składane", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/script\.google\.com/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
      })
    );
    await page.goto("/#/zaproszenia-kreda");
    await expect(page.locator("#zapFolded")).toBeVisible();
  });

  test("A5 kreda składane liczy się starymi progami składanymi", async ({ page }) => {
    await page.selectOption("#zapFormat", "A5");
    await page.selectOption("#zapSides", "1");
    await page.selectOption("#zapPaper", "kreda_350");
    await page.fill("#zapQty", "50");
    await page.locator("#zapQty").dispatchEvent("input");
    await expect(page.locator("#zapResult")).toBeVisible();
    const normalTotal = await page.locator("#resTotalPrice").textContent();

    await page.locator("#zapFolded").check();
    await expect(page.locator("#zap-legend-title")).toContainText("SKŁADANE");
    await expect(page.locator("#zapBreakdown")).toContainText(", składane");
    await expect(page.locator("#resTotalPrice")).not.toHaveText(normalTotal ?? "");
    await expect(page.locator("#addToCartBtn")).not.toHaveAttribute("aria-disabled", "true");
  });

  test("Winietka składana → brak ceny i blokada koszyka", async ({ page }) => {
    await page.selectOption("#zapFormat", "Winietka");
    await page.locator("#zapFolded").check();
    await page.fill("#zapQty", "50");
    await page.locator("#zapQty").dispatchEvent("input");
    await expect(page.locator("#zap-legend-rows")).toContainText("—");
    await expect(page.locator("#zapResult")).toBeHidden();
    await expect(page.locator("#addToCartBtn")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#addToCartBtn-fallback-hint")).toContainText("składanych");
  });
});
