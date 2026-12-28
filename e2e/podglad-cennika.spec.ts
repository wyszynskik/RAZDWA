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

test("zatwierdzona, ale niezapisana cena fabryczna zapala komunikat; samo przeglądanie zakładek nie", async ({
  page,
}) => {
  await openSettingsTab(page, "Ulotki");
  for (const tab of ["Dyplomy", "Canvas", "Introligatornia", "Ulotki"]) {
    await page.locator("#category-tabs button", { hasText: tab }).first().click();
  }
  await page.click(OPEN);
  const dialog = page.locator(DIALOG);
  await expect(dialog.locator(".pov-main h3")).toBeVisible();
  await expect(dialog.locator(".pov-notice")).toBeHidden();
  await dialog.getByRole("button", { name: "Wróć do Ustawień" }).click();

  const input = page.locator('tbody tr[data-key="ulotki-jed-a6-10"] input[data-field="unitPrice"]');
  await input.fill("8888");
  await input.press("Tab");
  // Zakładka odświeża tabelę, więc pole nie jest już „wpisane i niezatwierdzone”.
  await page.locator("#category-tabs button", { hasText: "Dyplomy" }).first().click();
  await page.click(OPEN);
  await expect(dialog.locator(".pov-notice")).toHaveText(
    "Masz niezapisane zmiany. Podgląd pokazuje ostatnio zapisane ceny."
  );
});

test("kwota z formularza kalkulatora = kwota w podglądzie (Banner, Roll-up, Canvas, Wlepki)", async ({
  page,
}) => {
  const money = (text: string | null): number =>
    Number((text ?? "").replace(/[^\d,.-]/g, "").replace(",", "."));

  await page.goto("/#/banner");
  await page.locator("#b-material").selectOption({ index: 1 });
  const bannerName = await page.locator("#b-material option:checked").innerText();
  await page.fill("#b-width", "500");
  await page.fill("#b-height", "600");
  await expect(page.locator("#b-total-price")).toContainText("zł");
  const banner = money(await page.locator("#b-total-price").innerText()) / 30;

  await page.goto("/#/roll-up");
  await page.locator("#rollUpType").selectOption("full");
  await page.locator("#rollUpFormat").selectOption("85x200");
  await page.fill("#rollUpQty", "1");
  await expect(page.locator("#resTotalPrice")).toContainText("zł");
  const rollUp = money(await page.locator("#resTotalPrice").innerText());

  await page.goto("/#/canvas");
  await page.locator("#cv-mode").selectOption("framed");
  await page.locator("#cv-format").selectOption("100x70");
  await page.fill("#cv-qty", "1");
  await expect(page.locator("#cv-total")).toContainText("zł");
  const canvas = money(await page.locator("#cv-total").innerText());

  await page.goto("/#/wlepki-naklejki");
  await page.locator("#wlepki-group").selectOption("wlepki_polipropylen");
  await page.fill("#wlepki-area", "1");
  await expect(page.locator("#total-price")).not.toHaveText("0,00 zł");
  const wlepki = money(await page.locator("#total-price").innerText());
  await page.locator('.wlepki-mod[value="mocny_klej"]').check();
  await expect
    .poll(async () => money(await page.locator("#total-price").innerText()))
    .toBeGreaterThan(wlepki);
  const klej = money(await page.locator("#total-price").innerText()) - wlepki;

  await page.goto("/#/ustawienia");
  await page.click(OPEN);
  const dialog = page.locator(DIALOG);
  const amounts = async (tile: string, label: string, qty?: string): Promise<number[]> => {
    await dialog.locator(`[data-tile="${tile}"]`).click();
    const row = dialog
      .locator(".pov-row")
      .filter({ has: page.locator(".pov-label", { hasText: label }) })
      .first();
    const cells = row.locator(".pov-cell");
    const picked = qty ? cells.filter({ hasText: qty }) : cells;
    return (await picked.locator(".pov-amt").allInnerTexts()).map(money);
  };
  expect(banner).toBeGreaterThan(0);
  expect(await amounts("banner", bannerName)).toContain(Math.round(banner * 100) / 100);
  expect(await amounts("roll-up", "85 x 200")).toContain(rollUp);
  expect(await amounts("canvas", "70×100")).toContain(canvas);
  expect((await amounts("wlepki-naklejki", "Polipropylen"))[0]).toBe(wlepki);
  expect(await amounts("wlepki-naklejki", "Mocny klej", "Polipropylen")).toEqual([
    Math.round(klej * 100) / 100,
  ]);
});
