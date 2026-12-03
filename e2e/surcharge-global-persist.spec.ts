import { test, expect, type Page } from "@playwright/test";

/**
 * REGRESJA: dopłata globalna dodana w Ustawieniach nie może zginąć po cichu.
 * Scenariusz (v) z diagnozy — zapis do arkusza zawodzi, potem ręczne „Pobierz
 * ceny z arkusza" (które podmienia rejestr wariantów na zdalny). Przed naprawą
 * definicja znikała, a stawka modifier-dyn-* zostawała osierocona.
 *
 * Asercje na poziomie ZACHOWANIA (nie konkretnego klucza localStorage):
 *  - po nieudanym zapisie dopłata jest na liście „Istniejące dopłaty"
 *    z procentem, kategoriami i badge „niezapisana w arkuszu",
 *  - po ręcznym „Pobierz ceny z arkusza" nadal tam jest (nie zginęła po cichu),
 *  - kolejny — tym razem udany — zapis wypycha ją do arkusza (payload
 *    catalog.save zawiera wariant __surcharge__ z appliesToCategoryIds).
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-surcharge/exec";
const SURCHARGE_ID = "dwustronne";
const VARIANT_KEY = `__surcharge__${SURCHARGE_ID}`;

type GasPostBody = {
  type?: string;
  action?: string;
  variants?: unknown;
  prices?: unknown;
};

interface GasState {
  revision: number;
  updatedAt: string;
  prices: Record<string, number>;
  variants: unknown[];
  saveMode: "ok" | "server_error";
  lastSavePayload: { variants?: unknown } | null;
  postLog: Array<{ type?: string; variantKeys: (string | undefined)[] | null }>;
}

function makeGasState(): GasState {
  return {
    revision: 5,
    updatedAt: "2026-01-01T00:00:00.000Z",
    prices: { "banner-powlekany-1-25": 53 },
    // Arkusz ma inny wariant → remote.variants.length > 0, czyli ścieżka pełnej
    // podmiany rejestru, dokładnie jak w produkcji.
    variants: [
      {
        key: "banner-inny",
        categoryId: "banner",
        subcategoryPrefix: "banner-",
        subgroupLabel: "",
        label: "Inny wariant arkusza",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        appliesToCategoryIds: [],
      },
    ],
    saveMode: "server_error",
    lastSavePayload: null,
    postLog: [],
  };
}

async function installGasMock(page: Page, state: GasState): Promise<void> {
  await page.addInitScript((url) => {
    localStorage.setItem(
      "razdwa_order_export_config",
      JSON.stringify({ appsScriptUrl: url, enabled: true, timeoutMs: 5000 })
    );
    localStorage.setItem("razdwa_catalog_revision", "5");
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
    // Przypnij sesję panelu. Realny GAS utrzymuje sesję; mock również
    // odpowiada poprawnym tokenem na verifyPin (poniżej). Ochrona zapobiega
    // przypadkowemu czyszczeniu sesji przez kod UI podczas testu.
    const pinnedSessionKeys = new Set(["adminSessionToken", "razdwa_pin_auth"]);
    const originalRemoveItem = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key: string): void {
      if (pinnedSessionKeys.has(key)) return;
      originalRemoveItem.call(this, key);
    };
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
  }, GAS_URL);

  await page.route(/script\.google\.com.*action=getRevision/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        catalogRevision: state.revision,
        catalogUpdatedAt: state.updatedAt,
      }),
    })
  );
  await page.route(/script\.google\.com.*action=getState/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        prices: state.prices,
        variants: state.variants,
        catalogRevision: state.revision,
        catalogUpdatedAt: state.updatedAt,
      }),
    })
  );
  // APP_ENV=client może ignorować URL z localStorage i użyć URL GAS z buildu.
  // Przechwytuj wszystkie POST-y do Apps Script, nie tylko e2e-surcharge, by
  // nigdy nie wysyłać żądań testowych do prawdziwego backendu.
  await page.route(/script\.google\.com/, (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();

    let body: GasPostBody | null = null;
    try {
      body = JSON.parse(req.postData() ?? "null");
    } catch {
      body = null;
    }

    // Obsługa odświeżenia PIN-u, jeśli aplikacja w trakcie testu zweryfikuje
    // sesję. Odpowiedź bez tokenu powodowałaby fałszywe noToken i redirect na #/.
    if (body?.action === "verifyPin") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, token: "e2e-test-token" }),
      });
    }

    state.postLog.push({
      type: body?.type,
      variantKeys: Array.isArray(body?.variants)
        ? (body.variants as Array<{ key?: string }>).map((variant) => variant?.key)
        : null,
    });

    if (!body || body.type !== "catalog.save") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, processed: [], syncedAt: new Date().toISOString() }),
      });
    }

    state.lastSavePayload = body;
    if (state.saveMode === "server_error") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "server_error", message: "e2e: server_error" }),
      });
    }

    // Sukces: zapisz variants verbatim (z kolumną Q), bumpnij rewizję.
    state.variants = Array.isArray(body.variants) ? body.variants : [];
    state.prices =
      body.prices && typeof body.prices === "object"
        ? (body.prices as Record<string, number>)
        : {};
    state.revision += 1;
    state.updatedAt = new Date().toISOString();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        catalogRevision: state.revision,
        catalogUpdatedAt: state.updatedAt,
      }),
    });
  });
}

function sentSurchargeVariant(
  state: GasState
): { key?: string; appliesToCategoryIds?: unknown } | undefined {
  const variants = Array.isArray(state.lastSavePayload?.variants)
    ? (state.lastSavePayload.variants as Array<{
        key?: string;
        appliesToCategoryIds?: unknown;
      }>)
    : [];
  return variants.find((variant) => variant?.key === VARIANT_KEY);
}

async function addSurchargeViaUi(page: Page, categoryIds: string[]): Promise<void> {
  await page.fill("#new-surcharge-name", "Dwustronne");
  await page.fill("#new-surcharge-percent", "40");
  await page.locator("#new-surcharge-category-picker").evaluate((element) => {
    (element as HTMLDetailsElement).open = true;
  });
  for (const id of categoryIds) {
    await page.check(`.new-surcharge-category[value="${id}"]`);
  }
  await page.click("#btn-add-surcharge");
}

test("dopłata przeżywa nieudany zapis i ręczne „Pobierz ceny z arkusza”", async ({ page }) => {
  const state = makeGasState();
  await installGasMock(page, state);
  page.on("dialog", (dialog) => dialog.accept());

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/ustawienia");
  await addSurchargeViaUi(page, ["laminowanie", "wlepki"]);

  const listRow = page.locator("#surcharge-list .surcharge-list-row", { hasText: "Dwustronne" });
  const badge = listRow.locator(".surcharge-badge-unsynced");
  const saveButton = page.locator("#btn-save");

  await expect(listRow).toHaveCount(1);
  await expect(listRow).toContainText("+40%");
  await expect(badge).toHaveCount(1);

  // Nieudany zapis: upewnij się, że odpowiedź mocka została obsłużona, zanim
  // przejdziesz do kolejnego etapu scenariusza.
  await saveButton.click();
  await expect.poll(() => state.lastSavePayload).not.toBeNull();
  await expect(saveButton).toBeEnabled();
  await expect(listRow).toHaveCount(1);
  await expect(badge).toHaveCount(1);

  // Pobranie nowszego katalogu zachowuje lokalną, niezapisaną dopłatę.
  state.revision = 9;
  state.updatedAt = new Date().toISOString();
  await page.locator("#btn-fetch-remote").click();
  await expect.poll(async () => await localStorageRevision(page)).toBe("9");
  await expect(listRow).toHaveCount(1);
  await expect(listRow).toContainText("+40%");
  await expect(badge).toHaveCount(1);

  // Udany zapis — czekamy na efekt, nie na stały sleep.
  state.saveMode = "ok";
  state.lastSavePayload = null;
  await saveButton.click();
  await expect.poll(() => sentSurchargeVariant(state)?.key).toBe(VARIANT_KEY);

  const sent = sentSurchargeVariant(state)!;
  expect(sent.appliesToCategoryIds).toEqual(["laminowanie", "wlepki"]);
  expect(
    (state.variants as Array<{ key?: string }>).some((variant) => variant?.key === VARIANT_KEY)
  ).toBe(true);
  await expect(badge).toHaveCount(0);
  await expect(listRow).toHaveCount(1);
  expect(errors).toEqual([]);
});

async function localStorageRevision(page: Page): Promise<string | null> {
  return page.evaluate(() => localStorage.getItem("razdwa_catalog_revision"));
}

test("niezapisana dopłata przeżywa zwykłe przeładowanie strony", async ({ page }) => {
  const state = makeGasState();
  await installGasMock(page, state);
  page.on("dialog", (dialog) => dialog.accept());

  await page.goto("/#/ustawienia");
  await addSurchargeViaUi(page, ["laminowanie"]);
  const listRow = page.locator("#surcharge-list .surcharge-list-row", { hasText: "Dwustronne" });
  await expect(listRow).toHaveCount(1);

  // Przeładowanie BEZ zapisu — draft jest trwały (surchargeDrafts).
  await page.reload();
  await page.goto("/#/ustawienia");

  await expect(listRow).toHaveCount(1);
  await expect(listRow).toContainText("+40%");
  await expect(listRow.locator(".surcharge-badge-unsynced")).toHaveCount(1);
});
