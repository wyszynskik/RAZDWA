import { test, expect, type Page } from "@playwright/test";
import { openExtraFields } from "./helpers/kreatorPrepare";

/**
 * D-231 (Plan E, reszta): trwałe ✕ w pozostałych kategoriach i pozycjach płaskich.
 * Po jednym teście na grupę: ✕ → Zapisz → reload → stan kalkulatora (reguła 1:
 * „—" + blokada, reguła 2: opcja wyszarzona „niedostępne"), drugi kontekst
 * (cennik przez getState) i „Dodaj ponownie" (opcja wraca z ceną).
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
    window.location.reload = () => {};
  });
}

async function stubAppsScriptWritesBlocked(page: Page): Promise<void> {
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

async function openTab(page: Page, cat: string): Promise<void> {
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.locator(`[data-cat="${cat}"]`).click();
}

async function deleteRow(page: Page, key: string): Promise<void> {
  const row = page.locator(`#prices-tbody tr[data-key="${key}"]`);
  await expect(row).toHaveCount(1);
  await row.locator("[data-action='delete']").click();
  await expect(page.locator(`#prices-tbody tr[data-key="${key}"]`)).toHaveCount(0);
}

async function save(page: Page): Promise<void> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

/** ✕ pozycji w Ustawieniach + Zapisz + reload; zwraca stan localStorage po zapisie. */
async function deleteSaveReload(
  page: Page,
  cat: string,
  key: string
): Promise<Record<string, number | null>> {
  await stubAppsScriptWritesBlocked(page);
  await seedAdmin(page);
  await page.goto("/#/ustawienia");
  await openTab(page, cat);
  await deleteRow(page, key);
  await save(page);
  const afterSave = await readPrices(page);
  expect(afterSave[key]).toBeUndefined();
  expect(afterSave[`__deleted__${key}`]).toBe(1);
  await page.reload();
  await openTab(page, cat);
  await expect(page.locator(`#prices-tbody tr[data-key="${key}"]`)).toHaveCount(0);
  return afterSave;
}

