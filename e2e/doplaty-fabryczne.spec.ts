import { test, expect, type Page } from "@playwright/test";

/**
 * D-232: dopłaty i opcje fabryczne — edycja kwoty, ✕ i „Przywróć usuniętą
 * pozycję” TYLKO w zakładce kategorii (osobną sekcję „Dopłaty i opcje
 * fabryczne” wycofano, bo dublowała wiersze zakładek), brak ✕ przy stawkach
 * papieru/EXPRESS, trwałe ✕ opcji Wlepek i zadruku. GAS zastubowany.
 */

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

async function stubGas(page: Page): Promise<void> {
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

async function openSettings(page: Page): Promise<void> {
  await stubGas(page);
  await seedAdmin(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
}

async function openTab(page: Page, cat: string): Promise<void> {
  await page.locator(`[data-cat="${cat}"]`).click();
}

async function save(page: Page): Promise<void> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

test.describe("D-232 — dopłaty i opcje fabryczne", () => {
  test.beforeEach(async ({ page }) => {
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("brak sekcji „Dopłaty i opcje fabryczne”: opcje są tylko w swoich zakładkach", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openSettings(page);
    await expect(page.locator("#factory-options-group")).toHaveCount(0);
    await expect(page.locator("[data-factory-row]")).toHaveCount(0);
    await expect(page.getByText("Dopłaty i opcje fabryczne")).toHaveCount(0);
    const homes: Array<[string, string]> = [
      ["druk-cad", "cad-klient-skladanie"],
      ["laminowanie", "laminowanie-intro-gilotyna"],
      ["druk-a4-a3", "druk-email"],
    ];
    for (const [cat, key] of homes) {
      await openTab(page, cat);
      await expect(page.locator(`#prices-tbody tr[data-key="${key}"]`)).toHaveCount(1);
    }
  });

  test("edycja kwoty w zakładce: po zapisie i reload ta sama wartość", async ({ page }) => {
    test.setTimeout(60_000);
    await openSettings(page);
    await openTab(page, "druk-a4-a3");
    const input = page.locator(
      '#prices-tbody tr[data-key="druk-email"] input[data-field="unitPrice"]'
    );
    await input.fill("1.75");
    await save(page);
    expect((await readPrices(page))["druk-email"]).toBe(1.75);
  });

  test("stawki papieru: brak ✕, tekst wyjaśnienia; EXPRESS ma ✕ (D-239)", async ({ page }) => {
    test.setTimeout(60_000);
    await openSettings(page);
    await openTab(page, "modifiers");
    await expect(
      page.locator('#prices-tbody tr[data-key="modifier-express"] [data-action="delete"]')
    ).toHaveCount(1);
    for (const key of ["modifier-satyna", "modifier-modigliani"]) {
      const tr = page.locator(`#prices-tbody tr[data-key="${key}"]`);
      await expect(tr).toHaveCount(1);
      await expect(tr.locator("[data-action='delete']")).toHaveCount(0);
      await expect(tr).toContainText("nie można usunąć");
    }
  });

  test("Wlepki: ✕ „Mocny klej” → opcja niedostępna po reload; przywrócenie z ceną z zakładki", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const dialogs: string[] = [];
    page.removeAllListeners("dialog");
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      void d.accept();
    });
    await openSettings(page);
    await openTab(page, "wlepki");
    await page
      .locator('#prices-tbody tr[data-key="wlepki-modifier-mocny-klej"] [data-action="delete"]')
      .click();
    expect(dialogs.join("\n")).toContain(
      "będzie niedostępna dla klientów, dopóki jej nie przywrócisz"
    );
    await save(page);
    const afterSave = await readPrices(page);
    expect(afterSave["wlepki-modifier-mocny-klej"]).toBeUndefined();
    expect(afterSave["__deleted__wlepki-modifier-mocny-klej"]).toBe(1);

    await page.reload();
    await page.goto("/#/wlepki-naklejki");
    const klej = page.locator('input.wlepki-mod[value="mocny_klej"]');
    await expect(klej).toBeDisabled();
    await expect(klej).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator('input.wlepki-mod[value="arkusze"]')).toBeEnabled();

    await page.goto("/#/ustawienia");
    await openTab(page, "wlepki");
    await expect(page.locator("#restore-tombstoned-host .restore-box")).toBeVisible();
    await page
      .locator("#restore-tombstoned-host .restore-select")
      .selectOption("wlepki-modifier-mocny-klej");
    await page.locator("#restore-tombstoned-host .restore-value").fill("20");
    await page.locator('#restore-tombstoned-host [data-action="restore-tombstoned"]').click();
    await save(page);
    const afterRestore = await readPrices(page);
    expect(afterRestore["wlepki-modifier-mocny-klej"]).toBeCloseTo(0.2);
    expect(afterRestore["__deleted__wlepki-modifier-mocny-klej"]).toBeUndefined();
    await page.reload();
    await page.goto("/#/wlepki-naklejki");
    await expect(page.locator('input.wlepki-mod[value="mocny_klej"]')).toBeEnabled();
  });

  test("✕ druk-email w zakładce Druk → opcja niedostępna; przywrócenie z tej zakładki", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openSettings(page);
    await openTab(page, "druk-a4-a3");
    await page.locator('#prices-tbody tr[data-key="druk-email"] [data-action="delete"]').click();
    await save(page);
    expect((await readPrices(page))["__deleted__druk-email"]).toBe(1);
    await page.reload();
    await page.goto("/#/druk-a4-a3");
    await expect(page.locator("#d-email")).toBeDisabled();

    await page.goto("/#/ustawienia");
    await openTab(page, "druk-a4-a3");
    await page.locator("#restore-tombstoned-host .restore-select").selectOption("druk-email");
    await page.locator("#restore-tombstoned-host .restore-value").fill("2,10");
    await page.locator('#restore-tombstoned-host [data-action="restore-tombstoned"]').click();
    await save(page);
    expect((await readPrices(page))["druk-email"]).toBe(2.1);
    await page.reload();
    await page.goto("/#/druk-a4-a3");
    await expect(page.locator("#d-email")).toBeEnabled();
  });

  test("zadruk >25%: ✕ w zakładce Dopłaty globalne działa też w Druku A4/A3 i CAD; pole ilości wyszarzone", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openSettings(page);
    await openTab(page, "modifiers");
    await page
      .locator('#prices-tbody tr[data-key="modifier-druk-zadruk25"] [data-action="delete"]')
      .click();
    await save(page);
    expect((await readPrices(page))["__deleted__modifier-druk-zadruk25"]).toBe(1);
    await page.reload();

    await page.goto("/#/druk-a4-a3");
    await expect(page.locator("#d-surcharge-qty")).toBeDisabled();
    await page.goto("/#/druk-cad");
    await expect(page.locator("#cad-opt-zadruk25")).toBeDisabled();

    await page.goto("/#/ustawienia");
    await openTab(page, "druk-a4-a3");
    await expect(page.locator('#prices-tbody tr[data-key="modifier-druk-zadruk25"]')).toHaveCount(
      0
    );
  });
});
