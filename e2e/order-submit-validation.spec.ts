import { test, expect, type Page } from "@playwright/test";
import { loadGasValidator } from "../tests/helpers/gasValidator";

/**
 * D-244: zamówienia z dopłatą, EXPRESS i powierzchnią < 1 m² zapisują się w arkuszu.
 * Zaślepka script.google.com odpowiada WYNIKIEM PRAWDZIWEGO walidatora `_validateOrderPayload`
 * z gas/Code.gs (tests/helpers/gasValidator.ts). Nic nie idzie do prawdziwego Google.
 */

const validate = loadGasValidator();

interface Sent {
  body: Record<string, string | number>;
  verdict: { valid: boolean; message?: string };
}

const SURCHARGE_VARIANTS = [
  ["e2epct", "surcharge-cats:banner,wycinanie-folii", "Dopłata procentowa"],
  ["e2eqty", "surcharge-cats:banner|perqty:szt", "Dopłata za sztukę"],
  ["e2eamt", "surcharge-cats:banner|amount:10-50", "Dopłata kwotowa"],
  ["robocizna", "surcharge-cats:wycinanie-folii|amount:20-50", "Robocizna"],
].map(([id, legend, label], i) => ({
  key: `__surcharge__${id}`,
  categoryId: "modifiers",
  subcategoryPrefix: "__surcharge__",
  subgroupLabel: "",
  label,
  legend,
  visibleInSettings: true,
  visibleInCalculator: true,
  sortOrder: i,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}));

const SURCHARGE_PRICES = {
  "modifier-dyn-e2epct": 0.2,
  "modifier-dyn-e2eqty": 3,
  "modifier-dyn-e2eamt": 15,
  "modifier-dyn-robocizna": 25,
};

async function prepare(page: Page, sent: Sent[], forceReject?: string): Promise<void> {
  await page.addInitScript(
    ({ variants, prices }) => {
      localStorage.setItem("razdwa_variants", JSON.stringify(variants));
      localStorage.setItem("razdwa_prices", JSON.stringify(prices));
      localStorage.setItem(
        "razdwa_order_export_config",
        JSON.stringify({
          appsScriptUrl: "https://script.google.com/macros/s/e2e-order-submit/exec",
          enabled: true,
          timeoutMs: 5000,
        })
      );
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
    { variants: SURCHARGE_VARIANTS, prices: SURCHARGE_PRICES }
  );
  await page.route(/script\.google\.com/, (route) => {
    const req = route.request();
    if (req.method() !== "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, message: "e2e: brak danych" }),
      });
    }
    const body = JSON.parse(req.postData() ?? "{}");
    if (!("Produkt" in body)) {
      // nie-zamówienie (np. verifyPin) — nie jest sprawdzane walidatorem zamówień
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, token: "e2e-test-token" }),
      });
    }
    const verdict = validate(body);
    sent.push({ body, verdict });
    const reject = forceReject ?? (verdict.valid ? "" : (verdict.message ?? "odmowa"));
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        reject ? { ok: false, message: reject } : { ok: true, message: "Zapisano", orderId: 1 }
      ),
    });
  });
}

async function fillCustomerAndSend(page: Page, extra?: { discount?: string }): Promise<void> {
  await page.fill("#custName", "Jan Testowy");
  await page.fill("#custPhone", "600100200");
  await page.fill("#custEmail", "jan@example.com");
  await page.fill("#custAddedBy", "Test");
  if (extra?.discount) await page.selectOption("#summaryDiscountPercent", extra.discount);
  await page.click("#sendBtn2");
}

async function sendAndWait(page: Page, sent: Sent[], extra?: { discount?: string }): Promise<Sent> {
  const before = sent.length;
  await fillCustomerAndSend(page, extra);
  await expect.poll(() => sent.length, { timeout: 15000 }).toBe(before + 1);
  return sent[sent.length - 1];
}

async function openBanner(page: Page): Promise<void> {
  await page.goto("/#/banner");
  await page.waitForFunction(() => {
    const sel = document.querySelector<HTMLSelectElement>("#b-material");
    return !!sel && sel.options.length > 0 && sel.value !== "";
  });
}

async function addBanner(
  page: Page,
  widthCm: string,
  heightCm: string,
  surcharge?: "e2epct" | "e2eqty" | "e2eamt"
): Promise<void> {
  await openBanner(page);
  await page.fill("#b-width", widthCm);
  await page.fill("#b-height", heightCm);
  if (surcharge) {
    const box = page.locator(`.dyn-surcharge-check[data-surcharge-id="${surcharge}"]`);
    await box.check();
    if (surcharge === "e2eqty") await page.locator(".dyn-surcharge-qty").first().fill("2");
    if (surcharge === "e2eamt") await page.locator(".dyn-surcharge-amount").first().fill("15");
  }
  await page.waitForFunction(() => {
    const btn = document.querySelector("#b-add-to-cart");
    return !!btn && btn.getAttribute("aria-disabled") !== "true";
  });
  const count = await page.locator("#basketList .basketItem").count();
  await page.click("#b-add-to-cart");
  await expect(page.locator("#basketList .basketItem")).toHaveCount(count + 1);
}

