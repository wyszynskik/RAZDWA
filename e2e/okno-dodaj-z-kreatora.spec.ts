import { test, expect } from "@playwright/test";
import { prepareKreator } from "./helpers/kreatorPrepare";
import { installGasStub } from "./helpers/gasStub";
import { choose, fillTiers, next, openWindowFromKreator, save } from "./helpers/addItemWindow";

/** D-253: „Nowa, niezależna podkategoria…” w kreatorze otwiera okno. Ceny zmyślone. */
test.beforeEach(async ({ page }) => {
  await prepareKreator(page);
  await installGasStub(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
});

test("Zamknięcie okna bez zapisu: wybór i wpisane dane w kreatorze zostają", async ({ page }) => {
  await page.selectOption("#new-price-category", "ulotki");
  const prefix = page.locator("#new-price-prefix");
  await prefix.selectOption({ index: 1 });
  const before = await prefix.inputValue();
  await page.fill("#new-price-qty", "777");
  await page.fill("#new-price-value", "123");

  const dialog = await openWindowFromKreator(page, "ulotki");
  await expect(prefix).toHaveValue(before);
  await dialog.getByRole("button", { name: "Anuluj" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(prefix).toHaveValue(before);
  await expect(prefix).toBeFocused();
  await expect(page.locator("#new-price-qty")).toHaveValue("777");
  await expect(page.locator("#new-price-value")).toHaveValue("123");
});

test("Pusty OFFSET: lista czeka na wybór, a wybór otwiera okno", async ({ page }) => {
  await page.selectOption("#new-price-category", "offset");
  await expect(page.locator("#new-price-prefix")).toHaveValue("");
  await expect(page.locator("#btn-add-row")).toBeDisabled();
  await openWindowFromKreator(page, "offset");
});

test("Po zapisie z okna kreator stoi na nowej podgrupie, a karta liczy ceny pośrednie", async ({
  page,
}) => {
  const dialog = await openWindowFromKreator(page, "ulotki");
  await choose(dialog, "Produkt z tabelą nakładów");
  await dialog.locator("#add-item-name").fill("Próba składana");
  await fillTiers(dialog, [
    ["100", "90"],
    ["300", "150"],
  ]);
  await next(dialog);
  await expect(dialog).toContainText("osobna karta pod formularzem");
  await dialog.locator("#add-item-preview-qty").fill("200");
  await expect(dialog.locator(".add-item-preview-result")).toContainText("120,00 zł");
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane.");
  await expect(page.locator("#new-price-prefix")).toHaveValue("ulotki-proba-skladana-");
  await expect(page.locator("#cards-panel")).toContainText("Próba składana");
  await dialog.getByRole("button", { name: "Zobacz w kalkulatorze" }).click();
  await expect(page.locator("#viewContainer")).toContainText("Próba składana");
});

test("Dyplomy: papier z formularza ma cenę formularza, papier spoza listy jest odrzucony", async ({
  page,
}) => {
  const dialog = await openWindowFromKreator(page, "dyplomy");
  await choose(dialog, "Produkt z tabelą nakładów");
  await dialog.locator("#add-item-name").fill("Kreda próbna");
  await dialog.locator("#add-item-material").fill("kreda 280g");
  await dialog.locator("#add-item-size").fill("A4");
  await fillTiers(dialog, [
    ["50", "50"],
    ["100", "80"],
  ]);
  await next(dialog);
  await expect(dialog.locator("#add-item-err-material")).toContainText("nie ma kredy 280g");
  await dialog.locator("#add-item-material").fill("250g");
  await next(dialog);
  await expect(dialog).toContainText("Pojawi się w formularzu");
  await dialog.locator("#add-item-preview-qty").fill("75");
  await expect(dialog.locator(".add-item-preview-result")).toContainText("65,00 zł");
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane.");
  await expect(page.locator("#cards-panel")).toBeHidden();
});

test("Wariant do istniejącej podgrupy zostaje w kreatorze, bez okna", async ({ page }) => {
  await page.selectOption("#new-price-category", "ulotki");
  await page.locator("#new-price-prefix").selectOption({ index: 2 });
  await expect(page.locator("dialog.add-item")).toHaveCount(0);
  await expect(page.locator("#new-price-qty")).toBeVisible();
});

test("Długa tabela nie zachodzi na przycisk dodawania, a zapis nie zgłasza cudzych zmian", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const uslugi = async () => {
    const dialog = await openWindowFromKreator(page, "uslugi");
    await dialog.locator("#add-item-name").fill(`Zestaw ${Math.random().toString(36).slice(2, 7)}`);
    await fillTiers(dialog, [["Pakiet", "10"]]);
    return dialog;
  };
  const dialog = await uslugi();
  for (let i = 0; i < 8; i += 1) await dialog.getByRole("button", { name: "+ Dodaj" }).click();
  const table = (await dialog.locator(".add-item-table--edit").boundingBox())!;
  const actions = (await dialog.locator(".add-item-table-actions").boundingBox())!;
  expect(table.y + table.height).toBeLessThanOrEqual(actions.y);
  await next(dialog);
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane.");
  await dialog.getByRole("button", { name: "Zamknij okno" }).click();

  // Samo przejście przez zakładki po zapisie to nie zmiana nazw.
  await page.selectOption("#new-price-category", "dyplomy");
  await page.selectOption("#new-price-category", "ulotki");
  const second = await uslugi();
  await next(second);
  await expect(second).toContainText("Dodajesz 1 cenę.");
  await expect(second).not.toContainText("inne niezapisane zmiany");
});
