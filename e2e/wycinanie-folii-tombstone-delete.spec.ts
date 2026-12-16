import { test, expect, type Page } from "@playwright/test";

/**
 * Trwałe usunięcie wbudowanego progu Wycinania z folii (znacznik __deleted__)
 * — progi to płaskie klucze przez resolveStoredPriceOrNull (core/compat.ts),
 * nie tablica tiers; tabela ma regułę minimum 30 zł/zlecenie, którą
 * calculateWycinanieFolii musi pominąć, żeby brak ceny nie wyglądał jak 30 zł
 * (fix PR1 planu E-trwale-usuwanie).
 *
 * D-224: usunięty zakres liczy się ceną drugiego zakresu materiału
 * (1 m² kolorowej po ✕ zakresu ≥1 m² = stawka <1 m², 200 zł/m² z
 * src/config/prices.json). „—" + blokada koszyka dopiero po ✕ obu zakresów.
 *
 * GAS jest zastubowany — test nie dotyka arkusza klientki.
 */

const KEY = "wycinanie-folii-kolorowa";
const MARKER = "__deleted__wycinanie-folii-kolorowa";
const KEY_BELOW = "wycinanie-folii-kolorowa-ponizej";
const MARKER_BELOW = "__deleted__wycinanie-folii-kolorowa-ponizej";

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

async function openWycinanieFoliiTab(page: Page): Promise<void> {
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.locator('[data-cat="wycinanie-folii"]').click();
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

async function selectKolorowa(page: Page): Promise<void> {
  await page.locator('.wf-foil-type[value="kolorowa"]').check();
  await page.locator("#wf-width").fill("1000");
  await page.locator("#wf-height").fill("1000");
}

test.describe("Wycinanie z folii — trwałe usunięcie wbudowanego progu (tombstone)", () => {
  test.beforeEach(async ({ page }) => {
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("✕ na stawce ≥1m² (kolorowa): reload → cena z zakresu <1m² (D-224); ✕ obu zakresów → — + blokada koszyka", async ({
    page,
  }) => {
    test.setTimeout(45_000);

    await stubAppsScriptWritesBlocked(page);
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await openWycinanieFoliiTab(page);

    await deleteRow(page, KEY);
    await save(page);

    const afterSave = await readPrices(page);
    expect(afterSave[KEY]).toBeUndefined();
    expect(afterSave[MARKER]).toBe(1);

    // Reload w tym samym kontekście: próg nie wraca.
    await page.reload();
    await openWycinanieFoliiTab(page);
    await expect(page.locator(`#prices-tbody tr[data-key="${KEY}"]`)).toHaveCount(0);
    await expect(page.locator(`tr[data-key="${MARKER}"]`)).toHaveCount(0);

    // Kalkulator (D-224): 1 m² liczy się stawką drugiego zakresu (<1 m²,
    // 200 zł/m²), NIE 125 zł z kodu usuniętego zakresu.
    await page.goto("/#/wycinanie-folii");
    await selectKolorowa(page);
    await expect(page.locator("#wf-total")).toHaveText("200,00 zł");
    await expect(page.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "false");

    // ✕ drugiego zakresu: brak progu wariantu → "—" + koszyk zablokowany,
    // NIE 30 zł z reguły minimum (maskowałoby brak ceny).
    await page.goto("/#/ustawienia");
    await openWycinanieFoliiTab(page);
    await deleteRow(page, KEY_BELOW);
    await save(page);
    const afterSecond = await readPrices(page);
    expect(afterSecond[KEY_BELOW]).toBeUndefined();
    expect(afterSecond[MARKER_BELOW]).toBe(1);

    await page.goto("/#/wycinanie-folii");
    await selectKolorowa(page);
    await expect(page.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#wf-total")).toHaveText("—");
    await expect(page.locator("#wf-color-hint")).toContainText("Brak ceny");

    // Drugi wariant (zloto-srebro) nietknięty — nie jest regresją tego fixu.
    await page.locator('.wf-foil-type[value="kolorowa"]').uncheck();
    await page.locator('.wf-foil-type[value="zloto-srebro"]').check();
    await expect(page.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "false");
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
    await openWycinanieFoliiTab(page);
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

      await openWycinanieFoliiTab(page2);
      await expect(page2.locator(`#prices-tbody tr[data-key="${KEY}"]`)).toHaveCount(0);

      await page2.goto("/#/wycinanie-folii");
      await selectKolorowa(page2);
      await expect(page2.locator("#wf-total")).toHaveText("200,00 zł");
      await expect(page2.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "false");
    } finally {
      await ctx2.close();
    }
  });
});
