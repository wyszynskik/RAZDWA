import { test, expect, type Locator, type Page } from "@playwright/test";
import { prepareKreator } from "./helpers/kreatorPrepare";
import { installGasStub } from "./helpers/gasStub";
import {
  choose,
  fillTiers,
  next,
  openOffsetSettings,
  openWindow,
  readOffsetCatalog,
  save,
} from "./helpers/addItemWindow";

/** D-248: okno „Dodaj nową rzecz” w OFFSET. Ceny zmyślone, GAS zastubowany. */

const TIERS: Array<[string, string]> = [
  ["100", "90"],
  ["250", "180"],
  ["500", "300"],
  ["1000", "500"],
  ["2000", "900"],
  ["5000", "2000"],
];

test.beforeEach(async ({ page }) => {
  page.on("dialog", () => {
    throw new Error("Okno przeglądarki (confirm/alert) jest tu zabronione");
  });
  await prepareKreator(page);
});

async function fillProduct(
  dialog: Locator,
  name: string,
  rows: Array<[string, string]>
): Promise<void> {
  await choose(dialog, "Produkt z tabelą nakładów");
  await dialog.locator("#add-item-name").fill(name);
  await fillTiers(dialog, rows);
}

async function addProduct(page: Page, name: string, rows: Array<[string, string]>): Promise<void> {
  const dialog = await openWindow(page);
  await fillProduct(dialog, name, rows);
  await next(dialog);
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane.");
  await dialog.getByRole("button", { name: "Zamknij okno" }).click();
  await expect(dialog).toHaveCount(0);
}

const paste = (page: Page, selector: string, text: string): Promise<void> =>
  page.locator(selector).evaluate((node, value) => {
    const data = new DataTransfer();
    data.setData("text/plain", value);
    node.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })
    );
  }, text);

test("przycisk jest tylko w zakładce z opisem, błędna cena w tabeli nie otwiera okna", async ({
  page,
}) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  await addProduct(page, "Teczki próbne", [["100", "90"]]);
  const price = page.locator("#prices-tbody input[data-field='unitPrice']").first();
  await price.fill("abc");
  await page.click("#btn-add-item");
  await expect(page.locator("#save-msg")).toContainText("Popraw cenę");
  await expect(page.locator("dialog.add-item")).toHaveCount(0);
  await price.fill("90");
  await page.locator("#category-tabs button", { hasText: "Banner" }).click();
  await expect(page.locator("#btn-add-item")).toBeHidden();
});

test("6 nakładów → zapis → odświeżenie → karta liczy jak próba ceny → koszyk", async ({ page }) => {
  const gas = await installGasStub(page);
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki <b>próbne</b>", TIERS);
  await next(dialog);
  await expect(dialog).toContainText("Dodajesz 6 cen.");
  await expect(dialog).toContainText("Pojawi się jako osobna karta pod formularzem.");
  await dialog.locator("#add-item-preview-qty").fill("300");
  await expect(dialog.locator(".add-item-preview-result strong")).toHaveText("204,00 zł");
  expect((await readOffsetCatalog(page)).variants).toEqual([]);
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane. 6 cen w OFFSET.");
  expect(gas.saves).toHaveLength(1);
  await dialog.getByRole("button", { name: "Zobacz w kalkulatorze" }).click();
  await expect(page).toHaveURL(/#\/offset$/);
  await page.goto("/");
  await page.goto("/#/offset");
  const card = page.locator("#dyn-subgroups-host");
  await expect(card).toContainText("Teczki <b>próbne</b>");
  await card.locator("input[type='number']").first().fill("300");
  await expect(card).toContainText("204,00 zł");
  await card
    .getByRole("button", { name: /koszyk/i })
    .first()
    .click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.values(localStorage).some(
          (v) => v.includes("Teczki <b>próbne</b>") && v.includes('"totalPrice":204')
        )
      )
    )
    .toBe(true);
});

test("cena za sztukę i stała kwota: jedno pole ceny, próba liczy jak kalkulator", async ({
  page,
}) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await choose(dialog, "Produkt liczony za sztukę");
  await dialog.locator("#add-item-name").fill("Notes próbny");
  await dialog.locator("#add-item-price").fill("3,25");
  await next(dialog);
  await dialog.locator("#add-item-preview-qty").fill("200");
  await expect(dialog.locator(".add-item-preview-result strong")).toHaveText("650,00 zł");
  await save(dialog);
  await expect(dialog).toContainText("✓ Zapisane. 1 cena w OFFSET.");
  await dialog.getByRole("button", { name: "Dodaj następną" }).click();
  await expect(dialog).not.toContainText("Nowe nakłady do produktu");
  await choose(dialog, "Produkt za stałą kwotę");
  await dialog.locator("#add-item-name").fill("Przygotowanie próbne");
  await dialog.locator("#add-item-price").fill("45");
  await next(dialog);
  await expect(dialog.locator("#add-item-preview-qty")).toHaveCount(0);
  await expect(dialog.locator(".add-item-preview-result strong")).toHaveText("45,00 zł");
});

