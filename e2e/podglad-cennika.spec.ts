import { test, expect, type Page } from "@playwright/test";
import { prepareKreator } from "./helpers/kreatorPrepare";
import { installGasStub } from "./helpers/gasStub";

/**
 * D-254: podgląd cennika (tylko do odczytu). Ceny fabryczne, GAS zaślepiony.
 */

const TILE_IDS = [
  "druk-a4-a3",
  "ulotki-cyfrowe",
  "wizytowki-druk-cyfrowy",
  "dyplomy",
  "zaproszenia-kreda",
  "vouchery",
  "plakaty-a4-a3",
  "broszury-katalogi",
  "druk-cad",
  "cad-upload",
  "plakaty",
  "banner",
  "canvas",
  "roll-up",
  "wlepki-naklejki",
  "folia-szroniona",
  "wycinanie-folii",
  "laminowanie",
  "artykuly-biurowe",
  "uslugi",
  "offset",
];

const OPEN = "#btn-price-overview";
const DIALOG = "dialog.pov-dialog";

test.beforeEach(async ({ page }) => {
  page.on("dialog", () => {
    throw new Error("Okno przeglądarki (confirm/alert) jest tu zabronione");
  });
  await prepareKreator(page);
  await installGasStub(page);
});

async function openSettingsTab(page: Page, tab: string): Promise<void> {
  await page.goto("/#/ustawienia");
  await page.locator("#category-tabs button", { hasText: tab }).first().click();
}

test("otwarcie, 21 kafelków, przejście po wszystkich bez błędów w konsoli", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await openSettingsTab(page, "Ulotki");
  await page.click(OPEN);
  const dialog = page.locator(DIALOG);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Podgląd cennika", level: 2 })).toBeVisible();
  // Otwiera się kategoria aktywnej zakładki.
  await expect(dialog.locator('[data-tile="ulotki-cyfrowe"]')).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(dialog.locator(".pov-tile")).toHaveCount(TILE_IDS.length);
  for (const id of TILE_IDS) {
    const tile = dialog.locator(`[data-tile="${id}"]`);
    await tile.click();
    await expect(tile).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.locator(".pov-main h3")).toBeVisible();
    await expect(dialog.locator(".pov-error")).toHaveCount(0);
  }
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});

test("zmiana ceny, zapis i nowa kwota w podglądzie; brak komunikatu po zapisie", async ({
  page,
}) => {
  await openSettingsTab(page, "Ulotki");
  const input = page.locator('tbody tr[data-key="ulotki-jed-a6-10"] input[data-field="unitPrice"]');
  await input.fill("31,37");
  await input.blur();
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toContainText("✓ Cennik zapisany");
  await page.click(OPEN);
  const dialog = page.locator(DIALOG);
  await expect(dialog.locator(".pov-notice")).toBeHidden();
  await expect(dialog.locator(".pov-main")).toContainText(/31,37/);
});

test("niezapisane zmiany: komunikat, a powrót zostawia zakładkę i wpisaną wartość", async ({
  page,
}) => {
  await openSettingsTab(page, "Ulotki");
  const input = page.locator('tbody tr[data-key="ulotki-jed-a6-10"] input[data-field="unitPrice"]');
  await input.fill("8888");
  await page.click(OPEN);
  const dialog = page.locator(DIALOG);
  await expect(dialog.locator(".pov-notice")).toHaveText(
    "Masz niezapisane zmiany. Podgląd pokazuje ostatnio zapisane ceny."
  );
  // Podgląd pokazuje zapisane ceny, nie wpisane 88.
  await expect(dialog.locator(".pov-main")).not.toContainText(/8888,00/);
  await dialog.getByRole("button", { name: "Wróć do Ustawień" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#active-category-label")).toContainText("Ulotki");
  await expect(input).toHaveValue("8888");
});

test("sama klawiatura: Enter otwiera, Esc zamyka, fokus wraca na przycisk", async ({ page }) => {
  await openSettingsTab(page, "Dyplomy");
  await page.locator(OPEN).focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator(DIALOG);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(OPEN)).toBeFocused();
});

test("telefon 390 px: bez przewijania w bok", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openSettingsTab(page, "Dyplomy");
  await page.click(OPEN);
  const dialog = page.locator(DIALOG);
  await expect(dialog.locator(".pov-main h3")).toBeVisible();
  const overflow = await dialog.evaluate((el) => {
    const body = el.querySelector<HTMLElement>(".pov-body");
    return Math.max(
      el.scrollWidth - el.clientWidth,
      (body?.scrollWidth ?? 0) - (body?.clientWidth ?? 0)
    );
  });
  expect(overflow).toBeLessThanOrEqual(1);
});
