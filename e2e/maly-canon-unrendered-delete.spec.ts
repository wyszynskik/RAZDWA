import { test, expect, type Page } from "@playwright/test";

/**
 * Odbiór D-205: „Mały Canon" (pozycja bez zakładki) daje się usunąć NA STAŁE.
 *
 * Reprodukuje realny kształt z arkusza API_VARIANTS / migracji
 * plakatyEkonomiczneA2B (categoryId=plakaty-a4-a3, subcategoryPrefix
 * zaczynający się od plakaty-maly-canon-, klucz bez jawnego -A4-/-A3-):
 *  - wariant rejestruje custom-subgroup pod plakaty-a4-a3 →
 *    keyMatchesCategory=true → klucz NIE trafia do „Pozostałe",
 *  - filterPlakatyA4A3SettingsKeys wycina go z renderu plakaty-a4-a3
 *    (wymaga wielkich -A4-/-A3-) → NIE renderuje się w żadnej zakładce.
 *
 * Ten test dowodzi, że mimo to pojawia się w sekcji „Pozycje bez zakładki",
 * a usunięcie + „Zapisz cennik" jest trwałe po reloadzie (pełna podmiana
 * lokalna wykonuje się przed jakimkolwiek wywołaniem GAS). GAS jest
 * zastubowany — test nie dotyka arkusza klientki.
 */

const DEAD_KEY = "plakaty-maly-canon-margin-170-eko-10-szt";
const DEAD_PREFIX = "plakaty-maly-canon-margin-170-eko-";

async function seedDeadMalyCanon(page: Page): Promise<void> {
  await page.addInitScript(
    ([key, prefix]) => {
      sessionStorage.setItem("razdwa_pin_auth", "1");
      sessionStorage.setItem("adminSessionToken", "e2e-test-token");

      // Zasiej dane TYLKO raz (pierwszy load). Reload musi pokazać PRAWDZIWY
      // stan po usunięciu, a nie ponownie wstrzyknięty seed — inaczej test
      // maskowałby trwałość. sessionStorage przeżywa reload w tej samej karcie.
      if (!sessionStorage.getItem("__malyCanonSeeded")) {
        sessionStorage.setItem("__malyCanonSeeded", "1");
        const now = new Date().toISOString();
        const variant = {
          key,
          categoryId: "plakaty-a4-a3",
          subcategoryPrefix: prefix,
          subgroupLabel: "Mały Canon (martwy)",
          label: "Mały Canon margin 170 – 10 szt.",
          legend: "",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
          calcScheme: "interpolated",
        };
        localStorage.setItem("razdwa_variants", JSON.stringify([variant]));
        localStorage.setItem("razdwa_prices", JSON.stringify({ [key]: 85 }));
      }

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
    },
    [DEAD_KEY, DEAD_PREFIX]
  );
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

function readPrices(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"));
}

function readVariants(page: Page): Promise<{ key: string }[]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]"));
}

test.describe("Mały Canon — pozycja bez zakładki (D-205)", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedDeadMalyCanon(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("renderuje się tylko w sekcji 'Pozycje bez zakładki' i usuwa na stałe", async ({ page }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();

    const section = page.locator("#unrendered-section");
    await expect(section).toBeVisible();

    const row = page.locator(`#unrendered-tbody tr[data-key="${DEAD_KEY}"]`);
    await expect(row).toHaveCount(1);

    // Nie renderuje się w normalnej tabeli cen żadnej zakładki.
    await expect(page.locator(`#prices-tbody tr[data-key="${DEAD_KEY}"]`)).toHaveCount(0);

    await row.locator("[data-action='delete-unrendered']").click();

    // Wariant znika z rejestru od razu (deleteVariantDefinition utrwala).
    const variantsAfterDelete = await readVariants(page);
    expect(variantsAfterDelete.some((v) => v.key === DEAD_KEY)).toBe(false);

    // „Zapisz cennik": lokalna pełna podmiana wykonuje się przed GAS (który
    // jest zastubowany na błąd) — cena znika z defaultPrices w localStorage.
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const pricesAfterSave = await readPrices(page);
    expect(pricesAfterSave[DEAD_KEY]).toBeUndefined();

    // Reload: pozycja nie wraca.
    await page.reload();
    await expect(page.locator("#new-price-category")).toBeVisible();
    await expect(page.locator(`#unrendered-tbody tr[data-key="${DEAD_KEY}"]`)).toHaveCount(0);

    const pricesAfterReload = await readPrices(page);
    expect(pricesAfterReload[DEAD_KEY]).toBeUndefined();
    const variantsAfterReload = await readVariants(page);
    expect(variantsAfterReload.some((v) => v.key === DEAD_KEY)).toBe(false);
  });
});

/**
 * D-208: ten SAM prefiks legacy "plakaty-maly-canon-*" ma dziś na żywym
 * katalogu 6 CZYSTYCH progów ilościowych (sufiks pure-integer), dodanych
 * przez admina normalnym kreatorem PO incydencie A2B — classifyVariantsIntoProducts
 * je migruje (sprzedawalne), w przeciwieństwie do DEAD_KEY powyżej (sufiks
 * "-10-szt", needsReview). filterPlakatyA4A3SettingsKeys musi je renderować
 * w zakładce Plakaty A4/A3 pod nagłówkiem swojej podgrupy, NIE w „Pozycje
 * bez zakładki" — mimo braku wielkich -A4-/-A3- w kluczu.
 */
const LIVE_LEGACY_PREFIX = "plakaty-maly-canon-margin-170-ekonomiczne-z-marginesem-a4-130g-10-szt-";
const LIVE_LEGACY_KEY = `${LIVE_LEGACY_PREFIX}20`;

async function seedSellableLegacy(page: Page): Promise<void> {
  await page.addInitScript(
    ([key, prefix]) => {
      sessionStorage.setItem("razdwa_pin_auth", "1");
      sessionStorage.setItem("adminSessionToken", "e2e-test-token");

      const now = new Date().toISOString();
      const variant = {
        key,
        categoryId: "plakaty-a4-a3",
        subcategoryPrefix: prefix,
        subgroupLabel: "Plakaty ekonomiczne A4",
        label: "20 szt.",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
        calcScheme: "interpolated",
      };
      localStorage.setItem("razdwa_variants", JSON.stringify([variant]));
      const prices = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
      prices[key] = 95;
      localStorage.setItem("razdwa_prices", JSON.stringify(prices));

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
    },
    [LIVE_LEGACY_KEY, LIVE_LEGACY_PREFIX]
  );
}

async function openTab(page: Page, catId: string): Promise<void> {
  await page.locator(`#category-tabs button[data-cat="${catId}"]`).click();
}

test.describe("Plakaty ekonomiczne — prefiks legacy, ale sprzedawalny (D-208)", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedSellableLegacy(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("renderuje się w zakładce Plakaty A4/A3 pod podgrupą, NIE w 'Pozycje bez zakładki'", async ({
    page,
  }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();

    await openTab(page, "plakaty-a4-a3");
    const row = page.locator(`#prices-tbody tr[data-key="${LIVE_LEGACY_KEY}"]`);
    await expect(row).toBeVisible();

    // Nagłówek podgrupy ("Plakaty ekonomiczne A4") jest widoczny nad wierszem.
    await expect(page.getByText("Plakaty ekonomiczne A4", { exact: false }).first()).toBeVisible();

    // NIE ląduje w „Pozycje bez zakładki".
    await expect(
      page.locator(`[data-action="delete-unrendered"][data-key="${LIVE_LEGACY_KEY}"]`)
    ).toHaveCount(0);
  });
});