test("błędy przy polach, istniejąca nazwa → Dopisz, zmiana ceny tylko za zgodą", async ({
  page,
}) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  await addProduct(page, "Teczki próbne", TIERS.slice(0, 3));
  const dialog = await openWindow(page);
  await choose(dialog, "Produkt z tabelą nakładów");
  await next(dialog);
  await expect(dialog.locator("#add-item-name")).toBeFocused();
  await expect(dialog.locator("#add-item-name")).toHaveAttribute("aria-invalid", "true");
  await dialog.locator("#add-item-name").fill("teczki PROBNE");
  await dialog.locator("#add-item-material").fill("kreda 350g");
  await fillTiers(dialog, [
    ["500", "250"],
    ["1000", "480"],
    ["100", "90"],
  ]);
  await next(dialog);
  await expect(dialog).toContainText("Taki produkt już jest. Dopisać do niego nakłady?");
  await dialog.getByRole("button", { name: "Dopisz" }).click();
  await expect(dialog).toContainText("Materiał i rozmiar zostają jak w istniejącym produkcie.");
  await expect(dialog.locator("#add-item-qty-1")).toHaveValue("1000");
  await next(dialog);
  await expect(dialog).toContainText("Dodajesz 1 cenę. Zmieniasz 1 istniejącą.");
  await expect(dialog).toContainText("teraz 300,00 zł → będzie 250,00 zł");
  const saveButton = dialog.getByRole("button", { name: "Zapisz w cenniku" });
  await expect(saveButton).toBeDisabled();
  await dialog.getByLabel("Tak, zmień te ceny").check();
  await saveButton.click();
  await expect(dialog).toContainText("✓ Zapisane. 2 ceny w OFFSET.");
  const catalog = await readOffsetCatalog(page);
  expect(Object.values(catalog.prices)).toEqual(expect.arrayContaining([90, 180, 250, 480]));
  expect(Object.keys(catalog.subgroups)).toHaveLength(1);
  expect(catalog.variants.every((v) => v.materialSizeOptions === undefined)).toBe(true);
  // Te same ceny drugi raz: nie ma czego zapisać.
  await dialog.getByRole("button", { name: "Dodaj następną" }).click();
  await choose(dialog, "Nowe nakłady do produktu");
  await fillTiers(dialog, [["1000", "480"]]);
  await next(dialog);
  await expect(dialog).toContainText("Nie ma czego zapisać");
  await expect(saveButton).toBeDisabled();
});

