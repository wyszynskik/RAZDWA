import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";

/**
 * REGRESJA dryfu GAS: wdrożony Code.gs ma 16 kolumn wariantów i nie zapisuje
 * appliesToCategoryIds. Dopłata globalna wraca z arkusza bez kategorii, więc na
 * świeżym stanowisku (pusty localStorage) nie ma jej checkboxa. Mock obcina
 * każdy wariant do 16 pól z VARIANTS_HEADERS (gas/Code.gs) — tak jak arkusz.
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-surcharge-qty/exec";
const SURCHARGE_ID = "rozlozenie-wielu-projektow";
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
    },
    { url: GAS_URL, isAdmin: admin }
  );
  await blockReloads(context);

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

async function addPerQtyViaUi(page: Page, amount = "5"): Promise<void> {
  await page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  await page.check('input[name="new-surcharge-kind"][value="perqty"]');
  await page.fill("#new-surcharge-name", "Rozłożenie wielu projektów");
  await page.fill("#new-surcharge-amount", amount);
  await page.fill("#new-surcharge-qtylabel", "Liczba projektów");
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

const listRowOf = (page: Page) =>
  page.locator("#surcharge-list .surcharge-list-row", { hasText: "Rozłożenie wielu projektów" });

async function openWlepki(page: Page, mode: "m2" | "szt"): Promise<void> {
  await page.goto("/#/wlepki-naklejki");
  await page.waitForFunction(() => {
    const sel = document.querySelector<HTMLSelectElement>("#wlepki-group");
    return !!sel && sel.options.length > 1;
  });
  if (mode === "m2") {
    await page.selectOption("#wlepki-group", "wlepki_polipropylen");
    await page.fill("#wlepki-area", "2");
    // Przeliczenie po wpisie ma 120 ms opóźnienia; do tego czasu widać wynik dla domyślnego 1 m²,
    // więc toBeVisible trafiłoby w stary wynik i test odczytałby "before" za wcześnie.
    await expect.poll(() => totalFromResult(page)).toBeCloseTo(100, 2);
  } else {
    await page.selectOption("#wlepki-mode", "szt");
  }
}

test("zł × ilość: dodaj → Zapisz → nowy kontekst: karta w #wlepki-surcharges, +15,00 zł, koszyk ×3", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addPerQtyViaUi(admin.page);
  await expect(listRowOf(admin.page)).toContainText("5,00 zł × Liczba projektów");
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);
  // legend jest jedynym nośnikiem typu i etykiety w arkuszu 16-kolumnowym
  const stored = state.variants.find((v) => v.key === VARIANT_KEY);
  expect(stored).not.toHaveProperty("appliesToCategoryIds");
  expect(String(stored?.legend)).toBe("surcharge-cats:wlepki|perqty:Liczba%20projekt%C3%B3w");
  expect(state.prices[`modifier-dyn-${SURCHARGE_ID}`]).toBe(5);
  await admin.context.close();

  const fresh = await browser.newContext();
  await installGasMock(fresh, state, false);
  const page = await fresh.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openWlepki(page, "m2");
  await expect(page.locator("#wlepki-result")).toBeVisible();

  const card = page.locator("#wlepki-surcharges .surcharge-qty-card");
  await expect(card).toHaveCount(1);
  const checkbox = card.locator(".dyn-surcharge-check");
  const qty = card.locator(".dyn-surcharge-qty");
  await expect(qty).toBeHidden();
  const before = await totalFromResult(page);
  await checkbox.check();
  await expect(qty).toBeVisible();
  await expect(card.locator("label.surcharge-qty-label")).toHaveText("Liczba projektów:");
  // pusta ilość = brak dopłaty
  expect(await totalFromResult(page)).toBeCloseTo(before, 2);
  await qty.fill("3");
  await expect.poll(() => totalFromResult(page)).toBeCloseTo(before + 15, 2);
  await expect(page.locator("#wlepki-result")).toContainText("3 × 5,00 zł = 15,00 zł");
  // nieprawidłowe ilości: bez dopłaty, bez komunikatu błędu
  for (const bad of ["0", "-1", "2.5"]) {
    await qty.fill(bad);
    await expect.poll(() => totalFromResult(page)).toBeCloseTo(before, 2);
  }
  await qty.fill("3");
  // wartość zostaje po odznaczeniu i wraca po ponownym zaznaczeniu
  await checkbox.uncheck();
  await expect(qty).toBeHidden();
  await checkbox.check();
  await expect(qty).toHaveValue("3");
  await expect.poll(() => totalFromResult(page)).toBeCloseTo(before + 15, 2);

  await page.click("#btn-add-to-cart");
  await expect(
    page.locator("#basketList .basketItem").first().locator(".basketMeta")
  ).toContainText("Rozłożenie wielu projektów ×3");
  expect(errors).toEqual([]);
  await fresh.close();
});

test("zł × ilość: edycja kwoty 5→6 i etykiety; ✕ znika wszędzie", async ({ browser }) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addPerQtyViaUi(admin.page);
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);
  // Mock dostaje zapis wcześniej, niż UI go kończy; do końca zapisu aplikacja blokuje edycję alertem,
  // a #btn-save odblokowuje dopiero w finally.
  await expect(admin.page.locator("#btn-save")).toBeEnabled();

  await admin.page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  await listRowOf(admin.page).locator('[data-action="edit-surcharge"]').click();
  await admin.page.fill(".surcharge-edit-amount", "6");
  await admin.page.fill(".surcharge-edit-qtylabel", "Liczba wzorów");
  await admin.page.click('[data-action="save-surcharge-edit"]');
  await expect(listRowOf(admin.page)).toContainText("6,00 zł × Liczba wzorów");
  await admin.page.click("#btn-save");
  await expect.poll(() => state.prices[`modifier-dyn-${SURCHARGE_ID}`]).toBe(6);
  await expect(admin.page.locator("#btn-save")).toBeEnabled();

  const fresh = await browser.newContext();
  await installGasMock(fresh, state, false);
  const page = await fresh.newPage();
  await openWlepki(page, "m2");
  const card = page.locator("#wlepki-surcharges .surcharge-qty-card");
  await expect(card).toContainText("6,00 zł/szt.");
  const before = await totalFromResult(page);
  await card.locator(".dyn-surcharge-check").check();
  await expect(card.locator("label.surcharge-qty-label")).toHaveText("Liczba wzorów:");
  await card.locator(".dyn-surcharge-qty").fill("3");
  await expect.poll(() => totalFromResult(page)).toBeCloseTo(before + 18, 2);
  await fresh.close();

  await admin.page.selectOption("#delete-surcharge-select", SURCHARGE_ID);
  await admin.page.click("#btn-delete-surcharge");
  await expect(listRowOf(admin.page)).toHaveCount(0);
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(false);
  expect(Object.keys(state.prices)).not.toContain(`modifier-dyn-${SURCHARGE_ID}`);
  await admin.context.close();
});

test("zł × ilość: karta także w Wlepkach szt., w kontenerze dopłat, przed „Dodaj do koszyka”", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addPerQtyViaUi(admin.page);
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);
  await admin.context.close();

  const fresh = await browser.newContext();
  await installGasMock(fresh, state, false);
  const page = await fresh.newPage();
  await openWlepki(page, "szt");
  const before = await page.evaluate(() => {
    const card = document.querySelector("#wlepki-surcharges .surcharge-qty-card");
    const add = document.querySelector("#btn-add-to-cart");
    return (
      !!card && !!add && !!(card.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING)
    );
  });
  expect(before).toBe(true);
  await fresh.close();
});

test("Ustawienia: przełącznik typu pokazuje właściwe pola; podpowiedź tylko dla Wlepek", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await admin.page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  // Domyślnie „% do ceny”: pole procentu widoczne, pola zł × ilość ukryte.
  await expect(
    admin.page.locator('input[name="new-surcharge-kind"][value="percent"]')
  ).toBeChecked();
  await expect(admin.page.locator("#new-surcharge-percent")).toBeVisible();
  await expect(admin.page.locator("#new-surcharge-amount")).toBeHidden();
  await admin.page.check('input[name="new-surcharge-kind"][value="perqty"]');
  await expect(admin.page.locator("#new-surcharge-percent")).toBeHidden();
  await expect(admin.page.locator("#new-surcharge-amount")).toBeVisible();
  await expect(admin.page.locator("#new-surcharge-qtylabel")).toBeVisible();

  // Kwota z 3 miejscami po przecinku jest odrzucona (bez zgadywania).
  await admin.page.fill("#new-surcharge-name", "Test");
  await admin.page.fill("#new-surcharge-amount", "5,555");
  await admin.page.locator("#new-surcharge-category-picker").evaluate((element) => {
    (element as HTMLDetailsElement).open = true;
  });
  await admin.page.check('.new-surcharge-category[value="wlepki"]');
  await admin.page.click("#btn-add-surcharge");
  await expect(admin.page.locator("#surcharge-list .surcharge-list-row")).toHaveCount(0);

  const hint = admin.page.locator("#new-price-wlepki-surcharge-hint");
  await admin.page.selectOption("#new-price-category", "wlepki");
  await expect(hint).toBeVisible();
  await admin.page.selectOption("#new-price-category", "banner");
  await expect(hint).toBeHidden();
  await admin.context.close();
});
