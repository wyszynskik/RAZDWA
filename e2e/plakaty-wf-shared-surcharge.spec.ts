import { test, expect } from "@playwright/test";

/**
 * Część A+B: dopłata przypisana do kategorii „solwent" (Solwent - Plakaty)
 * obsługuje OBIE rozdzielone zakładki. Na trasie #/plakaty (plakaty-wf) własna
 * podgrupa renderuje się przez dynamicSubgroups, a jej karta pokazuje checkbox
 * dopłaty z grupy „solwent" (surchargeCategoryIdFor: plakaty-wf → solwent) oraz
 * żywy wiersz „+ {nazwa} ({procent}%)" po zaznaczeniu.
 *
 * Seed: dopłata przypisana do "solwent" + własny wariant plakaty-wf (flat-rate,
 * klucz plakaty-format-*). Zero migracji, zero GAS.
 */
test.beforeEach(async ({ page }) => {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );

  await page.addInitScript(() => {
    localStorage.setItem(
      "razdwa_variants",
      JSON.stringify([
        {
          key: "__surcharge__e2solw",
          categoryId: "modifiers",
          subcategoryPrefix: "__surcharge__",
          subgroupLabel: "",
          label: "Dopłata plakaty",
          legend: "",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          appliesToCategoryIds: ["solwent"],
        },
        {
          key: "plakaty-format-e2e-flat",
          categoryId: "plakaty-wf",
          subcategoryPrefix: "plakaty-format-e2e-",
          subgroupLabel: "Plakat e2e",
          label: "Plakat e2e",
          legend: "",
          calcScheme: "flat-rate",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ])
    );
    localStorage.setItem(
      "razdwa_prices",
      JSON.stringify({ "modifier-dyn-e2solw": 0.4, "plakaty-format-e2e-flat": 50 })
    );
  });
});

test("#/plakaty: dopłata z grupy solwent widoczna w karcie podgrupy plakaty-wf, wiersz pojawia się i znika", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/#/plakaty");

  // Karta własnej podgrupy (flat-rate) montuje się asynchronicznie.
  const card = page.locator("#dyn-subgroups-host .card").first();
  await expect(card).toBeVisible();

  const checkbox = card.locator('.dyn-surcharge-check[data-surcharge-id="e2solw"]');
  await expect(checkbox).toHaveCount(1);

  const summary = card.locator('.dyn-result[data-region="summary"] .surcharge-summary');
  await expect(summary).toHaveCount(0);

  await checkbox.check();
  await expect(summary).toHaveCount(1);
  await expect(summary).toHaveText("+ Dopłata plakaty (40%)");

  await checkbox.uncheck();
  await expect(summary).toHaveCount(0);

  expect(errors).toEqual([]);
});
