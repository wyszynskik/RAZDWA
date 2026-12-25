import { test, expect, type Page } from "@playwright/test";
import { openExtraFields } from "./helpers/kreatorPrepare";

/**
 * Prompt 17, część B: nowy zakres dopisany w Ustawieniach (Banner powlekany) jest
 * czytany przez kalkulator i widoczny w legendzie; zakres nachodzący na aktywny
 * jest odrzucany w kreatorze (komunikat po polsku, bez zapisu). GAS zastubowany.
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

function readPrices(page: Page): Promise<Record<string, number | null>> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"));
}

async function fillRange(page: Page, label: string, price: string): Promise<void> {
  await page.selectOption("#new-price-category", "banner");
  await page.selectOption("#new-price-prefix", { label: "Banner powlekany (m²)" });
  await openExtraFields(page);
  await page.fill("#new-price-label", label);
  await page.fill("#new-price-value", price);
}

async function addRange(page: Page, label: string, price: string): Promise<void> {
  await fillRange(page, label, price);
  await page.click("#btn-add-row");
}

test("Banner powlekany: nachodzący zakres odrzucony, wolny zakres po ✕ czytany w kalkulatorze i legendzie", async ({
  page,
}) => {
  test.setTimeout(60_000);
  page.on("dialog", (d) => d.accept());
  await stubGas(page);
  await seedAdmin(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();

  // Nachodzi na aktywny 26-50 → komunikat, brak klucza.
  // D-246 F: powód widać przed dodaniem (ramka „gdzie się pojawi”), „Dodaj” jest nieaktywne.
  await fillRange(page, "30-40", "9");
  await expect(page.locator("#new-price-placement")).toContainText("nakłada się");
  await expect(page.locator("#btn-add-row")).toBeDisabled();
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
  expect((await readPrices(page))["banner-powlekany-30-40"]).toBeUndefined();

  // ✕ 51+ → wolny przedział, dodajemy 51-80.
  await page.locator('[data-cat="banner"]').click();
  const row = page.locator('#prices-tbody tr[data-key="banner-powlekany-51+"]');
  await expect(row).toHaveCount(1);
  await row.locator("[data-action='delete']").click();
  await addRange(page, "51-80", "7.5");
  await expect(page.locator("#save-msg")).not.toContainText("nakłada się");
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
  const saved = await readPrices(page);
  expect(saved["banner-powlekany-51-80"]).toBe(7.5);

  await page.reload();
  await page.goto("/#/banner");
  await page.locator("#b-material").selectOption("powlekany");
  await page.locator("#b-width").fill("600");
  await page.locator("#b-height").fill("1000");
  await page.locator("#b-height").dispatchEvent("input");
  await expect(page.locator("#b-unit-price")).toContainText("7,50");
  await expect(page.locator("#b-dynamic-legend")).toContainText("51-80 m²");
});
