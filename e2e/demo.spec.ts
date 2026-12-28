import { test, expect, type Page } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";

const DEMO_URL = "http://localhost:8082/";

/** Każde żądanie poza localhost to potencjalny wyciek z publicznego demo. */
function trackExternalRequests(page: Page): string[] {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.hostname !== "localhost") external.push(url.href);
  });
  return external;
}

async function addBannerAndSend(page: Page): Promise<void> {
  await page.goto(`${DEMO_URL}#/banner`);
  await page.fill("#b-width", "200");
  await page.fill("#b-height", "100");
  await expect(page.locator("#b-add-to-cart")).not.toHaveAttribute("aria-disabled", "true");
  await page.click("#b-add-to-cart");
  await expect(page.locator("#basketList .basketItem")).toHaveCount(1);
  await page.fill("#custName", "Jan Testowy");
  await page.fill("#custPhone", "600100200");
  await page.fill("#custEmail", "jan@example.com");
  await page.fill("#custAddedBy", "Test");
  await page.click("#sendBtn2");
}

test.describe("Demo sprzedażowe", () => {
  test.beforeEach(async ({ page }) => blockReloads(page));

  test("pokazuje fikcyjną drukarnię i fikcyjne ceny", async ({ page }) => {
    await page.goto(DEMO_URL);
    await expect(page.getByRole("region", { name: "Informacja o wersji demo" })).toContainText(
      "Wersja demo"
    );
    await expect(page.locator("body")).not.toContainText("Raz Dwa");

    await page.goto(`${DEMO_URL}#/druk-a4-a3-skan`);
    // Cennik bazowy ma dla 1–5 stron cz-b A4 stawkę 0,90 zł, demo wymyśloną 0,70 zł.
    const firstRow = page.locator("tr", { hasText: "1-5 str." }).first();
    await expect(firstRow).toContainText("0,70");
    await expect(firstRow).not.toContainText("0,90");
  });

  test("panel cen otwiera się bez PIN-u, a zmiana ceny zostaje w przeglądarce", async ({
    page,
  }) => {
    const external = trackExternalRequests(page);
    await page.goto(`${DEMO_URL}#/ustawienia`);
    await expect(page.locator("#btn-save")).toBeVisible();
    await expect(page.locator("#gatePin")).toHaveCount(0);
    await page.locator("#btn-save").click();
    await expect(page.getByText("Cennik zapisany w tej przeglądarce (wersja demo).")).toBeVisible();
    expect(external).toEqual([]);
  });

  test("wysłanie zamówienia nie wychodzi poza przeglądarkę", async ({ page }) => {
    const external = trackExternalRequests(page);
    // Podrzucony adres arkusza w localStorage nie może uruchomić wysyłki.
    await page.addInitScript(() => {
      localStorage.setItem(
        "razdwa_order_export_config",
        JSON.stringify({
          appsScriptUrl: "https://script.google.com/macros/s/OBCY/exec",
          enabled: true,
        })
      );
    });
    await addBannerAndSend(page);
    await expect(page.getByText("Demo: tak wygląda wysłane zamówienie").first()).toBeVisible();
    expect(external).toEqual([]);
  });
});
