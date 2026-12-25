import { test, expect, type Page } from "@playwright/test";

/**
 * D-246 A + H: po dodaniu progu lista „Podgrupa” zostaje na tej samej (także
 * nowo utworzonej, niezapisanej) podgrupie, a drugi próg trafia do niej, nie do
 * pierwszej pozycji listy. Ceny zmyślone.
 */

const CATEGORIES = ["offset", "dyplomy", "vouchery", "plakaty-a4-a3", "zaproszenia"] as const;
const SUBGROUP = "ZZZ-E2E-Podgrupa";
const DECOY = "AAA-E2E-Wczesniejsza";

async function prepare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem("razdwa_pin_auth", "1");
    sessionStorage.setItem("adminSessionToken", "e2e-test-token");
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
  });
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

for (const categoryId of CATEGORIES) {
  test(`nowa podgrupa w „${categoryId}”: drugi próg trafia do tej samej podgrupy`, async ({
    page,
  }) => {
    await prepare(page);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", categoryId);
    // Wcześniejsza podgrupa: w OFFSET (lista tylko z podgrup własnych) błąd listy
    // widać dopiero, gdy jest już inna podgrupa, do której lista mogłaby wrócić.
    await page.selectOption("#new-price-prefix", { label: "Nowa, niezależna podkategoria…" });
    await page.fill("#new-price-subgroup", DECOY);
    await page.fill("#new-price-qty", "5");
    await page.fill("#new-price-value", "50");
    await page.click("#btn-add-row");
    await expect(page.locator("#new-price-prefix option:checked")).toHaveText(new RegExp(DECOY));
    await page.selectOption("#new-price-prefix", { label: "Nowa, niezależna podkategoria…" });
    await page.fill("#new-price-subgroup", SUBGROUP);
    await page.fill("#new-price-qty", "10");
    await page.fill("#new-price-value", "100");
    await page.click("#btn-add-row");

    // Lista „Podgrupa” wskazuje właśnie dodaną (niezapisaną) podgrupę.
    await expect(page.locator("#new-price-category")).toHaveValue(categoryId);
    const selected = page.locator("#new-price-prefix option:checked");
    await expect(selected).toHaveText(new RegExp(SUBGROUP));
    await expect(page.locator("#new-add-target")).toHaveText(
      new RegExp(`Dodajesz do: .* → ${SUBGROUP}`)
    );

    await page.fill("#new-price-qty", "20");
    await page.fill("#new-price-value", "180");
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    const created = await page.evaluate(
      (label) =>
        (JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]") as any[])
          .filter((v) => v.subgroupLabel === label)
          .map((v) => ({ key: v.key, prefix: v.subcategoryPrefix, categoryId: v.categoryId })),
      SUBGROUP
    );
    expect(created.length).toBe(2);
    expect(new Set(created.map((v) => v.prefix)).size).toBe(1);
    expect(new Set(created.map((v) => v.categoryId))).toEqual(new Set([categoryId]));

    // Wcześniejsza podgrupa dostała tylko swój próg.
    const decoy = await page.evaluate(
      (label) =>
        (JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]") as any[]).filter(
          (v) => v.subgroupLabel === label
        ).length,
      DECOY
    );
    expect(decoy).toBe(1);
  });
}
