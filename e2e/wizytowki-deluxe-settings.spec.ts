import { test, expect, type Page } from "@playwright/test";

/**
 * DELUXE round-trip w Ustawieniach (DoD 3): picker „Dodaj cenę/wariant" ma dwie
 * opcje DELUXE, dodanie progu zapisuje klucz `wizytowki-deluxe_{opcja}-{ilość}szt`,
 * a klucz renderuje się w tabeli cennika pod sekcją DELUXE z edytowalną ceną —
 * NIE w „Pozycje bez zakładki". Dowodzi, że kalkulator i panel czytają ten sam
 * klucz (deluxeStoragePrefix), bez osieroconej pozycji.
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

const SOFT_PREFIX = "wizytowki-deluxe_uv3d_softtouch-";
const SOFT_KEY = "wizytowki-deluxe_uv3d_softtouch-100szt";

test.describe("Wizytówki DELUXE — cennik w Ustawieniach", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAdmin(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("picker ma 2 opcje DELUXE, dodany próg renderuje się pod sekcją DELUXE (nie w sekcji bez zakładki)", async ({
    page,
  }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();

    await page.selectOption("#new-price-category", "wizytowki");

    // Obie opcje DELUXE są w dropdownie prefiksów.
    const prefixValues = await page
      .locator("#new-price-prefix option")
      .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
    expect(prefixValues).toContain(SOFT_PREFIX);
    expect(prefixValues).toContain("wizytowki-deluxe_uv3d_gold_softtouch-");

    // Dodanie progu ilościowego DELUXE.
    await page.selectOption("#new-price-prefix", SOFT_PREFIX);
    await page.fill("#new-price-qty", "100");
    await page.fill("#new-price-value", "150");
    await expect(page.locator("#btn-add-row")).toBeEnabled();
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    // Klucz zapisany w cenniku z poprawną wartością.
    const saved = await page.evaluate(
      (k) => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}")[k],
      SOFT_KEY
    );
    expect(saved).toBe(150);

    // Renderuje się w tabeli cennika z edytowalną ceną, pod nagłówkiem DELUXE.
    const row = page.locator(`tr[data-key="${SOFT_KEY}"]`);
    await expect(row).toBeVisible();
    await expect(row.locator('input[data-field="unitPrice"]')).toHaveValue("150.00");
    await expect(
      page.getByText("Wizytówki DELUXE – UV 3D + SOFTTOUCH", { exact: false }).first()
    ).toBeVisible();

    // NIE ląduje w sekcji „Pozycje bez zakładki".
    await expect(
      page.locator(`[data-action="delete-unrendered"][data-key="${SOFT_KEY}"]`)
    ).toHaveCount(0);
  });
});
