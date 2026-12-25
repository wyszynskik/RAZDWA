import { test, expect, type Page } from "@playwright/test";
import { waitForCadViewReady } from "./helpers/waitForViewReady";

/**
 * D-251: format CAD dodany w Ustawieniach („Rolka 1372”, szerokość 1372 mm,
 * długość 1000 mm, tylko kolor za metr) jest rozpoznawany przy wgrywaniu plików
 * w CAD Upload. Plik niepasujący (A1) kosztuje tyle co przed dodaniem; po
 * usunięciu formatu plik 1372 × 2000 liczy się jak dziś (Rolka 1067).
 * Ceny w teście są zmyślone.
 */

const MM_TO_PT = 72 / 25.4;

async function neutralizeReloadTriggers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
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
    window.location.reload = () => {};
  });
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

let uploadCounter = 0;

async function makePdf(name: string, widthMm: number, heightMm: number) {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.addPage([widthMm * MM_TO_PT, heightMm * MM_TO_PT]);
  const bytes = await doc.save();
  // Unikalna nazwa przy każdym wgraniu: widok pamięta pliki między przejściami.
  uploadCounter += 1;
  return {
    name: `${uploadCounter}-${name}`,
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  };
}

async function openSettings(page: Page): Promise<void> {
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.evaluate(() => {
    document.querySelectorAll<HTMLDetailsElement>("#add-cad-format-group").forEach((d) => {
      d.open = true;
    });
  });
}

async function uploadAndReadRow(
  page: Page,
  make: () => Promise<Awaited<ReturnType<typeof makePdf>>>
) {
  const file = await make();
  await page.goto("/#/cad-upload");
  await waitForCadViewReady(page);
  await page.setInputFiles("#cadFileInput", [file]);
  const row = page.locator("#results-body tr[data-file-id]", { hasText: file.name });
  await expect(row).toBeVisible();
  return row;
}

const colorText = (row: ReturnType<Page["locator"]>) =>
  row.locator(".cad-price-line", { hasText: "Kolor" }).locator("strong").innerText();
const bwText = (row: ReturnType<Page["locator"]>) =>
  row.locator(".cad-price-line", { hasText: "Cz-B" }).locator("strong").innerText();

test("CAD Upload: format dodany w Ustawieniach rozpoznaje plik, A1 bez zmian, usunięcie przywraca stan", async ({
  page,
}) => {
  await neutralizeReloadTriggers(page);

  const rolka = () => makePdf("rolka-1372x2000.pdf", 1372, 2000);
  const a1 = () => makePdf("a1.pdf", 594, 841);

  // Stan przed dodaniem formatu.
  const a1Before = await colorText(await uploadAndReadRow(page, a1));
  const rolkaRowBefore = await uploadAndReadRow(page, rolka);
  await expect(rolkaRowBefore.locator(".cad-size-main")).toContainText("Rolka 1067");
  const rolkaColorBefore = await colorText(rolkaRowBefore);

  // Dodanie formatu: szerokość 1372, długość 1000, tylko kolor za metr.
  await openSettings(page);
  await page.fill("#new-cad-format-name", "Rolka 1372");
  await page.fill("#new-cad-format-base-width", "1372");
  await page.fill("#new-cad-format-base-length", "1000");
  await page.fill("#new-cad-format-color-mb", "20");
  await page.click("#btn-add-cad-format");
  await expect(page.locator("#save-msg")).toContainText("Dodano format CAD");
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();

  // Plik 1372 × 2000: nazwa, cena za 2 m, tryb Cz-B „—”, składanie niedostępne.
  const row = await uploadAndReadRow(page, rolka);
  await expect(row.locator(".cad-size-main")).toContainText("Rolka 1372");
  await expect(row.locator(".cad-price-line", { hasText: "Kolor" })).toContainText("40,00");
  expect((await bwText(row)).trim()).toBe("—");
  await expect(row.locator(".fold-check")).toBeDisabled();
  await expect(page.locator("#cad-upload-legend")).toContainText("Rolka 1372");

  // Plik A1 kosztuje tyle co przed dodaniem formatu.
  expect(await colorText(await uploadAndReadRow(page, a1))).toBe(a1Before);

  // Usunięcie formatu przywraca dzisiejsze liczenie (i usuwa szerokość z cennika).
  await openSettings(page);
  await page.selectOption("#delete-cad-format-select", "rolka-1372");
  page.once("dialog", (dialog) => dialog.accept());
  await page.click("#btn-delete-cad-format");
  await page.click("#btn-save");
  await expect(page.locator("#save-msg")).toBeVisible();
  const prices = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}")
  );
  expect(Object.keys(prices).filter((k) => k.includes("rolka-1372"))).toEqual([]);

  const rowAfter = await uploadAndReadRow(page, rolka);
  await expect(rowAfter.locator(".cad-size-main")).toContainText("Rolka 1067");
  expect(await colorText(rowAfter)).toBe(rolkaColorBefore);
});
