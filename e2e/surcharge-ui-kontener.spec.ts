import { test, expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * Prompt 15: jednolite usuwanie dopłat globalnych (select, ✕ listy, ✕ tabeli cen)
 * + schludny kontener kart w kalkulatorze (Wlepki: rodzeństwo za grupą opcji).
 */

const GAS_URL = "https://script.google.com/macros/s/e2e-surcharge-ui/exec";
const SID = "latwo-zmywalny-klej";
const VARIANT_KEY = `__surcharge__${SID}`;
const NAME = "Łatwo zmywalny klej";

interface GasState {
  revision: number;
  prices: Record<string, number>;
  variants: Array<Record<string, unknown>>;
  lastSavePayload: { variants?: unknown; prices?: unknown } | null;
}

const makeState = (): GasState => ({
  revision: 5,
  prices: {},
  variants: [],
  lastSavePayload: null,
});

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
  const json = (body: unknown) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
  await context.route(/script\.google\.com.*action=getRevision/, (route) =>
    route.fulfill(
      json({ ok: true, catalogRevision: state.revision, catalogUpdatedAt: "2026-01-01T00:00:00Z" })
    )
  );
  await context.route(/script\.google\.com.*action=getState/, (route) =>
    route.fulfill(
      json({
        ok: true,
        prices: state.prices,
        variants: state.variants,
        catalogRevision: state.revision,
        catalogUpdatedAt: "2026-01-01T00:00:00Z",
      })
    )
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
    if (body?.action === "verifyPin")
      return route.fulfill(json({ ok: true, token: "e2e-test-token" }));
    if (!body || body.type !== "catalog.save") {
      return route.fulfill(json({ ok: true, processed: [], syncedAt: new Date().toISOString() }));
    }
    state.lastSavePayload = body as GasState["lastSavePayload"];
    state.variants = Array.isArray(body.variants)
      ? (body.variants as Array<Record<string, unknown>>)
      : [];
    state.prices =
      body.prices && typeof body.prices === "object" ? (body.prices as Record<string, number>) : {};
    state.revision += 1;
    return route.fulfill(
      json({
        ok: true,
        catalogRevision: state.revision,
        catalogUpdatedAt: new Date().toISOString(),
      })
    );
  });
}

async function newAdminPage(browser: import("@playwright/test").Browser, state: GasState) {
  const context = await browser.newContext();
  await installGasMock(context, state, true);
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  return { page, context };
}

async function addSurchargeViaUi(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  await page.fill("#new-surcharge-name", NAME);
  await page.fill("#new-surcharge-percent", "10");
  await page.locator("#new-surcharge-category-picker").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await page.check('.new-surcharge-category[value="wlepki"]');
  await page.click("#btn-add-surcharge");
}

async function saveAndWait(page: Page, state: GasState, expectSurcharge: boolean): Promise<void> {
  state.lastSavePayload = null;
  await page.click("#btn-save");
  await expect.poll(() => state.lastSavePayload).not.toBeNull();
  expect(state.variants.some((v) => v.key === VARIANT_KEY)).toBe(expectSurcharge);
}

async function expectNoSurchargeOnFreshWlepki(
  browser: import("@playwright/test").Browser,
  state: GasState
): Promise<void> {
  const fresh = await browser.newContext();
  await installGasMock(fresh, state, false);
  const page = await fresh.newPage();
  await page.goto("/#/wlepki-naklejki");
  await page.waitForFunction(() => {
    const sel = document.querySelector<HTMLSelectElement>("#wlepki-group");
    return !!sel && sel.options.length > 1;
  });
  await expect(page.locator(".dyn-surcharge-check")).toHaveCount(0);
  await expect(page.getByText("(+0%)")).toHaveCount(0);
  await fresh.close();
}

test("(a) ✕ w wierszu #surcharge-list usuwa dopłatę trwale (nowy kontekst bez dopłaty)", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addSurchargeViaUi(admin.page);
  await saveAndWait(admin.page, state, true);

  await admin.page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("#add-surcharge-group")?.setAttribute("open", "");
  });
  const rowBtn = admin.page.locator(
    `#surcharge-list .surcharge-list-row button[aria-label="Usuń dopłatę ${NAME}"]`
  );
  await expect(rowBtn).toHaveCount(1);
  await rowBtn.click();
  await expect(
    admin.page.locator("#surcharge-list .surcharge-list-row", { hasText: NAME })
  ).toHaveCount(0);

  await saveAndWait(admin.page, state, false);
  expect(Object.keys((state.lastSavePayload?.prices as object) ?? {})).not.toContain(
    `modifier-dyn-${SID}`
  );
  await admin.context.close();
  await expectNoSurchargeOnFreshWlepki(browser, state);
});

test("(b) ✕ wiersza modifier-dyn-{id} w tabeli cen usuwa całą dopłatę, nie zostawia „(+0%)”", async ({
  browser,
}) => {
  const state = makeState();
  const admin = await newAdminPage(browser, state);
  await admin.page.goto("/#/ustawienia");
  await addSurchargeViaUi(admin.page);
  await saveAndWait(admin.page, state, true);

  await admin.page.click('.settings-tab[data-cat="modifiers"]');
  const rowDel = admin.page.locator(`tr[data-key="modifier-dyn-${SID}"] [data-action="delete"]`);
  await expect(rowDel).toHaveCount(1);
  await rowDel.click();

  await expect(
    admin.page.locator("#surcharge-list .surcharge-list-row", { hasText: NAME })
  ).toHaveCount(0);
  await saveAndWait(admin.page, state, false);
  await admin.context.close();
  await expectNoSurchargeOnFreshWlepki(browser, state);
});

