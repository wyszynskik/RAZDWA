import { test, expect, type Page } from "@playwright/test";
import { openExtraFields } from "./helpers/kreatorPrepare";

/**
 * OFFSET — nowa, pusta kategoria (D-220) renderowana przez GENERYCZNY mechanizm
 * podgrup. E2E w izolowanym środowisku Playwright, z zaślepionym Apps Script —
 * zero sieci do prawdziwego arkusza. Uruchamiane WYŁĄCZNIE w tymczasowym
 * worktree.
 */

const SUBGROUP_NAME = "ZZZ-E2E-OffsetDruk";
const PREFIX = "offset-e2edruk-";

function offsetVariant(qty: number) {
  return {
    key: `${PREFIX}${qty}`,
    categoryId: "offset",
    subcategoryPrefix: PREFIX,
    subgroupLabel: SUBGROUP_NAME,
    label: `${qty} szt.`,
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    calcScheme: "interpolated",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

async function seedAdminSession(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
  });
}

async function neutralizeReloadTriggers(page: Page): Promise<void> {
  await page.addInitScript(() => {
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
    // Blokuje auto-reload aplikacji; Playwrightowy page.reload() działa niezależnie.
    window.location.reload = () => {};
  });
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

/** Seed stanu cennika w localStorage (to samo, co utrwala „Zapisz cennik"). */
async function seedCatalog(
  page: Page,
  data: { variants: unknown[]; prices: Record<string, number> }
): Promise<void> {
  await page.addInitScript((d) => {
    localStorage.setItem("razdwa_variants", JSON.stringify(d.variants));
    localStorage.setItem("razdwa_prices", JSON.stringify(d.prices));
    localStorage.setItem(
      "razdwa_price_subgroups",
      JSON.stringify({
        offset: { "offset-e2edruk-": { label: "ZZZ-E2E-OffsetDruk", sortOrder: 0 } },
      })
    );
    localStorage.setItem("razdwa_prices_ts", String(Date.now()));
  }, data);
}

function offsetCard(page: Page) {
  return page
    .locator("h2", { hasText: SUBGROUP_NAME })
    .locator("xpath=following-sibling::div[contains(@class,'card')][1]");
}

async function fillQtyUntilPrice(page: Page, qty: string, expected: string): Promise<void> {
  const card = offsetCard(page);
  await expect(async () => {
    await card.locator(".dyn-qty").fill(qty);
    await expect(card.locator(".dyn-total")).toContainText(expected, { timeout: 1000 });
  }).toPass({ timeout: 8000 });
}

test.describe("OFFSET — pusta kategoria z kreatora (D-220)", () => {
  test("pusty stan #/offset: kafel + sidebar prowadzą do widoku bez błędów konsoli", async ({
    page,
  }) => {
    await neutralizeReloadTriggers(page);
    await stubAppsScript(page);
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err)));

    await page.goto("/#/");
    // Kafel strony głównej i link w sidebarze istnieją i wskazują #/offset.
    await expect(page.locator('a.home-mini-tile[href="#/offset"]')).toHaveCount(1);
    await expect(page.locator('.category-nav-button[href="#/offset"]')).toHaveCount(1);

    await page.locator('a.home-mini-tile[href="#/offset"]').click();
    await expect(page.locator("h2", { hasText: "OFFSET" })).toBeVisible();
    await expect(page.locator(".offset-empty-state")).toBeVisible();
    await expect(page.locator(".dyn-qty")).toHaveCount(0);

    expect(consoleErrors, `Błędy w konsoli:\n${consoleErrors.join("\n")}`).toEqual([]);
  });

  test("dodanie pozycji w Ustawieniach → zapis → PRZEŁADOWANIE → #/offset pokazuje kartę i dodaje do koszyka", async ({
    page,
  }) => {
    await neutralizeReloadTriggers(page);
    await stubAppsScript(page);
    await seedAdminSession(page);

    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", "offset");
    await page.selectOption("#new-price-prefix", { label: "Nowa, niezależna podkategoria…" });
    await page.fill("#new-price-subgroup", SUBGROUP_NAME);
    const materialField = page.locator("#new-subgroup-material");
    if (await materialField.isVisible().catch(() => false)) {
      await materialField.fill("");
      await page.locator("#new-subgroup-size").fill("");
    }
    await openExtraFields(page);
    await page.fill("#new-price-label", "10 szt.");
    await page.fill("#new-price-qty", "10");
    await page.fill("#new-price-value", "100");
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const created = await page.evaluate(() =>
      (JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]") as any[]).filter(
        (v) => v.subgroupLabel === "ZZZ-E2E-OffsetDruk"
      )
    );
    expect(created.length).toBe(1);
    expect(created[0].categoryId).toBe("offset");
    expect(created[0].key.startsWith("offset-")).toBe(true);
    expect(created[0].key.endsWith("-10")).toBe(true);

    // Realne przeładowanie strony kalkulatora (nie sama zmiana hasha).
    await page.goto("/#/offset");
    await page.reload();
    await expect(page.locator("h2", { hasText: SUBGROUP_NAME })).toBeVisible();
    await expect(page.locator(".offset-empty-state")).toBeHidden();

    await fillQtyUntilPrice(page, "10", "100");
    await offsetCard(page).locator(".dyn-add").click();
    await expect(page.locator("#basketList .basketItem")).toHaveCount(1);
  });

  test("D-102: karta z jednym progiem 10 — ilość spoza progu daje „—” i blokadę koszyka", async ({
    page,
  }) => {
    await neutralizeReloadTriggers(page);
    await stubAppsScript(page);
    await seedCatalog(page, {
      variants: [offsetVariant(10)],
      prices: { "offset-e2edruk-10": 100 },
    });

    await page.goto("/#/offset");
    await expect(page.locator("h2", { hasText: SUBGROUP_NAME })).toBeVisible();

    const card = offsetCard(page);
    await card.locator(".dyn-qty").fill("5");
    await expect(card.locator(".dyn-no-price-message")).toBeVisible();
    await expect(card.locator(".dyn-add")).toBeDisabled();
  });

  test("świeży klient: warianty z arkusza (getState) renderują kartę, pusty stan znika (bez nasłuchu w widoku)", async ({
    browser,
  }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await neutralizeReloadTriggers(page);
    // Mock getState: klient bez localStorage dostaje wariant offsetu z „arkusza”.
    await page.route(/script\.google\.com/, (route) => {
      const url = route.request().url();
      if (route.request().method() === "GET" && url.includes("action=getState")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            prices: { "offset-e2edruk-10": 100 },
            variants: [offsetVariant(10)],
            priceSubgroups: {
              offset: { "offset-e2edruk-": { label: "ZZZ-E2E-OffsetDruk", sortOrder: 0 } },
            },
            catalogRevision: 1,
            catalogUpdatedAt: new Date().toISOString(),
          }),
        });
      }
      if (route.request().method() === "GET" && url.includes("action=getRevision")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ catalogRevision: 1 }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, message: "e2e: zapis zablokowany" }),
      });
    });

    await page.goto("/#/offset");
    // Karta pojawia się po asynchronicznym getState → auto-apply → prices-updated
    // → router.mountDynamicSubgroupsFor; komunikat pustego stanu ma zniknąć (CSS).
    await expect(page.locator("h2", { hasText: SUBGROUP_NAME })).toBeVisible({ timeout: 15000 });
    await expect(page.locator(".offset-empty-state")).toBeHidden();
    await ctx.close();
  });

  test("D-113: dopłata globalna przypisana do OFFSET zmienia cenę i widnieje w koszyku", async ({
    page,
  }) => {
    await neutralizeReloadTriggers(page);
    await stubAppsScript(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "razdwa_variants",
        JSON.stringify([
          {
            key: "offset-e2edruk-10",
            categoryId: "offset",
            subcategoryPrefix: "offset-e2edruk-",
            subgroupLabel: "ZZZ-E2E-OffsetDruk",
            label: "10 szt.",
            legend: "",
            visibleInSettings: true,
            visibleInCalculator: true,
            sortOrder: 0,
            calcScheme: "interpolated",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          {
            key: "__surcharge__offtest",
            categoryId: "modifiers",
            subcategoryPrefix: "__surcharge__",
            subgroupLabel: "",
            label: "Dopłata offset E2E",
            legend: "",
            visibleInSettings: true,
            visibleInCalculator: true,
            sortOrder: 0,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
            appliesToCategoryIds: ["offset"],
          },
        ])
      );
      localStorage.setItem(
        "razdwa_prices",
        JSON.stringify({ "offset-e2edruk-10": 100, "modifier-dyn-offtest": 0.25 })
      );
      localStorage.setItem(
        "razdwa_price_subgroups",
        JSON.stringify({
          offset: { "offset-e2edruk-": { label: "ZZZ-E2E-OffsetDruk", sortOrder: 0 } },
        })
      );
      localStorage.setItem("razdwa_prices_ts", String(Date.now()));
    });

    await page.goto("/#/offset");
    await expect(page.locator("h2", { hasText: SUBGROUP_NAME })).toBeVisible();

    // Dopłata jest oferowana na karcie offsetu (picker/karta czyta offset).
    const surchargeCheck = offsetCard(page).locator(
      '.dyn-surcharge-check[data-surcharge-id="offtest"]'
    );
    await expect(surchargeCheck).toHaveCount(1);

    await fillQtyUntilPrice(page, "10", "100");
    await surchargeCheck.check();
    // 100 + 25% = 125 (baza → dopłata, D-113).
    await expect(offsetCard(page).locator(".dyn-total")).toContainText("125");

    await offsetCard(page).locator(".dyn-add").click();
    const meta = page.locator("#basketList .basketItem").first().locator(".basketMeta");
    await expect(meta).toContainText("Dopłata offset E2E");
  });
});
