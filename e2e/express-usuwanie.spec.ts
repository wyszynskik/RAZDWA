import { test, expect, type Page } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";
import { toggleExpressAndWaitForRemount } from "./helpers/expressRemount";

/**
 * D-239: EXPRESS usuwalny ✕ (przełącznik i opcja „Express” znikają, nic się nie dolicza),
 * pozycje już w koszyku zostają bez zmian (można tylko wyłączyć), etykiety z aktualnej
 * stawki, „Przywróć usuniętą pozycję” przywraca tryb. GAS zastubowany.
 */

interface Sent {
  body: Record<string, string | number>;
}

async function prepare(page: Page, sent: Sent[]): Promise<void> {
  await blockReloads(page);
  await page.addInitScript(() => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
    localStorage.setItem(
      "razdwa_order_export_config",
      JSON.stringify({
        appsScriptUrl: "https://script.google.com/macros/s/e2e-express-usuwanie/exec",
        enabled: true,
        timeoutMs: 5000,
      })
    );
    window.location.reload = () => {};
  });
  await page.route(/script\.google\.com/, (route) => {
    const req = route.request();
    const body = req.method() === "POST" ? JSON.parse(req.postData() ?? "{}") : {};
    if ("Produkt" in body) {
      sent.push({ body });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, message: "Zapisano", orderId: 1 }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    });
  });
  page.on("dialog", (dialog) => dialog.accept());
}

const parseZl = (text: string | null): number =>
  parseFloat((text ?? "0").replace(/[^\d,.-]/g, "").replace(",", "."));

async function save(page: Page): Promise<void> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
  await expect(page.locator("#btn-save")).toBeEnabled();
}

async function openModifiersTab(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.locator('[data-cat="modifiers"]').click();
}

async function removeExpress(page: Page): Promise<void> {
  await openModifiersTab(page);
  await page
    .locator('#prices-tbody tr[data-key="modifier-express"] [data-action="delete"]')
    .click();
  await save(page);
}

async function fillWycinanie(page: Page): Promise<void> {
  await page.locator('.wf-foil-type[value="kolorowa"]').check();
  await page.locator("#wf-width").fill("1000");
  await page.locator("#wf-height").fill("1000");
  await expect(page.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "false");
}

const basket = async (page: Page): Promise<number> =>
  parseZl(await page.locator("#basketTotal").textContent());

/** Koszyk: 1 pozycja z folii, włączony EXPRESS, potem ✕ EXPRESS w Ustawieniach. */
async function frozenCartAfterRemoval(page: Page): Promise<{ base: number; frozen: number }> {
  await page.goto("/#/wycinanie-folii");
  await fillWycinanie(page);
  await page.click("#wf-add-to-cart");
  await expect(page.locator("#basketList .basketItem")).toHaveCount(1);
  const base = await basket(page);
  await toggleExpressAndWaitForRemount(page, true, "#wf-width");
  await expect.poll(() => basket(page)).toBeCloseTo(base * 1.2, 2);
  const frozen = await basket(page);
  await removeExpress(page);
  await page.goto("/#/wycinanie-folii");
  return { base, frozen };
}

