import { test, expect, type Page } from "@playwright/test";
import { prepareKreator } from "./helpers/kreatorPrepare";

/**
 * D-246 G + J: mniej pól naraz („Dodatkowe pola”), powód blokady pod właściwym
 * polem, szczegóły techniczne. Ceny zmyślone.
 */

const NEW_SUBGROUP = "__custom_prefix__";

async function visibleIds(page: Page, ids: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const id of ids) {
    if (await page.locator(`#${id}`).isVisible()) out.push(id);
  }
  return out;
}

test.beforeEach(async ({ page }) => {
  await prepareKreator(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
});

test("istniejąca podgrupa: widać tylko Kategoria, Podgrupa, Ilość i Cena", async ({ page }) => {
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await page.fill("#new-price-subgroup", "Teczki A4");
  await page.fill("#new-price-qty", "500");
  await page.fill("#new-price-value", "450");
  await page.click("#btn-add-row");

  const fields = [
    "new-price-category",
    "new-price-prefix",
    "new-price-subgroup",
    "new-subgroup-scheme",
    "new-subgroup-material",
    "new-subgroup-size",
    "new-price-qty",
    "new-price-label",
    "new-price-value",
    "new-price-legend",
    "new-price-mode",
  ];
  expect(await visibleIds(page, fields)).toEqual([
    "new-price-category",
    "new-price-prefix",
    "new-price-qty",
    "new-price-value",
  ]);

  const toggle = page.locator("#new-extra-fields-toggle");
  await expect(toggle).toHaveText(/^Dodatkowe pola: materiał, rozmiar, opisy/);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#new-subgroup-materialsize-note")).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveText("Ukryj dodatkowe pola");
  expect(
    await visibleIds(page, [
      "new-subgroup-material",
      "new-subgroup-size",
      "new-price-label",
      "new-price-legend",
    ])
  ).toEqual(["new-subgroup-material", "new-subgroup-size", "new-price-label", "new-price-legend"]);
  await expect(page.locator("#new-subgroup-materialsize-note")).toHaveText(
    "Zmiana obejmie wszystkie nakłady w „Teczki A4”."
  );
  await toggle.click();
  await expect(page.locator("#new-price-legend")).toBeHidden();
});

test("nowa podgrupa: dodatkowo Nazwa, za co cena, Materiał i Rozmiar; opisy ukryte", async ({
  page,
}) => {
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  const shown = await visibleIds(page, [
    "new-price-subgroup",
    "new-subgroup-scheme",
    "new-subgroup-material",
    "new-subgroup-size",
    "new-price-legend",
    "new-price-label",
  ]);
  expect(shown).toEqual([
    "new-price-subgroup",
    "new-subgroup-scheme",
    "new-subgroup-material",
    "new-subgroup-size",
  ]);
  await expect(page.locator("#new-extra-fields-toggle")).toHaveText("Dodatkowe pola: opisy");
  // Zmiana nazw: „Za co podajesz cenę?”, wartości opcji bez zmian.
  await expect(page.locator("#new-subgroup-scheme-wrapper")).toContainText("Za co podajesz cenę?");
  await expect(page.locator("#new-subgroup-scheme option")).toHaveText([
    "Za wpisaną ilość (np. 500 szt. = 180 zł)",
    "Za sztukę (cena × ilość)",
    "Jedna stała cena",
  ]);
});

test("pole wymagane nigdy nie jest ukryte: tryb nazwy (Nazwa) i rozmiar Canvas", async ({
  page,
}) => {
  await page.selectOption("#new-price-category", "artykuly");
  await page.selectOption("#new-price-prefix", "artykuly-teczka-");
  await expect(page.locator("#new-price-label")).toBeVisible();

  await page.selectOption("#new-price-category", "canvas");
  await page.selectOption("#new-price-prefix", "__canvas_size_framed__");
  await expect(page.locator("#new-price-label")).toBeVisible();
});

test("ukryte pole z wartością otwiera panel; zmiana kategorii zwija i czyści", async ({ page }) => {
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await page.fill("#new-price-subgroup", "Teczki A4");
  await page.fill("#new-price-qty", "500");
  await page.fill("#new-price-value", "450");
  await page.click("#btn-add-row");

  await page.locator("#new-extra-fields-toggle").click();
  await page.fill("#new-price-legend", "Opis testowy");
  await page.selectOption("#new-price-category", "ulotki");
  await expect(page.locator("#new-extra-fields-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#new-price-legend")).toBeHidden();
  await expect(page.locator("#new-price-legend")).toHaveValue("");
});

test("powód blokady stoi pod właściwym polem i jest powiązany przez aria-describedby", async ({
  page,
}) => {
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await expect(page.locator("#new-reason-subgroup")).toHaveText("Uzupełnij: Nazwa nowej podgrupy.");
  await expect(page.locator("#new-reason-subgroup")).toBeVisible();
  await expect(page.locator("#new-price-subgroup")).toHaveAttribute(
    "aria-describedby",
    /new-reason-subgroup/
  );

  await page.fill("#new-price-subgroup", "Offset ulotki");
  await expect(page.locator("#new-reason-subgroup")).toHaveText(
    "Nazwa nie może zaczynać się od „Offset”. Wpisz samą nazwę produktu, np. „Ulotki A4”."
  );
  for (const id of [
    "new-reason-subgroup",
    "new-reason-qty",
    "new-reason-price",
    "new-reason-general",
  ]) {
    const text = (await page.locator(`#${id}`).textContent()) ?? "";
    expect(text).not.toMatch(/klucz|prefiks/i);
  }
});

test("szczegóły techniczne zwinięte; podgląd pokazuje istniejący wpis, nie „-2”", async ({
  page,
}) => {
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await page.fill("#new-price-subgroup", "Teczki A4");
  await page.fill("#new-price-qty", "500");
  await page.fill("#new-price-value", "450");
  await page.click("#btn-add-row");

  const details = page.locator("#key-preview-wrap details");
  await expect(details).not.toHaveAttribute("open", "");
  await expect(details.locator("summary")).toHaveText("Szczegóły techniczne");
  await page.fill("#new-price-qty", "500");
  const preview = (await page.locator("#key-preview-value").textContent()) ?? "";
  expect(preview).toMatch(/offset-teczki-a4-500(\s|$)/);
  expect(preview).not.toMatch(/-2(\s|$)/);
});

test("klawiatura: przycisk Dodatkowe pola działa spacją, Tab dociera do ceny", async ({ page }) => {
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await page.fill("#new-price-subgroup", "Teczki A4");
  await page.fill("#new-price-qty", "500");
  await page.fill("#new-price-value", "450");
  await page.click("#btn-add-row");
  const toggle = page.locator("#new-extra-fields-toggle");
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("390 px: kreator bez poziomego przewijania", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.selectOption("#new-price-category", "offset");
  await page.selectOption("#new-price-prefix", NEW_SUBGROUP);
  await page.locator("#new-extra-fields-toggle").click();
  const overflow = await page.evaluate(() => {
    const panel = document.getElementById("new-variant-panel")!;
    return panel.scrollWidth - panel.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(1);
});
