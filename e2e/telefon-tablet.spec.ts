import { test, expect, type Page } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";
import { prepareKreator } from "./helpers/kreatorPrepare";

/**
 * D-256: układ na telefonie i tablecie. Progi: poniżej 1200 px lista kategorii to szuflada pod ☰,
 * poniżej 1024 px jedna kolumna z zakładkami „Kalkulator” / „Koszyk”. Testy mierzą tylko
 * geometrię i zachowanie (żadnych cen).
 */

const ROUTES = [
  "",
  "artykuly-biurowe",
  "banner",
  "broszury-katalogi",
  "cad-upload",
  "canvas",
  "druk-a4-a3",
  "druk-cad",
  "dyplomy",
  "folia-szroniona",
  "laminowanie",
  "offset",
  "plakaty",
  "plakaty-a4-a3",
  "roll-up",
  "solwent-plakaty",
  "ulotki-cyfrowe",
  "uslugi",
  "vouchery",
  "wizytowki-druk-cyfrowy",
  "wlepki-naklejki",
  "wycinanie-folii",
  "zaproszenia-kreda",
];

const WIDTHS = [360, 768, 1024, 1199];

test.beforeEach(async ({ page }) => {
  await blockReloads(page);
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );
});

/** Czeka, aż widok przestanie zmieniać wysokość (render asynchroniczny kategorii). */
async function settle(page: Page): Promise<void> {
  await expect(page.locator("#viewContainer")).toBeVisible();
  let prev = -1;
  await expect
    .poll(
      async () => {
        const h = await page.evaluate(() => {
          const v = document.getElementById("viewContainer")!;
          return v.scrollHeight * 1000 + v.children.length;
        });
        const stable = h === prev && h > 0;
        prev = h;
        return stable;
      },
      { intervals: [150, 150, 250, 400, 600], timeout: 8_000 }
    )
    .toBe(true);
}

/** Opisy elementów wystających poza prawą krawędź #viewContainer (poza ramkami z własnym przewijaniem). */
async function findOverflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const host = document.getElementById("viewContainer")!;
    const right = host.getBoundingClientRect().right + 1;
    const out: string[] = [];
    host.querySelectorAll("*").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || cs.position === "fixed") return;
      let p = el.parentElement;
      while (p && p !== host) {
        const ox = getComputedStyle(p).overflowX;
        if ((ox === "auto" || ox === "scroll") && p.scrollWidth > p.clientWidth) return;
        if (getComputedStyle(p).display === "none") return;
        p = p.parentElement;
      }
      if (r.right > right) {
        out.push(
          `${el.tagName}#${el.id}.${String(el.className)} right=${Math.round(r.right)}>${Math.round(right)}`
        );
      }
    });
    return out.slice(0, 6);
  });
}

for (const width of WIDTHS) {
  test(`telefon-tablet — wszystkie trasy mieszczą się przy ${width} px`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/#/");
    const problems: string[] = [];
    for (const route of ROUTES) {
      await page.goto(`/#/${route}`);
      await settle(page);
      const m = await page.evaluate(() => ({
        docW: document.documentElement.scrollWidth,
        winW: window.innerWidth,
        formW: document.getElementById("viewContainer")!.getBoundingClientRect().width,
      }));
      const label = `#/${route} @${width}`;
      if (m.docW > m.winW)
        problems.push(`${label}: strona przewija się w bok (${m.docW}>${m.winW})`);
      if (width < 1024 && m.formW < 0.85 * m.winW) {
        problems.push(`${label}: formularz ${Math.round(m.formW)} px < 85% okna`);
      }
      if (width === 1024 && m.formW < 500) {
        problems.push(`${label}: formularz ${Math.round(m.formW)} px < 500 px`);
      }
      for (const o of await findOverflowing(page)) problems.push(`${label}: wystaje ${o}`);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
}

test("telefon-tablet — Dyplomy 390 px: komunikat, zakładka Koszyk, szuflada, Banner", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/dyplomy");
  await settle(page);

  await page.fill("#dypQty", "20");
  await page.click("#addToCartBtn");

  const toast = page.locator(".ghost-toast--cart").first();
  await expect(toast).toBeVisible();
  // toBeVisible nie sprawdza położenia: komunikat ma leżeć w całości w oknie przeglądarki.
  await expect
    .poll(async () => {
      const b = await toast.boundingBox();
      return !!b && b.y >= 0 && b.x >= 0 && b.x + b.width <= 390 && b.y + b.height <= 844;
    })
    .toBe(true);

  const cartTab = page.locator('.mobile-tab[data-target="right-col"]');
  await expect(cartTab).toHaveText(/^Koszyk \(1\) · \d[\d\s ]*,\d{2}\s?zł$/);
  const basketTotal = ((await page.locator("#basketTotal").textContent()) ?? "").trim();
  expect(((await cartTab.textContent()) ?? "").endsWith(basketTotal)).toBe(true);

  // Po zniknięciu komunikatu nic nie zasłania „Dodaj do koszyka”.
  await expect(toast).toBeHidden({ timeout: 15_000 });
  await page.locator("#addToCartBtn").scrollIntoViewIfNeeded();
  const topmost = await page.evaluate(() => {
    const btn = document.getElementById("addToCartBtn")!;
    const r = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit === btn || btn.contains(hit);
  });
  expect(topmost).toBe(true);

  await cartTab.click();
  await expect(cartTab).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#orderSummary")).toBeVisible();
  await expect(page.locator("#viewContainer")).toBeHidden();

  await page.click("#sidebarToggle");
  await expect(page.locator("#categorySidebar")).toBeVisible();
  await page.click('.category-nav-button[href="#/banner"]');
  await expect(page.locator("#categorySidebar")).toBeHidden();
  await expect(page.locator('.mobile-tab[data-target="left-col"]')).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(page.locator("#viewContainer")).toBeVisible();
  await expect(page.locator("#viewContainer h2").first()).toContainText(/Banner/i);
  await expect(page.locator("#orderSummary")).toBeHidden();
});

test("telefon-tablet — komunikat jest widoczny też z zakładki Koszyk", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/dyplomy");
  await settle(page);
  await page.fill("#dypQty", "20");
  await page.click("#addToCartBtn");
  await page.locator('.mobile-tab[data-target="right-col"]').click();
  await page.locator("#orderSummary [data-remove-idx]").first().click();
  const undo = page.locator(".ghost-toast__action").first();
  await expect(undo).toBeVisible();
  const b = await undo.boundingBox();
  expect(b && b.y + b.height <= 844 && b.y >= 0).toBe(true);
});

