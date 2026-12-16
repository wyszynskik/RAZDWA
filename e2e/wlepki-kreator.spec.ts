import { test, expect, type Page } from "@playwright/test";

async function prepare(page: Page): Promise<void> {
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
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.evaluate(() => {
    document.querySelectorAll<HTMLDetailsElement>("details").forEach((d) => {
      d.open = true;
    });
  });
  await page.selectOption("#new-price-category", "wlepki");
}

async function save(page: Page): Promise<void> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

test.describe("Wlepki: kreator „Dodaj cenę/wariant”", () => {
  test("nowy próg w tabeli fabrycznej szt. trafia do kalkulatora", async ({ page }) => {
    await prepare(page);
    await page.selectOption("#new-price-prefix", {
      label: "Naklejki papier SRA3 – nowy próg (szt.)",
    });
    await page.fill("#new-price-qty", "12");
    await page.fill("#new-price-value", "88");
    await expect(page.locator("#key-preview-value")).toHaveText("wlepki-szt-papier-sra3-12");
    await page.click("#btn-add-row");
    await expect(page.locator("#save-msg")).toContainText("Dodano próg");
    await save(page);

    await page.goto("/#/wlepki-naklejki");
    await page.selectOption("#wlepki-mode", "szt");
    await page.selectOption("#wlepki-piece-table", "papier-sra3");
    await page.check(".wlepki-piece-paper[value='mat']");
    await page.fill("#wlepki-piece-qty", "12");
    await page.locator("#wlepki-piece-qty").dispatchEvent("input");
    await expect(page.locator("#total-price")).toContainText("88");
  });

  test("istniejąca ilość jest blokowana, nie nadpisywana", async ({ page }) => {
    await prepare(page);
    await page.selectOption("#new-price-prefix", {
      label: "Naklejki papier SRA3 – nowy próg (szt.)",
    });
    await page.fill("#new-price-qty", "5");
    await page.fill("#new-price-value", "10");
    await expect(page.locator("#btn-add-row")).toBeDisabled();
    await expect(page.locator("#btn-add-row")).toHaveAttribute("title", /już istnieje/);
  });

  test("nowy rodzaj naklejki (tabela szt.) trafia do listy i liczy cenę", async ({ page }) => {
    await prepare(page);
    await page.selectOption("#new-price-prefix", { label: "Nowy rodzaj naklejki – tabela szt." });
    await page.fill("#new-price-label", "ZZZ-E2E Hologram");
    await page.fill("#new-price-qty", "5");
    await page.fill("#new-price-value", "30");
    await page.click("#btn-add-row");
    await expect(page.locator("#save-msg")).toContainText("Dodano rodzaj naklejki");
    await save(page);

    await page.goto("/#/wlepki-naklejki");
    await page.selectOption("#wlepki-mode", "szt");
    await page.selectOption("#wlepki-piece-table", { label: "ZZZ-E2E Hologram" });
    await page.fill("#wlepki-piece-qty", "5");
    await page.locator("#wlepki-piece-qty").dispatchEvent("input");
    await expect(page.locator("#total-price")).toContainText("30");
  });

  test("nowy rodzaj naklejki (grupa m²) i kolejny próg dodany tą samą drogą", async ({ page }) => {
    await prepare(page);
    await page.selectOption("#new-price-prefix", { label: "Nowy rodzaj naklejki – grupa m²" });
    await page.fill("#new-price-label", "ZZZ-E2E Lustrzana");
    await page.fill("#new-price-qty", "1");
    await page.fill("#new-price-max", "10");
    await page.fill("#new-price-value", "50");
    await page.click("#btn-add-row");
    await expect(page.locator("#save-msg")).toContainText("Dodano rodzaj naklejki");

    await page.selectOption("#new-price-prefix", {
      label: "Naklejki ZZZ-E2E Lustrzana – nowy próg (m²)",
    });
    await page.fill("#new-price-qty", "11");
    await page.fill("#new-price-value", "40");
    await page.click("#btn-add-row");
    await expect(page.locator("#save-msg")).toContainText("Dodano próg");
    await save(page);

    await page.goto("/#/wlepki-naklejki");
    await page.selectOption("#wlepki-group", { label: "ZZZ-E2E Lustrzana" });
    await page.fill("#wlepki-area", "20");
    await page.locator("#wlepki-area").dispatchEvent("input");
    await expect(page.locator("#total-price")).toContainText("800");
  });

  test("nazwa podgrupy zaczynająca się jak natywna tabela jest blokowana", async ({ page }) => {
    await prepare(page);
    await page.selectOption("#new-price-prefix", { label: "Nowa, niezależna podkategoria…" });
    await page.fill("#new-price-subgroup", "Szt papier SRA3 mat");
    await page.fill("#new-price-qty", "10");
    await page.fill("#new-price-value", "10");
    await expect(page.locator("#btn-add-row")).toBeDisabled();
    await expect(page.locator("#btn-add-row")).toHaveAttribute("title", /istniejąca tabela/);
    await page.fill("#new-price-subgroup", "Holograficzne");
    await expect(page.locator("#btn-add-row")).toBeEnabled();
  });
});
