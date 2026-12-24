import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";
import { toggleExpressAndWaitForRemount } from "./helpers/expressRemount";

/**
 * D-249: spójne ceny — Ulotki (interpolacja), Bindowanie plastik (wiersz = kartki,
 * kolumna = sztuki), ostrzeżenie o progu w Ustawieniach (kreator i „Zapisz cennik”),
 * EXPRESS z dopłatą stałą: formularz = włączenie w koszyku, wyłączenie = kwota bez
 * EXPRESS. Mock GAS skopiowany z surcharge-amount.spec.ts (16 kolumn, catalog.save).
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-spojne-ceny/exec";
const SURCHARGE_ID = "przygotowanie-napisu-do-wycinania";
const VARIANT_KEY = `__surcharge__${SURCHARGE_ID}`;

const VARIANTS_HEADERS_16 = [
  "key",
  "categoryId",
  "subcategoryPrefix",
  "subgroupLabel",
  "label",
  "legend",
  "visibleInSettings",
  "visibleInCalculator",
  "sortOrder",
  "createdAt",
  "updatedAt",
  "subgroupSortOrder",
  "calcScheme",
  "materialSizeOptions",
  "priceFormula",
  "materialPriceFormula",
];

interface GasState {
  revision: number;
  prices: Record<string, number>;
  variants: Array<Record<string, unknown>>;
  saveMode: "ok" | "revision_conflict";
  lastSavePayload: { variants?: unknown; prices?: unknown } | null;
}

function makeState(): GasState {
  return { revision: 5, prices: {}, variants: [], saveMode: "ok", lastSavePayload: null };
}

function truncateTo16(variant: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const header of VARIANTS_HEADERS_16) {
    if (header in variant) out[header] = variant[header];
  }
  return out;
}

async function installGasMock(
  context: BrowserContext,
  state: GasState,
  admin: boolean
): Promise<void> {
  await context.addInitScript(
    ({ url, isAdmin }) => {
      localStorage.setItem(
        "razdwa_order_export_config",
        JSON.stringify({ appsScriptUrl: url, enabled: true, timeoutMs: 5000 })
      );
      if (isAdmin) {
        localStorage.setItem("razdwa_catalog_revision", "5");
        sessionStorage.setItem("razdwa_pin_auth", "1");
        sessionStorage.setItem("adminSessionToken", "e2e-test-token");
        const pinned = new Set(["adminSessionToken", "razdwa_pin_auth"]);
        const originalRemoveItem = Storage.prototype.removeItem;
        Storage.prototype.removeItem = function (key: string): void {
          if (pinned.has(key)) return;
          originalRemoveItem.call(this, key);
        };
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
      window.location.reload = () => {};
    },
    { url: GAS_URL, isAdmin: admin }
  );

  await context.route(/script\.google\.com.*action=getRevision/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        catalogRevision: state.revision,
        catalogUpdatedAt: "2026-01-01T00:00:00.000Z",
      }),
    })
  );
  await context.route(/script\.google\.com.*action=getState/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        prices: state.prices,
        variants: state.variants,
        catalogRevision: state.revision,
        catalogUpdatedAt: "2026-01-01T00:00:00.000Z",
      }),
    })
  );
  await context.route(/script\.google\.com/, (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    let body: Record<string, unknown> | null = null;
    try {
      body = JSON.parse(req.postData() ?? "null");
    } catch {
      body = null;
    }
    if (body?.action === "verifyPin") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, token: "e2e-test-token" }),
      });
    }
    if (!body || body.type !== "catalog.save") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, processed: [], syncedAt: new Date().toISOString() }),
      });
    }
    state.lastSavePayload = body as GasState["lastSavePayload"];
    if (state.saveMode === "revision_conflict") {
      state.revision += 4;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: "revision_conflict",
          catalogRevision: state.revision,
          catalogUpdatedAt: new Date().toISOString(),
          message: "e2e: revision conflict",
        }),
      });
    }
    const incoming = Array.isArray(body.variants)
      ? (body.variants as Array<Record<string, unknown>>)
      : [];
    state.variants = incoming.map(truncateTo16);
    state.prices =
      body.prices && typeof body.prices === "object" ? (body.prices as Record<string, number>) : {};
    state.revision += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        catalogRevision: state.revision,
        catalogUpdatedAt: new Date().toISOString(),
      }),
    });
  });
}

const NAME = "Przygotowanie napisu do wycinania";

function parseZl(text: string | null): number {
  return Number.parseFloat((text ?? "").replace(/[\s ]/g, "").replace(",", ".").replace("zł", ""));
}

async function newAdminPage(
  browser: Browser,
  state: GasState
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext();
  await installGasMock(context, state, true);
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  return { page, context };
}

test("Ulotki A4: 60 szt. jednostronne = 145,40; 700 szt. dwustronne = 999,60", async ({ page }) => {
  await blockReloads(page);
  await page.goto("/#/ulotki-cyfrowe");
  await page.selectOption("#u-format", "A4");
  await page.selectOption("#u-qty", "60");
  await expect(page.locator("#u-total-price")).toContainText("145,40");
  await page.check('input[name="sides"][value="dwustronne"]');
  await page.selectOption("#u-qty", "700");
  await expect(page.locator("#u-total-price")).toContainText("999,60");
});

test("Bindowanie plastik (spirala): 51 szt. × 10 kartek = 255,00; 1 szt. × 60 kartek = 9,00", async ({
  page,
}) => {
  await blockReloads(page);
  await page.goto("/#/laminowanie");
  await page.click('.lam-tab-btn[data-tab="bindowanie"]');
  await page.fill("#bind-qty", "51");
  await page.fill("#bind-pages", "10");
  await expect(page.locator("#bind-total-price")).toContainText("255,00");
  await page.fill("#bind-qty", "1");
  await page.fill("#bind-pages", "60");
  await expect(page.locator("#bind-total-price")).toContainText("9,00");
});

test("Ustawienia: ostrzeżenie o progu tańszym od mniejszej ilości — kreator i „Zapisz cennik”, bez blokady", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  const page = admin.page;
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await page.selectOption("#new-price-category", "ulotki");
  await page.selectOption("#new-price-prefix", "ulotki-jed-a5-");

  // Kreator: 55 szt. za 1 zł jest tańsze niż 50 szt. → ostrzeżenie, ale wariant dodany.
  await page.fill("#new-price-qty", "55");
  await page.fill("#new-price-value", "1");
  await page.click("#btn-add-row");
  await expect(page.locator('tbody tr[data-key="ulotki-jed-a5-55"]')).toHaveCount(1);
  await expect(page.locator("#save-msg")).toContainText(
    "Sprawdź: 55 szt. kosztuje mniej (1,00 zł)"
  );

  // „Zapisz cennik”: zapis przechodzi, a komunikat zawiera ostrzeżenie.
  await page.click("#btn-save");
  await expect
    .poll(async () => (await page.locator("#save-msg").textContent()) ?? "")
    .toContain("Zapisano. Sprawdź: 55 szt. kosztuje mniej (1,00 zł)");
  expect(state.prices["ulotki-jed-a5-55"]).toBe(1);

  // Zapis bez zmian — ostrzeżenie nie wraca.
  await page.click("#btn-save");
  await expect
    .poll(async () => (await page.locator("#save-msg").textContent()) ?? "")
    .toContain("Cennik zapisany");
  await expect(page.locator("#save-msg")).not.toContainText("Sprawdź");
  await admin.context.close();
});

test("EXPRESS z dopłatą stałą: formularz = włączenie w koszyku, wyłączenie = kwota bez EXPRESS", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await admin.page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  await admin.page.check('input[name="new-surcharge-kind"][value="amount"]');
  await admin.page.fill("#new-surcharge-name", NAME);
  await admin.page.fill("#new-surcharge-default", "20");
  await admin.page.fill("#new-surcharge-min", "20");
  await admin.page.fill("#new-surcharge-max", "50");
  await admin.page.locator("#new-surcharge-category-picker").evaluate((element) => {
    (element as HTMLDetailsElement).open = true;
  });
  await admin.page.check('.new-surcharge-category[value="wycinanie-folii"]');
  await admin.page.click("#btn-add-surcharge");
  await admin.page.click("#btn-save");
  await expect
    .poll(() => state.variants.some((v) => String(v.key).startsWith("__surcharge__")))
    .toBe(true);
  await admin.context.close();

  const context = await browser.newContext();
  await installGasMock(context, state, false);
  const page = await context.newPage();
  await page.goto("/#/wycinanie-folii");
  await page.locator('.wf-foil-type[value="kolorowa"]').check();
  await page.locator("#wf-width").fill("1000");
  await page.locator("#wf-height").fill("200");
  const total = async (): Promise<number> => parseZl(await page.locator("#wf-total").textContent());
  await expect.poll(total).toBeGreaterThan(0);
  const base = await total();
  await page.locator("#wf-surcharges .dyn-surcharge-check").check();
  await expect.poll(total).toBeCloseTo(base + 20, 2);
  const noExpress = base + 20;
  await page.click("#wf-add-to-cart");
  const basket = async (): Promise<number> =>
    parseZl(await page.locator("#basketTotal").textContent());
  await expect.poll(basket).toBeCloseTo(noExpress, 2);

  // Włączenie EXPRESS w koszyku: (baza + 20) × 1,2.
  await toggleExpressAndWaitForRemount(page, true, "#wf-width");
  await expect.poll(basket).toBeCloseTo(noExpress * 1.2, 2);
  const basketExpress = await basket();

  // Formularz z włączonym EXPRESS (po przemontowaniu widoku wpisujemy dane od nowa) = koszyk.
  await page.locator('.wf-foil-type[value="kolorowa"]').check();
  await page.locator("#wf-width").fill("1000");
  await page.locator("#wf-height").fill("200");
  await page.locator("#wf-surcharges .dyn-surcharge-check").check();
  await expect.poll(total).toBeCloseTo(basketExpress, 2);

  // Wyłączenie EXPRESS w koszyku: kwota bez EXPRESS.
  await page.locator("#globalExpress").uncheck();
  await expect.poll(basket).toBeCloseTo(noExpress, 2);
  await context.close();
});