test("telefon-tablet — Esc zamyka szufladę i oddaje fokus na ☰, dane zostają", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/dyplomy");
  await settle(page);
  await page.fill("#dypQty", "37");

  // Zamknięta szuflada nie przyjmuje fokusu.
  await expect(page.locator("#categorySidebar")).toBeHidden();
  await expect(page.locator("#categorySidebar")).toHaveAttribute("inert", "");

  await page.click("#sidebarToggle");
  await expect(page.locator("#categorySidebar")).toBeVisible();
  await expect(page.locator("#sidebarToggle")).toHaveAttribute("aria-expanded", "true");
  expect(
    await page.evaluate(() =>
      document.getElementById("categorySidebar")!.contains(document.activeElement)
    )
  ).toBe(true);

  await page.keyboard.press("Escape");
  await expect(page.locator("#categorySidebar")).toBeHidden();
  await expect(page.locator("#sidebarToggle")).toBeFocused();

  // Kliknięcie w tło też zamyka.
  await page.click("#sidebarToggle");
  await expect(page.locator("#categorySidebar")).toBeVisible();
  await page.mouse.click(385, 400);
  await expect(page.locator("#categorySidebar")).toBeHidden();

  // Tło strony nie przewija się przy otwartej szufladzie.
  await page.click("#sidebarToggle");
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe("hidden");
  await page.keyboard.press("Escape");

  await page.locator('.mobile-tab[data-target="right-col"]').click();
  await page.locator('.mobile-tab[data-target="left-col"]').click();
  await expect(page.locator("#dypQty")).toHaveValue("37");
});

test("telefon-tablet — szuflada na tablecie poziomo (1100 px), zmiana układu zamyka ją", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto("/#/dyplomy");
  await settle(page);
  await expect(page.locator(".mobile-tab-bar")).toBeHidden();
  await expect(page.locator("#orderSummary")).toBeVisible();
  await expect(page.locator("#categorySidebar")).toBeHidden();
  await page.fill("#dypQty", "55");
  await page.click("#sidebarToggle");
  await expect(page.locator("#categorySidebar")).toBeVisible();

  // Obrót tabletu do pionu: szuflada zostaje (ten sam próg), pojawiają się zakładki.
  await page.setViewportSize({ width: 820, height: 1100 });
  await expect(page.locator(".mobile-tab-bar")).toBeVisible();
  await expect(page.locator("#categorySidebar")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#categorySidebar")).toBeHidden();
  await expect(page.locator("#dypQty")).toHaveValue("55");

  // Przejście przez 1200 px: szuflada zamknięta, lista kategorii to zwykła kolumna.
  await page.click("#sidebarToggle");
  await page.setViewportSize({ width: 1300, height: 800 });
  await expect(page.locator("#categorySidebar")).toBeVisible();
  await expect(page.locator("#sidebarToggle")).toBeHidden();
  await expect(page.locator("#categorySidebar")).not.toHaveAttribute("inert", "");
  expect(await page.evaluate(() => document.body.classList.contains("sidebar-open"))).toBe(false);
  await expect(page.locator("#dypQty")).toHaveValue("55");
});

