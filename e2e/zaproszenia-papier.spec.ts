import { test, expect } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";

/**
 * Zaproszenia: pełny wybór papieru (decyzja właścicielki 2026-12-13).
 * `#zapPaper` ma 13 opcji z 1cef14e6; 9 papierów spoza cennika za sztukę
 * liczy się starą tabelą, a na 15x15/Winietce nie ma dla nich ceny (D-102).
 */

test.describe("Zaproszenia — pełny wybór papieru", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/script\.google\.com/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
      })
    );
    await blockReloads(page);
    await page.goto("/#/zaproszenia-kreda");
    await expect(page.locator("#zapPaper")).toBeVisible();
  });

  test("13 opcji, domyślnie 200g Kreda", async ({ page }) => {
    const values = await page
      .locator("#zapPaper option")
      .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
    expect(values).toHaveLength(13);
    expect(new Set(values).size).toBe(13);
    await expect(page.locator("#zapPaper")).toHaveValue("kreda_200");
  });

  test("A5 250g Kreda liczy się starą tabelą progów", async ({ page }) => {
    await page.selectOption("#zapFormat", "A5");
    await page.selectOption("#zapSides", "1");
    await page.selectOption("#zapPaper", "kreda_250");
    await page.fill("#zapQty", "50");
    await page.locator("#zapQty").dispatchEvent("input");
    await expect(page.locator("#zapResult")).toBeVisible();
    await expect(page.locator("#zap-legend-rows")).toContainText("szt");
    await expect(page.locator("#zapBreakdown")).toContainText("Kreda 250g");
    await expect(page.locator("#zapBreakdown")).toContainText("Cena z tabeli");
    await expect(page.locator("#addToCartBtn")).not.toHaveAttribute("aria-disabled", "true");
  });

  test("Winietka na 250g Kreda → brak ceny i blokada koszyka", async ({ page }) => {
    await page.selectOption("#zapFormat", "Winietka");
    await page.selectOption("#zapPaper", "kreda_250");
    await page.fill("#zapQty", "50");
    await page.locator("#zapQty").dispatchEvent("input");
    await expect(page.locator("#zap-legend-rows")).toContainText("—");
    await expect(page.locator("#zapResult")).toBeHidden();
    await expect(page.locator("#addToCartBtn")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#addToCartBtn-fallback-hint")).toContainText("papieru");
  });
});
