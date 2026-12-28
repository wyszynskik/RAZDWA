import { test, expect, type Browser, type Page } from "@playwright/test";
import {
  openExtraFields,
  prepareKreator,
  pickNewSubgroupInKreator,
} from "./helpers/kreatorPrepare";
import { installGasStub } from "./helpers/gasStub";
import {
  choose,
  fillTiers,
  next,
  openOffsetSettings,
  openWindow,
  openWindowFromKreator,
  readOffsetCatalog,
  save,
} from "./helpers/addItemWindow";

/**
 * D-248: okno zapisuje dokładnie to samo, co kreator „Nowy wariant / produkt” —
 * klucze, ceny, definicje, podgrupy i nazwy. Ceny zmyślone.
 */

interface Product {
  scheme: "interpolated" | "flat-per-unit" | "flat-rate";
  choice: string;
  name: string;
  material: string;
  size: string;
  tiers: Array<[string, string]>;
  /** Drugi zapis: dopisanie nakładów do tego samego produktu. */
  more?: Array<[string, string]>;
}

const PRODUCTS: Product[] = [
  {
    scheme: "interpolated",
    choice: "Produkt z tabelą nakładów",
    name: "Teczki próbne żółte",
    material: "kreda 350g",
    size: "A4",
    tiers: [
      ["100", "90"],
      ["250", "180,50"],
    ],
    more: [
      ["250", "200"],
      ["500", "320"],
    ],
  },
  {
    scheme: "flat-per-unit",
    choice: "Produkt liczony za sztukę",
    name: "Notes próbny",
    material: "",
    size: "A5",
    tiers: [["", "3,25"]],
  },
  {
    scheme: "flat-rate",
    choice: "Produkt za stałą kwotę",
    name: "Przygotowanie próbne",
    material: "",
    size: "",
    tiers: [["", "45"]],
  },
];

async function withPage<T>(browser: Browser, run: (page: Page) => Promise<T>): Promise<T> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await prepareKreator(page);
  await installGasStub(page);
  await openOffsetSettings(page);
  const result = await run(page);
  await context.close();
  return result;
}

async function saveInPanel(page: Page): Promise<void> {
  const button = page.locator("#btn-save");
  await button.click();
  await expect(page.locator("#save-msg")).toHaveAttribute("data-tone", "success");
  await expect(button).toBeEnabled();
}

async function viaKreator(page: Page, product: Product, categoryId = "offset"): Promise<void> {
  const addTier = async (qty: string, price: string): Promise<void> => {
    if (qty) await page.fill("#new-price-qty", qty);
    else await page.fill("#new-price-label", product.name);
    await page.fill("#new-price-value", price);
    await page.click("#btn-add-row");
    const confirm = page.getByRole("alertdialog").getByRole("button", { name: "Zmień" });
    await expect(page.locator("#new-price-value").or(confirm).first()).toBeVisible();
    if (await confirm.isVisible()) await confirm.click();
    await expect(page.locator("#new-price-value")).toHaveValue("");
  };
  await page.selectOption("#new-price-category", categoryId);
  await pickNewSubgroupInKreator(page);
  await page.fill("#new-price-subgroup", product.name);
  await page.selectOption("#new-subgroup-scheme", product.scheme);
  await openExtraFields(page);
  for (const list of ["#new-subgroup-material-list", "#new-subgroup-size-list"]) {
    // Dyplomy i Vouchery: pole tekstowe jest pod „Inne (wpisz ręcznie)” (D-241).
    if (await page.locator(list).isVisible()) await page.selectOption(list, "__other__");
  }
  await page.fill("#new-subgroup-material", product.material);
  await page.fill("#new-subgroup-size", product.size);
  for (const [qty, price] of product.tiers) await addTier(qty, price);
  await saveInPanel(page);
  if (!product.more) return;
  const prefix = await page.locator("#new-price-prefix option", { hasText: product.name });
  await page.selectOption("#new-price-prefix", (await prefix.first().getAttribute("value"))!);
  for (const [qty, price] of product.more) await addTier(qty, price);
  await saveInPanel(page);
}

