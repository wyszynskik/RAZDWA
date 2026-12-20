import { test, expect, type Page } from "@playwright/test";

/**
 * D-230 / prompt 17 A1: ✕ WSZYSTKICH zakresów Druku czarno-białego A4 →
 * kalkulator pokazuje „—", blokuje koszyk i nie rzuca wyjątku (D-102);
 * kolor A4 i reszta formularza liczą się dalej. GAS zastubowany.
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
    window.location.reload = () => {};
  });
}

async function stubGas(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

test("✕ wszystkich zakresów druku BW A4 → „—”, koszyk zablokowany, kolor liczy dalej, bez wyjątków", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  page.on("dialog", (d) => d.accept());

  await stubGas(page);
  await seedAdmin(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.locator('[data-cat="druk-a4-a3"]').click();

  const keys = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("#prices-tbody tr[data-key]"))
      .map((r) => r.dataset.key ?? "")
      .filter((k) => /^druk-bw-a4-/.test(k))
  );
  expect(keys.length).toBeGreaterThanOrEqual(7);
  for (const key of keys) {
    const row = page.locator(`#prices-tbody tr[data-key="${key}"]`);
    await row.locator("[data-action='delete']").click();
    await expect(page.locator(`#prices-tbody tr[data-key="${key}"]`)).toHaveCount(0);
  }
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();

  await page.reload();
  await page.goto("/#/druk-a4-a3");
  await page.locator("#d-format").selectOption("A4");
  await page.locator("#d-mode").selectOption("bw");
  await page.locator("#d-print-qty").fill("10");
  await page.locator("#d-print-qty").dispatchEvent("input");

  await expect(page.locator("#d-total-price")).toHaveText("—");
  await expect(page.locator("#d-add-to-cart")).toHaveAttribute("aria-disabled", "true");

  await page.locator("#d-mode").selectOption("color");
  await expect(page.locator("#d-total-price")).not.toHaveText("—");
  await expect(page.locator("#d-add-to-cart")).toHaveAttribute("aria-disabled", "false");

  expect(pageErrors).toEqual([]);
});