test.describe("D-239 — EXPRESS usuwalny", () => {
  test("✕ EXPRESS → reload: brak przełącznika i opcji „Express”, formularz liczy bez EXPRESS", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await prepare(page, []);
    await page.goto("/#/wycinanie-folii");
    await fillWycinanie(page);
    const total = async (): Promise<number> =>
      parseZl(await page.locator("#wf-total").textContent());
    await expect.poll(total).toBeGreaterThan(0);
    const base = await total();
    // Szkic z „Realizacja = Express” zapisany przed ✕.
    await page.selectOption("#custPriority", "Express");
    await expect(page.locator("#globalExpress")).toBeChecked();

    await removeExpress(page);
    await page.reload();
    await page.goto("/#/wycinanie-folii");
    await expect(page.locator("#globalExpressRow")).toBeHidden();
    await expect(page.locator("#globalExpress")).not.toBeChecked();
    await expect(page.locator('#custPriority option[value="Express"]')).toHaveJSProperty(
      "hidden",
      true
    );
    await expect(page.locator("#custPriority")).not.toHaveValue("Express");
    await fillWycinanie(page);
    await expect.poll(total).toBeCloseTo(base, 2);
  });

  test("koszyk z pozycją EXPRESS po ✕: cena bez zmian, tylko wyłączenie, nowa pozycja bez EXPRESS, wysyłka działa", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const sent: Sent[] = [];
    await prepare(page, sent);
    const { base, frozen } = await frozenCartAfterRemoval(page);
    await expect(page.locator("#globalExpressRow")).toBeVisible();
    await expect(page.locator("#globalExpress")).toBeChecked();
    await expect(page.locator("#globalExpressFrozenNote")).toContainText("tylko wyłączyć");
    expect(await basket(page)).toBeCloseTo(frozen, 2);

    // Nowa pozycja po ✕: bez EXPRESS (dolicza się sama baza).
    await fillWycinanie(page);
    await page.click("#wf-add-to-cart");
    await expect(page.locator("#basketList .basketItem")).toHaveCount(2);
    await expect.poll(() => basket(page)).toBeCloseTo(frozen + base, 2);

    // Odświeżenie: przełącznik wynika z koszyka, nic nie zmienia ceny.
    await page.reload();
    await expect(page.locator("#globalExpressRow")).toBeVisible();
    await expect(page.locator("#globalExpress")).toBeChecked();
    expect(await basket(page)).toBeCloseTo(frozen + base, 2);

    // Wysyłka nie jest blokowana przez strażnika spójności.
    await page.fill("#custName", "Jan Testowy");
    await page.fill("#custPhone", "600100200");
    await page.fill("#custEmail", "jan@example.com");
    await page.fill("#custAddedBy", "Test");
    await page.click("#sendBtn2");
    await expect.poll(() => sent.length, { timeout: 15000 }).toBe(1);
  });

  test("wyłączenie przełącznika po ✕ → cena bazowa, przełącznik znika", async ({ page }) => {
    test.setTimeout(120_000);
    await prepare(page, []);
    const { base } = await frozenCartAfterRemoval(page);
    await page.locator("#globalExpress").uncheck();
    await expect.poll(() => basket(page)).toBeCloseTo(base, 2);
    await expect(page.locator("#globalExpressRow")).toBeHidden();
    await expect(page.locator("#custPriority")).not.toHaveValue("Express");
  });

  test("stawka 0,3 → „+30%” nad koszykiem (formularz bez EXPRESS, D-255)", async ({ page }) => {
    test.setTimeout(90_000);
    await prepare(page, []);
    await openModifiersTab(page);
    await page
      .locator('#prices-tbody tr[data-key="modifier-express"] input[data-field="unitPrice"]')
      .fill("0,3");
    await save(page);
    await page.goto("/#/banner");
    await expect(page.locator("#globalExpressPct")).toContainText("+30%");
    await expect(page.locator("#globalExpressHint")).toContainText("+30%");
    await toggleExpressAndWaitForRemount(page, true, "#b-width");
    // D-255: formularz Bannera nie pokazuje EXPRESS.
    await expect(page.locator("#b-express-hint")).toBeHidden();
  });

  test("„Przywróć usuniętą pozycję” przywraca EXPRESS ze wpisaną stawką", async ({ page }) => {
    test.setTimeout(120_000);
    await prepare(page, []);
    await removeExpress(page);
    await page.goto("/#/banner");
    await expect(page.locator("#globalExpressRow")).toBeHidden();

    await openModifiersTab(page);
    await page.locator("#restore-tombstoned-host .restore-select").selectOption("modifier-express");
    await page.locator("#restore-tombstoned-host .restore-value").fill("25");
    await page.locator('#restore-tombstoned-host [data-action="restore-tombstoned"]').click();
    await save(page);
    await page.goto("/#/banner");
    await expect(page.locator("#globalExpressRow")).toBeVisible();
    await expect(page.locator("#globalExpressPct")).toContainText("+25%");
    await expect(page.locator('#custPriority option[value="Express"]')).toHaveJSProperty(
      "hidden",
      false
    );
  });
});