async function viaWindow(page: Page, product: Product, categoryId?: string): Promise<void> {
  const dialog = categoryId
    ? await openWindowFromKreator(page, categoryId)
    : await openWindow(page);
  await choose(dialog, product.choice);
  await dialog.locator("#add-item-name").fill(product.name);
  await dialog.locator("#add-item-material").fill(product.material);
  await dialog.locator("#add-item-size").fill(product.size);
  if (product.scheme === "interpolated") await fillTiers(dialog, product.tiers);
  else await dialog.locator("#add-item-price").fill(product.tiers[0][1]);
  await next(dialog);
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane.");
  if (product.more) {
    await dialog.getByRole("button", { name: "Dodaj następną" }).click();
    await choose(dialog, "Nowe nakłady do produktu");
    await fillTiers(dialog, product.more);
    await next(dialog);
    await dialog.getByLabel("Tak, zmień te ceny").check();
    await save(dialog);
    await expect(dialog).toContainText("✓ Zapisane.");
  }
  await dialog.getByRole("button", { name: "Zamknij okno" }).click();
}

for (const product of PRODUCTS) {
  test(`Okno zapisuje to samo co kreator: ${product.scheme}`, async ({ browser }) => {
    const [kreator, okno] = await Promise.all(
      [viaKreator, viaWindow].map((add) =>
        withPage(browser, async (page) => {
          await add(page, product);
          return readOffsetCatalog(page);
        })
      )
    );
    expect(Object.keys(kreator.prices).length).toBeGreaterThan(0);
    expect(okno).toEqual(kreator);
  });
}

// D-253: ta sama tabela nakładów w pozostałych kategoriach z opcją nowej podkategorii.
for (const categoryId of [
  "druk-a4-a3",
  "plakaty-wf",
  "solwent",
  "plakaty-a4-a3",
  "vouchery",
  "wlepki",
  "wizytowki",
  "zaproszenia",
  "ulotki",
  "dyplomy",
  "dyplomy-eko",
  "broszury-katalogi",
]) {
  test(`Okno zapisuje to samo co kreator w kategorii ${categoryId}`, async ({ browser }) => {
    const product = PRODUCTS[0];
    const [kreator, okno] = await Promise.all(
      [viaKreator, viaWindow].map((add) =>
        withPage(browser, async (page) => {
          await add(page, product, categoryId);
          return readOffsetCatalog(page, categoryId);
        })
      )
    );
    expect(kreator.variants).toHaveLength(3);
    expect(okno).toEqual(kreator);
  });
}

for (const categoryId of ["artykuly", "uslugi"]) {
  test(`Okno zapisuje to samo co kreator w kategorii ${categoryId}`, async ({ browser }) => {
    const items: Array<[string, string]> = [
      ["Pakiet mały", "12,50"],
      ["Pakiet duży", "20"],
    ];
    const kreator = await withPage(browser, async (page) => {
      await page.selectOption("#new-price-category", categoryId);
      await pickNewSubgroupInKreator(page);
      await page.fill("#new-price-subgroup", "Zestawy próbne");
      for (const [name, price] of items) {
        await page.fill("#new-price-label", name);
        await page.fill("#new-price-value", price);
        await page.click("#btn-add-row");
        await expect(page.locator("#new-price-value")).toHaveValue("");
      }
      await saveInPanel(page);
      return readOffsetCatalog(page, categoryId);
    });
    const okno = await withPage(browser, async (page) => {
      const dialog = await openWindowFromKreator(page, categoryId);
      await dialog.locator("#add-item-name").fill("Zestawy próbne");
      await fillTiers(dialog, items);
      await next(dialog);
      await save(dialog);
      await expect(dialog).toContainText("✓ Zapisane.");
      return readOffsetCatalog(page, categoryId);
    });
    expect(kreator.variants).toHaveLength(2);
    expect(okno).toEqual(kreator);
  });
}
