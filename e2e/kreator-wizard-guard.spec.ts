import { test, expect, type Page } from "@playwright/test";

/**
 * Etap 1a kreatora „Dodaj wariant" (plan-kreator-wariantow.md, sekcja 2 R1 /
 * opcja 2C). Dowodzi:
 *  - Wycinanie z folii (kategoria powierzchniowa bez podgrup w kreatorze):
 *    komunikat strażnika widoczny, „Dodaj" nieaktywny, a nawet po wymuszonym
 *    kliknięciu handler robi wczesny return — localStorage cen i wariantów
 *    bez zmian.
 *  - Ulotki (kategoria ilościowa): dodanie wariantu działa jak dotąd.
 *
 * Wlepki NIE jest tu już użyte: naprawa „odblokuj custom subgroups dla
 * wlepki (dodatki qty)" dodała tę kategorię do CUSTOM_SUBGROUP_CATEGORIES,
 * więc strażnik anty-osieroconego-klucza już jej nie blokuje (patrz
 * ustawienia-wizard-guard.test.ts).
 *
 * GAS zastubowany — test nie dotyka arkusza klientki.
 */

async function seedAdmin(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register = () =>
        Promise.resolve({
          installing: null,
          waiting: null,
          active: null,
          addEventListener() {},
          removeEventListener() {},
          unregister: () => Promise.resolve(true),
        } as unknown as ServiceWorkerRegistration);
    }
  });
}

async function stubAppsScript(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

function readPrices(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"));
}

function readVariants(page: Page): Promise<{ key: string }[]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]"));
}

async function selectCategory(page: Page, id: string): Promise<void> {
  await page.selectOption("#new-price-category", id);
}

test.describe("Kreator — strażnik Etap 1a", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAdmin(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("Wycinanie z folii: komunikat + przycisk nieaktywny, brak zapisu po próbie dodania", async ({
    page,
  }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();

    await selectCategory(page, "wycinanie-folii");

    await expect(page.locator("#wizard-guard-msg")).toBeVisible();
    await expect(page.locator("#btn-add-row")).toBeDisabled();

    const pricesBefore = await readPrices(page);
    const variantsBefore = await readVariants(page);

    // Wymuszone kliknięcie przez handler (pomija disabled) — dowodzi wczesnego
    // returnu strażnika, nie tylko braku zdarzenia na disabled-button.
    await page.evaluate(() => {
      const btn = document.querySelector<HTMLButtonElement>("#btn-add-row");
      if (btn) {
        btn.disabled = false;
        btn.click();
      }
    });

    await expect(page.locator("#save-msg")).toBeVisible();

    const pricesAfter = await readPrices(page);
    const variantsAfter = await readVariants(page);
    expect(pricesAfter).toEqual(pricesBefore);
    expect(variantsAfter).toEqual(variantsBefore);
  });

  test("Ulotki: dodanie wariantu działa jak dotąd", async ({ page }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();

    await selectCategory(page, "ulotki");

    await expect(page.locator("#wizard-guard-msg")).toBeHidden();
    // Etap 1b: „Dodaj" jest nieaktywny, dopóki brakuje wymaganej ilości —
    // aktualizacja po wprowadzeniu 1b (DoD p.3). Aktywny dopiero po uzupełnieniu.
    await expect(page.locator("#btn-add-row")).toBeDisabled();

    await page.selectOption("#new-price-prefix", "ulotki-jed-a5-");
    await page.fill("#new-price-qty", "777");
    await page.fill("#new-price-value", "1.5");
    await expect(page.locator("#btn-add-row")).toBeEnabled();
    await page.click("#btn-add-row");

    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const variantsAfter = await readVariants(page);
    expect(variantsAfter.some((v) => v.key === "ulotki-jed-a5-777")).toBe(true);
  });
});
