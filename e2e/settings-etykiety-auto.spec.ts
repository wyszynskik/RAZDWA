import { test, expect, type Page } from "@playwright/test";

/**
 * D-240: czytelna etykieta automatyczna zamiast surowego klucza; oczkowanie
 * opisane jako zł/m². Etykieta wpisana ręcznie jest nietykalna.
 */

async function neutralizeReloadTriggers(page: Page): Promise<void> {
  await page.addInitScript(() => {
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

async function isolateFromRemoteCatalog(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("razdwa_prices_ts", String(Date.now()));
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
  });
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

async function openBannerTab(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await page.click('button[data-cat="banner"]');
}

test.describe("Ustawienia: etykiety automatyczne (D-240)", () => {
  test.beforeEach(async ({ page }) => {
    await neutralizeReloadTriggers(page);
    await isolateFromRemoteCatalog(page);
  });

  test("stara zapisana etykieta oczkowania → w Ustawieniach „zł/m²”", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "razdwa_price_labels",
        JSON.stringify({ "banner-oczkowanie": "Dopłata za oczkowanie (cena za oczko)" })
      );
    });
    await openBannerTab(page);
    const input = page.locator('tr[data-key="banner-oczkowanie"] input[data-field="label"]');
    await expect(input).toHaveValue("Dopłata za oczkowanie (zł/m²)");
  });

  test("ręczna etykieta oczkowania przeżywa zapis i F5", async ({ page }) => {
    await openBannerTab(page);
    const input = page.locator('tr[data-key="banner-oczkowanie"] input[data-field="label"]');
    await input.fill("Oczka gratis");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toContainText("nie zapisano ich w arkuszu");

    await page.reload();
    await openBannerTab(page);
    await expect(
      page.locator('tr[data-key="banner-oczkowanie"] input[data-field="label"]')
    ).toHaveValue("Oczka gratis");
  });

  test("nowy próg Vouchery 40 szt. bez nazwy → czytelna etykieta, nie surowy klucz", async ({
    page,
  }) => {
    await page.goto("/#/ustawienia");
    await page.selectOption("#new-price-category", "vouchery");
    await page.selectOption("#new-price-prefix", "vouchery-jed-");
    await page.fill("#new-price-qty", "40");
    await page.fill("#new-price-value", "12");
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const row = page.locator('tr[data-key="vouchery-40-jed"]');
    await expect(row).toHaveCount(1);
    const value = await row
      .locator('input[data-field="label"]')
      .inputValue()
      .catch(async () => (await row.innerText()) ?? "");
    expect(value).toContain("KREDA (cena bazowa) – jednostronne, 40 szt.");
    expect(value).not.toContain("vouchery 40 jed");
  });
});
