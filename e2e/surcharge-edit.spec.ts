import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * Edycja dopłaty globalnej z listy w Ustawieniach (nazwa, procent, kategorie).
 * Mock GAS obcina warianty do 16 kolumn (jak wdrożony arkusz), więc kategorie
 * muszą przeżyć przez pole zapasowe legend (D-227). id i klucze po edycji bez zmian.
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-surcharge-edit/exec";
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

async function totalFromResult(page: Page): Promise<number> {
  const text = (await page.locator("#wlepki-result").textContent()) ?? "";
  const amounts = [...text.matchAll(/(\d[\d\s ]*[.,]\d{2})\s*zł/g)].map((m) =>
    Number.parseFloat(m[1].replace(/[\s ]/g, "").replace(",", "."))
  );
  return Math.max(...amounts);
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

async function freshWlepki(browser: Browser, state: GasState) {
  const context = await browser.newContext();
  await installGasMock(context, state, false);
  const page = await context.newPage();
  await page.goto("/#/wlepki-naklejki");
  await page.waitForFunction(() => {
    const sel = document.querySelector<HTMLSelectElement>("#wlepki-group");
    return !!sel && sel.options.length > 1;
  });
  await page.selectOption("#wlepki-group", "wlepki_polipropylen");
  await page.fill("#wlepki-area", "2");
  await expect(page.locator("#wlepki-result")).toBeVisible();
  return { page, context };
}

async function freshUlotkiCards(browser: Browser, state: GasState): Promise<number> {
  const context = await browser.newContext();
  await installGasMock(context, state, false);
  const page = await context.newPage();
  await page.goto("/#/ulotki-cyfrowe");
  await page.waitForLoadState("networkidle");
  const count = await page
    .locator(`.dyn-surcharge-check[data-surcharge-id="${SURCHARGE_ID}"]`)
    .count();
  await context.close();
  return count;
}

test("(a) procent 10 → 15: po zapisie nowe stanowisko ma kartę (+15%) i cenę +15%", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await seededAdmin(browser, state);
  await startEdit(admin.page);
  await admin.page.fill(".surcharge-edit-percent", "15");
  await saveEdit(admin.page);
  await expect(listRowOf(admin.page)).toContainText("+15%");
  await saveCatalog(admin.page, state);
  expect(state.prices[`modifier-dyn-${SURCHARGE_ID}`]).toBeCloseTo(0.15, 5);
  await admin.context.close();

  const fresh = await freshWlepki(browser, state);
  await expect(
    fresh.page.locator(".dyn-surcharge-row", { hasText: `${OLD_NAME} (+15%)` })
  ).toHaveCount(1);
  const before = await totalFromResult(fresh.page);
  await fresh.page.locator(`.dyn-surcharge-check[data-surcharge-id="${SURCHARGE_ID}"]`).check();
  await expect.poll(() => totalFromResult(fresh.page)).toBeCloseTo(before * 1.15, 1);
  await fresh.context.close();
});

test("(b)+(e) zmiana nazwy: to samo id i klucze, brak duplikatu, nowa nazwa na nowym stanowisku i w koszyku", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await seededAdmin(browser, state);
  await startEdit(admin.page);
  await admin.page.fill(".surcharge-edit-name", "Klej wyjątkowo zmywalny");
  await saveEdit(admin.page);
  await expect(listRowOf(admin.page, "Klej wyjątkowo zmywalny")).toHaveCount(1);
  await expect(listRowOf(admin.page)).toHaveCount(0);
  await saveCatalog(admin.page, state);
  const keys = state.variants
    .map((v) => String(v.key))
    .filter((k) => k.startsWith("__surcharge__"));
  expect(keys).toEqual([VARIANT_KEY]);
  expect(Object.keys(state.prices).filter((k) => k.startsWith("modifier-dyn-"))).toEqual([
    `modifier-dyn-${SURCHARGE_ID}`,
  ]);
  await admin.context.close();

  const fresh = await freshWlepki(browser, state);
  const box = fresh.page.locator(`.dyn-surcharge-check[data-surcharge-id="${SURCHARGE_ID}"]`);
  await expect(box).toHaveCount(1);
  await expect(
    fresh.page.locator(".dyn-surcharge-row", { hasText: "Klej wyjątkowo zmywalny (+10%)" })
  ).toHaveCount(1);
  const before = await totalFromResult(fresh.page);
  await box.check();
  // Przeliczenie jest debounced (autoCalc) — klik przed nim dodałby stan sprzed zaznaczenia.
  await expect.poll(() => totalFromResult(fresh.page)).toBeGreaterThan(before);
  await fresh.page.click("#btn-add-to-cart");
  await expect(
    fresh.page.locator("#basketList .basketItem").first().locator(".basketMeta")
  ).toContainText(", Klej wyjątkowo zmywalny");
  await fresh.context.close();
});

