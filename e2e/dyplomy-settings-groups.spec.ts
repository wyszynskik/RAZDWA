import { test, expect, type Page } from "@playwright/test";

/**
 * Dyplomy/Dyplomy Ekonomiczny — dwupoziomowe nagłówki (format → papier) w
 * panelu Ustawień. Seeduje tabelę papieru A4 250g (kreator "Dodaj wariant",
 * materialSizeOptions) + próg dynamicMaterials A5 250g, obok domyślnego
 * płaskiego cennika z prices.json — dowodzi, że oba modele (D-111) grupują
 * się pod właściwym formatem, a stary cennik dostaje własny, opisowy
 * nagłówek. GAS zastubowany — test nie dotyka arkusza klientki.
 */

const PAPER_PREFIX = "dyplomy-a4-kreda-250g-tabela-";
const PAPER_KEY = `${PAPER_PREFIX}5`;

async function seedAdminSession(page: Page): Promise<void> {
  await page.addInitScript(
    ([prefix, key]) => {
      sessionStorage.setItem("razdwa_pin_auth", "1");
      sessionStorage.setItem("adminSessionToken", "e2e-test-token");

      const now = new Date().toISOString();
      const variant = {
        key,
        categoryId: "dyplomy",
        subcategoryPrefix: prefix,
        subgroupLabel: "A4 Kreda 250g",
        label: "5 szt.",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
        calcScheme: "interpolated",
        materialSizeOptions: [{ material: "250g", size: "a4" }],
      };
      localStorage.setItem("razdwa_variants", JSON.stringify([variant]));
      const prices = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
      prices[key] = 25;
      prices["dyplomy-papier-a5-kreda-250-1-9"] = 15;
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
    [PAPER_PREFIX, PAPER_KEY]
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

async function openTab(page: Page, catId: string): Promise<void> {
  await page.locator(`#category-tabs button[data-cat="${catId}"]`).click();
}

test.describe("Dyplomy — nagłówki format → papier w Ustawieniach", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedAdminSession(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("A5 przed A4, stary płaski cennik osobno, żaden nagłówek się nie powtarza", async ({
    page,
  }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await openTab(page, "dyplomy");

    await expect(page.locator(`#prices-tbody tr[data-key="${PAPER_KEY}"]`)).toBeVisible();

    const headers = await page
      .locator("#prices-tbody tr.settings-section-row strong")
      .allTextContents();

    expect(headers[0]).toBe("DYPLOMY A5");
    expect(headers[1]).toBe("DYPLOMY A4");
    expect(headers.some((h) => h.startsWith("STARY CENNIK PŁASKI"))).toBe(true);
    expect(new Set(headers).size).toBe(headers.length);
  });
});

test.describe("Dyplomy Ekonomiczny — nagłówki formatu w Ustawieniach", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    page.addInitScript(() => {
      sessionStorage.setItem("razdwa_pin_auth", "1");
      sessionStorage.setItem("adminSessionToken", "e2e-test-token");
    });
  });

  test("nagłówki A5, A4, A3 — każdy raz, w tej kolejności", async ({ page }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await openTab(page, "dyplomy-eko");

    const headers = await page
      .locator("#prices-tbody tr.settings-section-row strong")
      .allTextContents();

    expect(headers).toEqual([
      "DYPLOMY EKONOMICZNE A5",
      "DYPLOMY EKONOMICZNE A4",
      "DYPLOMY EKONOMICZNE A3",
    ]);
  });
});
