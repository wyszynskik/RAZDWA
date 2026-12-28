import { test, expect, type Page } from "@playwright/test";
import { openExtraFields, prepareKreator } from "./helpers/kreatorPrepare";

/** D-246 P1–P3: komunikaty kreatora przy braku ceny i przy zmienionych polach. Ceny zmyślone. */

const NEW_SUBGROUP = "__custom_prefix__";
const placement = "#new-price-placement";

async function addTier(page: Page, qty: string, price: string): Promise<void> {
  await page.fill("#new-price-qty", qty);
  await page.fill("#new-price-value", price);
  await page.click("#btn-add-row");
}

async function newSubgroup(page: Page, name: string): Promise<void> {
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await page.fill("#new-price-subgroup", name);
}

async function savedTier(page: Page, qty: number): Promise<any> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toContainText("Zmiany zapisano lokalnie");
  return page.evaluate((q) => {
    const variants = JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]");
    const prices = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
    const v = variants.find((x: any) => x.categoryId === "offset" && x.key.endsWith(`-${q}`));
    return v ? { ...v, price: prices[v.key] } : null;
  }, qty);
}

test.beforeEach(async ({ page }) => {
  await prepareKreator(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
});

test("pusta cena nie obiecuje karty; zdanie zmienia się po wpisaniu ceny", async ({ page }) => {
  await newSubgroup(page, "Teczki A4");
  await page.fill("#new-price-qty", "100");
  await expect(page.locator(placement)).toHaveText(
    "Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny pojawi się jako osobna karta pod formularzem."
  );
  await expect(page.locator("#new-price-empty-hint")).toBeHidden();
  await expect(page.locator("#btn-add-row")).toBeEnabled();
  await page.fill("#new-price-value", "0");
  await expect(page.locator(placement)).toHaveText(
    "Cena 0 to brak ceny: klient zobaczy „—” i nie doda do koszyka."
  );
  await page.fill("#new-price-value", "50");
  await expect(page.locator(placement)).toHaveText("Pojawi się jako osobna karta pod formularzem.");
});

test("stara cena 0 to brak ceny, a nie „0,00 zł”", async ({ page }) => {
  await newSubgroup(page, "Teczki A4");
  await addTier(page, "1000", "0");
  await addTier(page, "1000", "650");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(
    "1000 szt. w „Teczki A4” nie ma jeszcze ceny. Ustawić 650,00 zł?"
  );
  await dialog.getByRole("button", { name: "Zmień" }).click();
  expect((await savedTier(page, 1000)).price).toBe(650);
});

test("ta sama cena + nowy opis legendy: Anuluj nic nie zapisuje, Zapisz zmiany zapisuje", async ({
  page,
}) => {
  await newSubgroup(page, "Teczki A4");
  await addTier(page, "1000", "500");
  await openExtraFields(page);
  await page.fill("#new-price-legend", "druk 4+0");
  await page.fill("#new-subgroup-material", "kreda");
  await addTier(page, "1000", "500");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(
    "Cena bez zmian (500,00 zł). Zapisać zmienione pola: materiał, opis legendy? Materiał i rozmiar zmienią się dla wszystkich nakładów w „Teczki A4”."
  );
  await dialog.getByRole("button", { name: "Anuluj" }).click();
  await expect(page.locator("#new-price-legend")).toHaveValue("druk 4+0");

  await page.click("#btn-add-row");
  await dialog.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(dialog).toHaveCount(0);
  const tier = await savedTier(page, 1000);
  expect(tier.legend).toBe("druk 4+0");
  expect(tier.materialSizeOptions).toEqual([{ material: "kreda", size: "" }]);
  expect(tier.price).toBe(500);
});

test("„Zmień” z pustymi opisami nie kasuje zapisanych opisów", async ({ page }) => {
  await newSubgroup(page, "Teczki A4");
  await openExtraFields(page);
  await page.fill("#new-price-label", "Teczka z gumką");
  await page.fill("#new-price-legend", "druk 4+0");
  await addTier(page, "1000", "500");
  await addTier(page, "1000", "650");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Zmienić na 650,00 zł?");
  await expect(dialog).not.toContainText("Zapiszą się też");
  await dialog.getByRole("button", { name: "Zmień" }).click();
  const tier = await savedTier(page, 1000);
  expect(tier.price).toBe(650);
  expect(tier.label).toBe("Teczka z gumką – 1000 szt.");
  expect(tier.legend).toBe("druk 4+0");
});
