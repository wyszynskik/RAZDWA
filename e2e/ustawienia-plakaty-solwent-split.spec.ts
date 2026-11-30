import { test, expect, type Page } from "@playwright/test";

/**
 * Rozdzielenie kategorii "Solwent / plakaty" na dwie zakładki Ustawień:
 *  - "Plakaty A3-A0" (klucze plakaty-format-*), trasa #/plakaty,
 *  - "Solwent - Plakaty" (klucze solwent-*), trasa #/solwent-plakaty.
 *
 * Dowodzi, że obie zakładki renderują się w panelu, a edycja ceny w każdej
 * z nich zapisuje się lokalnie (pełna podmiana przed GAS) i jest widoczna po
 * reloadzie. GAS zastubowany — test nie dotyka arkusza klientki.
 */

const PLAKATY_WF_KEY = "plakaty-format-120g-formatowe-841x1189";
const SOLWENT_KEY = "solwent-150g-1-3";

async function stubAppsScript(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

async function seedAuth(page: Page): Promise<void> {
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
    window.location.reload = () => {};
  });
}

function priceInput(page: Page, key: string) {
  return page.locator(`#prices-tbody tr[data-key="${key}"] input[data-field="unitPrice"]`);
}

async function openTab(page: Page, catId: string): Promise<void> {
  await page.locator(`#category-tabs button[data-cat="${catId}"]`).click();
}

async function editPriceInTab(
  page: Page,
  catId: string,
  key: string,
  value: string
): Promise<void> {
  await openTab(page, catId);
  const input = priceInput(page, key);
  await expect(input).toHaveCount(1);
  await input.fill(value);
  await input.blur();
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

test.describe("Ustawienia — rozdzielenie Plakaty A3-A0 / Solwent - Plakaty", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAuth(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("obie zakładki są widoczne, a edycja ceny w każdej jest trwała po reloadzie", async ({
    page,
  }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();

    const plakatyTab = page.locator('#category-tabs button[data-cat="plakaty-wf"]');
    const solwentTab = page.locator('#category-tabs button[data-cat="solwent"]');
    await expect(plakatyTab).toHaveCount(1);
    await expect(solwentTab).toHaveCount(1);
    await expect(plakatyTab.locator(".settings-tab-label")).toHaveText("Plakaty A3-A0");
    await expect(solwentTab.locator(".settings-tab-label")).toHaveText("Solwent - Plakaty");

    // Klucz plakaty-format-* widoczny w Plakaty A3-A0, nie w Solwent.
    await openTab(page, "plakaty-wf");
    await expect(priceInput(page, PLAKATY_WF_KEY)).toHaveCount(1);
    await openTab(page, "solwent");
    await expect(priceInput(page, PLAKATY_WF_KEY)).toHaveCount(0);
    await expect(priceInput(page, SOLWENT_KEY)).toHaveCount(1);

    await editPriceInTab(page, "plakaty-wf", PLAKATY_WF_KEY, "123.45");
    await editPriceInTab(page, "solwent", SOLWENT_KEY, "67.89");

    await page.reload();
    await expect(page.locator("#new-price-category")).toBeVisible();

    await openTab(page, "plakaty-wf");
    await expect(priceInput(page, PLAKATY_WF_KEY)).toHaveValue("123.45");

    await openTab(page, "solwent");
    await expect(priceInput(page, SOLWENT_KEY)).toHaveValue("67.89");
  });
});
