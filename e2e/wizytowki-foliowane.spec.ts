import { test, expect, type Page } from "@playwright/test";
import { confirmPriceChangeIfAsked } from "./helpers/kreatorPrepare";

/**
 * PR-W: widok Foliowane pokazuje wyłącznie foliowane.
 * (a) Natywny wariant Soft touch dodany przez klientkę NIE renderuje się jako
 *     karta dynamiczna pod Foliowane (ani pod żadnym innym rodzajem) — Soft
 *     touch widać tylko po wybraniu rodzaju SoftTouch.
 * (b) W tabeli foliowane brak ceny (np. 90×50 bez wprowadzonych cen) daje „—",
 *     nigdy 0,00 zł (D-102).
 */

const CALC_ROUTE = "/#/wizytowki-druk-cyfrowy";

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

async function seedAdminSession(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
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

async function openSettings(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
}

/** Dodaje natywny wariant wizytówek (prefiks wybierany po etykiecie). */
async function addWizytowkiVariant(
  page: Page,
  prefixLabel: string,
  qty: string,
  value: string
): Promise<void> {
  await page.selectOption("#new-price-category", "wizytowki");
  await page.selectOption("#new-price-prefix", { label: prefixLabel });
  await page.fill("#new-price-qty", qty);
  await page.fill("#new-price-value", value);
  await page.click("#btn-add-row");
  await confirmPriceChangeIfAsked(page);
}

async function openCalculator(page: Page): Promise<void> {
  await page.goto(CALC_ROUTE);
  await expect(page.locator("#w-family")).toBeVisible();
}

test.describe("Wizytówki: widok Foliowane bez Soft touch i bez 0,00 (PR-W)", () => {
  test.beforeEach(async ({ page }) => {
    await neutralizeReloadTriggers(page);
    await seedAdminSession(page);
    await stubAppsScript(page);
  });

  test("Soft touch dodany przez klientkę nie pojawia się pod Foliowane", async ({ page }) => {
    await openSettings(page);
    await addWizytowkiVariant(page, "Wizytówki Soft touch 85×55 mm", "100", "50");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await openCalculator(page);
    await page.selectOption("#w-family", "foliowane");

    // Built-in legenda Soft touch ukryta pod Foliowane.
    await expect(page.locator("#w-legend-softtouch")).toBeHidden();
    // Natywny Soft touch nie wycieka jako karta dynamiczna (żadnego nagłówka
    // podgrupy w hoście dynamicznym).
    await expect(page.locator("#dyn-subgroups-host h2")).toHaveCount(0);

    // Kontrola pozytywna: po wybraniu rodzaju SoftTouch legenda jest widoczna.
    await page.selectOption("#w-family", "softtouch");
    await expect(page.locator("#w-legend-softtouch")).toBeVisible();
  });

  test("tabela foliowane: brak ceny 90×50 pokazuje myślnik, nie 0,00", async ({ page }) => {
    await openSettings(page);
    // Tylko 85×55 foliowane dostaje cenę; 90×50 foliowane zostaje bez ceny.
    await addWizytowkiVariant(page, "Wizytówki foliowane 85×55 mm", "100", "77");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await openCalculator(page);
    await page.selectOption("#w-family", "foliowane");

    const rows = page.locator("#w-legend-foliowane-rows tr");
    await expect(rows).toHaveCount(1);
    // Kolumna 90×50 (3. komórka) bez ceny => „—", nigdy „0,00 zł".
    await expect(rows.first().locator("td").nth(2)).toHaveText("—");
    await expect(page.locator("#w-legend-foliowane-rows")).not.toContainText("0,00");
  });
  test("D-238: Foliowane bez cen → „—”, koszyk zablokowany, komunikat pod Rodzajem", async ({
    page,
  }) => {
    await openCalculator(page);
    await page.selectOption("#w-family", "foliowane");
    await page.fill("#w-qty", "50");
    await page.locator("#w-qty").dispatchEvent("input");

    await expect(page.locator("#w-result-display")).toBeVisible();
    await expect(page.locator("#w-total-price")).toContainText("—");
    await expect(page.locator("#w-total-price")).not.toContainText("0,00");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#w-family-hint")).toHaveText(
      "Brak ceny dla rodzaju Foliowane (85×55) w cenniku."
    );
    // Komunikat NIE ląduje pod ilością (ilość jest poprawna).
    await expect(page.locator("#w-qty-hint")).toHaveText("");

    // Pusta legenda: jeden wiersz z „—” w każdej kolumnie (także w komórce ilości).
    const cells = page.locator("#w-legend-foliowane-rows tr").first().locator("td");
    await expect(page.locator("#w-legend-foliowane-rows tr")).toHaveCount(1);
    await expect(cells.nth(0)).toHaveText("—");
    await expect(cells.nth(1)).toHaveText("—");
    await expect(cells.nth(2)).toHaveText("—");

    // Rozmiar 90×50 → komunikat z nowym rozmiarem; żadna opcja nie znika.
    await page.selectOption("#w-size", "90x50");
    await expect(page.locator("#w-family-hint")).toHaveText(
      "Brak ceny dla rodzaju Foliowane (90×50) w cenniku."
    );
    await expect(page.locator("#w-family option")).toHaveCount(5);
  });

  test("D-238: SoftTouch i DELUXE bez cen — „—” i komunikat", async ({ page }) => {
    await openCalculator(page);
    await page.selectOption("#w-family", "softtouch");
    await page.fill("#w-qty", "50");
    await page.locator("#w-qty").dispatchEvent("input");
    await expect(page.locator("#w-total-price")).toContainText("—");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#w-family-hint")).toHaveText(
      "Brak ceny dla rodzaju SoftTouch (85×55) w cenniku."
    );
    await expect(page.locator("#w-legend-softtouch-rows tr")).toHaveCount(1);

    await page.selectOption("#w-family", "deluxe");
    await page.fill("#w-deluxe-qty-softtouch", "100");
    await page.locator("#w-deluxe-qty-softtouch").dispatchEvent("input");
    await expect(page.locator("#w-total-price")).toContainText("—");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#w-deluxe-qty-softtouch-hint")).toHaveText(
      "Brak ceny dla rodzaju DELUXE – UV 3D + SOFTTOUCH w cenniku."
    );
    await expect(page.locator("#w-legend-deluxe-rows tr")).toHaveCount(1);
    await expect(page.locator("#w-legend-deluxe-rows tr td").first()).toHaveText("—");
  });
});

