import { test, expect, type Page } from "@playwright/test";
import {
  buildPriceMinimumVariant,
  priceMinimumRuleId,
  surchargeRateKey,
} from "../src/core/dynamicSurcharges";
import { composePriceMinimumMessage } from "../src/core/priceMinimum";
import { RECIPES } from "./minimumRecipes";
import { uploadA4Pdf } from "./minimumRecipes/recipesC";
import { waitForCadViewReady } from "./helpers/waitForViewReady";

/**
 * D-242: minimalna cena usługi we wszystkich kategoriach z kalkulatorem.
 * Reguła jest wstrzykiwana do localStorage (to samo, co utrwala „Zapisz cennik”),
 * a GAS jest zaślepiony — zero sieci do prawdziwego arkusza.
 */

const MSG = composePriceMinimumMessage("Zwiększ ilość lub rozmiar.");

function ruleSeed(categoryIds: string[], amount: number) {
  const variants = categoryIds.map((c) => buildPriceMinimumVariant(c, MSG));
  const prices: Record<string, number> = {};
  for (const c of categoryIds) prices[surchargeRateKey(priceMinimumRuleId(c))] = amount;
  return { variants, prices };
}

async function prepare(
  page: Page,
  seed?: {
    variants: unknown[];
    prices: Record<string, number>;
    subgroups?: Record<string, unknown>;
  }
): Promise<void> {
  await page.addInitScript((d) => {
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
    if (d) {
      const prevV = JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]");
      const prevP = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
      localStorage.setItem("razdwa_variants", JSON.stringify([...prevV, ...d.variants]));
      localStorage.setItem("razdwa_prices", JSON.stringify({ ...prevP, ...d.prices }));
      if (d.subgroups) localStorage.setItem("razdwa_price_subgroups", JSON.stringify(d.subgroups));
      localStorage.setItem("razdwa_prices_ts", String(Date.now()));
    }
  }, seed ?? null);
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

const SUBGROUP = "ZZZ-E2E-MinKarta";
const PREFIX = "offset-e2emin-";
const offsetVariant = (qty: number) => ({
  key: `${PREFIX}${qty}`,
  categoryId: "offset",
  subcategoryPrefix: PREFIX,
  subgroupLabel: SUBGROUP,
  label: `${qty} szt.`,
  legend: "",
  visibleInSettings: true,
  visibleInCalculator: true,
  sortOrder: 0,
  calcScheme: "interpolated",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
});
const subgroupsFor = (cat: string) => ({
  [cat]: { [PREFIX]: { label: SUBGROUP, sortOrder: 0 } },
});

const card = (page: Page) =>
  page
    .locator("h2", { hasText: SUBGROUP })
    .locator("xpath=following-sibling::div[contains(@class,'card')][1]");

test.describe("minimum: karta własnej podgrupy (obejście z audytu, fakt 2)", () => {
  test("karta za 5 zł przy regule 30 zł: komunikat, blokada, klik i Enter nic nie dodają", async ({
    page,
  }) => {
    const rule = ruleSeed(["offset"], 30);
    await prepare(page, {
      variants: [offsetVariant(10), ...rule.variants],
      prices: { [`${PREFIX}10`]: 5, ...rule.prices },
      subgroups: subgroupsFor("offset"),
    });
    await page.goto("/#/offset");
    const c = card(page);
    await expect(c).toBeVisible();
    await c.locator(".dyn-qty").fill("10");
    await expect(c.locator(".dyn-total")).toContainText("5,00");
    await expect(c.locator(".price-minimum-notice")).toHaveText(
      "⚠ Minimalna cena tej usługi to 30,00 zł. Zwiększ ilość lub rozmiar."
    );
    await expect(c.locator(".dyn-add")).toHaveAttribute("aria-disabled", "true");
    await c.locator(".dyn-add").click({ force: true });
    await c.locator(".dyn-qty").press("Enter");
    await expect(page.locator("#basketList .basketItem")).toHaveCount(0);
  });

  test("cena równa minimum przechodzi", async ({ page }) => {
    const rule = ruleSeed(["offset"], 5);
    await prepare(page, {
      variants: [offsetVariant(10), ...rule.variants],
      prices: { [`${PREFIX}10`]: 5, ...rule.prices },
      subgroups: subgroupsFor("offset"),
    });
    await page.goto("/#/offset");
    const c = card(page);
    await c.locator(".dyn-qty").fill("10");
    await expect(c.locator(".dyn-total")).toContainText("5,00");
    await expect(c.locator(".price-minimum-notice")).toHaveCount(0);
    await c.locator(".dyn-add").click();
    await expect(page.locator("#basketList .basketItem")).toHaveCount(1);
  });

  test("karta podgrupy w Wycinaniu folii podlega regule kategorii-rodzica", async ({ page }) => {
    const rule = ruleSeed(["wycinanie-folii"], 30);
    const v = {
      ...offsetVariant(10),
      categoryId: "wycinanie-folii",
      key: "wycinanie-folii-e2emin-10",
      subcategoryPrefix: "wycinanie-folii-e2emin-",
    };
    await prepare(page, {
      variants: [v, ...rule.variants],
      prices: { "wycinanie-folii-e2emin-10": 5, ...rule.prices },
      subgroups: {
        "wycinanie-folii": { "wycinanie-folii-e2emin-": { label: SUBGROUP, sortOrder: 0 } },
      },
    });
    await page.goto("/#/wycinanie-folii");
    const c = card(page);
    await expect(c).toBeVisible();
    await c.locator(".dyn-qty").fill("10");
    await expect(c.locator(".price-minimum-notice")).toHaveCount(1);
    await c.locator(".dyn-add").click({ force: true });
    await expect(page.locator("#basketList .basketItem")).toHaveCount(0);
  });
});