test("inny sposób liczenia pod tą samą nazwą: tylko „Zmień nazwę”", async ({ page }) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  await addProduct(page, "Teczki próbne", TIERS.slice(0, 2));
  const dialog = await openWindow(page);
  await choose(dialog, "Produkt liczony za sztukę");
  await dialog.locator("#add-item-name").fill("Teczki próbne");
  await dialog.locator("#add-item-price").fill("2");
  await next(dialog);
  await expect(dialog.getByRole("button", { name: "Dopisz" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Zmień nazwę" }).click();
  await expect(dialog.locator("#add-item-name")).toBeFocused();
});

test("wklejanie z arkusza: nagłówek pominięty, zła linia oznaczona, limit 100", async ({
  page,
}) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await choose(dialog, "Produkt z tabelą nakładów");
  await dialog.locator("#add-item-name").fill("Wklejka próbna");
  await paste(page, "#add-item-qty-0", "Ilość\tCena\n100\t90,00 zł\n250\tabc\n1 000\t1 200,50");
  await expect(dialog.locator("#add-item-rows tr")).toHaveCount(3);
  await expect(dialog.locator("#add-item-paste-info")).toContainText(
    "Pominięto wiersz z nagłówkami."
  );
  await expect(dialog.locator("#add-item-err-price-1")).toBeVisible();
  await dialog.locator("#add-item-price-1").fill("200");
  await next(dialog);
  await expect(dialog).toContainText(/1\s200,50 zł/);
  await dialog.getByRole("button", { name: "Wstecz" }).click();
  const many = Array.from({ length: 120 }, (_, i) => `${2000 + i}\t${3000 + i}`).join("\n");
  await paste(page, "#add-item-qty-2", many);
  await expect(dialog.locator("#add-item-rows tr")).toHaveCount(100);
  await expect(dialog.locator("#add-item-paste-info")).toContainText("nie wklejono 23");
});

test("arkusz ma nowszy cennik: nic nie zapisano, dane zostają po zamknięciu", async ({ page }) => {
  const gas = await installGasStub(page);
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki próbne", TIERS.slice(0, 2));
  await next(dialog);
  gas.revision = 7;
  await save(dialog);
  await expect(dialog).toContainText("Arkusz ma nowszą wersję cennika. Zamknij okno");
  await expect(page.locator("#btn-fetch-remote")).toHaveCSS("display", /^(?!none)/);
  expect((await readOffsetCatalog(page)).variants).toEqual([]);
  expect(gas.saves).toHaveLength(0);
  await dialog.getByRole("button", { name: "Zamknij okno" }).click();
  await expect(dialog).toHaveCount(0);
  await openWindow(page);
  await expect(dialog.locator("#add-item-name")).toHaveValue("Teczki próbne");
  await expect(dialog.locator("#add-item-price-1")).toHaveValue("180");
});

test("konflikt dopiero przy zapisie: komunikat panelu i lista wpisanych cen", async ({ page }) => {
  await installGasStub(page, { save: "conflict" });
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki próbne", TIERS.slice(0, 2));
  await next(dialog);
  await save(dialog);
  await expect(dialog).toContainText("W arkuszu istnieje nowszy cennik.");
  await expect(dialog).toContainText("180,00 zł");
  await expect(dialog.getByRole("button", { name: "Spróbuj ponownie" })).toHaveCount(0);
});

test("brak sieci: zapis lokalny, ponowienie tylko zapisuje; podwójny klik = jeden zapis", async ({
  page,
}) => {
  const gas = await installGasStub(page, { save: "network", saveDelayMs: 300 });
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki próbne", TIERS.slice(0, 2));
  await next(dialog);
  await dialog.getByRole("button", { name: "Zapisz w cenniku" }).dblclick();
  await page.keyboard.press("Escape");
  await expect(dialog).toContainText("Zapisane na tym komputerze, jeszcze nie w arkuszu.");
  const before = await readOffsetCatalog(page);
  expect(before.variants).toHaveLength(2);
  const sent = gas.saves.length;
  gas.save = "ok";
  await dialog.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(dialog).toContainText("✓ Zapisane.");
  expect(gas.saves).toHaveLength(sent + 1);
  expect(await readOffsetCatalog(page)).toEqual(before);
});

/** Druga karta przeglądarki: zmienia zapisany cennik i wysyła zdarzenie storage. */
const changeInOtherTab = (page: Page, edit: "drop-offset" | "dirty"): Promise<void> =>
  page.evaluate((mode) => {
    if (mode === "dirty") {
      localStorage.setItem("razdwa_config_dirty_at", "2026-01-01T00:00:00.000Z");
    } else {
      const all = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
      const prices = all.defaultPrices ?? all;
      for (const key of Object.keys(prices)) if (key.startsWith("offset-")) delete prices[key];
      localStorage.setItem("razdwa_prices", JSON.stringify(all));
      localStorage.setItem("razdwa_variants", "[]");
      localStorage.setItem("razdwa_price_subgroups", "{}");
    }
    window.dispatchEvent(new StorageEvent("storage", { key: "razdwa_prices" }));
  }, edit);

test("cennik podmieniony na drugiej karcie przed ponowieniem: sukces oznacza komplet cen", async ({
  page,
}) => {
  const gas = await installGasStub(page, { save: "network" });
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki próbne", TIERS.slice(0, 2));
  await next(dialog);
  await save(dialog);
  await expect(dialog).toContainText("jeszcze nie w arkuszu");
  await changeInOtherTab(page, "drop-offset");
  gas.save = "ok";
  await dialog.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(dialog).toContainText("✓ Zapisane. 2 ceny w OFFSET.");
  const catalog = await readOffsetCatalog(page);
  expect(Object.values(catalog.prices).sort()).toEqual([180, 90]);
  expect(catalog.variants).toHaveLength(2);
});

test("zmiana z drugiej karty przed zapisem jest najpierw pokazana", async ({ page }) => {
  const gas = await installGasStub(page);
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki próbne", TIERS.slice(0, 2));
  await next(dialog);
  await changeInOtherTab(page, "dirty");
  await save(dialog);
  await expect(dialog).toContainText("Cennik zmienił się w międzyczasie.");
  await expect(dialog).toContainText("Zapiszą się też wcześniejsze zmiany");
  expect(gas.saves).toHaveLength(0);
});

test("produkt usunięty na drugiej karcie: nic nie zapisano, nakłady zostają", async ({ page }) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  await addProduct(page, "Teczki próbne", TIERS.slice(0, 2));
  const dialog = await openWindow(page);
  await choose(dialog, "Nowe nakłady do produktu");
  await fillTiers(dialog, [["500", "300"]]);
  await next(dialog);
  await changeInOtherTab(page, "drop-offset");
  await save(dialog);
  await expect(dialog).toContainText("Tego produktu nie ma już w cenniku.");
  expect((await readOffsetCatalog(page)).variants).toEqual([]);
  await next(dialog);
  await expect(dialog.locator("#add-item-price-0")).toHaveValue("300");
});

