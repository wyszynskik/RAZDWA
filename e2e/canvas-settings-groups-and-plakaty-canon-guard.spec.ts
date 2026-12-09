import { test, expect, type Page } from "@playwright/test";

/**
 * (1) Canvas: dwie grupy nagłówków Z OPRAWĄ / BEZ OPRAWY w panelu Ustawień +
 * kreator "Dodaj wariant" dodaje rozmiar bez oprawy, który trafia do
 * kalkulatora. (2) Plakaty A4-A3: nazwa nowej podkategorii z "Canon"/"satyn"
 * blokuje "Dodaj" (D-208/D-210). GAS zastubowany — testy nie dotykają
 * arkusza klientki.
 */

async function seedAdminSession(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
  });
}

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

async function stubAppsScript(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

async function openSettings(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
}

async function openTab(page: Page, catId: string): Promise<void> {
  await page.locator(`#category-tabs button[data-cat="${catId}"]`).click();
}

async function savePrices(page: Page): Promise<void> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

test.describe("Canvas — dwa nagłówki Z OPRAWĄ/BEZ OPRAWY + kreator 'Dodaj rozmiar'", () => {
  test.beforeEach(async ({ page }) => {
    await neutralizeReloadTriggers(page);
    await seedAdminSession(page);
    await stubAppsScript(page);
  });

  test("tabela Ustawień ma dokładnie 2 nagłówki poziomu 1; nowy rozmiar bez oprawy trafia do kalkulatora w trybie bez oprawy, nie w trybie z oprawą", async ({
    page,
  }) => {
    await openSettings(page);
    await openTab(page, "canvas");

    const topHeaders = await page
      .locator("#prices-tbody tr.settings-section-row strong")
      .allTextContents();
    expect(topHeaders).toEqual(["CANVAS Z OPRAWĄ", "CANVAS BEZ OPRAWY"]);

    await page.selectOption("#new-price-category", "canvas");
    await page.selectOption("#new-price-prefix", { label: "Canvas – bez oprawy" });
    await page.fill("#new-price-label", "60x40");
    await page.fill("#new-price-value", "150");
    await page.click("#btn-add-row");
    await expect(page.locator("#save-msg")).toContainText("Dodano rozmiar Canvas");

    // Nowy rozmiar widoczny pod CANVAS BEZ OPRAWY → Rozmiary.
    await openTab(page, "canvas");
    const sizeRow = page.locator('#prices-tbody tr[data-key="canvas-unframed-60x40-1+"]');
    await expect(sizeRow).toBeVisible();

    await savePrices(page);
    await page.goto("/#/canvas");
    await page.selectOption("#cv-mode", "unframed");
    await expect(page.locator("#cv-format")).toContainText("60x40");
    await page.selectOption("#cv-format", { label: "60x40" });
    await page.fill("#cv-qty", "1");
    await page.locator("#cv-qty").dispatchEvent("input");
    await expect(page.locator("#cv-unit")).toContainText("150");

    // W trybie Z OPRAWĄ ten sam rozmiar nie ma ceny — widoczny jako placeholder
    // niewybieralny (D-102), nie zniknięty po cichu.
    await page.selectOption("#cv-mode", "framed");
    await expect(page.locator("#cv-format")).toContainText("brak ceny");
  });
});

test.describe("Plakaty A4-A3 — blokada nowej podkategorii 'canon'/'satyn'", () => {
  test.beforeEach(async ({ page }) => {
    await neutralizeReloadTriggers(page);
    await seedAdminSession(page);
    await stubAppsScript(page);
  });

  test("nazwa z 'Canon' blokuje przycisk 'Dodaj' z komunikatem do natywnej pozycji Dużego Canonu", async ({
    page,
  }) => {
    await openSettings(page);
    await page.selectOption("#new-price-category", "plakaty-a4-a3");
    await page.selectOption("#new-price-prefix", { label: "Nowa, niezależna podkategoria…" });
    await page.fill("#new-price-subgroup", "Duży Canon A4 200g -> satyna 200g");
    await page.fill("#new-price-label", "Próg");
    await page.fill("#new-price-qty", "10");
    await page.fill("#new-price-value", "42");

    const addBtn = page.locator("#btn-add-row");
    await expect(addBtn).toBeDisabled();
    await expect(addBtn).toHaveAttribute("title", /Duży Canon/);

    // Nazwa bez "canon"/"satyn" nie jest blokowana.
    await page.fill("#new-price-subgroup", "Plakaty eko A3 zzz-e2e");
    await expect(addBtn).toBeEnabled();
  });
});
