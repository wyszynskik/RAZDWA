import { test, expect, type Page } from "@playwright/test";
import { confirmPriceChangeIfAsked } from "./helpers/kreatorPrepare";

/**
 * Etap 1b kreatora „Dodaj cenę / wariant" (plan-kreator-wariantow.md, sekcja 3
 * kroki 6–7, decyzja właściciela P6). Dowodzi:
 *  - cena -5 blokuje „Dodaj" i nie zapisuje klucza (R2),
 *  - cena 0 i cena pusta dodają wariant oznaczony „do uzupełnienia" (D-102),
 *  - „Dodaj" nieaktywny bez wymaganych pól, aktywny po uzupełnieniu (R3),
 *  - nowo dodany wiersz jest podświetlony (R8),
 *  - dokładny duplikat nazwy podgrupy jest twardo zablokowany (R6).
 *
 * GAS zastubowany — test nie dotyka arkusza klientki. Wzorzec seedu z
 * maly-canon-unrendered-delete.spec.ts / kreator-wizard-guard.spec.ts.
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

function readPrices(page: Page): Promise<Record<string, number | null>> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"));
}

function readVariants(page: Page): Promise<{ key: string }[]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]"));
}

test.describe("Kreator — walidacja ceny i duplikatu (Etap 1b)", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAdmin(page);
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "ulotki");
    await page.selectOption("#new-price-prefix", "ulotki-jed-a5-");
  });

  test("cena -5 blokuje przycisk i nie zapisuje klucza", async ({ page }) => {
    await page.fill("#new-price-qty", "888");
    await page.fill("#new-price-value", "-5");

    await expect(page.locator("#btn-add-row")).toBeDisabled();
    // DoD p.1: czerwona ramka + komunikat przy polu ceny.
    await expect(page.locator("#new-price-value")).toHaveClass(/settings-input--error/);
    await expect(page.locator("#new-price-error")).toBeVisible();

    // Wymuszone kliknięcie — dowodzi wczesnego returnu handlera na „blad",
    // nie tylko braku zdarzenia na disabled-button.
    await page.evaluate(() => {
      const btn = document.querySelector<HTMLButtonElement>("#btn-add-row");
      if (btn) {
        btn.disabled = false;
        btn.click();
      }
    });

    await expect(page.locator('tbody tr[data-key="ulotki-jed-a5-888"]')).toHaveCount(0);
  });

  test("cena 0 i cena pusta dodają wariant oznaczony „do uzupełnienia”", async ({ page }) => {
    await page.fill("#new-price-qty", "100");
    await page.fill("#new-price-value", "0");
    await expect(page.locator("#btn-add-row")).toBeEnabled();
    await page.click("#btn-add-row");
    await confirmPriceChangeIfAsked(page);
    await expect(
      page.locator('tbody tr[data-key="ulotki-jed-a5-100"] .settings-product-todo')
    ).toBeVisible();

    await page.fill("#new-price-qty", "233");
    await page.fill("#new-price-value", "");
    await expect(page.locator("#btn-add-row")).toBeEnabled();
    await page.click("#btn-add-row");
    await confirmPriceChangeIfAsked(page);
    await expect(
      page.locator('tbody tr[data-key="ulotki-jed-a5-233"] .settings-product-todo')
    ).toBeVisible();

    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const prices = await readPrices(page);
    const variants = await readVariants(page);
    expect(prices["ulotki-jed-a5-100"]).toBe(0);
    expect(prices["ulotki-jed-a5-233"]).toBeNull();
    expect(variants.some((v) => v.key === "ulotki-jed-a5-100")).toBe(true);
    expect(variants.some((v) => v.key === "ulotki-jed-a5-233")).toBe(true);
  });

  test("„Dodaj” nieaktywny bez ilości, aktywny po uzupełnieniu, nowy wiersz podświetlony", async ({
    page,
  }) => {
    await page.fill("#new-price-qty", "");
    await expect(page.locator("#btn-add-row")).toBeDisabled();

    await page.fill("#new-price-qty", "333");
    await page.fill("#new-price-value", "2.5");
    await expect(page.locator("#btn-add-row")).toBeEnabled();
    await page.click("#btn-add-row");

    await expect(page.locator('tbody tr[data-key="ulotki-jed-a5-333"]')).toHaveClass(
      /settings-row--just-added/
    );
  });

  test("dokładny duplikat nazwy podgrupy jest zablokowany", async ({ page }) => {
    await page.selectOption("#new-price-prefix", "__custom_prefix__");
    await page.fill("#new-price-subgroup", "Folia Testowa");
    await page.fill("#new-price-qty", "100");
    await page.fill("#new-price-value", "5");
    await expect(page.locator("#btn-add-row")).toBeEnabled();
    await page.click("#btn-add-row");

    // Druga podgrupa o tej samej nazwie (inna wielkość liter/spacje) — twardy blok.
    await page.selectOption("#new-price-prefix", "__custom_prefix__");
    await page.fill("#new-price-subgroup", "  folia   testowa  ");
    await page.fill("#new-price-qty", "100");
    await page.fill("#new-price-value", "7");
    await expect(page.locator("#btn-add-row")).toBeDisabled();
    await expect(page.locator("#btn-add-row")).toHaveAttribute("title", /już istnieje/);
  });
});
