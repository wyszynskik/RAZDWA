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
