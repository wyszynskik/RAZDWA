import { test, expect, type Page } from "@playwright/test";
import { prepareKreator } from "./helpers/kreatorPrepare";
import { installGasStub } from "./helpers/gasStub";
import {
  choose,
  fillTiers,
  next,
  openOffsetSettings,
  openWindow,
  save,
} from "./helpers/addItemWindow";

/**
 * D-252: panel „Karty w kalkulatorze” w OFFSET. Dane zmyślone, GAS zaślepiony. Dane startowe
 * wchodzą do localStorage tylko raz, żeby przeładowanie strony pokazywało stan po zapisie.
 */

const T0 = "2026-01-01T00:00:00.000Z";

type Seed = {
  prefix: string;
  name: string;
  order: number;
  scheme: "interpolated" | "flat-per-unit";
  qtys: number[];
};

function variantsFor(seed: Seed, over: Record<string, unknown> = {}) {
  return seed.qtys.map((qty, i) => ({
    key: seed.scheme === "interpolated" ? `${seed.prefix}${qty}` : `${seed.prefix}${qty}`,
    categoryId: "offset",
    subcategoryPrefix: seed.prefix,
    subgroupLabel: seed.name,
    label: seed.scheme === "interpolated" ? `${qty} szt.` : seed.name,
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: i,
    createdAt: T0,
    updatedAt: T0,
    calcScheme: seed.scheme,
    subgroupSortOrder: seed.order,
    ...over,
  }));
}

const ALFA: Seed = {
  prefix: "offset-alfa-",
  name: "Alfa próbna",
  order: 0,
  scheme: "interpolated",
  qtys: [100, 500],
};
const BETA: Seed = {
  prefix: "offset-beta-",
  name: "Beta próbna",
  order: 1,
  scheme: "interpolated",
  qtys: [100, 500],
};
const GAMMA: Seed = {
  prefix: "offset-gamma-",
  name: "Gamma próbna",
  order: 2,
  scheme: "flat-per-unit",
  qtys: [1],
};

async function seed(page: Page, seeds: Seed[]): Promise<void> {
  const variants = seeds.flatMap((s) => variantsFor(s));
  const prices: Record<string, number> = {};
  for (const v of variants) prices[v.key as string] = v.calcScheme === "interpolated" ? 50 : 2;
  const registry = {
    offset: Object.fromEntries(seeds.map((s) => [s.prefix, { label: s.name, sortOrder: s.order }])),
  };
  await page.addInitScript(
    (d) => {
      if (localStorage.getItem("e2e_seeded")) return;
      localStorage.setItem("e2e_seeded", "1");
      localStorage.setItem("razdwa_variants", JSON.stringify(d.variants));
      localStorage.setItem("razdwa_prices", JSON.stringify(d.prices));
      localStorage.setItem("razdwa_price_subgroups", JSON.stringify(d.registry));
      localStorage.setItem("razdwa_prices_ts", String(Date.now()));
    },
    { variants, prices, registry }
  );
}

test.beforeEach(async ({ page }) => {
  page.on("dialog", () => {
    throw new Error("Okno przeglądarki (confirm/alert) jest tu zabronione");
  });
  await prepareKreator(page);
  await installGasStub(page);
});

async function saveCatalogChanges(page: Page): Promise<void> {
  await page.click("#btn-save");
  // Czekamy na koniec zapisu, nie na pierwszy komunikat „Zapisywanie…”: zapis w tle jeszcze
  // przerysowuje Ustawienia i karty kalkulatora, więc kasowałby wybór na kolejnym ekranie.
  await expect(page.locator("#save-msg")).toContainText("✓ Cennik zapisany");
  await expect(page.locator("#btn-save")).toBeEnabled();
}

const line = (page: Page, name: string) =>
  page.locator(".cards-panel-item", { has: page.locator("strong", { hasText: name }) });

async function calculatorOrder(page: Page): Promise<string[]> {
  await page.goto("/#/offset");
  await expect(page.locator("h2", { hasText: "próbna" }).first()).toBeVisible();
  return page.locator("h2", { hasText: "próbna" }).allTextContents();
}

test("panel jest tylko w kategorii z opisem i znika, gdy nie ma kart", async ({ page }) => {
  await openOffsetSettings(page);
  await expect(page.locator("#cards-panel")).toBeHidden();
  await page.locator("#category-tabs button", { hasText: "Ulotki" }).first().click();
  await expect(page.locator("#cards-panel")).toBeHidden();
});

