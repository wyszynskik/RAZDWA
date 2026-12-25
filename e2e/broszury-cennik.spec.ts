import { test, expect, type Page } from "@playwright/test";

/**
 * Broszury (D-218): kreator w Ustawieniach zapisuje punkty
 * `broszury-katalogi-{papier}-{format}-{strony}str-{nakład}`, kalkulator
 * interpoluje je (D-110), brak ceny → „—" + blokada (D-102), ✕ wyłącza punkt.
 * GAS zastubowany — test nie dotyka arkusza.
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

async function addPoint(page: Page, qty: string, price: string): Promise<void> {
  await page.fill("#new-price-qty", qty);
  await page.fill("#new-price-value", price);
  await page.click("#btn-add-row");
}

async function expectQuote(page: Page, qty: string, total: string): Promise<void> {
  await page.fill("#bk-qty", qty);
  await page.locator("#bk-qty").dispatchEvent("input");
  await expect(page.locator("#bk-total-price")).toContainText(total);
}

test.describe("Broszury — cennik papier × format × liczba stron × nakład", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAdmin(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("kreator → kalkulator → ✕", async ({ page }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "broszury-katalogi");
    await page.selectOption("#new-price-prefix", { label: "Kreda 170g · A4" });

    await expect(page.locator("#new-price-pages-wrapper")).toBeVisible();
    await expect(page.locator("#new-price-qty-label")).toHaveText("3. Nakład (szt.)");
    await expect(page.locator("#new-price-value-label")).toHaveText(
      "4. Cena za wpisaną ilość sztuk (zł)"
    );
    await expect(page.locator("#new-price-pages-custom")).toBeHidden();
    await page.selectOption("#new-price-pages-select", "__other__");
    await expect(page.locator("#new-price-pages-custom")).toBeVisible();
    await page.selectOption("#new-price-pages-select", "12");
    await expect(page.locator("#new-price-pages-custom")).toBeHidden();

    await addPoint(page, "50", "100");
    await addPoint(page, "100", "160");
    // Istniejący punkt NIE jest nadpisywany — także wpisany z zerem wiodącym
    // (klucz kanoniczny: „050" → „50").
    await page.fill("#new-price-qty", "050");
    await page.fill("#new-price-value", "999");
    await page.click("#btn-add-row");
    await expect(page.locator("body")).toContainText("Ta cena już istnieje");

    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();
    const saved = await readPrices(page);
    expect(saved["broszury-katalogi-kreda170-a4-12str-50"]).toBe(100);
    expect(saved["broszury-katalogi-kreda170-a4-12str-100"]).toBe(160);

    // Tabela: nagłówek papieru i podsekcja format · strony.
    await expect(page.locator("#prices-tbody")).toContainText("BROSZURY — KREDA 170G");
    await expect(page.locator("#prices-tbody")).toContainText("A4 · 12 STRON");
    await expect(page.locator("#needsreview-warning")).toBeHidden();

    await page.goto("/#/broszury-katalogi");
    await expect(page.locator("#bk-paper")).toBeVisible();
    await page.selectOption("#bk-format", "a4");
    await page.selectOption("#bk-paper", "kreda170");
    await page.selectOption("#bk-pages", "12");
    await expect(page.locator("#bk-dynamic-legend")).toContainText("12 stron");

    await expectQuote(page, "50", "100,00");
    await expectQuote(page, "75", "130,00");
    await expectQuote(page, "200", "320,00");
    await expect(page.locator("#bk-add-to-cart")).toHaveAttribute("aria-disabled", "false");

    await page.selectOption("#bk-pages", "16");
    await expect(page.locator("#bk-total-price")).toHaveText("—");
    await expect(page.locator("#bk-add-to-cart")).toHaveAttribute("aria-disabled", "true");

    await page.selectOption("#bk-pages", "12");
    await page.selectOption("#bk-paper", "satyna120");
    await expect(page.locator("#bk-total-price")).toHaveText("—");
    await expect(page.locator("#bk-add-to-cart")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#bk-dynamic-legend")).toContainText(
      "Brak cen dla Satyna 120g A4 — ceny dodaje się w Ustawieniach."
    );

    // ✕ na punkcie 100 szt. → 200 szt. liczy się per-unit od 50 szt.
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "broszury-katalogi");
    await page
      .locator('[data-action="delete"][data-key="broszury-katalogi-kreda170-a4-12str-100"]')
      .click();
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await page.goto("/#/broszury-katalogi");
    await page.selectOption("#bk-format", "a4");
    await page.selectOption("#bk-paper", "kreda170");
    await page.selectOption("#bk-pages", "12");
    await expectQuote(page, "200", "400,00");
  });

  test("EXPRESS: osobna linia od ceny po dopłatach, przełącznik w koszyku nie liczy podwójnie", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (!localStorage.getItem("razdwa_prices")) {
        localStorage.setItem(
          "razdwa_prices",
          JSON.stringify({ "broszury-katalogi-kreda170-a4-12str-50": 100 })
        );
      }
    });
    const setExpress = (on: boolean) =>
      page.evaluate((value) => {
        const box = document.querySelector<HTMLInputElement>("#globalExpress");
        if (!box) throw new Error("brak #globalExpress");
        box.checked = value;
        box.dispatchEvent(new Event("change", { bubbles: true }));
      }, on);
    const cartTotal = () =>
      page.evaluate(() => {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith("razdwa-cart__")) {
            const raw = JSON.parse(localStorage.getItem(key) ?? "{}");
            const items = Array.isArray(raw) ? raw : (raw.items ?? []);
            return items[0]?.totalPrice ?? null;
          }
        }
        return null;
      });

    await page.goto("/#/broszury-katalogi");
    await expect(page.locator("#bk-paper")).toBeVisible();
    await setExpress(true);
    await page.selectOption("#bk-format", "a4");
    await page.selectOption("#bk-paper", "kreda170");
    await page.selectOption("#bk-pages", "12");
    await expectQuote(page, "50", "120,00");
    await expect(page.locator("#bk-breakdown-lines")).toContainText("EXPRESS:");
    await expect(page.locator("#bk-breakdown-lines")).toContainText("× 100,00");

    await page.click("#bk-add-to-cart");
    await expect.poll(cartTotal).toBe(120);
    await setExpress(false);
    await expect.poll(cartTotal).toBe(100);
    await setExpress(true);
    await expect.poll(cartTotal).toBe(120);
  });
});
