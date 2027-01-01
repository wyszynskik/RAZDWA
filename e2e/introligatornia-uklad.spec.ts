import { test, expect, type Page } from "@playwright/test";
import { blockReloads } from "./helpers/blockReloads";

/**
 * Introligatornia (#/laminowanie): wszystkie 5 zakładek i pola formularza mieszczą
 * się w kolumnie #viewContainer (nic nie jest ucięte z prawej), zakładki mają
 * min. 44 px wysokości, a przy szerokich oknach leżą w jednym rzędzie.
 */
const WIDTHS = [390, 600, 1280, 1366, 1380, 1920];
const TABS = ["laminowanie", "bindowanie", "oprawy", "introligatornia", "foliowanie"];
const OPR_TYPES = [
  "grzbietowa",
  "kanałowa",
  "zaciskowa",
  "thermo",
  "skoroszyt",
  "zbijana",
  "skrecana",
];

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

async function openTab(page: Page, tab: string) {
  await page.click(`.lam-tab-btn[data-tab="${tab}"]`);
  await expect(page.locator(`#tab-${tab}`)).toBeVisible();
}

/** Zwraca opisy elementów wystających poza prawą krawędź #viewContainer. */
async function findOverflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const host = document.getElementById("viewContainer")!;
    const right = host.getBoundingClientRect().right + 1;
    const out: string[] = [];
    const scope = host.querySelectorAll(
      ".lam-tabs, .lam-tabs *, .tab-content:not(.is-hidden), .tab-content:not(.is-hidden) *"
    );
    scope.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") return;
      // Zawartość ramki, która sama się przewija, jest dozwolona.
      let p = el.parentElement;
      while (p && p !== host) {
        const ox = getComputedStyle(p).overflowX;
        if ((ox === "auto" || ox === "scroll") && p.scrollWidth > p.clientWidth) return;
        p = p.parentElement;
      }
      let hiddenAncestor = false;
      for (let q = el.parentElement; q && q !== host; q = q.parentElement) {
        if (getComputedStyle(q).display === "none") hiddenAncestor = true;
      }
      if (hiddenAncestor) return;
      if (r.right > right) {
        out.push(
          `${el.tagName}#${el.id}.${el.className} right=${Math.round(r.right)}>${Math.round(right)}`
        );
      }
    });
    return out;
  });
}

async function checkTabButtons(page: Page) {
  const res = await page.evaluate(() => {
    const host = document.getElementById("viewContainer")!.getBoundingClientRect();
    return Array.from(document.querySelectorAll<HTMLElement>(".lam-tab-btn")).map((b) => {
      const r = b.getBoundingClientRect();
      return {
        tab: b.dataset.tab,
        left: r.left - host.left,
        right: host.right - r.right,
        height: r.height,
        top: b.offsetTop,
      };
    });
  });
  for (const b of res) {
    expect(b.left, `${b.tab} lewa krawędź`).toBeGreaterThanOrEqual(-1);
    expect(b.right, `${b.tab} prawa krawędź`).toBeGreaterThanOrEqual(-1);
    expect(b.height, `${b.tab} wysokość`).toBeGreaterThanOrEqual(44);
  }
  return res;
}

for (const width of WIDTHS) {
  test(`Introligatornia — układ przy ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/#/laminowanie");
    await expect(page.locator(".lam-tab-btn")).toHaveCount(5);

    for (const tab of TABS) {
      await openTab(page, tab);
      if (tab === "oprawy") {
        for (const type of OPR_TYPES) {
          await page.selectOption("#opr-type", type);
          const tabs = await checkTabButtons(page);
          expect(tabs.length).toBe(5);
          expect(await findOverflowing(page), `oprawy/${type}`).toEqual([]);
        }
        continue;
      }
      const tabs = await checkTabButtons(page);
      expect(await findOverflowing(page), tab).toEqual([]);
      if (width >= 1380) {
        expect(new Set(tabs.map((t) => t.top)).size, "jeden rząd zakładek").toBe(1);
      }
    }
  });
}

test("Introligatornia — styl kolumny #viewContainer znika po wyjściu z kategorii", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const cols = () =>
    page.evaluate(
      () => getComputedStyle(document.getElementById("viewContainer")!).gridTemplateColumns
    );
  await page.goto("/#/wlepki-naklejki");
  await expect(page.locator("#wlepki-mode")).toBeVisible();
  const before = await cols();
  await page.goto("/#/laminowanie");
  await expect(page.locator(".lam-tab-btn")).toHaveCount(5);
  await page.goto("/#/wlepki-naklejki");
  await expect(page.locator("#wlepki-mode")).toBeVisible();
  await expect(page.locator(".lam-tab-btn")).toHaveCount(0);
  expect(await cols()).toBe(before);
});

test("Introligatornia — focus z klawiatury widoczny na pierwszej zakładce", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/#/laminowanie");
  await page.focus('.lam-tab-btn[data-tab="foliowanie"]');
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  const info = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { tab: el.dataset.tab, offset: parseFloat(cs.outlineOffset), style: cs.outlineStyle };
  });
  expect(info.tab).toBe("laminowanie");
  expect(info.style).not.toBe("none");
  expect(info.offset).toBeLessThan(0);
});
