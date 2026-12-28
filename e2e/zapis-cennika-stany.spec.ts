import { test, expect, type Page } from "@playwright/test";
import { prepareKreator } from "./helpers/kreatorPrepare";
import { installGasStub, type GasStub } from "./helpers/gasStub";

/**
 * Charakterystyka przycisku „Zapisz cennik” — napisana PRZED wydzieleniem funkcji
 * zapisu (D-248), żeby wydzielenie nie zmieniło żadnego stanu. Ceny zmyślone.
 */

const msg = "#save-msg";

async function openAndEdit(page: Page, init: Partial<GasStub> = {}): Promise<GasStub> {
  await prepareKreator(page);
  const gas = await installGasStub(page, init);
  await page.goto("/#/ustawienia");
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", "__custom_prefix__");
  await page.fill("#new-price-subgroup", "Teczki A4");
  await page.fill("#new-price-qty", "100");
  await page.fill("#new-price-value", "50");
  await page.click("#btn-add-row");
  return gas;
}

const local = (page: Page) =>
  page.evaluate(() => ({
    price: JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}")["offset-teczki-a4-100"],
    dirty: localStorage.getItem("razdwa_config_dirty_at") !== null,
    revision: localStorage.getItem("razdwa_catalog_revision"),
  }));

test("sukces: jeden zapis z baseRevision, bez znacznika niezapisanych zmian", async ({ page }) => {
  const gas = await openAndEdit(page, { saveDelayMs: 300 });
  await page.locator("#btn-save").dblclick();
  await expect(page.locator("#btn-save")).toHaveText("⏳ Zapisuję…");
  await expect(page.locator(msg)).toHaveText(
    "✓ Cennik zapisany lokalnie i zsynchronizowany z arkuszem."
  );
  await expect(page.locator("#btn-save")).toHaveText("💾 Zapisz cennik");
  await expect(page.locator("#btn-save")).toBeEnabled();
  await expect(page.locator("#prices-sync")).toContainText("Zsynchronizowano");
  await expect(page.locator("#draft-indicator")).toBeHidden();
  expect(gas.saves).toHaveLength(1);
  expect(gas.saves[0].baseRevision).toBe(1);
  expect(gas.saves[0].prices["offset-teczki-a4-100"]).toBe(50);
  expect(await local(page)).toEqual({ price: 50, dirty: false, revision: "2" });
});

test("sukces z ostrzeżeniem D-249 o tańszym większym nakładzie", async ({ page }) => {
  await openAndEdit(page);
  await page.fill("#new-price-qty", "200");
  await page.fill("#new-price-value", "40");
  await page.click("#btn-add-row");
  await page.click("#btn-save");
  await expect(page.locator(msg)).toContainText("Zapisano. Sprawdź: ");
});

test("nowsza wersja w arkuszu: nic nie jest wysyłane, zmiany zostają lokalnie", async ({
  page,
}) => {
  const gas = await openAndEdit(page, { revision: 5 });
  await page.click("#btn-save");
  await expect(page.locator(msg)).toContainText("W arkuszu istnieje nowszy cennik");
  await expect(page.locator(msg)).toContainText("arkusz ma wersję 5");
  await expect(page.locator("#btn-fetch-remote")).toBeVisible();
  expect(gas.saves).toHaveLength(0);
  expect(await local(page)).toEqual({ price: 50, dirty: true, revision: "1" });
});

test("konflikt w chwili zapisu: zmiany zostają lokalnie", async ({ page }) => {
  await openAndEdit(page, { save: "conflict" });
  await page.click("#btn-save");
  await expect(page.locator(msg)).toContainText("ktoś zapisał w tej samej chwili — wersja 9");
  await expect(page.locator("#btn-fetch-remote")).toBeVisible();
  expect(await local(page)).toEqual({ price: 50, dirty: true, revision: "1" });
});

test("arkusz odrzuca zapis: komunikat i ponowienie tym samym przyciskiem", async ({ page }) => {
  const gas = await openAndEdit(page, { save: "reject" });
  await page.click("#btn-save");
  await expect(page.locator(msg)).toContainText("Szczegóły: e2e: odrzucono");
  await expect(page.locator("#draft-indicator")).toBeVisible();
  expect(await local(page)).toEqual({ price: 50, dirty: true, revision: "1" });
  gas.save = "ok";
  await page.click("#btn-save");
  await expect(page.locator(msg)).toContainText("✓ Cennik zapisany");
  expect(await local(page)).toEqual({ price: 50, dirty: false, revision: "2" });
});

test("brak sieci: zapis lokalny zostaje", async ({ page }) => {
  const gas = await openAndEdit(page, { revision: null });
  await page.click("#btn-save");
  await expect(page.locator(msg)).toContainText(
    "Nie udało się potwierdzić wersji cennika w arkuszu",
    { timeout: 30_000 }
  );
  expect(gas.saves).toHaveLength(0);
  expect(await local(page)).toEqual({ price: 50, dirty: true, revision: "1" });
});

test("wygasła sesja: toast, przekierowanie na stronę główną, zmiany zostają", async ({ page }) => {
  await openAndEdit(page, { save: "unauthorized" });
  await page.click("#btn-save");
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByText("Sesja wygasła (e2e).")).toBeVisible();
  expect(await local(page)).toEqual({ price: 50, dirty: true, revision: "1" });
});

test("błędna cena w tabeli przerywa zapis", async ({ page }) => {
  const gas = await openAndEdit(page);
  await page.click('[data-cat="offset"]');
  await page.fill('tr[data-key="offset-teczki-a4-100"] input[data-field="unitPrice"]', "abc");
  await page.click("#btn-save");
  await expect(page.locator(msg)).toContainText("Popraw cenę");
  await expect(page.locator("#btn-save")).toHaveText("💾 Zapisz cennik");
  expect(gas.saves).toHaveLength(0);
  expect((await local(page)).price).toBeUndefined();
});
