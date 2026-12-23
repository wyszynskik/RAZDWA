import { test, expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * D-235: dopłata „+zł kwota wpisywana (min–max)” — dodanie w Ustawieniach, round-trip
 * 16 kolumn GAS (zakres w legend), karta w Wycinaniu z folii, stan błędu, koszyk,
 * edycja i ✕. Mock obcina każdy wariant do 16 pól z VARIANTS_HEADERS (gas/Code.gs).
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-price-minimum/exec";
const RULE_ID = "minimum-wycinanie-folii";
const VARIANT_KEY = `__surcharge__${RULE_ID}`;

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

const MSG_DEFAULT = "Minimalna cena tej usługi to 30,00 zł. Zwiększ ilość lub rozmiar.";
const norm = (t: string | null): string => (t ?? "").replace(/[\s ]+/g, " ").trim();

async function addMinimumViaUi(page: Page, amount: string): Promise<void> {
  await page.evaluate(() => {
    document
      .querySelector<HTMLDetailsElement>("#add-price-minimum-group")
      ?.setAttribute("open", "");
  });
  await page.selectOption("#new-pm-category", "wycinanie-folii");
  await page.fill("#new-pm-amount", amount);
  await page.click("#btn-add-price-minimum");
}

const pmRow = (page: Page) => page.locator("#price-minimum-list .surcharge-list-row").first();

async function openWf(page: Page, width: string, height: string): Promise<void> {
  await page.goto("/#/wycinanie-folii");
  await page.locator('.wf-foil-type[value="kolorowa"]').check();
  await page.locator("#wf-width").fill(width);
  await page.locator("#wf-height").fill(height);
  await expect(page.locator("#wf-total")).not.toHaveText("0.00");
}

async function setSize(page: Page, width: string, height: string): Promise<void> {
  await page.locator("#wf-width").fill(width);
  await page.locator("#wf-height").fill(height);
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

test("minimum: dodaj → Zapisz (16 kolumn) → nowy kontekst: 300×20 blokada, 500×300 odblokowane", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addMinimumViaUi(admin.page, "30");
  await expect(pmRow(admin.page)).toContainText("30,00");
  // Reguła NIE jest dopłatą: lista i select dopłat jej nie pokazują.
  await expect(admin.page.locator("#surcharge-list")).not.toContainText("Minimalna");
  await expect(admin.page.locator("#delete-surcharge-select")).not.toContainText("Minimalna");
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);
  const stored = state.variants.find((v) => v.key === VARIANT_KEY);
  expect(stored).not.toHaveProperty("appliesToCategoryIds");
  expect(String(stored?.legend)).toContain("surcharge-cats:wycinanie-folii|minimum:");
  expect(decodeURIComponent(String(stored?.legend).split("|minimum:")[1] ?? "")).toBe(
    "Minimalna cena tej usługi to {kwota}. Zwiększ ilość lub rozmiar."
  );
  expect(state.prices[`modifier-dyn-${RULE_ID}`]).toBe(30);
  await admin.context.close();

  const fresh = await browser.newContext();
  await installGasMock(fresh, state, false);
  const page = await fresh.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openWf(page, "300", "20");

  const notice = page.locator("#wfResult .price-minimum-notice");
  await expect(notice).toHaveCount(1);
  expect(norm(await notice.textContent())).toBe(`⚠ ${MSG_DEFAULT}`);
  await expect(notice).toHaveAttribute("role", "status");
  await expect(page.locator("#wf-total")).toContainText("1,20");
  const addBtn = page.locator("#wf-add-to-cart");
  await expect(addBtn).toHaveAttribute("aria-disabled", "true");
  // aria-disabled (D-102) — Playwright uznaje to za niedostępne, więc wymuszamy kliknięcie użytkownika.
  await addBtn.click({ force: true });
  await expect(page.locator("#basketList .basketItem")).toHaveCount(0);
  // Legenda pokazuje kwotę reguły.
  expect(norm(await page.locator("#wf-legend-min").textContent())).toBe("30,00 zł / zlecenie");

  await setSize(page, "500", "300");
  await expect(notice).toHaveCount(0);
  await expect(page.locator("#wf-total")).toContainText("30,00");
  await expect(addBtn).toHaveAttribute("aria-disabled", "false");
  await addBtn.click();
  await expect(page.locator("#basketList .basketItem")).toHaveCount(1);
  expect(errors).toEqual([]);
  await fresh.close();
});

test("minimum: edycja 30→40 blokuje 500×300; ✕ wraca do podnoszenia do 30,00 zł", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addMinimumViaUi(admin.page, "30");
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);

  await pmRow(admin.page).locator('[data-action="edit-pm"]').click();
  await admin.page.fill(".pm-edit-amount", "40");
  await admin.page.fill(".pm-edit-message", "Zwiększ „obszar”");
  // D-242: podgląd w edycji = zdanie z nową kwotą (po zmianie 30 → 40).
  await expect(admin.page.locator(".pm-edit-preview")).toHaveText(
    "Minimalna cena tej usługi to 40,00 zł. Zwiększ „obszar”"
  );
  // Klamry w podpowiedzi: komunikat przy polu i brak zapisu.
  await admin.page.fill(".pm-edit-message", "Dopisz {30}");
  await expect(admin.page.locator(".pm-edit-brace-hint")).toHaveText(
    "Wpisz sam tekst. Kwotę dodamy za Ciebie."
  );
  await admin.page.fill(".pm-edit-message", "Zwiększ „obszar”");
  await admin.page.click('[data-action="save-pm-edit"]');
  await expect(pmRow(admin.page)).toContainText("40,00");
  await expect(pmRow(admin.page)).toContainText("Zwiększ „obszar”");
  await admin.page.click("#btn-save");
  await expect.poll(() => state.prices[`modifier-dyn-${RULE_ID}`]).toBe(40);

  const fresh = await browser.newContext();
  await installGasMock(fresh, state, false);
  const page = await fresh.newPage();
  await openWf(page, "500", "300");
  const notice = page.locator("#wfResult .price-minimum-notice");
  expect(norm(await notice.textContent())).toBe(
    "⚠ Minimalna cena tej usługi to 40,00 zł. Zwiększ „obszar”"
  );
  await expect(page.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "true");
  await fresh.close();

  await pmRow(admin.page).locator('[data-action="delete-pm"]').click();
  await expect(admin.page.locator("#price-minimum-list")).toContainText("Brak ustawionych");
  await admin.page.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(false);

  const after = await browser.newContext();
  await installGasMock(after, state, false);
  const page2 = await after.newPage();
  await openWf(page2, "300", "20");
  await expect(page2.locator("#wf-total")).toContainText("30,00");
  await expect(page2.locator("#wfResult .price-minimum-notice")).toHaveCount(0);
  await expect(page2.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "false");
  await after.close();
  await admin.context.close();
});

test("minimum: kwota 0 odrzucona, druga reguła dla tej kategorii odrzucona", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addMinimumViaUi(admin.page, "0");
  await admin.page.locator(".settings-modal-ok").click();
  await expect(admin.page.locator("#price-minimum-list")).toContainText("Brak ustawionych");
  await addMinimumViaUi(admin.page, "30");
  await expect(pmRow(admin.page)).toContainText("30,00");
  await addMinimumViaUi(admin.page, "50");
  await expect(admin.page.locator(".settings-modal-msg")).toContainText("ma już minimalną cenę");
  await admin.page.locator(".settings-modal-ok").click();
  await expect(admin.page.locator("#price-minimum-list .surcharge-list-row")).toHaveCount(1);
  await expect(pmRow(admin.page)).toContainText("30,00");
  await admin.context.close();
});
