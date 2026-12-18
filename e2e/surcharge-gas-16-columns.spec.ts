import { test, expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * REGRESJA dryfu GAS: wdrożony Code.gs ma 16 kolumn wariantów i nie zapisuje
 * appliesToCategoryIds. Dopłata globalna wraca z arkusza bez kategorii, więc na
 * świeżym stanowisku (pusty localStorage) nie ma jej checkboxa. Mock obcina
 * każdy wariant do 16 pól z VARIANTS_HEADERS (gas/Code.gs) — tak jak arkusz.
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-surcharge-16/exec";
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

/** Największa kwota „… zł" w wyniku = cena końcowa pozycji. */
async function totalFromResult(page: Page): Promise<number> {
  const text = (await page.locator("#wlepki-result").textContent()) ?? "";
  const amounts = [...text.matchAll(/(\d[\d\s ]*[.,]\d{2})\s*zł/g)].map((m) =>
    Number.parseFloat(m[1].replace(/[\s ]/g, "").replace(",", "."))
  );
  return Math.max(...amounts);
}

test("dopłata przeżywa arkusz 16-kolumnowy: widoczna na świeżym stanowisku, +10% w cenie", async ({
  browser,
}) => {
  const state = makeState();

  const adminContext = await browser.newContext();
  await installGasMock(adminContext, state, true);
  const adminPage = await adminContext.newPage();
  adminPage.on("dialog", (dialog) => dialog.accept());
  await adminPage.goto("/#/ustawienia");
  await addSurchargeViaUi(adminPage);
  await adminPage.click("#btn-save");
  await expect.poll(() => state.variants.some((v) => v.key === VARIANT_KEY)).toBe(true);
  // Arkusz 16-kolumnowy nie ma appliesToCategoryIds.
  expect(state.variants.find((v) => v.key === VARIANT_KEY)).not.toHaveProperty(
    "appliesToCategoryIds"
  );
  await adminContext.close();

  // Nowe stanowisko: pusty storage, dane tylko z „arkusza".
  const freshContext = await browser.newContext();
  await installGasMock(freshContext, state, false);
  const page = await freshContext.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#/wlepki-naklejki");
  await page.waitForFunction(() => {
    const sel = document.querySelector<HTMLSelectElement>("#wlepki-group");
    return !!sel && sel.options.length > 1;
  });
  await page.selectOption("#wlepki-group", "wlepki_polipropylen");
  await page.fill("#wlepki-area", "2");
  await expect(page.locator("#wlepki-result")).toBeVisible();

  const checkbox = page.locator(`.dyn-surcharge-check[data-surcharge-id="${SURCHARGE_ID}"]`);
  await expect(checkbox).toHaveCount(1);
  await expect(
    page.locator(".dyn-surcharge-row", { hasText: "Łatwo zmywalny klej (+10%)" })
  ).toHaveCount(1);

  const before = await totalFromResult(page);
  await checkbox.check();
  await expect.poll(() => totalFromResult(page)).toBeCloseTo(before * 1.1, 1);
  expect(errors).toEqual([]);
  await freshContext.close();
});
