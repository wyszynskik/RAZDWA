import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * Edycja dopłaty globalnej z listy w Ustawieniach (nazwa, procent, kategorie).
 * Mock GAS obcina warianty do 16 kolumn (jak wdrożony arkusz), więc kategorie
 * muszą przeżyć przez pole zapasowe legend (D-227). id i klucze po edycji bez zmian.
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-xss-legend/exec";
const SURCHARGE_ID = "latwo-zmywalny-klej";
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

async function addSurchargeViaUi(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  await page.fill("#new-surcharge-name", "Łatwo zmywalny klej");
  await page.fill("#new-surcharge-percent", "10");
  await page.locator("#new-surcharge-category-picker").evaluate((element) => {
    (element as HTMLDetailsElement).open = true;
  });
  await page.check('.new-surcharge-category[value="wlepki"]');
  await page.click("#btn-add-surcharge");
}

const OLD_NAME = "Łatwo zmywalny klej";
const listRowOf = (page: Page, name = OLD_NAME) =>
  page.locator("#surcharge-list .surcharge-list-row", { hasText: name });

async function newAdmin(
  browser: Browser,
  state: GasState
): Promise<{ page: Page; context: BrowserContext; dialogs: string[] }> {
  const context = await browser.newContext();
  await installGasMock(context, state, true);
  const page = await context.newPage();
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.accept();
  });
  return { page, context, dialogs };
}

/** Sync startowy z arkusza kończy się asynchronicznie — Ustawienia otwieramy dopiero po nim. */
async function openSettings(page: Page): Promise<void> {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.goto("/#/ustawienia");
  await page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
}

/** Dopłata zapisana w „arkuszu" (Wlepki, 10%), potem nowy admin otwiera Ustawienia. */
async function seededAdmin(browser: Browser, state: GasState) {
  const first = await newAdmin(browser, state);
  await first.page.goto("/#/ustawienia");
  await addSurchargeViaUi(first.page);
  await first.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);
  await first.context.close();
  const admin = await newAdmin(browser, state);
  await openSettings(admin.page);
  return admin;
}

async function startEdit(page: Page, name = OLD_NAME): Promise<void> {
  await listRowOf(page, name)
    .getByRole("button", { name: /Edytuj dopłatę/ })
    .click();
}

async function saveEdit(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(page.locator(".surcharge-list-row--editing")).toHaveCount(0);
}

async function saveCatalog(page: Page, state: GasState): Promise<void> {
  state.lastSavePayload = null;
  await page.click("#btn-save");
  await expect.poll(() => state.lastSavePayload).not.toBeNull();
}


const PAYLOAD = "<img src=x onerror=window.__xss=1>";

function material(categoryId: string, id: string): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    key: `mat__${categoryId}__${id}`,
    categoryId,
    subcategoryPrefix: "__material__",
    subgroupLabel: "",
    label: PAYLOAD,
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  };
}

async function openAs(browser: Browser, state: GasState, admin: boolean, hash: string) {
  const context = await browser.newContext();
  await installGasMock(context, state, admin);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.goto(hash);
  await page.waitForLoadState("networkidle");
  return { context, page, errors };
}

async function noXss(page: Page, errors: string[]): Promise<void> {
  const xss = await page.evaluate(() => (window as unknown as { __xss?: number }).__xss);
  expect(xss).toBeUndefined();
  expect(errors).toEqual([]);
}

test("legenda Wlepek: nazwa materiału z HTML jest tekstem", async ({ browser }) => {
  const state = makeState();
  state.variants = [material("wlepkiM2", "xss")];
  state.prices = { "wlepki-grupa-xss-1+": 12 };
  const { context, page, errors } = await openAs(browser, state, false, "/#/wlepki-naklejki");
  const panel = page.locator("#wlepki-cennik-panel");
  await expect(panel).toContainText(PAYLOAD);
  await expect(panel.locator("img")).toHaveCount(0);
  await noXss(page, errors);
  await context.close();
});

test("legenda Canvas: nazwa rozmiaru z HTML jest tekstem", async ({ browser }) => {
  const state = makeState();
  state.variants = [material("canvasFramed", "xss"), material("canvasUnframed", "xss")];
  state.prices = { "canvas-framed-xss-1+": 99, "canvas-unframed-xss-1+": 49 };
  const { context, page, errors } = await openAs(browser, state, false, "/#/canvas");
  await expect(page.locator("#cv-legend-framed-rows")).toContainText("<img");
  await expect(page.locator("#cv-legend-framed-rows img")).toHaveCount(0);
  await expect(page.locator("#cv-legend-unframed-rows img")).toHaveCount(0);
  await noXss(page, errors);
  await context.close();
});

test("ostrzeżenie Ustawień: nazwa dopłaty z HTML jest tekstem", async ({ browser }) => {
  const state = makeState();
  const now = new Date().toISOString();
  state.variants = [
    {
      key: "__surcharge__xss",
      categoryId: "modifiers",
      subcategoryPrefix: "__surcharge__",
      subgroupLabel: "",
      label: PAYLOAD,
      legend: "surcharge-cats:martwa-kategoria",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];
  state.prices = { "modifier-dyn-xss": 0.1 };
  const { context, page, errors } = await openAs(browser, state, true, "/#/ustawienia");
  const warning = page.locator("#surcharge-mismatch-warning");
  await expect(warning).toContainText(PAYLOAD);
  await expect(warning.locator("img")).toHaveCount(0);
  await noXss(page, errors);
  await context.close();
});

test("dodanie dopłaty o etykiecie zajętej przez przemianowaną jest odrzucone", async ({
  browser,
}) => {
  const state = makeState();
  const first = await newAdmin(browser, state);
  await first.page.goto("/#/ustawienia");
  await addSurchargeViaUi(first.page);
  await first.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);
  await first.context.close();

  const admin = await newAdmin(browser, state);
  await openSettings(admin.page);
  await startEdit(admin.page);
  await admin.page.fill(".surcharge-edit-name", "Klej wyjątkowo zmywalny");
  await saveEdit(admin.page);

  await admin.page.fill("#new-surcharge-name", "klej WYJĄTKOWO zmywalny");
  await admin.page.fill("#new-surcharge-percent", "5");
  await admin.page.locator("#new-surcharge-category-picker").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await admin.page.check('.new-surcharge-category[value="wlepki"]');
  await admin.page.click("#btn-add-surcharge");
  await expect(admin.page.getByText(/już istnieje/)).toBeVisible();
  await expect(admin.page.locator("#surcharge-list .surcharge-list-row")).toHaveCount(1);
  await admin.context.close();
});
