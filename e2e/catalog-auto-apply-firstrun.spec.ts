import { test, expect, type Page } from "@playwright/test";

/**
 * firstRun (świeży kontekst przeglądarki, np. incognito): localStorage pusty,
 * więc appliedRevision === null, a arkusz jest na rewizji 5 => compareRevision
 * zwraca "behind". Dawniej watcher migał fałszywym banerem "Ceny zostały
 * zmienione na innym stanowisku" i czekał na klik. Teraz urządzenie stosuje
 * katalog samo i po cichu: baner NIE pojawia się wcale, a kalkulator liczy z
 * pobranych cen — bez żadnego kliknięcia.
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

test.describe("firstRun — katalog stosuje się sam, bez banera", () => {
  test.beforeEach(async ({ page }) => {
    await neutralizeReloadTriggers(page);
    // Świadomie NIE ustawiamy razdwa_catalog_revision — to jest firstRun.
    await page.addInitScript(() => {
      localStorage.setItem(
        "razdwa_order_export_config",
        JSON.stringify({
          appsScriptUrl: "https://script.google.com/macros/s/e2e-fake/exec",
          enabled: true,
          timeoutMs: 5000,
        })
      );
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

  test("baner nie pojawia się, rewizja 5 zastosowana, kalkulator liczy", async ({ page }) => {
    await page.goto("/#/banner");

    // Katalog jest stosowany cicho w tle — poczekaj aż rewizja trafi do storage.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("razdwa_catalog_revision")), {
        timeout: 10000,
      })
      .toBe("5");

    // Baner fałszywego "behind" nie może się pojawić w ogóle.
    await expect(page.locator("#catalogUpdateBanner")).toHaveCount(0);

    // Kalkulator korzysta z zastosowanego katalogu (liczy niezerową cenę).
    await page.fill("#b-width", "100");
    await page.fill("#b-height", "100");
    await expect(page.locator("#b-total-price")).not.toHaveText(/^0,00/);
    await expect(page.locator("#catalogUpdateBanner")).toHaveCount(0);
  });
});