test("zmiana nazwy na nazwę innej dopłaty jest odrzucona", async ({ browser }) => {
  const state = makeState();
  const admin = await seededAdmin(browser, state);
  await admin.page.fill("#new-surcharge-name", "Pilne");
  await admin.page.fill("#new-surcharge-percent", "20");
  await admin.page.locator("#new-surcharge-category-picker").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await admin.page.check('.new-surcharge-category[value="wlepki"]');
  await admin.page.click("#btn-add-surcharge");
  await startEdit(admin.page, "Pilne");
  await admin.page.fill(".surcharge-edit-name", "łatwo ZMYWALNY klej");
  await admin.page.getByRole("button", { name: "Zapisz zmiany" }).click();
  // Formularz zostaje (walidacja nie przeszła).
  await expect(admin.page.locator(".surcharge-list-row--editing")).toHaveCount(1);
  await admin.context.close();
});

test("(c) kategorie: dodanie Ulotek i odjęcie (z potwierdzeniem) przeżywa arkusz 16-kolumnowy", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await seededAdmin(browser, state);
  await startEdit(admin.page);
  await admin.page.check('.surcharge-edit-category[value="ulotki"]');
  await saveEdit(admin.page);
  await saveCatalog(admin.page, state);
  expect(state.variants.find((v) => v.key === VARIANT_KEY)).not.toHaveProperty(
    "appliesToCategoryIds"
  );
  expect(await freshUlotkiCards(browser, state)).toBe(1);
  const wlepki = await freshWlepki(browser, state);
  await expect(
    wlepki.page.locator(`.dyn-surcharge-check[data-surcharge-id="${SURCHARGE_ID}"]`)
  ).toHaveCount(1);
  await wlepki.context.close();

  await startEdit(admin.page);
  await admin.page.uncheck('.surcharge-edit-category[value="ulotki"]');
  await saveEdit(admin.page);
  expect(admin.dialogs.some((d) => d.includes("Dopłata zniknie z: Ulotki"))).toBe(true);
  await saveCatalog(admin.page, state);
  expect(await freshUlotkiCards(browser, state)).toBe(0);
  const wlepki2 = await freshWlepki(browser, state);
  await expect(
    wlepki2.page.locator(`.dyn-surcharge-check[data-surcharge-id="${SURCHARGE_ID}"]`)
  ).toHaveCount(1);
  await wlepki2.context.close();
  await admin.context.close();
});

test("(d) edycja przed zapisem przeżywa przeładowanie; Anuluj i Escape nic nie zmieniają", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await seededAdmin(browser, state);

  await startEdit(admin.page);
  await admin.page.fill(".surcharge-edit-name", "Porzucona nazwa");
  await admin.page.fill(".surcharge-edit-percent", "99");
  await admin.page.getByRole("button", { name: "Anuluj" }).click();
  await expect(listRowOf(admin.page)).toContainText("+10%");
  await expect(
    admin.page.getByRole("button", { name: `Edytuj dopłatę ${OLD_NAME}` })
  ).toBeFocused();

  await startEdit(admin.page);
  await admin.page.fill(".surcharge-edit-name", "Klej po edycji");
  await admin.page.fill(".surcharge-edit-percent", "25");
  await saveEdit(admin.page);
  await expect(admin.page.locator("#draft-indicator")).toBeVisible();

  await admin.page.reload();
  await admin.page.waitForLoadState("networkidle");
  await admin.page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  const row = listRowOf(admin.page, "Klej po edycji");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("+25%");
  await expect(row).toContainText("Wlepki");

  await startEdit(admin.page, "Klej po edycji");
  await admin.page.fill(".surcharge-edit-name", "Nie zapisuj");
  await admin.page.keyboard.press("Escape");
  await expect(listRowOf(admin.page, "Klej po edycji")).toHaveCount(1);
  await admin.context.close();
});

test("XSS: nazwa z HTML w edycji jest escapowana w liście i formularzu", async ({ browser }) => {
  const state = makeState();
  const admin = await seededAdmin(browser, state);
  const errors: string[] = [];
  admin.page.on("pageerror", (e) => errors.push(e.message));
  const payload = '"><img src=x onerror=window.__xss=1>';
  await startEdit(admin.page);
  await admin.page.fill(".surcharge-edit-name", payload);
  await saveEdit(admin.page);
  await expect(admin.page.locator("#surcharge-list img")).toHaveCount(0);
  await startEdit(admin.page, "img src=x");
  await expect(admin.page.locator(".surcharge-edit-name")).toHaveValue(payload);
  const xss = await admin.page.evaluate(() => (window as unknown as { __xss?: number }).__xss);
  expect(xss).toBeUndefined();
  expect(errors).toEqual([]);
  await admin.context.close();
});
