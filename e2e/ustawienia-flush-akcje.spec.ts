import { test, expect, type Page, type Locator } from "@playwright/test";

/**
 * D-237 (dokończenie): wpisana, niezapisana cena w tabeli Ustawień nie znika,
 * gdy admin wykona INNĄ akcję w panelu (✕ innego wiersza, zmiana kategorii,
 * „Dodaj materiał”, dopłaty). Błędna cena przerywa akcję; ✕ samego błędnego
 * wiersza działa. GAS zastubowany — test nie dotyka arkusza klientki.
 */

async function seed(page: Page): Promise<void> {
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
  });
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zablokowany" }),
    })
  );
}

function priceInput(page: Page, key: string): Locator {
  return page.locator(`#prices-tbody tr[data-key="${key}"] input[data-field="unitPrice"]`);
}

function delButton(page: Page, key: string): Locator {
  return page.locator(`#prices-tbody tr[data-key="${key}"] [data-action="delete"]`);
}

async function typeInto(input: Locator, text: string): Promise<void> {
  await input.click();
  await input.press("Control+A");
  await input.pressSequentially(text);
}

/** Wchodzi w zakładkę „Banner” i zwraca klucze dwóch pierwszych wierszy z ✕ i polem ceny. */
async function twoRows(page: Page): Promise<[string, string]> {
  await page.click('#category-tabs [data-cat="banner"]');
  const keys = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLTableRowElement>("#prices-tbody tr[data-key]"))
      .filter(
        (tr) =>
          tr.querySelector("[data-action='delete']") &&
          tr.querySelector<HTMLInputElement>("input[data-field='unitPrice']:not([disabled])") &&
          !(tr.dataset.key ?? "").startsWith("modifier-dyn-")
      )
      .map((tr) => tr.dataset.key ?? "")
  );
  expect(keys.length).toBeGreaterThanOrEqual(2);
  return [keys[0], keys[1]];
}

async function savedKeys(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}"));
}

