import { test, expect, type Page } from "@playwright/test";
import { openExtraFields } from "./helpers/kreatorPrepare";

/**
 * „Duchy" wariantów: definicja VariantDefinition bez ceny, której nie widać
 * ani w tabeli kategorii, ani w sekcji „Pozycje bez zakładki".
 *
 * Pkt 9: ✕ usuwał wariant z rejestru, ale nie z draftu kreatora
 * (_draftVariantDefs) — „Zapisz cennik" robił upsert każdego draftu i
 * definicja wracała, już bez ceny.
 *
 * Pkt 11: wariant z rejestru bez klucza w `prices`, pasujący do kategorii
 * (podgrupa custom), był liczony jako „wyrenderowany", choć tabela buduje
 * wiersze wyłącznie z kluczy `prices` — nie miał więc żadnego ✕.
 *
 * GAS jest zastubowany — test nie dotyka arkusza klientki.
 */

const WIZARD_CATEGORY = "plakaty-a4-a3";
const WIZARD_SUBGROUP = "ZZZ-Duch-Kreator";

const GHOST_KEY = "zzz-duch-vouchery-100";
const GHOST_PREFIX = "zzz-duch-vouchery-";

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

function readVariants(
  page: Page
): Promise<{ key: string; subgroupLabel?: string; categoryId?: string }[]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]"));
}

async function openSettings(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
}

test.describe("Ustawienia: duchy wariantów po ✕", () => {
  test.beforeEach(async ({ page }) => {
    await neutralizeReloadTriggers(page);
    await stubAppsScript(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("pkt 9: ✕ przed zapisem + Zapisz cennik nie przywraca wariantu z kreatora", async ({
    page,
  }) => {
    await openSettings(page);

    await page.selectOption("#new-price-category", WIZARD_CATEGORY);
    await page.selectOption("#new-price-prefix", { label: "Nowa, niezależna podkategoria…" });
    await page.fill("#new-price-subgroup", WIZARD_SUBGROUP);
    await openExtraFields(page);
    await page.fill("#new-price-label", `${WIZARD_SUBGROUP} – próg`);
    await page.fill("#new-price-qty", "100");
    await page.fill("#new-price-value", "42");
    await page.click("#btn-add-row");

    const delBtn = page.locator(`[data-action="delete"][data-label^="${WIZARD_SUBGROUP}"]`);
    await expect(delBtn).toHaveCount(1);
    await delBtn.click();
    await expect(delBtn).toHaveCount(0);

    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await page.reload();
    await expect(page.locator("#new-price-category")).toBeVisible();

    const variants = await readVariants(page);
    expect(variants.some((v) => v.subgroupLabel === WIZARD_SUBGROUP)).toBe(false);
    await expect(
      page.locator(`[data-action="delete"][data-label^="${WIZARD_SUBGROUP}"]`)
    ).toHaveCount(0);
  });

  test("pkt 11: wariant bez ceny jest widoczny i usuwalny w Pozycjach bez zakładki", async ({
    page,
  }) => {
    await page.addInitScript(
      ([key, prefix]) => {
        if (sessionStorage.getItem("__duchSeeded")) return;
        sessionStorage.setItem("__duchSeeded", "1");
        const now = new Date().toISOString();
        const variant = {
          key,
          categoryId: "vouchery",
          subcategoryPrefix: prefix,
          subgroupLabel: "ZZZ Duch vouchery",
          label: "Duch – 100 szt.",
          legend: "",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
          calcScheme: "interpolated",
        };
        localStorage.setItem("razdwa_variants", JSON.stringify([variant]));
      },
      [GHOST_KEY, GHOST_PREFIX]
    );

    await openSettings(page);

    const prices = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}")
    );
    expect(prices[GHOST_KEY]).toBeUndefined();

    const row = page.locator(`#unrendered-tbody tr[data-key="${GHOST_KEY}"]`);
    await expect(row).toHaveCount(1);
    await row.locator("[data-action='delete-unrendered']").click();
    await expect(row).toHaveCount(0);

    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await page.reload();
    await expect(page.locator("#new-price-category")).toBeVisible();
    const variants = await readVariants(page);
    expect(variants.some((v) => v.key === GHOST_KEY)).toBe(false);
    await expect(page.locator(`#unrendered-tbody tr[data-key="${GHOST_KEY}"]`)).toHaveCount(0);
  });

  test("dopłata globalna (__surcharge__, bez wpisu w prices) NIE trafia do Pozycji bez zakładki", async ({
    page,
  }) => {
    const surchargeKey = "__surcharge__zzz-duch";
    await page.addInitScript((key) => {
      const now = new Date().toISOString();
      const variant = {
        key,
        categoryId: "modifiers",
        subcategoryPrefix: "__surcharge__",
        subgroupLabel: "",
        label: "ZZZ dopłata",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
        appliesToCategoryIds: ["vouchery"],
      };
      localStorage.setItem("razdwa_variants", JSON.stringify([variant]));
    }, surchargeKey);

    await openSettings(page);
    // Wariant żyje w rejestrze, ale nie ma wiersza w sekcji — ma własne ✕.
    const variants = await readVariants(page);
    expect(variants.some((v) => v.key === surchargeKey)).toBe(true);
    await expect(page.locator(`#unrendered-tbody tr[data-key="${surchargeKey}"]`)).toHaveCount(0);
  });
});
