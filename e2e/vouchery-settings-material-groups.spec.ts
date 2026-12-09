import { test, expect, type Page } from "@playwright/test";

/**
 * Vouchery — grupowanie nagłówków po materiale w panelu Ustawień (D-207 UX).
 *
 * Klientka nie wiedziała, że bazowe progi Vouchera to kreda, i dodała dla
 * kredy osobną, zduplikowaną podkategorię custom. Dowodzi, że: (1) bazowe
 * progi renderują się pod nagłówkiem "KREDA (cena bazowa)…", (2) podkategoria
 * custom z materiałem w nazwie (np. "Satyna 300g") renderuje się pod
 * WŁASNYM nagłówkiem materiału zamiast na końcu listy, (3) żaden nagłówek
 * się nie powtarza. GAS zastubowany — test nie dotyka arkusza klientki.
 */

const SATYNA_PREFIX = "vouchery-satyna-300g-jednostronna-";
const SATYNA_KEY = `${SATYNA_PREFIX}10`;

async function stubAppsScript(page: Page): Promise<void> {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

async function seedSatynaSubgroup(page: Page): Promise<void> {
  await page.addInitScript(
    ([prefix, key]) => {
      sessionStorage.setItem("razdwa_pin_auth", "1");
      sessionStorage.setItem("adminSessionToken", "e2e-test-token");

      const now = new Date().toISOString();
      const variant = {
        key,
        categoryId: "vouchery",
        subcategoryPrefix: prefix,
        subgroupLabel: "Satyna 300g jednostronna",
        label: "10 szt.",
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
        calcScheme: "interpolated",
      };
      localStorage.setItem("razdwa_variants", JSON.stringify([variant]));
      const prices = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
      prices[key] = 11;
      localStorage.setItem("razdwa_prices", JSON.stringify(prices));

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
    },
    [SATYNA_PREFIX, SATYNA_KEY]
  );
}

async function openTab(page: Page, catId: string): Promise<void> {
  await page.locator(`#category-tabs button[data-cat="${catId}"]`).click();
}

test.describe("Vouchery — nagłówki materiału w Ustawieniach", () => {
  test.beforeEach(async ({ page }) => {
    await stubAppsScript(page);
    await seedSatynaSubgroup(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("KREDA pierwsza, SATYNA 300G pod własnym nagłówkiem, żaden nagłówek się nie powtarza", async ({
    page,
  }) => {
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await openTab(page, "vouchery");

    const satynaRow = page.locator(`#prices-tbody tr[data-key="${SATYNA_KEY}"]`);
    await expect(satynaRow).toBeVisible();

    const headers = await page
      .locator("#prices-tbody tr.settings-section-row strong")
      .allTextContents();

    // Pierwszy nagłówek wyjaśnia, że bazowe progi to kreda.
    expect(headers[0]).toContain("KREDA");

    // Jest osobny nagłówek materiału dla Satyny 300g.
    const satynaHeaderIndex = headers.findIndex((h) => h.includes("SATYNA 300G"));
    expect(satynaHeaderIndex).toBeGreaterThan(-1);

    // Żaden tytuł nagłówka nie powtarza się (wszystkie unikalne).
    expect(new Set(headers).size).toBe(headers.length);

    // Wiersz Satyny renderuje się FIZYCZNIE pod nagłówkiem SATYNA 300G, nie
    // pod KREDA — czyli jest w DOM po tym konkretnym nagłówku.
    const allSectionAndDataRows = page.locator(
      "#prices-tbody tr.settings-section-row, #prices-tbody tr[data-key]"
    );
    const rowsInfo = await allSectionAndDataRows.evaluateAll((rows) =>
      rows.map((r) => ({
        isHeader: r.classList.contains("settings-section-row"),
        text: r.querySelector("strong")?.textContent ?? "",
        key: (r as HTMLElement).dataset.key ?? "",
      }))
    );
    const satynaHeaderPos = rowsInfo.findIndex((r) => r.isHeader && r.text.includes("SATYNA 300G"));
    const satynaRowPos = rowsInfo.findIndex((r) => r.key === SATYNA_KEY);
    expect(satynaHeaderPos).toBeGreaterThan(-1);
    expect(satynaRowPos).toBeGreaterThan(satynaHeaderPos);
  });
});