test.describe("D-231 — trwałe ✕ w pozostałych kategoriach", () => {
  test.beforeEach(async ({ page }) => {
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("Plakaty WF (reguła 1): rozmiar po ✕ zostaje na liście, cena „—”, koszyk zablokowany; inny rozmiar liczy", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await deleteSaveReload(page, "plakaty-wf", "plakaty-format-120g-formatowe-420x594");

    await page.goto("/#/plakaty");
    await page.locator("#p-material").selectOption("120g-formatowe");
    await expect(page.locator('#p-format option[value="420x594"]')).toHaveCount(1);
    await page.locator("#p-qty").fill("1");
    await page.locator("#p-format").selectOption("420x594");
    await expect(page.locator("#p-total-price")).toHaveText("—");
    await expect(page.locator("#p-add-to-cart")).toHaveAttribute("aria-disabled", "true");

    await page.locator("#p-format").selectOption("297x420");
    await expect(page.locator("#p-total-price")).not.toHaveText("—");
    await expect(page.locator("#p-add-to-cart")).toHaveAttribute("aria-disabled", "false");
  });

  test("Druk A4/A3 (reguła 2 + sąsiedni zakres): e-mail wyszarzony, skan z sąsiedniego zakresu", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openTab(page, "druk-a4-a3");
    await deleteRow(page, "druk-email");
    await deleteRow(page, "skan-auto-10-49");
    await save(page);
    await page.reload();

    await page.goto("/#/druk-a4-a3");
    const email = page.locator("#d-email");
    await expect(email).toBeDisabled();
    await expect(email).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator('label[for="d-email"]')).toContainText("niedostępne");

    // Skan 20 str. (zakres 10-49 usunięty) liczy się z następnego zakresu 50-99 (0,40 zł/str.).
    await page.locator("#d-scan-type").selectOption("auto");
    await page.locator("#d-scan-qty").fill("20");
    await expect(page.locator("#d-total-price")).toContainText("8,00");
    await expect(page.locator("#d-add-to-cart")).toHaveAttribute("aria-disabled", "false");
  });

  test("Druk CAD (reguła 2): „Składanie od klienta” wyszarzone po reload i w nowym kontekście; dodaj ponownie przywraca", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const afterSave = await deleteSaveReload(page, "druk-cad", "cad-klient-skladanie");

    await page.goto("/#/druk-cad");
    const opt = page.locator("#cad-opt-klient-skladanie");
    await expect(opt).toBeDisabled();
    await expect(page.locator("#cad-ops-section")).toContainText("niedostępne");

    // Drugi kontekst (incognito): cennik z getState niesie znacznik. Odtwarzamy
    // go z localStorage pierwszego kontekstu — tak jak robi to import arkusza.
    const exported = await page.evaluate(() => ({
      prices: JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"),
    }));
    expect(exported.prices["__deleted__cad-klient-skladanie"]).toBe(1);
    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    await page2.addInitScript((prices) => {
      localStorage.setItem("razdwa_prices", JSON.stringify(prices));
    }, afterSave);
    await page2.goto("/#/druk-cad");
    await expect(page2.locator("#cad-opt-klient-skladanie")).toBeDisabled();
    await ctx2.close();

    // Dodaj ponownie (prawdziwy kreator): LIFT zdejmuje znacznik, opcja wraca z ceną.
    await page.goto("/#/ustawienia");
    await openTab(page, "druk-cad");
    await page.selectOption("#new-price-category", "druk-cad");
    await page.selectOption("#new-price-prefix", {
      label: "Usługi CAD (inne: skanowanie, paski, klienci)",
    });
    await openExtraFields(page);
    await page.fill("#new-price-label", "klient-skladanie");
    await page.fill("#new-price-value", "5");
    await page.click("#btn-add-row");
    await save(page);
    const afterReadd = await readPrices(page);
    expect(afterReadd["cad-klient-skladanie"]).toBe(5);
    expect(afterReadd["__deleted__cad-klient-skladanie"]).toBeUndefined();
    await page.reload();
    await page.goto("/#/druk-cad");
    await expect(page.locator("#cad-opt-klient-skladanie")).toBeEnabled();
  });

  test("Laminowanie (reguła 2): usługa intro po ✕ zostaje na liście wyszarzona", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await deleteSaveReload(page, "laminowanie", "laminowanie-intro-gilotyna");

    await page.goto("/#/laminowanie");
    await page.click('.lam-tab-btn[data-tab="introligatornia"]');
    const option = page.locator('#intro-service option[value="gilotyna"]');
    await expect(option).toHaveCount(1);
    await expect(option).toBeDisabled();
    await expect(option).toContainText("niedostępne");
    await expect(page.locator('#intro-service option[value="trymer"]')).toBeEnabled();
  });

  test("Banner i Roll-up (reguła 2): oczkowanie i wymiana wkładu wyszarzone", async ({ page }) => {
    test.setTimeout(90_000);
    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openTab(page, "banner");
    await deleteRow(page, "banner-oczkowanie");
    await openTab(page, "rollup");
    await deleteRow(page, "rollup-wymiana-m2");
    await save(page);
    await page.reload();

    await page.goto("/#/banner");
    await expect(page.locator("#b-oczkowanie")).toBeDisabled();
    await expect(page.locator("#b-oczkowanie")).toHaveAttribute("aria-disabled", "true");

    await page.goto("/#/roll-up");
    const replacement = page.locator('#rollUpType option[value="replacement"]');
    await expect(replacement).toHaveCount(1);
    await expect(replacement).toBeDisabled();
    await expect(replacement).toContainText("niedostępne");
    await expect(page.locator('#rollUpType option[value="full"]')).toBeEnabled();
  });

  test("Artykuły i koperty (reguła 1): pozycja po ✕ zostaje z „—” i bez przycisku", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openTab(page, "artykuly");
    await deleteRow(page, "artykuly-dugopis");
    await openTab(page, "koperty");
    await deleteRow(page, "artykuly-koperta-zwykla");
    await save(page);
    await page.reload();

    await page.goto("/#/artykuly-biurowe");
    const pen = page.locator('.item-price[data-item-id="dugopis"]');
    await expect(pen).toHaveText("—");
    await expect(page.locator('[data-add-item-id="dugopis"]')).toBeDisabled();
    const envelope = page.locator('.item-price[data-item-id="koperta-zwykla"]');
    await expect(envelope).toHaveText("—");
    await expect(page.locator('[data-add-item-id="koperta-wysylkowa"]')).toBeEnabled();
  });
});
