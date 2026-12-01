import { test, expect, type Page } from "@playwright/test";

/**
 * Tryb „cena za sztukę × ilość" dla Zaproszeń (D-212).
 *
 * Dodanie w Ustawieniach ceny za 1 szt. (klucz `${prefix}1`) przełącza wariant
 * w tryb per-unit: kalkulator liczy `cena × ilość`, legenda pokazuje „cena / szt",
 * a rozbicie ceny wiersz „cena za sztukę × ilość". Wariant bez ceny za 1 szt.
 * liczy się po staremu (z tabeli progów).
 *
 * GAS zastubowany — test nie dotyka arkusza klientki.
 */

const PREFIX = "zaproszenia-a6-single-normal-";
const UNIT_KEY = `${PREFIX}1`;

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

async function save(page: Page): Promise<void> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

async function calcA6Single(page: Page, qty: string): Promise<void> {
  await page.locator("#zapFormat").selectOption("A6");
  await page.locator("#zapSides").selectOption("1");
  await page.locator("#zapQty").fill(qty);
  await page.locator("#zapQty").dispatchEvent("input");
}

test.describe("Zaproszenia — tryb per-unit (D-212)", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAdmin(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("dodanie ceny za 1 szt. przełącza wariant na cena × ilość", async ({ page }) => {
    await page.goto("/#/ustawienia");
    await openZaproszeniaTab(page);

    // Dodaj cenę za 1 szt. dla A6 jednostronne bez składania (kreda).
    await page.locator("#new-price-category").selectOption("zaproszenia");
    await page.locator("#new-price-prefix").selectOption(PREFIX);
    await page.locator("#new-price-qty").fill("1");
    await page.locator("#new-price-value").fill("5");
    await page.locator("#btn-add-row").click();

    await expect(page.locator(`#prices-tbody tr[data-key="${UNIT_KEY}"]`)).toHaveCount(1);
    // Etykieta wiersza: „Cena za 1 szt", nie „1 szt." (renderowana w input[data-field=label]).
    await expect(
      page.locator(`#prices-tbody tr[data-key="${UNIT_KEY}"] input[data-field="label"]`)
    ).toHaveValue("Cena za 1 szt");

    await save(page);
    expect((await readPrices(page))[UNIT_KEY]).toBe(5);

    // Kalkulator: 10 szt → 5 × 10 = 50; rozbicie pokazuje „× 10 szt".
    await page.goto("/#/zaproszenia-kreda");
    await calcA6Single(page, "10");
    await expect(page.locator("#resTierHint")).toContainText("cena za sztukę × ilość");
    await expect(page.locator("#zapBreakdown")).toContainText("× 10 szt");
    await expect(page.locator("#resTotalPrice")).toContainText("50,00");

    // Legenda pokazuje cenę za sztukę, nie tabelę progów.
    await expect(page.locator("#zap-legend-rows")).toContainText("Cena za sztukę");

    // Zmiana ilości → cena skaluje się liniowo (25 szt → 125,00).
    await calcA6Single(page, "25");
    await expect(page.locator("#resTotalPrice")).toContainText("125,00");
    await expect(page.locator("#zapBreakdown")).toContainText("× 25 szt");
  });

  test("wariant bez ceny za 1 szt. liczy po staremu (z progu)", async ({ page }) => {
    // Nic nie dodajemy — A6 dwustronne liczy się z tabeli progów.
    await page.goto("/#/zaproszenia-kreda");
    await page.locator("#zapFormat").selectOption("A6");
    await page.locator("#zapSides").selectOption("2");
    await page.locator("#zapQty").fill("10");
    await page.locator("#zapQty").dispatchEvent("input");
    await expect(page.locator("#resTierHint")).toContainText("cena z progu");
    await expect(page.locator("#resTotalPrice")).toContainText("35,00");
  });
});
