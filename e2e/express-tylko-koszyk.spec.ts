import { test, expect, type Page } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";

/**
 * D-255: EXPRESS tylko w koszyku. Formularz zawsze pokazuje cenę bez EXPRESS (także przy
 * włączonym przełączniku), koszyk dolicza dopłatę, wyłączenie wraca do ceny z formularza,
 * wpisane dane zostają po przełączeniu. Koperty w Zaproszeniach nie podlegają EXPRESS.
 */

function parseZl(text: string | null): number {
  const m = (text ?? "").replace(/\s/g, "").match(/-?\d+(?:[.,]\d+)?/);
  return m ? parseFloat(m[0].replace(",", ".")) : NaN;
}
const round2 = (n: number): number => Math.round(n * 100) / 100;

test.beforeEach(async ({ page }) => {
  await blockReloads(page);
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );
});

const basket = async (page: Page): Promise<number> =>
  parseZl(await page.locator("#basketTotal").textContent());

async function firstOption(page: Page, selector: string): Promise<void> {
  const sel = page.locator(selector);
  await expect
    .poll(() =>
      sel.evaluate(
        (el) =>
          Array.from((el as HTMLSelectElement).options).filter((o) => o.value && !o.disabled).length
      )
    )
    .toBeGreaterThan(0);
  const value = await sel.evaluate(
    (el) =>
      Array.from((el as HTMLSelectElement).options).filter((o) => o.value && !o.disabled)[0].value
  );
  await sel.selectOption(value);
}

test("Banner: formularz bez EXPRESS, koszyk z EXPRESS, dane zostają, wyłączenie wraca", async ({
  page,
}) => {
  await page.goto("/#/banner");
  await page.locator("#globalExpress").check();
  await firstOption(page, "#b-material");
  await page.locator("#b-width").fill("100");
  await page.locator("#b-height").fill("100");
  await page.locator("#b-oczkowanie").check();
  const total = async (): Promise<number> =>
    parseZl(await page.locator("#b-total-price").textContent());
  await expect.poll(total).toBeGreaterThan(0);
  const form = await total();
  await expect(page.locator("#b-express-hint")).toBeHidden();
  await expect(page.locator("#b-breakdown-lines")).not.toContainText("EXPRESS");

  await page.click("#b-add-to-cart");
  await expect.poll(() => basket(page)).toBeCloseTo(round2(form * 1.2), 2);
  await expect(page.locator("#basketList .basketMeta").first()).toContainText("EXPRESS");

  // Przełączenie nie kasuje formularza i nie zmienia ceny w formularzu.
  await page.locator("#b-width").fill("120");
  await page.locator("#globalExpress").uncheck();
  await expect(page.locator("#b-width")).toHaveValue("120");
  await expect.poll(() => basket(page)).toBeCloseTo(form, 2);
  await expect(page.locator("#basketList .basketMeta").first()).not.toContainText("EXPRESS");
  await page.locator("#globalExpress").check();
  await expect(page.locator("#b-width")).toHaveValue("120");
  await expect.poll(() => basket(page)).toBeCloseTo(round2(form * 1.2), 2);
});

test("Introligatornia: gilotyna 100 — 7,00 → 8,40 → 7,00, nazwa z polskimi literami", async ({
  page,
}) => {
  await page.goto("/#/laminowanie");
  await page.locator("#globalExpress").check();
  await page.click('.lam-tab-btn[data-tab="introligatornia"]');
  await page.selectOption("#intro-service", "gilotyna");
  await page.fill("#intro-qty", "100");
  await expect(page.locator("#intro-total-price")).toContainText("7,00");
  await page.click("#intro-add-to-cart");
  await expect.poll(() => basket(page)).toBeCloseTo(8.4, 2);
  await expect(page.locator("#basketList")).toContainText("Cięcie na gilotynie");
  await expect(page.locator("#intro-qty")).toHaveValue("");
  await page.locator("#globalExpress").uncheck();
  await expect.poll(() => basket(page)).toBeCloseTo(7, 2);
});

test("Introligatornia: ilość 0 = brak ceny i zablokowany koszyk", async ({ page }) => {
  await page.goto("/#/laminowanie");
  await page.click('.lam-tab-btn[data-tab="introligatornia"]');
  await page.selectOption("#intro-service", "gilotyna");
  await page.fill("#intro-qty", "0");
  await expect(page.locator("#intro-add-to-cart")).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("#intro-result")).toBeHidden();
});

test("Zaproszenia z kopertami: EXPRESS nie mnoży kopert (150 → 160 → 150)", async ({ page }) => {
  await page.addInitScript(() => {
    const p = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
    p["koperty-a"] = 2;
    localStorage.setItem("razdwa_prices", JSON.stringify(p));
    localStorage.setItem("razdwa_prices_ts", String(Date.now()));
  });
  await page.goto("/#/zaproszenia-kreda");
  await page.locator("#globalExpress").check();
  await page.locator("#zapFormat").selectOption("A6");
  await page.locator("#zapSides").selectOption("1");
  await page.locator("#zapPaper").selectOption("kreda_200");
  await page.locator("#zapQty").fill("50");
  await page.locator("#zapEnvelopeEnabled").check();
  await page.locator("#zapEnvelopeType").selectOption("a");
  await page.locator("#zapEnvelopeQty").fill("50");
  const total = async (): Promise<number> =>
    parseZl(await page.locator("#resTotalPrice").textContent());
  await expect.poll(total).toBeGreaterThan(100);
  const form = await total();
  await expect(page.locator("#resExpressHint")).toBeHidden();
  await page.click("#addToCartBtn");
  await expect.poll(() => basket(page)).toBeCloseTo(round2((form - 100) * 1.2 + 100), 2);
  await page.locator("#globalExpress").uncheck();
  await expect.poll(() => basket(page)).toBeCloseTo(form, 2);
});
