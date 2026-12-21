import { test, expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * D-235: dopłata „+zł kwota wpisywana (min–max)” — dodanie w Ustawieniach, round-trip
 * 16 kolumn GAS (zakres w legend), karta w Wycinaniu z folii, stan błędu, koszyk,
 * edycja i ✕. Mock obcina każdy wariant do 16 pól z VARIANTS_HEADERS (gas/Code.gs).
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-surcharge-amount/exec";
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

async function addAmountViaUi(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  await page.check('input[name="new-surcharge-kind"][value="amount"]');
  await page.fill("#new-surcharge-name", NAME);
  await page.fill("#new-surcharge-default", "20");
  await page.fill("#new-surcharge-min", "20");
  await page.fill("#new-surcharge-max", "50");
  await page.locator("#new-surcharge-category-picker").evaluate((element) => {
    (element as HTMLDetailsElement).open = true;
  });
  await page.check('.new-surcharge-category[value="wycinanie-folii"]');
  await page.click("#btn-add-surcharge");
}

const listRowOf = (page: Page) =>
  page.locator("#surcharge-list .surcharge-list-row", { hasText: NAME });

async function totalZl(page: Page): Promise<number> {
  const text = (await page.locator("#wf-total").textContent()) ?? "";
  return Number.parseFloat(text.replace(/[\s ]/g, "").replace(",", ".").replace("zł", ""));
}

async function openWf(page: Page): Promise<void> {
  await page.goto("/#/wycinanie-folii");
  await page.locator('.wf-foil-type[value="kolorowa"]').check();
  await page.locator("#wf-width").fill("1000");
  await page.locator("#wf-height").fill("200");
  await expect.poll(() => totalZl(page)).toBeGreaterThan(0);
}

async function newAdminPage(
  browser: import("@playwright/test").Browser,
  state: GasState
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext();
  await installGasMock(context, state, true);
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  return { page, context };
}

test("kwota wpisywana: dodaj → Zapisz (16 kolumn) → nowy kontekst: 20 / 35 / 60 (błąd) / koszyk", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addAmountViaUi(admin.page);
  await expect(listRowOf(admin.page)).toContainText("20,00 zł (zakres 20–50 zł, kwota wpisywana)");
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);
  const stored = state.variants.find((v) => v.key === VARIANT_KEY);
  expect(stored).not.toHaveProperty("appliesToCategoryIds");
  expect(String(stored?.legend)).toBe("surcharge-cats:wycinanie-folii|amount:20-50");
  expect(state.prices[`modifier-dyn-${SURCHARGE_ID}`]).toBe(20);
  await admin.context.close();

  const fresh = await browser.newContext();
  await installGasMock(fresh, state, false);
  const page = await fresh.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openWf(page);

  const card = page.locator("#wf-surcharges .surcharge-amount-card");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(`${NAME} (20–50 zł)`);
  const field = card.locator(".dyn-surcharge-amount");
  const hint = card.locator(".surcharge-amount-hint");
  await expect(field).toBeHidden();
  const before = await totalZl(page);
  await card.locator(".dyn-surcharge-check").check();
  await expect(field).toBeVisible();
  await expect(field).toHaveValue("20");
  await expect(hint).toHaveText("Zakres: 20–50 zł");
  await expect.poll(() => totalZl(page)).toBeCloseTo(before + 20, 2);

  await field.fill("35");
  await expect.poll(() => totalZl(page)).toBeCloseTo(before + 35, 2);
  await expect(page.locator("#wfResult")).toContainText("35,00 zł");

  await field.fill("60");
  await expect.poll(() => totalZl(page)).toBeCloseTo(before, 2);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveClass(/surcharge-amount--invalid/);
  await expect(hint).toHaveText("Poza zakresem: 20–50 zł");
  await expect(page.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "false");

  for (const empty of ["", "0"]) {
    await field.fill(empty);
    await expect.poll(() => totalZl(page)).toBeCloseTo(before, 2);
    await expect(field).not.toHaveAttribute("aria-invalid", "true");
  }

  await field.fill("35");
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  await expect.poll(() => totalZl(page)).toBeCloseTo(before + 35, 2);
  await page.click("#wf-add-to-cart");
  await expect(
    page.locator("#basketList .basketItem").first().locator(".basketMeta")
  ).toContainText(`${NAME} 35,00 zł`);
  expect(errors).toEqual([]);
  await fresh.close();
});

test("kwota wpisywana: edycja (max 50→60, domyślna 20→25) i ✕ znika wszędzie", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addAmountViaUi(admin.page);
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);

  await admin.page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  await listRowOf(admin.page).locator('[data-action="edit-surcharge"]').click();
  await admin.page.fill(".surcharge-edit-default", "25");
  await admin.page.fill(".surcharge-edit-max", "60");
  await admin.page.click('[data-action="save-surcharge-edit"]');
  await expect(listRowOf(admin.page)).toContainText("25,00 zł (zakres 20–60 zł, kwota wpisywana)");
  await admin.page.click("#btn-save");
  await expect.poll(() => state.prices[`modifier-dyn-${SURCHARGE_ID}`]).toBe(25);
  expect(String(state.variants.find((v) => v.key === VARIANT_KEY)?.legend)).toBe(
    "surcharge-cats:wycinanie-folii|amount:20-60"
  );

  const fresh = await browser.newContext();
  await installGasMock(fresh, state, false);
  const page = await fresh.newPage();
  await openWf(page);
  const card = page.locator("#wf-surcharges .surcharge-amount-card");
  await expect(card).toContainText("(20–60 zł)");
  await card.locator(".dyn-surcharge-check").check();
  await expect(card.locator(".dyn-surcharge-amount")).toHaveValue("25");
  await fresh.close();

  await admin.page.selectOption("#delete-surcharge-select", SURCHARGE_ID);
  await admin.page.click("#btn-delete-surcharge");
  await expect(listRowOf(admin.page)).toHaveCount(0);
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(false);
  expect(Object.keys(state.prices)).not.toContain(`modifier-dyn-${SURCHARGE_ID}`);
  await admin.context.close();
});

test("Ustawienia: walidacja definicji (min > max, domyślna poza zakresem, 3 miejsca, brak min) — bez dodania", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await admin.page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  await admin.page.check('input[name="new-surcharge-kind"][value="amount"]');
  await expect(admin.page.locator("#new-surcharge-percent")).toBeHidden();
  await expect(admin.page.locator("#new-surcharge-min")).toBeVisible();
  await admin.page.fill("#new-surcharge-name", "Test");
  await admin.page.locator("#new-surcharge-category-picker").evaluate((element) => {
    (element as HTMLDetailsElement).open = true;
  });
  await admin.page.check('.new-surcharge-category[value="wycinanie-folii"]');
  for (const [d, mn, mx] of [
    ["20", "50", "20"],
    ["10", "20", "50"],
    ["20,555", "20", "50"],
    ["20", "", "50"],
  ]) {
    await admin.page.fill("#new-surcharge-default", d);
    await admin.page.fill("#new-surcharge-min", mn);
    await admin.page.fill("#new-surcharge-max", mx);
    await admin.page.click("#btn-add-surcharge");
    await expect(admin.page.locator("#surcharge-list .surcharge-list-row")).toHaveCount(0);
    await admin.page.keyboard.press("Escape");
  }
  await admin.context.close();
});