test("kolejność: klawiaturą, fokus zostaje, czytnik słyszy pozycję, zapis i przeładowanie", async ({
  page,
}) => {
  await seed(page, [ALFA, BETA, GAMMA]);
  await openOffsetSettings(page);
  const panel = page.locator("#cards-panel");
  await expect(panel).toBeVisible();
  await expect(panel.locator(".cards-panel-item strong")).toHaveText([
    "Alfa próbna",
    "Beta próbna",
    "Gamma próbna",
  ]);

  const upFirst = page.getByRole("button", { name: "Przesuń w górę: Alfa próbna" });
  const downLast = page.getByRole("button", { name: "Przesuń w dół: Gamma próbna" });
  await expect(upFirst).toHaveAttribute("aria-disabled", "true");
  await expect(downLast).toHaveAttribute("aria-disabled", "true");

  const down = page.getByRole("button", { name: "Przesuń w dół: Alfa próbna" });
  await down.focus();
  await page.keyboard.press("Enter");
  await expect(panel.locator(".cards-panel-item strong")).toHaveText([
    "Beta próbna",
    "Alfa próbna",
    "Gamma próbna",
  ]);
  // Fokus zostaje na przycisku przesuniętej karty, a czytnik dostaje komunikat.
  await expect(page.getByRole("button", { name: "Przesuń w dół: Alfa próbna" })).toBeFocused();
  await expect(panel.locator(".cards-panel-live")).toHaveText("Alfa próbna: pozycja 2 z 3");

  // Klik na zablokowanej strzałce nic nie zmienia.
  await page.getByRole("button", { name: "Przesuń w górę: Beta próbna" }).click({ force: true });
  await expect(panel.locator(".cards-panel-item strong").first()).toHaveText("Beta próbna");

  await saveCatalogChanges(page);
  await page.reload();
  expect(await calculatorOrder(page)).toEqual(["Beta próbna", "Alfa próbna", "Gamma próbna"]);

  // Po przeładowaniu panel pokazuje to samo.
  await page.goto("/#/ustawienia");
  await page.locator("#category-tabs button", { hasText: "OFFSET" }).click();
  await expect(page.locator("#cards-panel .cards-panel-item strong")).toHaveText([
    "Beta próbna",
    "Alfa próbna",
    "Gamma próbna",
  ]);
});

test("ukrycie: ceny zostają, nowy nakład dziedziczy ukrycie bez ostrzeżenia, pokazanie wraca kartę", async ({
  page,
}) => {
  await seed(page, [ALFA]);
  await openOffsetSettings(page);
  await page.getByRole("button", { name: "Ukryj: Alfa próbna" }).click();
  await expect(line(page, "Alfa próbna")).toContainText("Ukryty: klient go nie widzi");
  await expect(page.getByRole("button", { name: "Pokaż: Alfa próbna" })).toBeFocused();
  await saveCatalogChanges(page);

  // Ceny zostały, produkt jest w ustawieniach.
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}")
  );
  expect(JSON.stringify(stored)).toContain("offset-alfa-100");

  // Karta zniknęła z kalkulatora (pusty stan kategorii).
  await page.goto("/#/offset");
  await expect(page.locator(".offset-empty-state")).toBeVisible();

  // Nowy nakład w ukrytym produkcie przez okno z D-248.
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await choose(dialog, "Nowe nakłady do produktu");
  await fillTiers(dialog, [["1000", "300"]]);
  await next(dialog);
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane.");
  await dialog.getByRole("button", { name: "Zamknij okno" }).click();

  const variants = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]")
  );
  const alfa = variants.filter(
    (v: { subcategoryPrefix: string }) => v.subcategoryPrefix === "offset-alfa-"
  );
  expect(alfa).toHaveLength(3);
  expect(alfa.every((v: { visibleInCalculator: boolean }) => v.visibleInCalculator === false)).toBe(
    true
  );
  await expect(page.locator("#needsreview-warning")).toBeHidden();
  await expect(line(page, "Alfa próbna")).toContainText("Ukryty");

  // „Pokaż” wraca kartę klientowi.
  await page.getByRole("button", { name: "Pokaż: Alfa próbna" }).click();
  await saveCatalogChanges(page);
  await page.goto("/#/offset");
  await expect(page.locator("h2", { hasText: "Alfa próbna" })).toBeVisible();
});