test("szybka zmiana pola + klik w jednym ticku nie dodaje poprzedniego wyniku", async ({
  page,
}) => {
  const rule = ruleSeed(["wycinanie-folii"], 30);
  await prepare(page, { variants: rule.variants, prices: rule.prices });
  await page.goto("/#/wycinanie-folii");
  await page.locator('.wf-foil-type[value="kolorowa"]').check();
  await page.locator("#wf-width").fill("500");
  await page.locator("#wf-height").fill("300");
  await expect(page.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "false");
  // Deterministycznie: zmiana pól i klik w tym samym zadaniu, przed upływem 120 ms autoCalc.
  await page.evaluate(() => {
    const w = document.querySelector<HTMLInputElement>("#wf-width")!;
    const h = document.querySelector<HTMLInputElement>("#wf-height")!;
    w.value = "300";
    w.dispatchEvent(new Event("input", { bubbles: true }));
    h.value = "20";
    h.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector<HTMLButtonElement>("#wf-add-to-cart")!.click();
  });
  await expect(page.locator("#basketList .basketItem")).toHaveCount(0);
  await expect(page.locator("#wfResult .price-minimum-notice")).toHaveCount(1);
});

// Widok podpina obsługę pól dopiero po montażu — bez tego pierwsze wpisy giną.
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
}

test("CAD Upload: dodatek 4 zł wchodzi mimo minimum druk-cad 30 zł, sam wydruk poniżej minimum nie", async ({
  page,
}) => {
  const rule = ruleSeed(["druk-cad"], 30);
  await prepare(page, {
    variants: rule.variants,
    prices: { "cad-klient-skladanie": 4, ...rule.prices },
  });
  await page.goto("/#/cad-upload");
  await waitForCadViewReady(page);
  const items = page.locator("#basketList .basketItem");

  await uploadA4Pdf(page);
  for (const button of ["#selectColor", "#selectBw"]) {
    await expect(page.locator(button)).toHaveAttribute("aria-disabled", "true");
    await page.locator(button).click({ force: true });
  }
  await expect(items).toHaveCount(0);

  await page.locator("#optKlientSkladanie").check();
  await page.locator("#cadUploadKlientSkladanieQty").fill("1");
  await expect(page.locator("#cad-upload-klient-skladanie-price")).toContainText("4,00");
  await page.locator("#cadUploadKlientSkladanieAdd").click();
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText("4,00");

  await page.locator("#optNieformatoweSkladanie").check();
  await page.locator("#cadUploadNieformatoweSkladanieQty").fill("2");
  await page.locator("#cadUploadNieformatoweSkladanieAdd").click();
  await expect(items).toHaveCount(2);

  await page.locator("#optPaskiWzmacniajace").check();
  await page.locator("#cadUploadPaskiWzmacniajaceQty").fill("10");
  await page.locator("#cadUploadPaskiWzmacniajaceAdd").click();
  await expect(items).toHaveCount(3);

  await expect(page.locator("#selectColor")).toHaveAttribute("aria-disabled", "true");
  await page.locator("#selectColor").click({ force: true });
  await expect(items).toHaveCount(3);
});

// Tabela: KAŻDY formularz z kalkulatorem (przepisy w e2e/minimumRecipes). Bez reguły
// przycisk musi być aktywny (test nie może być pusty); z regułą 99 999 zł (powyżej każdej
// ceny): blokada, komunikat, klik i Enter nic nie dodają — także z EXPRESS.
for (const recipe of RECIPES) {
  test(`minimum 99 999 zł: ${recipe.name}`, async ({ browser }) => {
    const baseCtx = await browser.newContext();
    const base = await baseCtx.newPage();
    await prepare(base);
    await base.goto(`/#/${recipe.route}`);
    await settle(base);
    await recipe.prepare(base);
    await expect(base.locator(recipe.addButton)).toHaveAttribute("aria-disabled", /false|^$/);
    await baseCtx.close();

    for (const express of [false, true]) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await prepare(page, ruleSeed(recipe.ruleCategories, 99999));
      await page.goto(`/#/${recipe.route}`);
      await settle(page);
      if (express) {
        // Przełączenie EXPRESS montuje widok od nowa — wpisy sprzed remontu giną.
        await page.locator("#globalExpress").check();
        await settle(page);
      }
      await recipe.prepare(page);
      const btn = page.locator(recipe.addButton);
      await expect(btn).toHaveAttribute("aria-disabled", "true");
      const scope = recipe.noticeScope ? page.locator(recipe.noticeScope) : page;
      await expect(scope.locator(".price-minimum-notice").first()).toBeVisible();
      await btn.click({ force: true });
      await btn.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#basketList .basketItem")).toHaveCount(0);
      expect(errors).toEqual([]);
      await ctx.close();
    }
  });
}