/**
 * D-238 (C): stawki satyny/EXPRESS czytane przy każdym przeliczeniu, nie raz
 * przy montażu — zmiana stawki (prices-updated po synchronizacji katalogu)
 * widoczna w rozbiciu i w opisie koszyka bez przeładowania strony.
 */
test.describe("Wizytówki: stawki EXPRESS/satyny po prices-updated (D-238)", () => {
  test.beforeEach(async ({ page }) => {
    await neutralizeReloadTriggers(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "razdwa_order_export_config",
        JSON.stringify({
          appsScriptUrl: "https://script.google.com/macros/s/e2e-fake/exec",
          enabled: true,
          timeoutMs: 5000,
        })
      );
      localStorage.setItem("razdwa_catalog_revision", "1");
      // Blokuje startupSync — inaczej nowa stawka wpadłaby przed pomiarem „przed”.
      localStorage.setItem("razdwa_prices_ts", String(Date.now()));
    });
    await page.route(/script\.google\.com.*action=getRevision/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          catalogRevision: 2,
          catalogUpdatedAt: "2026-01-01T00:00:00.000Z",
        }),
      })
    );
    await page.route(/script\.google\.com.*action=getState/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          prices: { "modifier-express": 0.3, "modifier-satyna": 0.3 },
          variants: [],
          catalogRevision: 2,
          catalogUpdatedAt: "2026-01-01T00:00:00.000Z",
        }),
      })
    );
  });

  test("stawka 0.3 → rozbicie formularza bez EXPRESS, koszyk z „EXPRESS” (D-255)", async ({
    page,
  }) => {
    await page.goto(CALC_ROUTE);
    // D-255: przełączenie EXPRESS nie resetuje widoku; formularz i tak liczy bez EXPRESS.
    await page.evaluate(() => {
      const box = document.querySelector<HTMLInputElement>("#globalExpress");
      if (!box) throw new Error("brak #globalExpress");
      box.checked = true;
      box.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.selectOption("#w-family", "standard");
    await page.selectOption("#w-paper", "satyna_350");
    await page.fill("#w-qty", "50");
    await page.locator("#w-qty").dispatchEvent("input");

    const lines = page.locator("#w-breakdown-lines");
    await expect(lines).toContainText("12% ×");
    await expect(lines).not.toContainText("20% ×");

    await page.waitForSelector("#catalogUpdateBanner", { timeout: 10000 });
    await page.click('#catalogUpdateBanner [data-action="apply"]');

    await expect(lines).toContainText("30% ×");
    await expect(lines).not.toContainText("12% ×");
    await expect(lines).not.toContainText("EXPRESS");

    await page.click("#w-add-to-cart");
    await expect(
      page.locator("#basketList .basketItem").first().locator(".basketMeta")
    ).toContainText("EXPRESS");
  });
});