test("opis i trzy materiały: karta, koszyk i dodanie nakładu nie kasuje listy", async ({
  page,
}) => {
  await seed(page, [ALFA]);
  await openOffsetSettings(page);
  await page.getByRole("button", { name: "Opis i materiały: Alfa próbna" }).click();
  const editor = page.locator(".cards-panel-editor");
  await expect(
    editor.getByText("Ta sama cena dla każdego. Inna cena = osobny produkt.")
  ).toBeVisible();
  await editor.getByLabel("Opis pod nazwą").fill("Okładka z kieszenią");
  await editor.locator('[data-row="0"][data-field="material"]').fill("Kreda");
  await editor.locator('[data-row="0"][data-field="size"]').fill("A4");
  await editor.getByRole("button", { name: "+ Dodaj" }).click();
  await editor.locator('[data-row="1"][data-field="material"]').fill("Offset");
  await editor.getByRole("button", { name: "+ Dodaj" }).click();
  await editor.locator('[data-row="2"][data-field="material"]').fill("Kreda");
  await editor.locator('[data-row="2"][data-field="size"]').fill("A4");
  // Powtórzony materiał to błąd przy polu i nic się nie zapisuje.
  await editor.getByRole("button", { name: "Zastosuj" }).click();
  await expect(editor.getByRole("alert")).toContainText("jest już w wierszu 1");
  await expect(editor.locator('[data-row="2"][data-field="material"]')).toBeFocused();
  await editor.locator('[data-row="2"][data-field="material"]').fill("Biały");
  await editor.getByRole("button", { name: "Zastosuj" }).click();
  await saveCatalogChanges(page);

  // Karta klienta: lista wyboru, opis pod nazwą, wybór trafia do koszyka.
  await page.goto("/#/offset");
  const card = page
    .locator("h2", { hasText: "Alfa próbna" })
    .locator("xpath=following-sibling::div[contains(@class,'card')][1]");
  await expect(card.locator(".dyn-product-legend")).toHaveText("Okładka z kieszenią");
  await expect(card.locator(".dyn-material-size-select option")).toHaveCount(3);
  await card.locator(".dyn-material-size-select").selectOption({ label: "Materiał: Offset" });
  await expect(async () => {
    await card.locator(".dyn-qty").fill("100");
    await expect(card.locator(".dyn-total")).toContainText("50", { timeout: 1000 });
  }).toPass({ timeout: 8000 });
  await card.locator(".dyn-add").click();
  await expect(page.locator("#basketList .basketItem")).toContainText("Materiał: Offset");

  // Dodanie nakładu oknem nie kasuje listy ani opisu (kreator i okno tylko ją czytają).
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await choose(dialog, "Nowe nakłady do produktu");
  await expect(dialog).toContainText("Zmienisz w „Karty w kalkulatorze”");
  await fillTiers(dialog, [["1000", "300"]]);
  await next(dialog);
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane.");
  await dialog.getByRole("button", { name: "Zamknij okno" }).click();
  const variants = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]")
  );
  const alfa = variants.filter(
    (v: { subcategoryPrefix: string }) => v.subcategoryPrefix === "offset-alfa-"
  );
  expect(alfa).toHaveLength(3);
  for (const v of alfa) {
    expect(v.materialSizeOptions).toHaveLength(3);
    expect(v.legend).toBe("Okładka z kieszenią");
  }
});

test("390 px: bez przewijania w bok, przyciski min. 44 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, [ALFA, BETA, GAMMA]);
  await openOffsetSettings(page);
  await page.getByRole("button", { name: "Opis i materiały: Alfa próbna" }).click();
  await expect(page.locator(".cards-panel-editor")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const small = await page.locator(".cards-panel .cards-panel-btn").evaluateAll(
    (nodes) =>
      nodes.filter((n) => {
        const r = n.getBoundingClientRect();
        return r.height < 44 || r.width < 44;
      }).length
  );
  expect(small).toBe(0);
  await page.screenshot({ path: "H:/RAZ DWA/odbior/karty/panel-390.png", fullPage: false });
});

for (const [width, height] of [
  [1366, 768],
  [1920, 1080],
] as const) {
  test(`${width}×${height}: zrzut panelu do odbioru`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seed(page, [ALFA, BETA, GAMMA]);
    await openOffsetSettings(page);
    await page.getByRole("button", { name: "Ukryj: Beta próbna" }).click();
    await page.getByRole("button", { name: "Opis i materiały: Alfa próbna" }).click();
    await page
      .locator("#cards-panel")
      .screenshot({ path: `H:/RAZ DWA/odbior/karty/panel-${width}.png` });
  });
}