async function addWycinanie(
  page: Page,
  foil: "kolorowa" | "zloto-srebro",
  widthMm: string,
  heightMm: string,
  robocizna = false
): Promise<void> {
  await page.goto("/#/wycinanie-folii");
  await page.locator(`.wf-foil-type[value="${foil}"]`).check();
  await page.locator("#wf-width").fill(widthMm);
  await page.locator("#wf-height").fill(heightMm);
  if (robocizna) {
    await page.locator('.dyn-surcharge-check[data-surcharge-id="robocizna"]').check();
    await page.locator("#wf-surcharges .dyn-surcharge-amount").first().fill("25");
  }
  await expect(page.locator("#wf-add-to-cart")).toHaveAttribute("aria-disabled", "false");
  const count = await page.locator("#basketList .basketItem").count();
  await page.click("#wf-add-to-cart");
  await expect(page.locator("#basketList .basketItem")).toHaveCount(count + 1);
}

function expectValid(s: Sent): void {
  expect(s.verdict, JSON.stringify(s.body)).toEqual({ valid: true });
  expect(String(s.body["Materiał"]).length).toBeLessThanOrEqual(500);
  expect(String(s.body["Produkt"]).length).toBeLessThanOrEqual(1000);
}

test.describe("wysyłka zamówień przechodzi walidator z Code.gs (D-244)", () => {
  let sent: Sent[];

  test.beforeEach(async ({ page }) => {
    sent = [];
    await prepare(page, sent);
  });

  test("Banner 2 m²: zwykły — ilość 2, cena za sztukę, zapis", async ({ page }) => {
    await addBanner(page, "200", "100");
    const s = await sendAndWait(page, sent);
    expectValid(s);
    expect(s.body["Ilosc sztuk"]).toBe("2");
  });

  test.describe("Banner 2 m² z dopłatą", () => {
    for (const kind of ["e2epct", "e2eqty", "e2eamt"] as const) {
      test(`dopłata ${kind}`, async ({ page }) => {
        await addBanner(page, "200", "100", kind);
        const s = await sendAndWait(page, sent);
        expectValid(s);
        expect(s.body["Ilosc sztuk"]).toBe("2");
      });
    }
  });

  test("Banner 2 m² z EXPRESS", async ({ page }) => {
    await page.goto("/#/banner");
    await page.selectOption("#custPriority", "Express");
    await addBanner(page, "200", "100");
    const s = await sendAndWait(page, sent);
    expectValid(s);
    expect(s.body["Ekspres"]).toBe("TAK");
  });

  test("Banner 0,5 m²: ilość 1 i '0,5 m²' na początku Materiału", async ({ page }) => {
    await addBanner(page, "100", "50");
    const s = await sendAndWait(page, sent);
    expectValid(s);
    expect(s.body["Ilosc sztuk"]).toBe("1");
    expect(String(s.body["Materiał"]).startsWith("0,5 m²")).toBe(true);
  });

  test("order-60d81365: Wycinanie, złoto/srebro 500×500 mm + robocizna 25 zł → ilość 1, '0,25 m²'", async ({
    page,
  }) => {
    await addWycinanie(page, "zloto-srebro", "500", "500", true);
    const s = await sendAndWait(page, sent);
    expectValid(s);
    expect(s.body["Ilosc sztuk"]).toBe("1");
    expect(String(s.body["Materiał"]).startsWith("0,25 m²")).toBe(true);
    expect(String(s.body["Materiał"]).match(/0,25 m²/g)).toHaveLength(1);
  });

  test("Wycinanie 470×500 mm = '0,235 m²' i 300×20 mm = '0,006 m²'", async ({ page }) => {
    await addWycinanie(page, "kolorowa", "470", "500");
    await addWycinanie(page, "kolorowa", "300", "20");
    const s = await sendAndWait(page, sent);
    expectValid(s);
    const parts = String(s.body["Materiał"]).split(" | ");
    expect(parts[0].startsWith("0,235 m², 470x500 mm")).toBe(true);
    expect(parts[1].startsWith("0,006 m², 300x20 mm")).toBe(true);
  });

  test("Folia szroniona 470×500 mm: '0,235 m²' w Materiale", async ({ page }) => {
    await page.goto("/#/folia-szroniona");
    await page.waitForFunction(() => {
      const sel = document.querySelector<HTMLSelectElement>("#fs-service");
      return !!sel && sel.options.length > 1;
    });
    const values = await page
      .locator("#fs-service option")
      .evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
    await page.selectOption("#fs-service", values.find((v) => !/owv/i.test(v)) ?? values[0]);
    await page.fill("#fs-width", "470");
    await page.fill("#fs-height", "500");
    await expect(page.locator("#fs-add-to-cart")).toHaveAttribute("aria-disabled", "false");
    await page.click("#fs-add-to-cart");
    const s = await sendAndWait(page, sent);
    expectValid(s);
    expect(String(s.body["Materiał"]).startsWith("0,235 m², 470x500 mm")).toBe(true);
  });

  test("Solwent z wpisanym 0,235 m²: dokładna powierzchnia w arkuszu", async ({ page }) => {
    await page.goto("/#/solwent-plakaty");
    await expect(page.locator("#material option")).not.toHaveCount(0);
    await page.selectOption("#material", { index: 1 });
    await page.fill("#area", "0.235");
    await expect(page.locator("#add-to-cart")).toHaveAttribute("aria-disabled", "false");
    await page.click("#add-to-cart");
    const s = await sendAndWait(page, sent);
    expectValid(s);
    expect(s.body["Ilosc sztuk"]).toBe("1");
    expect(String(s.body["Materiał"]).startsWith("0,235 m²")).toBe(true);
  });

  test("koszyk mieszany z 5 pozycji i rabatem 10%", async ({ page }) => {
    await addBanner(page, "200", "100");
    await addBanner(page, "100", "50", "e2epct");
    await addWycinanie(page, "zloto-srebro", "500", "500", true);
    await addWycinanie(page, "kolorowa", "470", "500");
    await addBanner(page, "300", "100", "e2eamt");
    const s = await sendAndWait(page, sent, { discount: "10" });
    expectValid(s);
    expect(s.body["Rabat/Doliczenie %"]).toBe(-10);
    expect(String(s.body["Produkt"]).split(" | ")).toHaveLength(5);
  });

  for (const n of [10, 25]) {
    test(`koszyk z ${n} pozycji < 1 m² z długimi opisami i dopłatami: Materiał ≤ 500, powierzchnie całe`, async ({
      page,
    }) => {
      test.setTimeout(180000);
      for (let i = 0; i < n; i++) {
        await addWycinanie(page, "zloto-srebro", String(300 + i), "500", true);
      }
      await page.fill("#custName", "Jan Testowy");
      await page.fill("#custPhone", "600100200");
      await page.fill("#custEmail", "jan@example.com");
      await page.fill("#custAddedBy", "Test");
      await page.click("#sendBtn2");
      if (n > 20) await page.locator(".clear-confirm__ok").click();
      await expect.poll(() => sent.length, { timeout: 20000 }).toBe(1);
      const s = sent[0];
      expectValid(s);
      const parts = String(s.body["Materiał"]).split(" | ");
      expect(parts).toHaveLength(n);
      for (let i = 0; i < n; i++) {
        const area = String(Number(((300 + i) * 500) / 1_000_000)).replace(".", ",");
        expect(parts[i].startsWith(`${area} m²`)).toBe(true);
      }
      console.log(`MAX_MATERIAL_${n}=${String(s.body["Materiał"]).length}`);
    });
  }
});

