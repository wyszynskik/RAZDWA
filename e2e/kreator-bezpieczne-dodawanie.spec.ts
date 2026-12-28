import { test, expect, type Page } from "@playwright/test";
import { prepareKreator } from "./helpers/kreatorPrepare";

/**
 * D-246 (B, E, F): bezpieczne dodawanie ceny w panelu „Nowy wariant / produkt”.
 * Ceny zmyślone. Testy napisane na czerwono na 6dcb3d26, zielone po zmianach.
 */

const NEW_SUBGROUP = "__custom_prefix__";

async function createSubgroup(
  page: Page,
  categoryId: string,
  name: string,
  qty: string,
  price: string
): Promise<void> {
  await page.selectOption("#new-price-category", categoryId);
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await page.fill("#new-price-subgroup", name);
  await page.fill("#new-price-qty", qty);
  await page.fill("#new-price-value", price);
  await page.click("#btn-add-row");
}

async function readStore(page: Page, name: string): Promise<any> {
  return page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), name);
}

async function save(page: Page): Promise<void> {
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await prepareKreator(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
});

test("odrzucony zakres nie zostawia osieroconej podgrupy w rejestrze", async ({ page }) => {
  // „150g-41” + 50 daje klucz solwent-150g-41-50, nachodzący na fabryczny zakres 41-60.
  await createSubgroup(page, "solwent", "150g-41", "50", "9");
  await expect(page.locator("#new-price-prefix option", { hasText: "150g-41" })).toHaveCount(0);
  await save(page);
  const registry = await readStore(page, "razdwa_price_subgroups");
  expect(JSON.stringify(registry ?? {})).not.toContain("150g-41");
});

test("ta sama ilość z inną ceną: pytanie, Anuluj nic nie zmienia, Zmień zapisuje", async ({
  page,
}) => {
  await createSubgroup(page, "offset", "Teczki A4", "1000", "500");
  await save(page);

  await page.fill("#new-price-qty", "1000");
  await page.fill("#new-price-value", "650");
  await page.click("#btn-add-row");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(
    "1000 szt. w „Teczki A4” ma już cenę 500,00 zł. Zmienić na 650,00 zł?"
  );
  await expect(dialog.getByRole("button", { name: "Anuluj" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#new-price-value")).toHaveValue("650");
  await save(page);
  let prices = await readStore(page, "razdwa_prices");
  const key = Object.keys(prices).find((k) => /offset.*1000$/.test(k) && !k.startsWith("__"))!;
  expect(prices[key]).toBe(500);

  await page.click("#btn-add-row");
  await page.getByRole("alertdialog").getByRole("button", { name: "Zmień" }).dblclick();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await save(page);
  prices = await readStore(page, "razdwa_prices");
  expect(prices[key]).toBe(650);
  const tiers = (await readStore(page, "razdwa_variants")).filter(
    (v: any) => v.subgroupLabel === "Teczki A4"
  );
  expect(tiers).toHaveLength(1);
});

test("ilość „1 000” i „1000 szt” są przyjmowane, błędna ma komunikat przy polu", async ({
  page,
}) => {
  await createSubgroup(page, "offset", "Teczki A4", "1 000", "400");
  await save(page);
  await page.fill("#new-price-qty", "2000 szt");
  await page.fill("#new-price-value", "700");
  await page.click("#btn-add-row");
  await save(page);
  const keys = (await readStore(page, "razdwa_variants"))
    .filter((v: any) => v.subgroupLabel === "Teczki A4")
    .map((v: any) => v.key)
    .sort();
  expect(keys.map((k: string) => k.replace(/^.*-(\d+)$/, "$1"))).toEqual(["1000", "2000"]);

  await page.fill("#new-price-qty", "1.5");
  await expect(page.locator("#new-price-qty-error")).toContainText("liczbą całkowitą");
});

test("Solwent: ilość w sztukach jest zablokowana, powód widać bez najeżdżania", async ({
  page,
}) => {
  await page.selectOption("#new-price-category", "solwent");
  await page.selectOption("#new-price-prefix", { label: "Solwent 150g półmat" });
  await page.fill("#new-price-qty", "60");
  await page.fill("#new-price-value", "35");
  await expect(page.locator("#new-price-placement")).toContainText(
    "Kalkulator nie użyje tej ceny."
  );
  await expect(page.locator("#new-price-placement")).toContainText("tabeli cennika");
  await expect(page.locator("#btn-add-row")).toBeDisabled();
});

test("etykieta ceny mówi, za co jest cena; cena sztuki i ostrzeżenie o tańszym nakładzie", async ({
  page,
}) => {
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await expect(page.locator("#new-price-value-label")).toHaveText(
    "4. Cena za wpisaną ilość sztuk (zł)"
  );
  await expect(page.locator("#new-price-value-label")).not.toContainText("opcjonalnie");
  await page.selectOption("#new-subgroup-scheme", "flat-per-unit");
  await expect(page.locator("#new-price-value-label")).toHaveText("4. Cena za sztukę (zł)");
  await page.selectOption("#new-subgroup-scheme", "flat-rate");
  await expect(page.locator("#new-price-value-label")).toHaveText("4. Cena stała (zł)");
  await page.selectOption("#new-subgroup-scheme", "interpolated");

  await expect(page.locator("#new-price-empty-hint")).toHaveCount(1);
  await page.fill("#new-price-subgroup", "Teczki A4");
  await page.fill("#new-price-qty", "500");
  await expect(page.locator("#new-price-placement")).toHaveText(
    "Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny pojawi się jako osobna karta pod formularzem."
  );
  await expect(page.locator("#new-price-empty-hint")).toBeHidden();
  await page.fill("#new-price-value", "450");
  await expect(page.locator("#new-price-unit-line")).toHaveText("= 0,90 zł za sztukę");
  await page.click("#btn-add-row");

  await page.fill("#new-price-qty", "1000");
  await page.fill("#new-price-value", "400");
  await expect(page.locator("#new-price-warning")).toHaveText(
    "Sprawdź: 1000 szt. kosztuje mniej (400,00 zł) niż 500 szt. (450,00 zł)."
  );
  // Bez blokady: dodanie działa, ostrzeżenie wraca w komunikacie D-249 (podgrupa własna).
  await expect(page.locator("#btn-add-row")).toBeEnabled();
  await page.click("#btn-add-row");
  await expect(page.locator("#new-price-warning")).toBeHidden();
  await expect(page.locator("#save-msg")).toContainText("Sprawdź: 1000 szt. kosztuje mniej");
});
