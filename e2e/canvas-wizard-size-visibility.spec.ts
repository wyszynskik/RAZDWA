import { test, expect, type Page } from "@playwright/test";
import { openExtraFields } from "./helpers/kreatorPrepare";

/**
 * Rozmiar Canvas dodany kreatorem „Dodaj wariant" (Canvas → „Canvas – bez
 * oprawy" → 80x50) musi być wybieralny w kalkulatorze klientki nie tylko w tej
 * samej karcie tuż po „Zapisz cennik", ale też po przeładowaniu strony i na
 * innym stanowisku, które pobiera stan z arkusza (getState). W drugim trybie
 * (z oprawą) ten sam rozmiar jest widoczny jako „— (brak ceny)", wyłączony
 * (D-102, zachowanie z #305).
 *
 * GAS jest zastubowany — test nie dotyka arkusza klientki.
 */

const SIZE = "80x50";
const SIZE_LABEL = "80×50";
const PRICE_KEY = "canvas-unframed-80x50-1+";
const SENTINEL = "mat__canvasUnframed__80x50";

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

async function stubAppsScriptWritesBlocked(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

async function addUnframedSizeAndSave(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.selectOption("#new-price-category", "canvas");
  await page.selectOption("#new-price-prefix", { label: "Canvas – bez oprawy" });
  await openExtraFields(page);
  await page.fill("#new-price-label", SIZE);
  await page.fill("#new-price-value", "150");
  await page.click("#btn-add-row");
  await expect(page.locator("#save-msg")).toContainText("Dodano rozmiar Canvas");
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
  await expect(page.locator("#save-msg")).not.toContainText("⏳");
}

/** Tryb bez oprawy: 80×50 wybieralny i liczy 150 zł; z oprawą: „— (brak ceny)", wyłączony. */
async function expectSizeInCalculator(page: Page): Promise<void> {
  await page.selectOption("#cv-mode", "unframed");
  const unframedOpt = page.locator(`#cv-format option[value="${SIZE}"]`);
  await expect(unframedOpt).toHaveCount(1);
  await expect(unframedOpt).not.toBeDisabled();
  await expect(unframedOpt).toHaveText(SIZE_LABEL);
  await page.selectOption("#cv-format", SIZE);
  await page.fill("#cv-qty", "1");
  await page.locator("#cv-qty").dispatchEvent("input");
  await expect(page.locator("#cv-total")).toContainText("150");

  await page.selectOption("#cv-mode", "framed");
  const framedOpt = page.locator(`#cv-format option[value="${SIZE}"]`);
  await expect(framedOpt).toHaveCount(1);
  await expect(framedOpt).toBeDisabled();
  await expect(framedOpt).toHaveText(`${SIZE_LABEL} — (brak ceny)`);
}

test.describe("Canvas: rozmiar z kreatora widoczny u klientki", () => {
  test("ta sama karta po zapisie i po przeładowaniu", async ({ page }) => {
    test.setTimeout(60_000);
    await neutralizeReloadTriggers(page);
    await seedAdminSession(page);
    await stubAppsScriptWritesBlocked(page);

    await addUnframedSizeAndSave(page);

    // Etykieta w tabeli cen: czytelna, nigdy surowy klucz.
    await page.locator('[data-cat="canvas"]').click();
    const row = page.locator(`#prices-tbody tr[data-key="${PRICE_KEY}"]`);
    await expect(row).toHaveCount(1);
    await expect(row.locator('input[data-field="label"]')).toHaveValue(
      `Canvas bez oprawy – ${SIZE_LABEL}`
    );

    await page.goto("/#/canvas");
    await expectSizeInCalculator(page);

    await page.reload();
    await page.goto("/#/canvas");
    await expectSizeInCalculator(page);
  });

  test("drugi kontekst (inne urządzenie) pobiera stan z arkusza", async ({ page, browser }) => {
    test.setTimeout(60_000);
    await neutralizeReloadTriggers(page);
    await seedAdminSession(page);
    await stubAppsScriptWritesBlocked(page);

    await addUnframedSizeAndSave(page);

    const exported = await page.evaluate(() => ({
      prices: JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"),
      variants: JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]"),
    }));
    expect(exported.prices[PRICE_KEY]).toBe(150);
    expect(exported.variants.some((v: { key: string }) => v.key === SENTINEL)).toBe(true);

    // Klientka na innym urządzeniu: bez sesji admina, czysty localStorage,
    // stan przychodzi wyłącznie z getState.
    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    try {
      await neutralizeReloadTriggers(page2);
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

      await page2.goto("/#/canvas");
      await expect
        .poll(() =>
          page2.evaluate(() =>
            (JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]") as { key: string }[]).some(
              (v) => v.key === "mat__canvasUnframed__80x50"
            )
          )
        )
        .toBe(true);
      await expectSizeInCalculator(page2);
    } finally {
      await ctx2.close();
    }
  });

  test("urządzenie, które znało już starszą rewizję: baner „Odśwież ceny” → rozmiar widoczny", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    await neutralizeReloadTriggers(page);
    await seedAdminSession(page);
    await stubAppsScriptWritesBlocked(page);
    await addUnframedSizeAndSave(page);

    const full = await page.evaluate(() => ({
      prices: JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"),
      variants: JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]"),
    }));
    const before = {
      prices: Object.fromEntries(
        Object.entries(full.prices as Record<string, number>).filter(([k]) => k !== PRICE_KEY)
      ),
      variants: (full.variants as { key: string }[]).filter((v) => v.key !== SENTINEL),
    };

    let state = { rev: 1, ...before };
    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    try {
      await neutralizeReloadTriggers(page2);
      await page2.route(/script\.google\.com/, (route) => {
        const url = route.request().url();
        if (route.request().method() === "GET" && url.includes("action=getState")) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ok: true,
              prices: state.prices,
              variants: state.variants,
              catalogRevision: state.rev,
              catalogUpdatedAt: new Date().toISOString(),
            }),
          });
        }
        if (route.request().method() === "GET" && url.includes("action=getRevision")) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ catalogRevision: state.rev }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, message: "e2e: zapis zablokowany" }),
        });
      });

      // Wizyta 1: urządzenie poznaje rewizję 1 (bez 80x50).
      await page2.goto("/#/canvas");
      await expect
        .poll(() => page2.evaluate(() => localStorage.getItem("razdwa_catalog_revision")))
        .not.toBeNull();

      // Admin zapisuje rozmiar → arkusz ma rewizję 2. Klientka otwiera stronę ponownie.
      state = { rev: 2, ...full };
      await page2.reload();
      await page2.goto("/#/canvas");
      const banner = page2.locator(".catalog-banner");
      await expect(banner).toBeVisible();
      await banner.locator('[data-action="apply"]').click();
      await expect(banner).toHaveCount(0);
      await expectSizeInCalculator(page2);
    } finally {
      await ctx2.close();
    }
  });

  test("jedno stanowisko bez reload: nowy rozmiar, zmiana ceny (dynamiczny i statyczny), nazwa w koszyku", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await neutralizeReloadTriggers(page);
    await seedAdminSession(page);
    await stubAppsScriptWritesBlocked(page);

    // (1) nowy rozmiar → kalkulator: 80×50 za 150 zł, w trybie z oprawą „— (brak ceny)".
    await addUnframedSizeAndSave(page);
    await page.goto("/#/canvas");
    await expectSizeInCalculator(page);

    // (2) zmiana ceny rozmiaru z kreatora w tabeli Ustawień → kalkulator liczy nową.
    await setPriceInSettings(page, PRICE_KEY, "170");
    await page.goto("/#/canvas");
    await selectUnframed(page, SIZE);
    await expect(page.locator("#cv-total")).toContainText("170");

    // (4) nazwa pozycji w koszyku (= nazwa w PDF) bez zmian względem main: „x", nie „×".
    await addToCart(page);
    await expect(page.locator("#basketList .basketName").last()).toContainText(
      "Płótno Canvas bez oprawy (ramki) 240g — 80x50"
    );

    // (3) rozmiar statyczny 70x50 bez oprawy: nowa cena w kalkulatorze.
    await setPriceInSettings(page, "canvas-unframed-70x50", "66");
    await page.goto("/#/canvas");
    await selectUnframed(page, "70x50");
    await expect(page.locator("#cv-total")).toContainText("66");
    await addToCart(page);
    await expect(page.locator("#basketList .basketName").last()).toContainText(
      "Płótno Canvas bez oprawy (ramki) 240g — 50x70"
    );
  });
});

async function setPriceInSettings(page: Page, key: string, value: string): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.locator('[data-cat="canvas"]').click();
  const input = page.locator(`#prices-tbody tr[data-key="${key}"] input[data-field="unitPrice"]`);
  await expect(input).toHaveCount(1);
  await input.fill(value);
  await input.dispatchEvent("change");
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
  await expect(page.locator("#save-msg")).not.toContainText("⏳");
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}")[k],
    key
  );
  expect(saved).toBe(Number(value));
}

async function selectUnframed(page: Page, formatId: string): Promise<void> {
  await page.selectOption("#cv-mode", "unframed");
  await page.selectOption("#cv-format", formatId);
  await page.fill("#cv-qty", "1");
  await page.locator("#cv-qty").dispatchEvent("input");
}

async function addToCart(page: Page): Promise<void> {
  await expect(page.locator("#cv-add")).toHaveAttribute("aria-disabled", "false");
  await page.click("#cv-add");
}