async function seedSurcharges(
  page: Page,
  items: Array<{ id: string; label: string; percent: number; cats: string[] }>
): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );
  await page.addInitScript((list) => {
    const variants = list.map((s, i) => ({
      key: `__surcharge__${s.id}`,
      categoryId: "modifiers",
      subcategoryPrefix: "__surcharge__",
      subgroupLabel: "",
      label: s.label,
      legend: "",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: i,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      appliesToCategoryIds: s.cats,
    }));
    const prices: Record<string, number> = {};
    for (const s of list) prices[`modifier-dyn-${s.id}`] = s.percent;
    localStorage.setItem("razdwa_variants", JSON.stringify(variants));
    localStorage.setItem("razdwa_prices", JSON.stringify(prices));
  }, items);
}

test("(c) Wlepki: kontener dopłat tuż za #wlepki-modifiers-group, widoczny w szt. i m²", async ({
  page,
}) => {
  await seedSurcharges(page, [
    { id: "e2eregion", label: "Dopłata testowa", percent: 0.3, cats: ["wlepki"] },
  ]);
  await page.goto("/#/wlepki-naklejki");

  const box = page.locator("#wlepki-modifiers-group + #wlepki-surcharges");
  await expect(box).toHaveCount(1);
  await expect(page.locator("#wlepki-modifiers-group .dyn-surcharge-check")).toHaveCount(0);
  await expect(box.locator('.dyn-surcharge-check[data-surcharge-id="e2eregion"]')).toBeVisible();

  await page.selectOption("#wlepki-mode", "szt");
  await expect(box.locator(".dyn-surcharge-check")).toBeVisible();
  await page.selectOption("#wlepki-mode", "m2");
  await expect(box.locator(".dyn-surcharge-check")).toBeVisible();
});

test("(d) Wlepki: dopłata zaznaczona w m² zostaje widoczna i zaznaczona po przełączeniu na szt.", async ({
  page,
}) => {
  await seedSurcharges(page, [
    { id: "e2eregion", label: "Dopłata testowa", percent: 0.3, cats: ["wlepki"] },
  ]);
  await page.goto("/#/wlepki-naklejki");
  const check = page.locator('.dyn-surcharge-check[data-surcharge-id="e2eregion"]');
  await check.check();
  await page.selectOption("#wlepki-mode", "szt");
  await expect(check).toBeVisible();
  await expect(check).toBeChecked();
});

test("(d2) Wlepki: ukryty kontener dopłat nie dolicza zaznaczonej dopłaty", async ({ browser }) => {
  const state = makeState();
  state.variants = [
    {
      key: "__surcharge__e2eregion",
      categoryId: "modifiers",
      subcategoryPrefix: "__surcharge__",
      subgroupLabel: "",
      label: "Dopłata testowa",
      legend: "",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      appliesToCategoryIds: ["wlepki"],
    },
  ];
  state.prices = { "modifier-dyn-e2eregion": 0.3 };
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
  const total = async (): Promise<string> =>
    (await page.locator("#wlepki-result").textContent())?.replace(/\s+/g, " ") ?? "";
  await expect(page.locator("#wlepki-result")).toBeVisible();
  const base = await total();
  await page.locator(".dyn-surcharge-check").check();
  await expect.poll(total).not.toBe(base);
  await page.evaluate(() => {
    (document.querySelector("#wlepki-surcharges") as HTMLElement).style.display = "none";
  });
  await page.fill("#wlepki-area", "3");
  await page.fill("#wlepki-area", "2");
  await expect.poll(total).toBe(base);
});

test("(c2) Dyplomy: 5 dopłat (w tym bardzo długa nazwa) tworzą siatkę kart na 1280 i 375 px", async ({
  page,
}, testInfo) => {
  const longName = "Superdlugadoplatabezspacjiktorarozpychasiatke1234567890";
  await seedSurcharges(page, [
    { id: "a", label: "Krótka A", percent: 0.1, cats: ["dyplomy"] },
    { id: "b", label: "Druga dopłata B", percent: 0.15, cats: ["dyplomy"] },
    { id: "c", label: "Trzecia dopłata ze spacjami w nazwie C", percent: 0.2, cats: ["dyplomy"] },
    { id: "d", label: "D", percent: 0.05, cats: ["dyplomy"] },
    { id: "e", label: longName, percent: 0.12, cats: ["dyplomy"] },
  ]);

  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/#/dyplomy");
    const grid = page.locator("#dyp-surcharges-standard .surcharge-grid");
    await expect(grid).toHaveCount(1);
    const cards = grid.locator(".surcharge-option");
    await expect(cards).toHaveCount(5);

    const g = (await grid.boundingBox())!;
    expect(await grid.evaluate((el) => getComputedStyle(el).display)).toBe("grid");
    for (let i = 0; i < 5; i++) {
      const b = (await cards.nth(i).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(g.x - 0.5);
      expect(b.x + b.width).toBeLessThanOrEqual(g.x + g.width + 0.5);
    }
    // Strona nie przewija się poziomo.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    if (width <= 400) {
      const xs = new Set<number>();
      for (let i = 0; i < 5; i++) xs.add(Math.round((await cards.nth(i).boundingBox())!.x));
      expect(xs.size).toBe(1);
    }

    // Klawiatura: Tab dociera do pierwszego checkboxa, Spacja zaznacza.
    const first = grid.locator(".dyn-surcharge-check").first();
    await first.focus();
    await page.keyboard.press("Space");
    await expect(first).toBeChecked();
    await page.keyboard.press("Space");
    await expect(first).not.toBeChecked();

    await grid.screenshot({ path: testInfo.outputPath(`dyplomy-doplaty-${width}.png`) });
    await testInfo.attach(`dyplomy-doplaty-${width}`, {
      path: testInfo.outputPath(`dyplomy-doplaty-${width}.png`),
      contentType: "image/png",
    });
  }
});