test.describe("Ustawienia — niezapisana cena nie ginie przy innych akcjach (D-237)", () => {
  test.beforeEach(async ({ page }) => {
    await seed(page);
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
  });

  test("wpis 77 + ✕ innego wiersza: usunięty wiersz znika, 77 zostaje i zapisuje się", async ({
    page,
  }) => {
    const [a, b] = await twoRows(page);
    await typeInto(priceInput(page, a), "77");
    await delButton(page, b).click();
    await expect(page.locator(`#prices-tbody tr[data-key="${b}"]`)).toHaveCount(0);
    await expect(priceInput(page, a)).toHaveValue("77.00");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();
    const saved = await savedKeys(page);
    expect(saved[a]).toBe(77);
    expect(b in saved).toBe(false);
  });

  test("wpis 77 + zmiana kategorii i powrót: 77 nie ginie", async ({ page }) => {
    const [a] = await twoRows(page);
    await typeInto(priceInput(page, a), "77");
    const select = page.locator("#new-price-category");
    const other = await select.evaluate((el) => {
      const sel = el as HTMLSelectElement;
      return Array.from(sel.options).find((o) => o.value && o.value !== "banner")?.value ?? "";
    });
    await select.selectOption(other);
    await select.selectOption("banner");
    await expect(priceInput(page, a)).toHaveValue("77.00");
  });

  test("„abc” + ✕ TEGO SAMEGO wiersza: wiersz się usuwa i nie wraca po zapisie", async ({
    page,
  }) => {
    const [a] = await twoRows(page);
    await typeInto(priceInput(page, a), "abc");
    await delButton(page, a).click();
    await expect(page.locator(`#prices-tbody tr[data-key="${a}"]`)).toHaveCount(0);
    await expect(page.locator("#save-msg")).not.toContainText("Popraw cenę");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();
    expect(a in (await savedKeys(page))).toBe(false);
  });

  test("„abc” + ✕ INNEGO wiersza: akcja przerwana, nic nie usunięte", async ({ page }) => {
    const [a, b] = await twoRows(page);
    await typeInto(priceInput(page, a), "abc");
    await delButton(page, b).click();
    await expect(page.locator("#save-msg")).toContainText("Popraw cenę");
    await expect(page.locator(`#prices-tbody tr[data-key="${b}"]`)).toHaveCount(1);
    await expect(priceInput(page, a)).toHaveValue("abc");
    await expect(priceInput(page, a)).toHaveAttribute("aria-invalid", "true");
  });

  test("„abc” + zmiana kategorii: selektor wraca, tabela się nie zmienia", async ({ page }) => {
    const [a] = await twoRows(page);
    await typeInto(priceInput(page, a), "abc");
    const select = page.locator("#new-price-category");
    const other = await select.evaluate((el) => {
      const sel = el as HTMLSelectElement;
      return Array.from(sel.options).find((o) => o.value && o.value !== "banner")?.value ?? "";
    });
    await select.selectOption(other);
    await expect(select).toHaveValue("banner");
    await expect(page.locator("#save-msg")).toContainText("Popraw cenę");
    await expect(priceInput(page, a)).toHaveValue("abc");
  });

  test("wpis 77 + „Dodaj materiał”: 77 nie ginie", async ({ page }) => {
    const [a] = await twoRows(page);
    await typeInto(priceInput(page, a), "77");
    await page.evaluate(() => {
      document
        .querySelectorAll<HTMLDetailsElement>("#add-material-group")
        .forEach((d) => (d.open = true));
    });
    await page.fill("#new-material-name", "ZZZ-E2E Flush Materiał");
    await page.click("#new-material-category-summary");
    await page.check('.new-material-category[value="banner"]');
    const tierRow = page.locator("#new-material-tiers .material-tier-row").first();
    await tierRow.locator(".tier-min").fill("1");
    await tierRow.locator(".tier-max").fill("9");
    await tierRow.locator(".tier-price").fill("12");
    await page.click("#btn-add-material");
    await expect(page.locator("#save-msg")).toContainText("Dodano materiał");
    await expect(priceInput(page, a)).toHaveValue("77.00");
  });

  test("anulowany confirm przy ✕: nic się nie zmienia", async ({ page }) => {
    const [a, b] = await twoRows(page);
    await typeInto(priceInput(page, a), "77");
    page.removeAllListeners("dialog");
    page.on("dialog", (dialog) => dialog.dismiss());
    await delButton(page, b).click();
    await expect(page.locator(`#prices-tbody tr[data-key="${b}"]`)).toHaveCount(1);
    await expect(priceInput(page, a)).toHaveValue("77");
  });

  test("wpis w trakcie zapisu: przerysowanie po zapisie nie kasuje nowszej ceny", async ({
    page,
  }) => {
    const [a] = await twoRows(page);
    const input = priceInput(page, a);
    await typeInto(input, "15");
    await page.evaluate(async (key) => {
      const field = document.querySelector<HTMLInputElement>(
        `#prices-tbody tr[data-key="${key}"] input[data-field="unitPrice"]`
      );
      document.querySelector<HTMLButtonElement>("#btn-save")?.click();
      await Promise.resolve();
      if (field) {
        field.value = "0.09";
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }, a);
    await expect(page.locator("#save-msg")).not.toContainText("⏳");
    await expect(input).toHaveValue("0.09");
    expect((await savedKeys(page))[a]).toBe(15);
    await page.click("#btn-save");
    await expect.poll(async () => (await savedKeys(page))[a]).toBe(0.09);
  });

  test.describe("dopłaty globalne", () => {
    async function addSurcharge(page: Page, name: string): Promise<void> {
      await page.evaluate(() => {
        document
          .querySelector<HTMLDetailsElement>("#add-surcharge-group")
          ?.setAttribute("open", "");
      });
      await page.fill("#new-surcharge-name", name);
      await page.fill("#new-surcharge-percent", "10");
      await page.locator("#new-surcharge-category-picker").evaluate((element) => {
        (element as HTMLDetailsElement).open = true;
      });
      await page.check('.new-surcharge-category[value="banner"]');
      await page.click("#btn-add-surcharge");
      await expect(
        page.locator("#surcharge-list .surcharge-list-row", { hasText: name })
      ).toHaveCount(1);
    }

    test("wpis 77 + ✕ dopłaty: 77 nie ginie", async ({ page }) => {
      const [a] = await twoRows(page);
      await addSurcharge(page, "Flush Test");
      await page.click('#category-tabs [data-cat="banner"]');
      await typeInto(priceInput(page, a), "77");
      await page
        .locator("#surcharge-list .surcharge-list-row", { hasText: "Flush Test" })
        .locator("[data-action='delete-surcharge']")
        .click();
      await expect(page.locator("#surcharge-list .surcharge-list-row")).toHaveCount(0);
      await expect(priceInput(page, a)).toHaveValue("77.00");
    });

    test("edycja dopłaty: wartość z formularza wygrywa z tekstem w jej wierszu tabeli", async ({
      page,
    }) => {
      await addSurcharge(page, "Flush Edycja");
      // Wiersz stawki dopłaty (modifier-dyn-*) jest w zakładce „modifiers”.
      const tabs = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>("#category-tabs [data-cat]")).map(
          (b) => b.dataset.cat ?? ""
        )
      );
      let rateKey = "";
      for (const id of tabs) {
        await page.click(`#category-tabs [data-cat="${id}"]`);
        const found = await page.evaluate(
          () =>
            document.querySelector<HTMLElement>("#prices-tbody tr[data-key^='modifier-dyn-']")
              ?.dataset.key ?? ""
        );
        if (found) {
          rateKey = found;
          break;
        }
      }
      expect(rateKey).not.toBe("");
      await typeInto(priceInput(page, rateKey), "0.99");
      await page
        .locator("#surcharge-list .surcharge-list-row", { hasText: "Flush Edycja" })
        .locator("[data-action='edit-surcharge']")
        .click();
      await page.fill(".surcharge-edit-percent", "15");
      await page.click("[data-action='save-surcharge-edit']");
      await expect(page.locator("#surcharge-list .surcharge-list-row")).toContainText("+15%");
      await expect(priceInput(page, rateKey)).toHaveValue("0.15");
    });
  });
});
