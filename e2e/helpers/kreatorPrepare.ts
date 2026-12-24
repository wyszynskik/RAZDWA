import type { Page } from "@playwright/test";

/** Sesja admina + blokada przeładowań i GAS dla testów panelu „Nowy wariant / produkt”. */
export async function prepareKreator(page: Page): Promise<void> {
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

/** Otwiera „Dodatkowe pola” (D-246 J), jeśli przycisk istnieje i jest zwinięty. */
export async function openExtraFields(page: Page): Promise<void> {
  const toggle = page.locator("#new-extra-fields-toggle");
  if ((await toggle.count()) === 0 || !(await toggle.isVisible())) return;
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

/** D-246 B: jeśli kreator pyta „Zmienić cenę?”, potwierdza przyciskiem „Zmień”. */
export async function confirmPriceChangeIfAsked(page: Page): Promise<void> {
  const dialog = page.getByRole("alertdialog");
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Zmień" }).click();
  }
}
