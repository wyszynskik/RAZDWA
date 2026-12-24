import { test, expect, type Page } from "@playwright/test";
import { openExtraFields } from "./helpers/kreatorPrepare";

/**
 * Trwałe usunięcie wbudowanego progu Canvas (znacznik __deleted__) — progi
 * Canvas to płaskie klucze przez resolveStoredPriceOrNull (core/compat.ts),
 * nie tablica tiers, więc "—" i blokada koszyka (D-102) zależą od tego, że
 * ✕ daje null zamiast ceny z kodu (fix PR1 planu E-trwale-usuwanie).
 *
 * GAS jest zastubowany — test nie dotyka arkusza klientki.
 */

const KEY = "canvas-framed-50x30";
const MARKER = "__deleted__canvas-framed-50x30";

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

async function openCanvasTab(page: Page): Promise<void> {
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.locator('[data-cat="canvas"]').click();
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

async function selectFramedMode(page: Page): Promise<void> {
  await page.locator("#cv-mode").selectOption("framed");
  await page.locator("#cv-qty").fill("1");
}

test.describe("Canvas — trwałe usunięcie wbudowanego progu (tombstone)", () => {
  test.beforeEach(async ({ page }) => {
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("✕ na 50x30 z oprawą: zapis, reload → rozmiar znika z listy i legendy (D-230), reszta bez zmian", async ({
    page,
  }) => {
    test.setTimeout(45_000);

    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openCanvasTab(page);

    await deleteRow(page, KEY);
    await save(page);

    const afterSave = await readPrices(page);
    expect(afterSave[KEY]).toBeUndefined();
    expect(afterSave[MARKER]).toBe(1);

    // Reload w tym samym kontekście: próg nie wraca.
    await page.reload();
    await openCanvasTab(page);
    await expect(page.locator(`#prices-tbody tr[data-key="${KEY}"]`)).toHaveCount(0);
    await expect(page.locator(`tr[data-key="${MARKER}"]`)).toHaveCount(0);

    // Kalkulator (D-230): rozmiar po ✕ znika z listy (nie 69 zł z kodu, nie wyszarzona pozycja).
    await page.goto("/#/canvas");
    await selectFramedMode(page);
    await expect(page.locator('#cv-format option[value="50x30"]')).toHaveCount(0);
    await expect(page.locator("#cv-format")).not.toContainText("50×30");
    await expect(page.locator("#cv-legend-framed-rows")).not.toContainText("50 × 30");
    await expect(page.locator("#cv-legend-framed-rows")).toContainText("50 × 40");

    // Sąsiedni format (50x40) nietknięty — nie jest regresją tego fixu.
    await page.locator("#cv-format").selectOption("50x40");
    await expect(page.locator("#cv-add")).toHaveAttribute("aria-disabled", "false");
    await expect(page.locator("#cv-total")).toContainText("78");
  });

  test("dodaj ponownie (kreator, z oprawą): rozmiar wraca na listę z ceną z kreatora, po reload też", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openCanvasTab(page);
    await deleteRow(page, KEY);
    await save(page);

    await page.selectOption("#new-price-category", "canvas");
    await page.selectOption("#new-price-prefix", { label: "Canvas – z oprawą" });
    await openExtraFields(page);
    await page.fill("#new-price-label", "50x30");
    await page.fill("#new-price-value", "55");
    await page.click("#btn-add-row");
    await expect(page.locator("#save-msg")).toContainText("Dodano rozmiar Canvas");
    await save(page);

    await page.reload();
    await page.goto("/#/canvas");
    await selectFramedMode(page);
    await expect(page.locator('#cv-format option[value="50x30"]')).toHaveCount(1);
    await page.locator("#cv-format").selectOption("50x30");
    await expect(page.locator("#cv-total")).toContainText("55");
    await expect(page.locator("#cv-add")).toHaveAttribute("aria-disabled", "false");
  });

  test("✕ stawki „Własny rozmiar” z oprawą: opcja znika tylko w tym trybie", async ({ page }) => {
    test.setTimeout(60_000);

    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openCanvasTab(page);
    await deleteRow(page, "canvas-framed-custom-m2");
    await save(page);

    await page.reload();
    await page.goto("/#/canvas");
    await selectFramedMode(page);
    await expect(page.locator('#cv-format option[value="custom"]')).toHaveCount(0);
    await page.locator("#cv-mode").selectOption("unframed");
    await expect(page.locator('#cv-format option[value="custom"]')).toHaveCount(1);
  });

  test("✕ stawki Sam wydruk (canvas-m2-unframed): znika Własny rozmiar bez oprawy (wspólna stawka za m²)", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openCanvasTab(page);
    await deleteRow(page, "canvas-m2-unframed");
    await save(page);

    await page.reload();
    await page.goto("/#/canvas");
    await page.locator("#cv-mode").selectOption("unframed");
    await expect(page.locator('#cv-format option[value="custom"]')).toHaveCount(0);
  });

  // Dawniej test.fixme jako „niestabilny lokalnie”: prawdziwa przyczyna to
  // lokalny build bez GOOGLE_APPS_SCRIPT_URL — aplikacja w ogóle nie wołała
  // getRevision/getState, więc stub nie miał czego przechwycić (w CI build ma
  // sekret, stąd tam przechodził). Playwright serwuje teraz .e2e-docs z atrapą
  // URL (scripts/build-e2e.mjs), więc test działa tak samo lokalnie i w CI.
  test("drugi kontekst: znacznik przychodzi razem z cennikiem przez getState i dalej tłumi próg", async ({
    page,
    browser,
  }) => {
    test.setTimeout(45_000);

    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openCanvasTab(page);
    await deleteRow(page, KEY);
    await save(page);

    const exported = await page.evaluate(() => ({
      prices: JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"),
      variants: JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]"),
    }));

    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    try {
      await seedAdmin(page2);
      await page2.route(/script\.google\.com/, (route) => {
        const url = route.request().url();
        if (route.request().method() === "GET" && url.includes("action=getState")) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ok: true,
              prices: exported.prices,
              variants: exported.variants,
              catalogRevision: 1,
              catalogUpdatedAt: new Date().toISOString(),
            }),
          });
        }
        if (route.request().method() === "GET" && url.includes("action=getRevision")) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ catalogRevision: 1 }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, message: "e2e: zapis zablokowany" }),
        });
      });

      await page2.goto("/#/ustawienia");
      const fetchRemoteBtn = page2.locator("#btn-fetch-remote");
      if (await fetchRemoteBtn.isVisible().catch(() => false)) {
        page2.once("dialog", (dialog) => dialog.accept());
        await fetchRemoteBtn.click();
      }

      await openCanvasTab(page2);
      await expect(page2.locator(`#prices-tbody tr[data-key="${KEY}"]`)).toHaveCount(0);

      await page2.goto("/#/canvas");
      await selectFramedMode(page2);
      await expect(page2.locator('#cv-format option[value="50x30"]')).toHaveCount(0);
    } finally {
      await ctx2.close();
    }
  });
});
