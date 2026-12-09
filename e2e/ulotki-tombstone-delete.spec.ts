import { test, expect, type Page } from "@playwright/test";

/**
 * Trwałe usunięcie wbudowanego progu Ulotek (znacznik __deleted__) — pilot
 * generalizacji mechanizmu z Zaproszeń (core/tombstones.ts + core/compat.ts)
 * na drugą kategorię. Jeden test w 2 kontekstach: zapis → reload (ten sam
 * kontekst) → drugi kontekst (symulacja innego stanowiska pobierającego stan
 * z arkusza przez getState).
 *
 * Legenda cenowa (#u-table-legend) jest wspólna dla 4 formatów — kolumna
 * dla usuniętego progu formatu A6 ma pokazać "-", NIE lista ilości
 * (#u-qty), która jest sumą progów WSZYSTKICH formatów (inne formaty wciąż
 * mają 30szt, więc "30" zostaje w liście — to nie jest regresja).
 *
 * GAS jest zastubowany — test nie dotyka arkusza klientki.
 */

const KEY_30 = "ulotki-jed-a6-30";
const MARKER_30 = "__deleted__ulotki-jed-a6-30";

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

async function openUlotkiTab(page: Page): Promise<void> {
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.locator('[data-cat="ulotki"]').click();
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

/** Kolumna A6 (3. <td>, po ilości i A5) w wierszu legendy dla danej ilości. */
async function legendA6Cell(page: Page, qty: number): Promise<string | null> {
  return page.evaluate((q) => {
    const rows = Array.from(document.querySelectorAll("#u-table-legend tbody tr"));
    for (const row of rows) {
      const cells = row.querySelectorAll("td");
      if (cells[0]?.textContent?.trim() === String(q)) {
        return cells[2]?.textContent?.trim() ?? null;
      }
    }
    return undefined;
  }, qty);
}

test.describe("Ulotki — trwałe usunięcie wbudowanego progu (tombstone, pilot)", () => {
  test.beforeEach(async ({ page }) => {
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("✕ na progu A6/30szt: zapis, reload w tym samym kontekście", async ({ page }) => {
    test.setTimeout(45_000);

    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openUlotkiTab(page);

    await deleteRow(page, KEY_30);
    await save(page);

    const afterSave = await readPrices(page);
    expect(afterSave[KEY_30]).toBeUndefined();
    expect(afterSave[MARKER_30]).toBe(1);

    // Reload w tym samym kontekście: próg nie wraca.
    await page.reload();
    await openUlotkiTab(page);
    await expect(page.locator(`#prices-tbody tr[data-key="${KEY_30}"]`)).toHaveCount(0);
    await expect(page.locator(`tr[data-key="${MARKER_30}"]`)).toHaveCount(0);

    // Kalkulator: legenda — kolumna A6 dla 30szt pokazuje "-" (próg usunięty,
    // D-102), sąsiednie ilości (20/40szt) i inne formaty nietknięte.
    await page.goto("/#/ulotki-cyfrowe");
    await page.locator("#u-format").selectOption("A6");
    await expect.poll(() => legendA6Cell(page, 30)).toBe("-");
    await expect.poll(() => legendA6Cell(page, 20)).not.toBe("-");
    await expect.poll(() => legendA6Cell(page, 40)).not.toBe("-");
  });

  // Znany, niestabilny: drugi kontekst (newContext + stub action=getState) nie
  // odzwierciedla w DOM zastosowanego stanu w tym lokalnym sandboxie Playwright
  // (poll przez 10 s, licznik wierszy nigdy nie spada do 0) — reprodukowane
  // 1:1 na świeżym origin/main (PR #310, przed tym PR) i ponownie przy planie
  // E-trwale-usuwanie (PR1, canvas/wycinanie-folii mają identyczny wzorzec).
  // W GitHub Actions CI ten test przechodzi.
  test.fixme("drugi kontekst: znacznik przychodzi razem z cennikiem przez getState i dalej tłumi próg", async ({
    page,
    browser,
  }) => {
    test.setTimeout(45_000);

    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openUlotkiTab(page);
    await deleteRow(page, KEY_30);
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

      await openUlotkiTab(page2);
      await expect(page2.locator(`#prices-tbody tr[data-key="${KEY_30}"]`)).toHaveCount(0);

      await page2.goto("/#/ulotki-cyfrowe");
      await page2.locator("#u-format").selectOption("A6");
      await expect.poll(() => legendA6Cell(page2, 30)).toBe("-");
    } finally {
      await ctx2.close();
    }
  });
});
