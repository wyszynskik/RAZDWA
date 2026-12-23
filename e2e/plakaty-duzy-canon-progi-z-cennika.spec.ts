import { test, expect, type Page } from "@playwright/test";

/**
 * D-245: Duży Canon (kreda) czyta progi dopisane w cenniku, a ilość powyżej
 * najwyższego progu nie jest obcinana. Ceny zmyślone. GAS zastubowany.
 */
const KEY_500 = "plakaty-duzy-canon-a4-170-kreda-130-170-500";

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
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );
}

const cartItem = (page: Page) =>
  page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("razdwa-cart__")) {
        const raw = JSON.parse(localStorage.getItem(key) ?? "{}");
        const items = Array.isArray(raw) ? raw : (raw.items ?? []);
        return items[0] ?? null;
      }
    }
    return null;
  });

async function fillQty(page: Page, qty: string): Promise<void> {
  await page.fill("#pa-duzy-canon-qty", qty);
  await page.locator("#pa-duzy-canon-qty").dispatchEvent("input");
}

test.describe("Plakaty Duży Canon — progi z cennika, bez obcinania ilości (D-245)", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAdmin(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("próg 500: legenda, formularz, koszyk; powyżej progu i EXPRESS", async ({ page }) => {
    await page.addInitScript((key) => {
      if (!localStorage.getItem("razdwa_prices")) {
        localStorage.setItem("razdwa_prices", JSON.stringify({ [key]: 520 }));
      }
    }, KEY_500);
    await page.goto("/#/plakaty-a4-a3");
    await expect(page.locator("#pa-duzy-canon-qty")).toBeVisible();
    await expect(page.locator("#pa-duzy-canon-qty")).not.toHaveAttribute("max", /.*/);

    await expect(page.locator('#pa-dynamic-legend div[data-paper="170"]')).toContainText("500 szt");

    await fillQty(page, "500");
    await expect(page.locator("#pa-total-price")).toContainText("520,00");
    await page.click("#pa-add-to-cart");
    await expect.poll(() => cartItem(page).then((i) => JSON.stringify(i))).toContain("500");
    const item = await cartItem(page);
    expect(item.totalPrice).toBe(520);

    // Powyżej progu: 600 szt = 520/500 × 600 (D-110), niezacięte.
    await fillQty(page, "600");
    await expect(page.locator("#pa-total-price")).toContainText("624,00");
  });

  test("dopisanie ilości w Ustawieniach → Zapisz → formularz; ✕ usuwa z legendy", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "plakaty-a4-a3");
    await page.selectOption("#new-price-prefix", { label: "Duży Canon A4 130/170g" });
    await expect(page.locator("body")).not.toContainText("NIE dodaje nowej ilości");
    await page.fill("#new-price-qty", "500");
    await page.fill("#new-price-value", "520");
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await expect
      .poll(() =>
        page.evaluate((k) => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}")[k], KEY_500)
      )
      .toBe(520);
    await page.goto("/#/plakaty-a4-a3");
    await expect(page.locator('#pa-dynamic-legend div[data-paper="170"]')).toContainText("500 szt");
    await fillQty(page, "500");
    await expect(page.locator("#pa-total-price")).toContainText("520,00");

    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.locator('[data-cat="plakaty-a4-a3"]').click();
    const row = page.locator(`#prices-tbody tr[data-key="${KEY_500}"]`);
    await expect(row).toHaveCount(1);
    await row.locator("[data-action='delete']").click();
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await page.goto("/#/plakaty-a4-a3");
    await expect(page.locator("#pa-duzy-canon-qty")).toBeVisible();
    await expect(page.locator('#pa-dynamic-legend div[data-paper="170"]')).not.toContainText(
      "500 szt"
    );
  });
});
