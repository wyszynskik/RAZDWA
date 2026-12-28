import { expect, type Locator, type Page } from "@playwright/test";

/** Pomocnicy okna „Dodaj nową rzecz” (D-248). */
export async function openOffsetSettings(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await page.locator("#category-tabs button", { hasText: "OFFSET" }).click();
  await expect(page.locator("#active-category-label")).toContainText("OFFSET");
}

/** Wybór „Nowa, niezależna podkategoria…” w kreatorze otwiera okno (D-253). */
export async function openWindowFromKreator(page: Page, categoryId: string): Promise<Locator> {
  await page.selectOption("#new-price-category", categoryId);
  await page.selectOption("#new-price-prefix", "__custom_prefix__");
  const dialog = page.locator("dialog.add-item");
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function openWindow(page: Page): Promise<Locator> {
  await page.click("#btn-add-item");
  const dialog = page.locator("dialog.add-item");
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function choose(dialog: Locator, title: string): Promise<void> {
  await dialog.locator(".add-item-choice", { hasText: title }).click();
  await next(dialog);
}

export async function next(dialog: Locator): Promise<void> {
  await dialog.getByRole("button", { name: "Dalej" }).click();
}

export async function save(dialog: Locator): Promise<void> {
  await dialog.getByRole("button", { name: "Zapisz w cenniku" }).click();
}

export async function fillTiers(dialog: Locator, rows: Array<[string, string]>): Promise<void> {
  for (const [index, [qty, price]] of rows.entries()) {
    if ((await dialog.locator(`#add-item-qty-${index}`).count()) === 0) {
      await dialog.getByRole("button", { name: "+ Dodaj nakład" }).click();
    }
    await dialog.locator(`#add-item-qty-${index}`).fill(qty);
    await dialog.locator(`#add-item-price-${index}`).fill(price);
  }
}

/** Zapisany cennik kategorii (domyślnie OFFSET): ceny, definicje (bez dat), podgrupy i nazwy. */
export function readOffsetCatalog(
  page: Page,
  categoryId = "offset"
): Promise<{
  prices: Record<string, number | null>;
  variants: Array<Record<string, unknown>>;
  subgroups: Record<string, unknown>;
  labels: Record<string, string>;
}> {
  return page.evaluate((categoryId) => {
    const read = (key: string) => JSON.parse(localStorage.getItem(key) ?? "{}");
    const own = (map: Record<string, any>) =>
      Object.fromEntries(Object.entries(map).filter(([key]) => key.includes(`${categoryId}-`)));
    const variants = JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]");
    for (const v of variants) {
      delete v.createdAt;
      delete v.updatedAt;
    }
    // O kolejności decyduje sortOrder; miejsce w tablicy nic nie znaczy.
    variants.sort((a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key));
    const prices = read("razdwa_prices");
    return {
      prices: own(prices.defaultPrices ?? prices),
      variants,
      subgroups: read("razdwa_price_subgroups")[categoryId] ?? {},
      labels: own(read("razdwa_price_labels")),
    };
  }, categoryId);
}
