import { test, expect, type Page } from "@playwright/test";
import { openExtraFields } from "./helpers/kreatorPrepare";

/**
 * D-241: kreator podgrupy — materiał i format z listy (Dyplomy, Vouchery) +
 * podpowiedź, gdzie cena zadziała. GAS zastubowany.
 */

async function seedAdmin(page: Page, variants?: unknown[]): Promise<void> {
  await page.addInitScript((seeded) => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
    if (seeded && !localStorage.getItem("razdwa_variants")) {
      localStorage.setItem("razdwa_variants", JSON.stringify(seeded));
    }
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register = () =>
        Promise.resolve({
          installing: null,
          waiting: null,
          active: null,
          addEventListener() {},
          removeEventListener() {},
          unregister: () => Promise.resolve(true),
        } as unknown as ServiceWorkerRegistration);
    }
  }, variants ?? null);
}

async function stubAppsScript(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

interface StoredVariant {
  key: string;
  subcategoryPrefix: string;
  materialSizeOptions?: { material: string; size: string }[];
}

function readVariants(page: Page): Promise<StoredVariant[]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]"));
}

const NO_PRICE = "Bez ceny kalkulator nie użyje tej pozycji. Po wpisaniu ceny";
const CARD_HINT = `${NO_PRICE} pojawi się jako osobna karta pod formularzem.`;

test.describe("Kreator — materiał i format z listy (D-241)", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("Dyplomy: 250g + A4 z listy → cena liczona w formularzu Dyplomów", async ({ page }) => {
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "dyplomy");
    await page.selectOption("#new-price-prefix", "__custom_prefix__");
    await page.fill("#new-price-subgroup", "Dyplom lista");

    await expect(page.locator("#new-subgroup-material-list")).toBeVisible();
    await expect(page.locator("#new-subgroup-material")).toBeHidden();
    await page.selectOption("#new-subgroup-material-list", "250g");
    await page.selectOption("#new-subgroup-size-list", "A4");
    await expect(page.locator("#new-subgroup-paper-hint")).toHaveText(
      `${NO_PRICE} zadziała w formularzu Dyplomy: A4, kreda 250g.`
    );

    await page.fill("#new-price-qty", "20");
    await page.fill("#new-price-value", "400");
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const variants = await readVariants(page);
    const added = variants.find((v) => v.subcategoryPrefix.includes("dyplom-lista"));
    expect(added?.materialSizeOptions).toEqual([{ material: "250g", size: "A4" }]);

    await page.goto("/#/dyplomy");
    await page.locator("#dypFormat").selectOption("A4");
    await page.locator("#dypPaper").selectOption("kreda_250");
    await page.locator("#dypQty").fill("20");
    await expect(page.locator("#resTotalPrice")).toContainText("400");
  });

  test("Dyplomy: „Inne” z tekstem „satyna 250g” → osobna karta i właściwa podpowiedź", async ({
    page,
  }) => {
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "dyplomy");
    await page.selectOption("#new-price-prefix", "__custom_prefix__");
    await page.fill("#new-price-subgroup", "Dyplom satyna");

    await page.selectOption("#new-subgroup-material-list", "__other__");
    await expect(page.locator("#new-subgroup-material")).toBeVisible();
    await openExtraFields(page);
    await page.fill("#new-subgroup-material", "satyna 250g");
    await page.selectOption("#new-subgroup-size-list", "A4");
    await expect(page.locator("#new-subgroup-paper-hint")).toHaveText(CARD_HINT);

    await page.fill("#new-price-qty", "20");
    await page.fill("#new-price-value", "400");
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const variants = await readVariants(page);
    const added = variants.find((v) => v.subcategoryPrefix.includes("dyplom-satyna"));
    expect(added?.materialSizeOptions).toEqual([{ material: "satyna 250g", size: "A4" }]);
  });

  test("Vouchery: podpowiedź — 250g bez formatu, „dwustronne”, ryczałt", async ({ page }) => {
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "vouchery");
    await page.selectOption("#new-price-prefix", "__custom_prefix__");
    await page.fill("#new-price-subgroup", "Voucher lista");
    await page.selectOption("#new-subgroup-material-list", "250g");
    await expect(page.locator("#new-subgroup-paper-hint")).toHaveText(
      `${NO_PRICE} zadziała w formularzu Vouchery: A4, kreda 250g.`
    );
    await page.fill("#new-price-subgroup", "Voucher dwustronne");
    await expect(page.locator("#new-subgroup-paper-hint")).toHaveText(CARD_HINT);
    await page.fill("#new-price-subgroup", "Voucher lista");
    await page.selectOption("#new-subgroup-scheme", "flat-rate");
    await expect(page.locator("#new-subgroup-paper-hint")).toHaveText(CARD_HINT);
  });

  test("Ulotki: pola tekstowe jak dziś, bez list i podpowiedzi", async ({ page }) => {
    await seedAdmin(page);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "ulotki");
    await page.selectOption("#new-price-prefix", "__custom_prefix__");
    await expect(page.locator("#new-subgroup-material")).toBeVisible();
    await expect(page.locator("#new-subgroup-size")).toBeVisible();
    await expect(page.locator("#new-subgroup-material-list")).toBeHidden();
    await expect(page.locator("#new-subgroup-size-list")).toBeHidden();
    await expect(page.locator("#new-subgroup-paper-hint")).toBeHidden();
  });

  test("istniejąca podgrupa „Kreda 250g”/„a4” + nowy próg → tekst zapisany bez zmian", async ({
    page,
  }) => {
    const now = new Date().toISOString();
    await seedAdmin(page, [
      {
        key: "dyplomy-stara-podgrupa-5",
        categoryId: "dyplomy",
        subcategoryPrefix: "dyplomy-stara-podgrupa-",
        subgroupLabel: "Stara podgrupa",
        label: "5 szt.",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
        calcScheme: "interpolated",
        materialSizeOptions: [{ material: "Kreda 250g", size: "a4" }],
      },
    ]);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "dyplomy");
    await page.selectOption("#new-price-prefix", "dyplomy-stara-podgrupa-");

    await expect(page.locator("#new-subgroup-material-list")).toHaveValue("__other__");
    await expect(page.locator("#new-subgroup-size-list")).toHaveValue("__other__");
    await expect(page.locator("#new-subgroup-material")).toHaveValue("Kreda 250g");
    await expect(page.locator("#new-subgroup-size")).toHaveValue("a4");

    await page.fill("#new-price-qty", "10");
    await page.fill("#new-price-value", "100");
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const variants = (await readVariants(page)).filter(
      (v) => v.subcategoryPrefix === "dyplomy-stara-podgrupa-"
    );
    expect(variants.length).toBeGreaterThanOrEqual(2);
    for (const v of variants) {
      expect(v.materialSizeOptions).toEqual([{ material: "Kreda 250g", size: "a4" }]);
    }
  });
});
