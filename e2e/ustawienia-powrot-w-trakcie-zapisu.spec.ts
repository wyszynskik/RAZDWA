import { test, expect } from "@playwright/test";
import { prepareKreator } from "./helpers/kreatorPrepare";
import { installGasStub } from "./helpers/gasStub";
import { openOffsetSettings, openWindow } from "./helpers/addItemWindow";

/** D-253: zapis zaczęty przed wyjściem z Ustawień nie przejmuje zakładek nowego widoku. */
test("Powrót do Ustawień przed końcem zapisu: zakładki i okno działają", async ({ page }) => {
  await prepareKreator(page);
  const gas = await installGasStub(page);
  // Wolna baza przeglądarki: przerysowanie po zapisie wypada już po powrocie do widoku.
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    const onsuccess = Object.getOwnPropertyDescriptor(IDBRequest.prototype, "onsuccess")!;
    IDBFactory.prototype.open = function (...args: Parameters<IDBFactory["open"]>) {
      const request = open.apply(this, args);
      if (!(window as any).__slowDb) return request;
      Object.defineProperty(request, "onsuccess", {
        set(fn: (event: Event) => void) {
          onsuccess.set!.call(request, (event: Event) =>
            setTimeout(() => fn.call(request, event), 2000)
          );
        },
      });
      return request;
    };
  });
  await openOffsetSettings(page);
  await page.evaluate(() => ((window as any).__slowDb = true));
  await page.click("#btn-save");
  await page.evaluate(() => (window.location.hash = "#/"));
  await expect(page.locator("#btn-save")).toHaveCount(0);
  await page.evaluate(() => (window.location.hash = "#/ustawienia"));
  await expect(page.locator("#category-tabs button").first()).toBeVisible();
  expect(gas.saves).toHaveLength(0);
  await expect.poll(() => gas.saves.length).toBe(1);

  await page.locator("#category-tabs button", { hasText: "OFFSET" }).click();
  await expect(page.locator("#active-category-label")).toContainText("OFFSET");
  const dialog = await openWindow(page);
  await expect(dialog).toContainText("OFFSET");
});
