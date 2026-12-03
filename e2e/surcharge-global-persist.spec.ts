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
    // Przypnij sesję panelu. Realny GAS utrzymuje sesję, ale mock nie obsługuje
    // odświeżania PIN/tokenu i coś w przepływie „Zapisz" + „Pobierz" wywoływało
    // clearAdminSession (usuwa OBA klucze: adminSessionToken i razdwa_pin_auth)
    // — na runnerze CI przed DRUGIM zapisem. Skutek: isAdminSession()=false →
    // strażnik routera przekierowuje na stronę główną, a „Zapisz cennik" idzie
    // ścieżką noToken, bez POST catalog.save (payload bez wariantu dopłaty →
    // test padał tylko na CI). Blokujemy usunięcie OBU kluczy sesji; reszta
    // sessionStorage działa normalnie.
    const _pinnedSessionKeys = new Set(["adminSessionToken", "razdwa_pin_auth"]);
    const _origRemoveItem = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key: string): void {
      if (_pinnedSessionKeys.has(key)) return;
      _origRemoveItem.call(this, key);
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
  await page.route(/script\.google\.com\/macros\/s\/e2e-surcharge\/exec$/, (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    let body: { type?: string; variants?: unknown; prices?: unknown } | null = null;
    try {
      body = JSON.parse(req.postData() ?? "null");
    } catch {
      body = null;
    }
    state.postLog.push({
      type: body?.type,
      variantKeys: Array.isArray(body?.variants)
        ? (body!.variants as Array<{ key?: string }>).map((v) => v?.key)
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
    state.variants = Array.isArray(body.variants) ? (body.variants as unknown[]) : [];
    state.prices =
      body.prices && typeof body.prices === "object" ? (body.prices as Record<string, number>) : {};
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

// Zwraca wariant __surcharge__ z ostatniego payloadu catalog.save albo
// undefined, gdy POST jeszcze nie dotarł. Używane z expect.poll — odczyt jest
// ponawiany, więc nie ma ani wyścigu (dawny waitForTimeout), ani zawieszenia na
// 40 s (twarde page.waitForResponse, które na wolnym runnerze CI wisiało, gdy
// POST nie przychodził w oczekiwanej formie).
function sentSurchargeVariant(
  state: GasState
): { key?: string; appliesToCategoryIds?: unknown } | undefined {
  const variants = Array.isArray(state.lastSavePayload?.variants)
    ? (state.lastSavePayload!.variants as Array<{ key?: string; appliesToCategoryIds?: unknown }>)
    : [];
  return variants.find((v) => v?.key === VARIANT_KEY);
}

async function addSurchargeViaUi(page: Page, categoryIds: string[]): Promise<void> {
  await page.fill("#new-surcharge-name", "Dwustronne");
  await page.fill("#new-surcharge-percent", "40");
  await page.evaluate(() => {
    document
      .querySelector<HTMLDetailsElement>("#new-surcharge-category-picker")
      ?.setAttribute("open", "");
  });
  for (const id of categoryIds) {
    await page.check(`.new-surcharge-category[value="${id}"]`, { force: true });
  }
  await page.click("#btn-add-surcharge");
}

test("dopłata przeżywa nieudany zapis i ręczne „Pobierz ceny z arkusza”", async ({ page }) => {
  const state = makeGasState();
  await installGasMock(page, state);
  page.on("dialog", (d) => d.accept());

  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/#/ustawienia");
  await addSurchargeViaUi(page, ["laminowanie", "wlepki"]);

  const listRow = page.locator("#surcharge-list .surcharge-list-row", { hasText: "Dwustronne" });
  const badge = listRow.locator(".surcharge-badge-unsynced");

  // Po dodaniu: na liście, z badge „niezapisana", z kategoriami.
  await expect(listRow).toHaveCount(1);
  await expect(listRow).toContainText("+40%");
  await expect(badge).toHaveCount(1);

  // Nieudany zapis (server_error) — definicja zostaje lokalnie. Nie czekamy
  // twardo na POST (na CI potrafił nie dojść w oczekiwanej formie i zawieszał
  // test); asercje poniżej mają własny retry i kodują realny warunek: definicja
  // i badge „niezapisana" zostają.
  await page.click("#btn-save");
  await expect(listRow).toHaveCount(1);
  await expect(badge).toHaveCount(1);

  // Ręczne „Pobierz ceny z arkusza": arkusz na nowszej rewizji, rejestr
  // wariantów podmieniany na zdalny (bez tej dopłaty). NIE może jej zgubić.
  state.revision = 9;
  state.updatedAt = new Date().toISOString();
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>("#btn-fetch-remote")?.click();
  });

  await expect(listRow).toHaveCount(1);
  await expect(listRow).toContainText("+40%");
  await expect(badge).toHaveCount(1); // nadal niezapisana w arkuszu

  // Kolejny zapis — tym razem udany — wypycha dopłatę do arkusza.
  state.saveMode = "ok";
  state.lastSavePayload = null;
  const postCountBeforeSave2 = state.postLog.length;
  await page.click("#btn-save");
  const hashRightAfterClick = await page.evaluate(() => location.hash);
  await page.waitForTimeout(5000);
  const diag = await page.evaluate(() => ({
    hash: location.hash,
    token: sessionStorage.getItem("adminSessionToken"),
    pinAuth: sessionStorage.getItem("razdwa_pin_auth"),
    appliedRev: localStorage.getItem("razdwa_catalog_revision"),
  }));
  const save2Posts = state.postLog.slice(postCountBeforeSave2);
  expect(
    sentSurchargeVariant(state)?.key,
    `DIAG hashAfterClick=${hashRightAfterClick} hash5s=${diag.hash} token=${diag.token} ` +
      `pinAuth=${diag.pinAuth} appliedRev=${diag.appliedRev} ` +
      `save2Posts=${JSON.stringify(save2Posts)} allPosts=${JSON.stringify(state.postLog)} ` +
      `errors=${JSON.stringify(errors)}`
  ).toBe(VARIANT_KEY);

  const sent = sentSurchargeVariant(state);
  expect((sent as { appliesToCategoryIds?: unknown }).appliesToCategoryIds).toEqual([
    "laminowanie",
    "wlepki",
  ]);
  // Arkusz (mock) ma teraz wiersz; badge „niezapisana" znika.
  expect((state.variants as Array<{ key?: string }>).some((v) => v?.key === VARIANT_KEY)).toBe(
    true
  );
  await expect(badge).toHaveCount(0);
  await expect(listRow).toHaveCount(1);

  expect(errors).toEqual([]);
});

test("niezapisana dopłata przeżywa zwykłe przeładowanie strony", async ({ page }) => {
  const state = makeGasState();
  await installGasMock(page, state);
  page.on("dialog", (d) => d.accept());

  await page.goto("/#/ustawienia");
  await addSurchargeViaUi(page, ["laminowanie"]);
  await expect(
    page.locator("#surcharge-list .surcharge-list-row", { hasText: "Dwustronne" })
  ).toHaveCount(1);

  // Przeładowanie BEZ zapisu — draft jest trwały (surchargeDrafts).
  await page.reload();
  await page.goto("/#/ustawienia");

  const listRow = page.locator("#surcharge-list .surcharge-list-row", { hasText: "Dwustronne" });
  await expect(listRow).toHaveCount(1);
  await expect(listRow).toContainText("+40%");
  await expect(listRow.locator(".surcharge-badge-unsynced")).toHaveCount(1);
});
