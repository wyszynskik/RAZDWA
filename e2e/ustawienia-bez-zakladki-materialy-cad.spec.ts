import { test, expect, type Page } from "@playwright/test";

/**
 * Materiały dynamiczne (mat__{kategoria}__{id}) i formaty CAD
 * (__cad_format__{id}) to wpisy rejestru wariantów BEZ wpisu w `prices`
 * (ceny leżą pod osobnymi kluczami progów/stawek). Mają własne miejsca
 * usuwania („Usuń materiał", „Usuń format CAD"), które czyszczą wpis razem
 * z cenami — w „Pozycjach bez zakładki" nie powinny się pokazywać, bo tamtejsze
 * ✕ kasuje sam wpis i zostawia osierocone ceny.
 *
 * Prawdziwy sierota (wpis, którego tamte selecty nie pokazują) zostaje
 * w „Pozycjach bez zakładki" z ✕.
 *
 * GAS jest zastubowany — test nie dotyka arkusza klientki.
 */

const MAT_CATEGORY = "solwentPlakaty";
const MAT_ID = "zzz-test";
const MAT_KEY = `mat__${MAT_CATEGORY}__${MAT_ID}`;
const MAT_TIER_KEYS = ["solwent-zzz-test-1-10", "solwent-zzz-test-11+"];

const CAD_ID = "zzz-test";
const CAD_KEY = `__cad_format__${CAD_ID}`;
const CAD_PRICE_KEYS = [
  "druk-cad-baza-dlugosc-zzz-test",
  "druk-cad-bw-fmt-zzz-test",
  "druk-cad-bw-mb-zzz-test",
  "druk-cad-kolor-fmt-zzz-test",
  "druk-cad-kolor-mb-zzz-test",
  "druk-cad-baza-szerokosc-zzz-test",
];

// Sieroty: kategoria spoza selecta „Usuń materiał" / format bez długości bazowej
// (getDynamicCadFormats go pomija) — nigdzie indziej nie da się ich usunąć.
const ORPHAN_MAT_KEY = "mat__zzzbrak__zzz-sierota";
const ORPHAN_CAD_KEY = "__cad_format__zzz-sierota";

async function neutralizeReloadTriggers(page: Page): Promise<void> {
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

async function seed(page: Page): Promise<void> {
  await page.addInitScript(
    ({ matKey, matTierKeys, cadKey, cadPriceKeys, orphanMatKey, orphanCadKey }) => {
      if (sessionStorage.getItem("__matCadSeeded")) return;
      sessionStorage.setItem("__matCadSeeded", "1");
      const now = new Date().toISOString();
      const base = {
        subgroupLabel: "",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      };
      const variants = [
        {
          ...base,
          key: matKey,
          categoryId: "solwentPlakaty",
          subcategoryPrefix: "__material__",
          label: "ZZZ materiał",
        },
        {
          ...base,
          key: cadKey,
          categoryId: "druk-cad",
          subcategoryPrefix: "__cad_format__",
          label: "ZZZ format CAD",
        },
        {
          ...base,
          key: orphanMatKey,
          categoryId: "zzzbrak",
          subcategoryPrefix: "__material__",
          label: "ZZZ sierota materiał",
        },
        {
          ...base,
          key: orphanCadKey,
          categoryId: "druk-cad",
          subcategoryPrefix: "__cad_format__",
          label: "ZZZ sierota CAD",
        },
      ];
      localStorage.setItem("razdwa_variants", JSON.stringify(variants));
      const prices = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
      matTierKeys.forEach((k: string, i: number) => (prices[k] = 10 + i));
      cadPriceKeys.forEach((k: string, i: number) => (prices[k] = i === 0 ? 1000 : 5 + i));
      localStorage.setItem("razdwa_prices", JSON.stringify(prices));
    },
    {
      matKey: MAT_KEY,
      matTierKeys: MAT_TIER_KEYS,
      cadKey: CAD_KEY,
      cadPriceKeys: CAD_PRICE_KEYS,
      orphanMatKey: ORPHAN_MAT_KEY,
      orphanCadKey: ORPHAN_CAD_KEY,
    }
  );
}

function readVariantKeys(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]") as { key: string }[]).map(
      (v) => v.key
    )
  );
}

function readPrices(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"));
}

async function openSettings(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
}

async function openDetailsAround(page: Page, selector: string): Promise<void> {
  await page.evaluate((sel) => {
    let el = document.querySelector(sel)?.parentElement ?? null;
    while (el) {
      if (el instanceof HTMLDetailsElement) el.open = true;
      el = el.parentElement;
    }
  }, selector);
}

const unrenderedRow = (page: Page, key: string) =>
  page.locator(`#unrendered-tbody tr[data-key="${key}"]`);

test.describe("Ustawienia: materiały i formaty CAD a Pozycje bez zakładki", () => {
  test.beforeEach(async ({ page }) => {
    await neutralizeReloadTriggers(page);
    await stubAppsScript(page);
    page.on("dialog", (dialog) => dialog.accept());
    await seed(page);
  });

  test("materiał i format CAD z kreatora są tylko w swoich selectach usuwania", async ({
    page,
  }) => {
    await openSettings(page);

    // (1) nie ma ich w „Pozycjach bez zakładki"
    await expect(unrenderedRow(page, MAT_KEY)).toHaveCount(0);
    await expect(unrenderedRow(page, CAD_KEY)).toHaveCount(0);

    // sieroty nadal tam są, z ✕
    for (const key of [ORPHAN_MAT_KEY, ORPHAN_CAD_KEY]) {
      await expect(unrenderedRow(page, key)).toHaveCount(1);
      await expect(
        unrenderedRow(page, key).locator("[data-action='delete-unrendered']")
      ).toHaveCount(1);
    }

    // (2) są w selectach usuwania
    await openDetailsAround(page, "#delete-material-category");
    await page.selectOption("#delete-material-category", MAT_CATEGORY);
    await expect(page.locator(`#delete-material-select option[value="${MAT_ID}"]`)).toHaveCount(1);
    await openDetailsAround(page, "#delete-cad-format-select");
    await expect(page.locator(`#delete-cad-format-select option[value="${CAD_ID}"]`)).toHaveCount(
      1
    );

    // (3) usunięcie stamtąd czyści wpis i ceny, stan przeżywa reload
    await page.selectOption("#delete-material-select", MAT_ID);
    await page.click("#btn-delete-material");
    await page.selectOption("#delete-cad-format-select", CAD_ID);
    await page.click("#btn-delete-cad-format");

    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await page.reload();
    await expect(page.locator("#new-price-category")).toBeVisible();

    const keys = await readVariantKeys(page);
    expect(keys).not.toContain(MAT_KEY);
    expect(keys).not.toContain(CAD_KEY);
    const prices = await readPrices(page);
    for (const k of [...MAT_TIER_KEYS, ...CAD_PRICE_KEYS]) expect(prices[k]).toBeUndefined();
    await expect(unrenderedRow(page, MAT_KEY)).toHaveCount(0);
    await expect(unrenderedRow(page, CAD_KEY)).toHaveCount(0);
    // Sieroty sprawdzone przed zapisem. Po „Zapisz cennik" dostają wpis w prices
    // i trafiają do zakładki „Inne" (zachowanie sprzed tej zmiany).
  });
});
