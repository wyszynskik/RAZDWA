import { test, expect, type Page } from "@playwright/test";
import { confirmPriceChangeIfAsked } from "./helpers/kreatorPrepare";

/**
 * D-247: Wizytówki Foliowane — sprzedawca wybiera folię mat / błysk. Wybór nie
 * zmienia ceny; trafia do opisu pozycji (koszyk, zamówienie). Bez wyboru folii
 * Foliowane nie idą do koszyka. Pozostałe rodzaje nie mają pola.
 */

const CALC_ROUTE = "/#/wizytowki-druk-cyfrowy";
const SOFT_PREFIX = "wizytowki-deluxe_uv3d_softtouch-";

async function prepare(page: Page, sentBodies: string[]): Promise<void> {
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
  // Wysyłka zastubowana (fulfill, nigdy continue) — nic nie trafia do prawdziwego arkusza.
  await page.route(/script\.google\.com/, (route) => {
    const req = route.request();
    if (req.method() === "POST") sentBodies.push(req.postData() ?? "");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    });
  });
}

async function addPrice(page: Page, prefix: { label?: string; value?: string }, price: string) {
  await page.selectOption("#new-price-category", "wizytowki");
  await page.selectOption(
    "#new-price-prefix",
    prefix.label ? { label: prefix.label } : (prefix.value as string)
  );
  await page.fill("#new-price-qty", "100");
  await page.fill("#new-price-value", price);
  await page.click("#btn-add-row");
  await confirmPriceChangeIfAsked(page);
}

async function seedPrices(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await addPrice(page, { label: "Wizytówki foliowane 85×55 mm" }, "77");
  await addPrice(page, { label: "Wizytówki Soft touch 85×55 mm" }, "50");
  await addPrice(page, { value: SOFT_PREFIX }, "150");
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

async function openFoliowane(page: Page): Promise<void> {
  await page.goto(CALC_ROUTE);
  await expect(page.locator("#w-family")).toBeVisible();
  await page.selectOption("#w-family", "foliowane");
  await page.fill("#w-qty", "100");
  await page.locator("#w-qty").dispatchEvent("input");
  await expect(page.locator("#w-total-price")).not.toContainText("—");
}

const basketMeta = (page: Page) => page.locator("#basketList .basketItem .basketMeta");

test.describe("Wizytówki Foliowane: wybór folii mat / błysk (D-247)", () => {
  let sentBodies: string[];

  test.beforeEach(async ({ page }) => {
    sentBodies = [];
    await prepare(page, sentBodies);
    await seedPrices(page);
  });

  test("bez wyboru folii: cena widoczna, klik i Enter nic nie dodają, komunikat pod polem", async ({
    page,
  }) => {
    await openFoliowane(page);

    await expect(page.locator("#w-folia")).toHaveValue("");
    await expect(page.locator("#w-total-price")).toContainText("77,00");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#w-folia-hint")).toHaveText("Wybierz folię: mat albo błysk.");

    // aria-disabled (nie disabled) — Playwright traktuje go jak wyłączony, więc klik wysyłamy wprost.
    await page.locator("#w-add-to-cart").dispatchEvent("click");
    await page.locator("#w-qty").press("Enter");
    await page.locator("#w-add-to-cart").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#basketList .basketItem")).toHaveCount(0);
    await expect(page.locator("#w-folia-hint")).toHaveText("Wybierz folię: mat albo błysk.");
  });

  test("błysk: opis „folia błysk” w koszyku i w danych zamówienia, kwota mat = błysk", async ({
    page,
  }) => {
    await openFoliowane(page);

    await page.selectOption("#w-folia", "mat");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "false");
    const totalMat = await page.locator("#w-total-price").innerText();
    await expect(page.locator("#w-breakdown-lines")).toContainText("Folia");
    await expect(page.locator("#w-breakdown-lines")).toContainText("mat");

    await page.selectOption("#w-folia", "blysk");
    await expect(page.locator("#w-folia-hint")).toHaveText("");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "false");
    expect(await page.locator("#w-total-price").innerText()).toBe(totalMat);

    await page.click("#w-add-to-cart");
    await expect(basketMeta(page).first()).toContainText("folia błysk");
    await expect(basketMeta(page).first()).toContainText("Kreda 350g");

    // Po dodaniu pole wraca do „— wybierz —”.
    await expect(page.locator("#w-folia")).toHaveValue("");

    await page.evaluate(() =>
      localStorage.setItem(
        "razdwa_order_export_config",
        JSON.stringify({
          appsScriptUrl: "https://script.google.com/macros/s/e2e-fake/exec",
          enabled: true,
          timeoutMs: 5000,
        })
      )
    );
    await page.fill("#custName", "Jan Testowy");
    await page.fill("#custPhone", "600100200");
    await page.fill("#custEmail", "jan@example.com");
    await page.fill("#custAddedBy", "Test");
    await page.click("#sendBtn2");
    await expect.poll(() => sentBodies.some((b) => b.includes("folia błysk"))).toBe(true);
  });

  test("zmiana rodzaju i powrót czyści wybór folii; inne rodzaje nie pokazują pola", async ({
    page,
  }) => {
    await openFoliowane(page);
    await page.selectOption("#w-folia", "mat");
    await expect(page.locator("#w-folia-group")).toBeVisible();

    await page.selectOption("#w-family", "standard");
    await expect(page.locator("#w-folia-group")).toBeHidden();
    await page.selectOption("#w-family", "softtouch");
    await expect(page.locator("#w-folia-group")).toBeHidden();
    await page.selectOption("#w-family", "deluxe");
    await expect(page.locator("#w-folia-group")).toBeHidden();

    await page.selectOption("#w-family", "foliowane");
    await expect(page.locator("#w-folia-group")).toBeVisible();
    await expect(page.locator("#w-folia")).toHaveValue("");
  });

  test("Standard, SoftTouch i DELUXE dodają się jak dotąd, bez „folia” w opisie", async ({
    page,
  }) => {
    await page.goto(CALC_ROUTE);
    await expect(page.locator("#w-family")).toBeVisible();

    await page.selectOption("#w-family", "standard");
    await page.fill("#w-qty", "100");
    await page.locator("#w-qty").dispatchEvent("input");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "false");
    await page.click("#w-add-to-cart");
    await expect(page.locator("#basketList .basketItem")).toHaveCount(1);

    await page.selectOption("#w-family", "softtouch");
    await page.fill("#w-qty", "100");
    await page.locator("#w-qty").dispatchEvent("input");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "false");
    await page.click("#w-add-to-cart");
    await expect(page.locator("#basketList .basketItem")).toHaveCount(2);

    await page.selectOption("#w-family", "deluxe");
    await page.fill("#w-deluxe-qty-softtouch", "100");
    await page.locator("#w-deluxe-qty-softtouch").dispatchEvent("input");
    await expect(page.locator("#w-add-to-cart")).toHaveAttribute("aria-disabled", "false");
    await page.click("#w-add-to-cart");
    await expect(page.locator("#basketList .basketItem")).toHaveCount(3);

    const metas = await basketMeta(page).allInnerTexts();
    expect(metas).toHaveLength(3);
    for (const m of metas) expect(m.toLowerCase()).not.toContain("folia");
  });
});
