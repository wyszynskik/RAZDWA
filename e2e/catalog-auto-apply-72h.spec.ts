import { test, expect, type Page } from "@playwright/test";

/**
 * Ścieżka 72 h: urządzenie JEST zainicjalizowane (zna rewizję 1), ale od ponad
 * 72 h wie, że arkusz ma nowszy cennik (rewizja 5), a nikt nie kliknął "Odśwież
 * cennik". Aplikacja ma sama pobrać i zastosować katalog — baner znika sam,
 * ceny w kalkulatorze są nowe, bez żadnego kliknięcia.
 *
 * Czas przesuwamy znacznikiem razdwa_catalog_behind_since (73 h wstecz) zamiast
 * przewijać realny zegar — ta sama realna stała AUTO_APPLY_AFTER_MS.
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

test.describe("72 h — katalog stosuje się sam, baner znika bez kliknięcia", () => {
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
      // Urządzenie zna rewizję 1 (NIE firstRun) i jest "behind" od 73 h.
      localStorage.setItem("razdwa_catalog_revision", "1");
      localStorage.setItem("razdwa_catalog_behind_since", String(Date.now() - 73 * 60 * 60 * 1000));
    });

    await page.route(/script\.google\.com.*action=getRevision/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          catalogRevision: 5,
          catalogUpdatedAt: "2026-01-01T00:00:00.000Z",
        }),
      })
    );
    await page.route(/script\.google\.com.*action=getState/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          prices: { "banner-powlekany-1-25": 53 },
          variants: [],
          catalogRevision: 5,
          catalogUpdatedAt: "2026-01-01T00:00:00.000Z",
        }),
      })
    );
  });

  test("po 72 h rewizja 5 stosuje się sama, baner znika, kalkulator liczy", async ({ page }) => {
    await page.goto("/#/banner");

    // Rewizja 5 trafia do storage tylko przez applyCatalogState — to dowód, że
    // katalog zastosowano w tle (atomowo z cenami), bez klikania.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("razdwa_catalog_revision")), {
        timeout: 10000,
      })
      .toBe("5");

    await expect(page.locator("#catalogUpdateBanner")).toHaveCount(0);

    await page.fill("#b-width", "100");
    await page.fill("#b-height", "100");
    await expect(page.locator("#b-total-price")).not.toHaveText(/^0,00/);
    await expect(page.locator("#catalogUpdateBanner")).toHaveCount(0);
  });
});
