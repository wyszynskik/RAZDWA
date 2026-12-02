import { test, expect } from "@playwright/test";

/**
 * „Zamówienia zewnętrzne" ma otwierać ViperPrint w nowej karcie. W produkcji
 * nie działa: trasa #/zamowienia-zewnetrzne wołała window.open() z łańcucha
 * promise w _handleRouteInner (router.ts), czyli poza gestem użytkownika —
 * Chromium blokuje to jako popup. Poprawka: sidebar i kafelek to zwykłe
 * <a target="_blank" rel="noopener noreferrer"> do VIPERPRINT_URL.
 *
 * Locator po stabilnym aria-label (istnieje przed i po poprawce), żeby przed
 * poprawką czerwień brała się z braku nowej karty (timeout), nie z braku
 * elementu. Asercja przez zdarzenie context "page" — łapie każdą nową kartę
 * niezależnie od opener/noopener (w przeciwieństwie do waitForEvent('popup')).
 */

const ARIA_LABEL = "Przejdź do Zamówienia zewnętrzne";
const VIPERPRINT_HOST = "viperprint";

test.beforeEach(async ({ page }) => {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );
});

test.describe("Zamówienia zewnętrzne otwierają ViperPrint w nowej karcie", () => {
  test("sidebar: klik otwiera ViperPrint", async ({ page, context }) => {
    await page.goto("/#/druk-a4-a3");
    const link = page.locator(`.category-nav-button[aria-label="${ARIA_LABEL}"]`);
    await expect(link).toBeVisible();

    const pagePromise = context.waitForEvent("page", { timeout: 3000 });
    await link.click();
    const popup = await pagePromise;
    expect(popup.url()).toContain(VIPERPRINT_HOST);
  });

  test("kafelek strony głównej: klik otwiera ViperPrint", async ({ page, context }) => {
    await page.goto("/");
    const tile = page.locator(`.home-mini-tile[aria-label="${ARIA_LABEL}"]`);
    await expect(tile).toBeVisible();

    const pagePromise = context.waitForEvent("page", { timeout: 3000 });
    await tile.click();
    const popup = await pagePromise;
    expect(popup.url()).toContain(VIPERPRINT_HOST);
  });
});
