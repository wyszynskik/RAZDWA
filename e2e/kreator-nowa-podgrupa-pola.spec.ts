import { test, expect, type Page } from "@playwright/test";
import { openExtraFields, prepareKreator } from "./helpers/kreatorPrepare";

/**
 * Nowa podgrupa zaczyna od pustych pól Materiał i Rozmiar. Wcześniej dostawała po cichu
 * wartości poprzedniej podgrupy (D-248, poprawka w kreatorze).
 */

async function addTier(page: Page, qty: string, price: string): Promise<void> {
  await page.fill("#new-price-qty", qty);
  await page.fill("#new-price-value", price);
  await page.click("#btn-add-row");
  await expect(page.locator("#save-msg")).toContainText("Dodano");
}

test("Kreator: nowa podgrupa nie dziedziczy materiału, kolejny próg tej samej — tak", async ({
  page,
}) => {
  await prepareKreator(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", "__custom_prefix__");
  await page.fill("#new-price-subgroup", "Teczki próbne");
  await openExtraFields(page);
  const material = page.locator("#new-subgroup-material");
  const size = page.locator("#new-subgroup-size");
  await material.fill("130g");
  await size.fill("A4");
  await addTier(page, "100", "50");

  await expect(material).toHaveValue("130g");
  await expect(size).toHaveValue("A4");
  await addTier(page, "200", "90");

  await page.selectOption("#new-price-prefix", "__custom_prefix__");
  await expect(material).toHaveValue("");
  await expect(size).toHaveValue("");
  await page.fill("#new-price-subgroup", "Notesy próbne");
  await addTier(page, "100", "70");
  await page.click("#btn-save");

  const read = (): Promise<unknown[][]> =>
    page.evaluate(() =>
      (
        JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]") as Array<{
          subgroupLabel: string;
          materialSizeOptions?: unknown;
        }>
      ).map((v) => [v.subgroupLabel, v.materialSizeOptions ?? null])
    );
  const option = [{ material: "130g", size: "A4" }];
  await expect.poll(read).toEqual([
    ["Teczki próbne", option],
    ["Teczki próbne", option],
    ["Notesy próbne", null],
  ]);
});