for (const width of [390, 820]) {
  test(`telefon-tablet — Ustawienia przy ${width} px: bez zakładek, kategorie i „Dodaj nową rzecz”`, async ({
    page,
  }) => {
    await prepareKreator(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/#/ustawienia");
    await expect(page.locator("#category-tabs")).toBeVisible();
    await expect(page.locator(".mobile-tab-bar")).toBeHidden();
    await expect(page.locator(".left-col")).toBeVisible();
    const fits = await page.evaluate(() => ({
      docW: document.documentElement.scrollWidth,
      winW: window.innerWidth,
    }));
    expect(fits.docW).toBeLessThanOrEqual(fits.winW);
    await page.locator("#category-tabs button", { hasText: "OFFSET" }).click();
    await expect(page.locator("#active-category-label")).toContainText("OFFSET");
    await page.click("#btn-add-item");
    await expect(page.locator("dialog.add-item")).toBeVisible();
  });
}

for (const width of [390, 1100]) {
  test(`telefon-tablet — pola >=16 px i cele dotyku >=44 px przy ${width} px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    const bad: string[] = [];
    for (const route of ["", "dyplomy", "uslugi", "artykuly-biurowe", "banner", "druk-a4-a3"]) {
      await page.goto(`/#/${route}`);
      await settle(page);
      if (width < 1024) await page.locator('.mobile-tab[data-target="left-col"]').click();
      const res = await page.evaluate(() => {
        const out: string[] = [];
        const nodes = document.querySelectorAll<HTMLElement>(
          "#viewContainer input, #viewContainer select, #viewContainer textarea, #viewContainer button, .site-header a, .site-header button, .mobile-tab"
        );
        nodes.forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return;
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden") return;
          const type = (el as HTMLInputElement).type;
          const isTextField =
            el.tagName === "SELECT" ||
            el.tagName === "TEXTAREA" ||
            (el.tagName === "INPUT" &&
              !["checkbox", "radio", "file", "range", "hidden", "color"].includes(type));
          const isButton = el.tagName === "BUTTON" || el.tagName === "A";
          const name = `${el.tagName}#${el.id}.${String(el.className).slice(0, 40)}`;
          if (isTextField && parseFloat(cs.fontSize) < 16) out.push(`${name} font ${cs.fontSize}`);
          if ((isTextField || isButton) && r.height < 43.5)
            out.push(`${name} wys. ${Math.round(r.height)}`);
        });
        return out;
      });
      for (const r of res) bad.push(`#/${route}: ${r}`);
    }
    expect(bad, bad.join("\n")).toEqual([]);
  });
}

for (const width of [390, 820, 1024]) {
  test(`telefon-tablet — otwarta lista kategorii ma nieprzezroczyste tło przy ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/#/dyplomy");
    await settle(page);
    await page.click("#sidebarToggle");
    await expect(page.locator("#categorySidebar")).toBeVisible();
    await expect(page.locator("#categorySidebar")).toHaveCSS(
      "background-color",
      "rgb(226, 230, 235)"
    );
  });
}

test("telefon-tablet — pola wymiarów Folii szronionej i Wycinania mają >=44 px przy 360 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [route, ids] of [
    ["folia-szroniona", ["#fs-width", "#fs-height"]],
    ["wycinanie-folii", ["#wf-width", "#wf-height"]],
  ] as const) {
    await page.goto(`/#/${route}`);
    await settle(page);
    for (const id of ids) {
      const box = await page.locator(id).boundingBox();
      expect(box?.height ?? 0, `${id} na ${route}`).toBeGreaterThanOrEqual(44);
    }
  }
});

test("telefon-tablet — CAD Upload z wgranym plikiem przy 360 px: lista obsługiwalna", async ({
  page,
}, testInfo) => {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (let i = 0; i < 2; i++) doc.addPage([842, 1191]);
  for (let i = 0; i < 2; i++) doc.addPage([595, 842]);
  const fs = await import("node:fs");
  const dir = testInfo.outputPath("cad-fixtures");
  fs.mkdirSync(dir, { recursive: true });
  const filePath = `${dir}/mix.pdf`;
  fs.writeFileSync(filePath, await doc.save());

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/cad-upload");
  await expect(page.locator("#cadFileInput")).toBeEnabled();
  await expect.poll(() => page.locator("#cad-upload-legend tr").count()).toBeGreaterThan(3);
  await page.setInputFiles("#cadFileInput", [filePath]);
  await expect(page.locator("#results-body tr[data-file-id]").first()).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
  // Tabela przewija się w swojej ramce, a usuń i ilość są w zasięgu.
  const wrap = page.locator("#results-container");
  expect(await wrap.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const row = page.locator("#results-body tr[data-file-id]").first();
  await expect(row.locator('input[type="number"]').first()).toBeVisible();
  const del = row.locator(".cad-delete-x").first();
  await del.scrollIntoViewIfNeeded();
  const b = await del.boundingBox();
  expect(b && b.x >= 0 && b.x + b.width <= 360).toBe(true);
  await expect(
    page.locator("#viewContainer button", { hasText: /DODAJ DO KOSZYKA/i }).first()
  ).toBeVisible();
});