test("wygasła sesja: okno się zamyka, zmiany zostają lokalnie", async ({ page }) => {
  await installGasStub(page, { save: "unauthorized" });
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki próbne", TIERS.slice(0, 2));
  await next(dialog);
  await save(dialog);
  await expect(dialog).toHaveCount(0);
  expect((await readOffsetCatalog(page)).variants).toHaveLength(2);
});

test("inne niezapisane zmiany są wymienione przed zapisem", async ({ page }) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  await page.locator("#category-tabs button", { hasText: "Banner" }).click();
  await page.locator("#prices-tbody input[data-field='unitPrice']").first().fill("77,77");
  await page.locator("#category-tabs button", { hasText: "OFFSET" }).click();
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki próbne", TIERS.slice(0, 2));
  await next(dialog);
  await expect(dialog.locator(".add-item-other li")).toHaveCount(1);
  await expect(dialog.locator(".add-item-other")).toContainText("77,77 zł");
});

test("sama klawiatura: od przycisku do zapisu, Esc pyta o niezapisane dane", async ({ page }) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  await page.locator("#btn-add-item").focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("dialog.add-item");
  await expect(dialog.locator("h2")).toBeFocused();
  await dialog.getByRole("button", { name: "Dalej" }).press("Enter");
  await expect(dialog.locator("h2")).toBeFocused();
  await dialog.locator("#add-item-name").focus();
  await page.keyboard.type("Teczki próbne");
  await dialog.locator("#add-item-qty-2").focus();
  await page.keyboard.type("100");
  await page.keyboard.press("Tab");
  await page.keyboard.type("90");
  await page.keyboard.press("Enter");
  await expect(dialog.locator("#add-item-qty-3")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toContainText("Masz niezapisane dane. Zamknąć okno?");
  await page.keyboard.press("Enter");
  await expect(dialog.locator("#add-item-name")).toHaveValue("Teczki próbne");
  await dialog.getByRole("button", { name: "Dalej" }).press("Enter");
  await dialog.getByRole("button", { name: "Zapisz w cenniku" }).press("Enter");
  await expect(dialog).toContainText("✓ Zapisane.");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#btn-add-item")).toBeFocused();
});

test("wyjście z widoku usuwa okno, a wpisane dane wracają", async ({ page }) => {
  await installGasStub(page);
  await openOffsetSettings(page);
  const dialog = await openWindow(page);
  await fillProduct(dialog, "Teczki próbne", TIERS.slice(0, 1));
  await page.evaluate(() => (window.location.hash = "#/offset"));
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => (window.location.hash = "#/ustawienia"));
  await page.locator("#category-tabs button", { hasText: "OFFSET" }).click();
  await openWindow(page);
  await expect(dialog.locator("#add-item-name")).toHaveValue("Teczki próbne");
});

for (const [width, height] of [
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [390, 844],
]) {
  test(`${width}×${height}: bez przewijania w bok, przyciski widoczne`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await installGasStub(page);
    await openOffsetSettings(page);
    const dialog = await openWindow(page);
    const check = async (): Promise<void> => {
      const fit = await dialog.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const body = node.querySelector(".add-item-body")!;
        const buttons = [...node.querySelectorAll(".add-item-footer button")].map((b) =>
          b.getBoundingClientRect()
        );
        return {
          width: box.width,
          height: box.height,
          sideways: body.scrollWidth - body.clientWidth,
          buttonsInside: buttons.every(
            (b) =>
              b.top >= 0 && b.bottom <= box.bottom && b.left >= box.left && b.right <= box.right
          ),
        };
      });
      expect(fit.width).toBeLessThanOrEqual(Math.min(760, width));
      expect(fit.height).toBeLessThanOrEqual(height * 0.9 + 1);
      expect(fit.sideways).toBeLessThanOrEqual(0);
      expect(fit.buttonsInside).toBe(true);
    };
    await check();
    await choose(dialog, "Produkt z tabelą nakładów");
    await dialog.locator("#add-item-name").fill("Teczki próbne z bardzo długą nazwą ".repeat(3));
    const rows = Array.from({ length: 15 }, (_, i) => `${(i + 1) * 100}\t${(i + 1) * 100000}`);
    await paste(page, "#add-item-qty-0", rows.join("\n"));
    await check();
    await next(dialog);
    await check();
  });
}
