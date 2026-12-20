import { test, expect, type Page } from "@playwright/test";

/**
 * D-232: dopłaty i opcje fabryczne — sekcja „Dopłaty i opcje fabryczne”
 * (edycja kwoty, ✕, brak ✕ przy stawkach papieru/EXPRESS), trwałe ✕ opcji
 * Wlepek i zadruku oraz „Przywróć usuniętą pozycję”. GAS zastubowany.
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

async function openFactorySection(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.querySelector<HTMLDetailsElement>("#factory-options-group")?.setAttribute("open", "")
  );
  await expect(page.locator("#factory-options-list")).toBeVisible();
}

async function save(page: Page): Promise<void> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

test.describe("D-232 — dopłaty i opcje fabryczne", () => {
  test.beforeEach(async ({ page }) => {
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("edycja kwoty w sekcji fabrycznej: ta sama wartość w zakładce kategorii, po zapisie i reload", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openSettings(page);
    await openFactorySection(page);
    const row = page.locator('[data-factory-row="druk-email"]');
    await expect(row).toContainText("1,00 zł");
    await row.locator('[data-action="edit-factory"]').click();
    await page.locator(".factory-edit-value").fill("1,75");
    await page.locator('[data-action="save-factory-edit"]').click();
    await expect(page.locator('[data-factory-row="druk-email"] .factory-value')).toHaveText(
      "1,75 zł"
    );
    await openTab(page, "druk-a4-a3");
    await expect(
      page.locator('#prices-tbody tr[data-key="druk-email"] input[data-field="unitPrice"]')
    ).toHaveValue("1.75");
    await save(page);
    expect((await readPrices(page))["druk-email"]).toBe(1.75);
    await page.reload();
    await openFactorySection(page);
    await expect(page.locator('[data-factory-row="druk-email"] .factory-value')).toHaveText(
      "1,75 zł"
    );
  });

  test("walidacja i Escape: pusta/zerowa wartość odrzucona, Escape zamyka edycję bez zmiany", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openSettings(page);
    await openFactorySection(page);
    const row = page.locator('[data-factory-row="banner-oczkowanie"]');
    await row.locator('[data-action="edit-factory"]').click();
    await page.locator(".factory-edit-value").fill("0");
    await page.locator('[data-action="save-factory-edit"]').click();
    await expect(page.locator(".settings-modal-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.locator(".factory-edit-value").press("Escape");
    await expect(page.locator(".factory-edit-value")).toHaveCount(0);
    await expect(page.locator('[data-factory-row="banner-oczkowanie"] .factory-value')).toHaveText(
      "2,50 zł/m²"
    );
  });

  test("stawki papieru i EXPRESS: brak ✕ (w sekcji i w zakładce), tekst wyjaśnienia, edycja działa", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openSettings(page);
    await openFactorySection(page);
    for (const key of ["modifier-satyna", "modifier-modigliani", "modifier-satyna-eko"]) {
      const r = page.locator(`[data-factory-row="${key}"]`);
      await expect(r.locator('[data-action="delete-factory"]')).toHaveCount(0);
      await expect(r).toContainText("Stawka papieru — można zmienić, nie można usunąć");
    }
    const express = page.locator('[data-factory-row="modifier-express"]');
    await expect(express.locator('[data-action="delete-factory"]')).toHaveCount(0);
    await expect(express).toContainText("EXPRESS — można zmienić stawkę, nie można usunąć");

    await openTab(page, "modifiers");
    for (const key of ["modifier-satyna", "modifier-modigliani", "modifier-express"]) {
      const tr = page.locator(`#prices-tbody tr[data-key="${key}"]`);
      await expect(tr).toHaveCount(1);
      await expect(tr.locator("[data-action='delete']")).toHaveCount(0);
      await expect(tr).toContainText("nie można usunąć");
    }

    await page.locator('[data-factory-row="modifier-satyna"] [data-action="edit-factory"]').click();
    await page.locator(".factory-edit-value").fill("15");
    await page.locator('[data-action="save-factory-edit"]').click();
    await expect(page.locator('[data-factory-row="modifier-satyna"] .factory-value')).toHaveText(
      "+15%"
    );
    await save(page);
    expect((await readPrices(page))["modifier-satyna"]).toBeCloseTo(0.15);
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

  test("✕ druk-email z sekcji fabrycznej → opcja niedostępna; przywrócenie z sekcji z ceną", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openSettings(page);
    await openFactorySection(page);
    await page.locator('[data-factory-row="druk-email"] [data-action="delete-factory"]').click();
    await expect(page.locator('[data-factory-row="druk-email"]')).toHaveCount(0);
    await save(page);
    expect((await readPrices(page))["__deleted__druk-email"]).toBe(1);
    await page.reload();
    await page.goto("/#/druk-a4-a3");
    await expect(page.locator("#d-email")).toBeDisabled();

    await page.goto("/#/ustawienia");
    await openFactorySection(page);
    await page.locator("#factory-restore-host .restore-select").selectOption("druk-email");
    await page.locator("#factory-restore-host .restore-value").fill("2,10");
    await page.locator('#factory-restore-host [data-action="restore-tombstoned"]').click();
    await expect(page.locator('[data-factory-row="druk-email"] .factory-value')).toHaveText(
      "2,10 zł"
    );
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