test("odmowa serwera: powód jest widoczny w panelu błędu", async ({ page }) => {
  const sent: Sent[] = [];
  await prepare(page, sent, "Firma przekracza limit 120 znaków.");
  await addBanner(page, "200", "100");
  await sendAndWait(page, sent);
  await expect(page.locator(".order-status-panel__body")).toHaveText(
    "Serwer odrzucił zamówienie: Firma przekracza limit 120 znaków."
  );
});

test("pola klienta: limity jak na serwerze, szkic dłuższy niż limit dostaje komunikat przy polu", async ({
  page,
}) => {
  const sent: Sent[] = [];
  await prepare(page, sent);
  await page.goto("/#/banner");
  await expect(page.locator("#custCompany")).toHaveAttribute("maxlength", "120");
  await expect(page.locator("#custEmail")).toHaveAttribute("maxlength", "120");
  await expect(page.locator("#custAddedBy")).toHaveAttribute("maxlength", "80");
  await expect(page.locator("#custNotes")).toHaveAttribute("maxlength", "900");
  await addBanner(page, "200", "100");
  // wartość wstawiona programowo (jak wczytany szkic) omija maxlength
  await page.evaluate(() => {
    const el = document.getElementById("custCompany") as HTMLInputElement;
    el.value = "F".repeat(130);
  });
  await page.fill("#custName", "Jan Testowy");
  await page.fill("#custPhone", "600100200");
  await page.fill("#custEmail", "jan@example.com");
  await page.fill("#custAddedBy", "Test");
  await page.locator("#custCompany").dispatchEvent("blur");
  await expect(page.locator("#custCompanyErr")).toContainText("maks. 120");
  await page.click("#sendBtn2");
  expect(
    await page.locator("#custCompany").evaluate((el) => (el as HTMLInputElement).validationMessage)
  ).toContain("maks. 120");
  expect(sent).toHaveLength(0);
});
