import { test, expect, type Page, type Locator } from "@playwright/test";

/**
 * D-237: cena w tabeli Ustawień zapisuje się dokładnie taka, jaką wpisano,
 * albo wcale — i widać dlaczego. Sam „Zapisz cennik" nie zmienia ceny, której
 * nikt nie ruszał (0,125 i 0,085 nie zaokrąglają się do 0,13 / 0,09).
 *
 * GAS zastubowany (wzór: kreator-walidacja-ceny.spec.ts) — test nie dotyka
 * arkusza klientki.
 */

const SATYNA = "modifier-satyna"; // 0.125 (ułamek: +12,5%)
const CAD = "cad-skanowanie"; // 0.085

async function seed(page: Page, prices: Record<string, number | null>): Promise<void> {
  await page.addInitScript((seeded) => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
    const current = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
    localStorage.setItem("razdwa_prices", JSON.stringify({ ...current, ...seeded }));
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
  }, prices);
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

function tabIds(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("#category-tabs [data-cat]")).map(
      (b) => b.dataset.cat ?? ""
    )
  );
}

function priceInput(page: Page, key: string): Locator {
  return page.locator(`#prices-tbody tr[data-key="${key}"] input[data-field="unitPrice"]`);
}

/** Wchodzi w zakładkę, w której jest wiersz `key` (jak admin klikający zakładki). */
async function openTabWithRow(page: Page, key: string): Promise<void> {
  for (const id of await tabIds(page)) {
    await page.click(`#category-tabs [data-cat="${id}"]`);
    if ((await page.locator(`#prices-tbody tr[data-key="${key}"]`).count()) > 0) return;
  }
  throw new Error(`Nie znaleziono zakładki z wierszem ${key}`);
}

async function typeInto(input: Locator, text: string): Promise<void> {
  await input.click();
  await input.press("Control+A");
  await input.pressSequentially(text);
}

test.describe("Ustawienia — walidacja i dokładność ceny w tabeli (D-237)", () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { [SATYNA]: 0.125, [CAD]: 0.085 });
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
  });

  test("(a) „12,5” pisane klawiaturą zapisuje się jako 12.5", async ({ page }) => {
    await openTabWithRow(page, CAD);
    await typeInto(priceInput(page, CAD), "12,5");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();
    expect((await readPrices(page))[CAD]).toBe(12.5);
  });

  test("(a2) „12.5” (kropka) też zapisuje się jako 12.5", async ({ page }) => {
    await openTabWithRow(page, CAD);
    await typeInto(priceInput(page, CAD), "12.5");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();
    expect((await readPrices(page))[CAD]).toBe(12.5);
  });

  for (const bad of ["-10", "12-5", "abc"]) {
    test(`(b) „${bad}” → komunikat, focus, aria-invalid, stara cena zostaje`, async ({ page }) => {
      await openTabWithRow(page, CAD);
      const input = priceInput(page, CAD);
      await typeInto(input, bad);
      await page.click("#btn-save");

      await expect(page.locator("#save-msg")).toContainText("Popraw cenę");
      await expect(page.locator("#save-msg")).toContainText("Wpisz liczbę, np. 12,50");
      await expect(input).toBeFocused();
      await expect(input).toHaveAttribute("aria-invalid", "true");
      await expect(input).toHaveValue(bad);
      // Przycisk wraca do normalnego stanu (nie zostaje „⏳ Zapisuję…”).
      await expect(page.locator("#btn-save")).toBeEnabled();
      await expect(page.locator("#btn-save")).not.toContainText("Zapisuję");

      expect((await readPrices(page))[CAD]).toBe(0.085);

      // Poprawny wpis zdejmuje stan błędu.
      await typeInto(input, "3,5");
      await expect(input).not.toHaveAttribute("aria-invalid", "true");
    });
  }

  test("(c) błąd + klik innej zakładki → zostajemy, tekst w polu jest", async ({ page }) => {
    await openTabWithRow(page, CAD);
    const activeBefore = await page
      .locator("#category-tabs .settings-tab--active")
      .getAttribute("data-cat");
    await typeInto(priceInput(page, CAD), "12-5");

    const other = (await tabIds(page)).find((id) => id !== activeBefore)!;
    await page.click(`#category-tabs [data-cat="${other}"]`);

    await expect(page.locator("#category-tabs .settings-tab--active")).toHaveAttribute(
      "data-cat",
      activeBefore!
    );
    await expect(priceInput(page, CAD)).toHaveValue("12-5");
    await expect(page.locator("#save-msg")).toContainText("Popraw cenę");
    await expect(priceInput(page, CAD)).toBeFocused();
  });

  test("(d) 0.125 i 0.085: przejście przez wszystkie zakładki + zapis bez edycji nic nie zmienia", async ({
    page,
  }) => {
    for (const id of await tabIds(page)) {
      await page.click(`#category-tabs [data-cat="${id}"]`);
    }
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();
    const stored = await readPrices(page);
    expect(stored[SATYNA]).toBe(0.125);
    expect(stored[CAD]).toBe(0.085);
  });

  test("(d2) pole pokazuje pełną dokładność (0.125) i jest tekstowe z klawiaturą dziesiętną", async ({
    page,
  }) => {
    await openTabWithRow(page, SATYNA);
    await expect(priceInput(page, SATYNA)).toHaveValue("0.125");
    await expect(priceInput(page, SATYNA)).toHaveAttribute("inputmode", "decimal");
    await expect(priceInput(page, SATYNA)).toHaveAttribute("type", "text");
  });

  test("(e) puste pole → null i „do uzupełnienia”", async ({ page }) => {
    await openTabWithRow(page, CAD);
    await priceInput(page, CAD).fill("");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();
    expect((await readPrices(page))[CAD]).toBeNull();
    await openTabWithRow(page, CAD);
    await expect(
      page.locator(`#prices-tbody tr[data-key="${CAD}"] .settings-product-todo`)
    ).toBeVisible();
  });

  test("(f) edytuj → zapisz → cofnij do pierwotnej → zapisz: wraca stara wartość", async ({
    page,
  }) => {
    await openTabWithRow(page, CAD);
    const input = priceInput(page, CAD);
    await input.fill("15");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();
    expect((await readPrices(page))[CAD]).toBe(15);

    await input.fill("0.085");
    await page.click("#btn-save");
    await expect.poll(async () => (await readPrices(page))[CAD]).toBe(0.085);
  });
});
