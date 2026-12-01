import { test, expect, type Page } from "@playwright/test";

/**
 * Trwałe usunięcie wbudowanego progu Zaproszeń (znacznik __deleted__).
 *
 * ✕ przy fabrycznym progu kategorii „zaproszenia" zapisuje znacznik zamiast
 * zwykłego delete. Testy dowodzą, że po „Zapisz cennik" + reloadzie:
 *  - wiersz NIE wraca w Ustawieniach — zarówno próg obecny w defaultPrices
 *    (qty 50) jak i próg WYŁĄCZNIE z zaproszeniaKreda.formats / JSON (qty 150),
 *  - znacznik siedzi w razdwa_prices, oryginał zniknął,
 *  - znacznik nie pokazuje się w panelu IDB,
 *  - kalkulator liczy BEZ usuniętego progu (interpolacja zamiast progu),
 *  - ponowne DODANIE tej samej ilości przez kreator zdejmuje znacznik i cena
 *    znów działa (lift).
 *
 * GAS jest zastubowany — test nie dotyka arkusza klientki.
 */

const KEY_50 = "zaproszenia-a6-single-normal-50";
const KEY_150 = "zaproszenia-a6-single-normal-150"; // tylko w formats/JSON, brak w defaultPrices
const MARKER_50 = "__deleted__zaproszenia-a6-single-normal-50";
const MARKER_150 = "__deleted__zaproszenia-a6-single-normal-150";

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

async function openZaproszeniaTab(page: Page): Promise<void> {
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.locator('[data-cat="zaproszenia"]').click();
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

test.describe("Zaproszenia — trwałe usunięcie wbudowanego progu (tombstone)", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAdmin(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("✕ na progu z defaultPrices i z JSON: oba znikają, nie wracają, znacznik niewidoczny w IDB", async ({
    page,
  }) => {
    // ?debug=1 odsłania przełącznik „Panel IDB" (isDebug) — reszta flow bez zmian.
    await page.goto("/?debug=1#/ustawienia");
    await openZaproszeniaTab(page);

    await deleteRow(page, KEY_50); // obecny w defaultPrices
    await deleteRow(page, KEY_150); // wyłącznie z formats/JSON
    await save(page);

    const afterSave = await readPrices(page);
    expect(afterSave[KEY_50]).toBeUndefined();
    expect(afterSave[KEY_150]).toBeUndefined();
    expect(afterSave[MARKER_50]).toBe(1);
    expect(afterSave[MARKER_150]).toBe(1);

    // Reload: żaden próg nie wraca (ani z defaultPrices, ani re-syntetyzowany
    // z formats). Znacznik nie renderuje się jako wiersz.
    await page.reload();
    await openZaproszeniaTab(page);
    await expect(page.locator(`#prices-tbody tr[data-key="${KEY_50}"]`)).toHaveCount(0);
    await expect(page.locator(`#prices-tbody tr[data-key="${KEY_150}"]`)).toHaveCount(0);
    await expect(page.locator(`tr[data-key="${MARKER_50}"]`)).toHaveCount(0);
    await expect(page.locator(`tr[data-key="${MARKER_150}"]`)).toHaveCount(0);

    const afterReload = await readPrices(page);
    expect(afterReload[KEY_50]).toBeUndefined();
    expect(afterReload[KEY_150]).toBeUndefined();
    expect(afterReload[MARKER_50]).toBe(1);

    // Panel IDB: znacznik nie pojawia się jako rekord.
    await page.locator("#btn-mode-idb").click();
    await expect(page.locator("#idb-content")).toBeVisible();
    await expect(page.locator("#idb-content")).not.toContainText("__deleted__");

    // Kalkulator: 50 szt liczy się przez interpolację (próg 50 usunięty).
    await page.goto("/#/zaproszenia-kreda");
    await page.locator("#zapFormat").selectOption("A6");
    await page.locator("#zapSides").selectOption("1");
    await page.locator("#zapQty").fill("50");
    await page.locator("#zapQty").dispatchEvent("input");
    await expect(page.locator("#resTierHint")).toContainText("interpolacja liniowa");
  });

  test("re-add tej samej ilości przez kreator zdejmuje znacznik i cena znów działa (lift)", async ({
    page,
  }) => {
    await page.goto("/#/ustawienia");
    await openZaproszeniaTab(page);

    await deleteRow(page, KEY_50);
    await save(page);
    expect((await readPrices(page))[MARKER_50]).toBe(1);

    // Re-add przez kreator: ta sama ilość (50) z prefiksem A6/single/normal.
    await page.locator("#new-price-category").selectOption("zaproszenia");
    await page.locator("#new-price-prefix").selectOption(`${KEY_50.replace(/50$/, "")}`);
    await page.locator("#new-price-qty").fill("50");
    await page.locator("#new-price-value").fill("41");
    await page.locator("#btn-add-row").click();

    // Wiersz wraca od razu; znacznik zdjęty w tej samej operacji.
    await expect(page.locator(`#prices-tbody tr[data-key="${KEY_50}"]`)).toHaveCount(1);

    await save(page);
    const afterReadd = await readPrices(page);
    expect(afterReadd[KEY_50]).toBe(41);
    expect(afterReadd[MARKER_50]).toBeUndefined();

    // Reload: nowa cena trwała, próg wraca, trafia dokładnie w próg (nie interpolacja).
    await page.reload();
    await openZaproszeniaTab(page);
    await expect(page.locator(`#prices-tbody tr[data-key="${KEY_50}"]`)).toHaveCount(1);

    await page.goto("/#/zaproszenia-kreda");
    await page.locator("#zapFormat").selectOption("A6");
    await page.locator("#zapSides").selectOption("1");
    await page.locator("#zapQty").fill("50");
    await page.locator("#zapQty").dispatchEvent("input");
    await expect(page.locator("#resTierHint")).toContainText("cena z progu");
  });
});
