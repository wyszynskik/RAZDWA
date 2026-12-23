import type { FormRecipe } from "./types";
import { expect, type Page } from "@playwright/test";

async function openLamTab(page: Page, tab: string): Promise<void> {
  await page.locator(`.lam-tab-btn[data-tab="${tab}"]`).click();
  await expect(page.locator(`#tab-${tab}`)).toBeVisible();
}

/**
 * Cena policzona: bez reguły przycisk jest aktywny, a z regułą minimum (test tabelaryczny)
 * zamiast tego pojawia się komunikat .price-minimum-notice — oba stany znaczą „cena jest”.
 * Brak ceny (np. nieuzupełniony formularz) nie spełnia żadnego z nich.
 */
async function expectActive(page: Page, selector: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((sel) => {
          const btn = document.querySelector(sel);
          if (btn?.getAttribute("aria-disabled") === "false") return true;
          return [...document.querySelectorAll(".price-minimum-notice")].some(
            (n) => (n as HTMLElement).offsetParent !== null
          );
        }, selector),
      { timeout: 10_000 }
    )
    .toBe(true);
}

/** Aplikacja podpina obsługę pól dopiero po montażu widoku — bez tego pierwsze wpisy giną. */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
}

/**
 * Pozycje płaskie (Bindowanie/Oprawy) i progi Foliowania nie mają danych w fabrycznym
 * cenniku (tylko to, co admin doda w Ustawieniach) — przepis wstrzykuje wariant/cenę do
 * localStorage i przeładowuje stronę. Init script testu (reguła minimum) dopisuje się
 * przed naszym; EXPRESS (reset po przeładowaniu) przywracamy ręcznie.
 */
async function seedAndReload(
  page: Page,
  seed: { variant?: { key: string; prefix: string }; prices: Record<string, number> }
): Promise<void> {
  const express = await page.locator("#globalExpress").isChecked();
  await page.addInitScript((d) => {
    const now = new Date().toISOString();
    if (d.variant) {
      const v = JSON.parse(localStorage.getItem("razdwa_variants") ?? "[]") as { key: string }[];
      if (!v.some((x) => x.key === d.variant!.key)) {
        v.push({
          key: d.variant.key,
          categoryId: "laminowanie",
          subcategoryPrefix: d.variant.prefix,
          subgroupLabel: "",
          label: "Pozycja testowa",
          legend: "",
          visibleInSettings: true,
          visibleInCalculator: true,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        } as never);
      }
      localStorage.setItem("razdwa_variants", JSON.stringify(v));
    }
    const p = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
    Object.assign(p, d.prices);
    localStorage.setItem("razdwa_prices", JSON.stringify(p));
    localStorage.setItem("razdwa_prices_ts", String(Date.now()));
  }, seed);
  await page.reload();
  await settle(page);
  if (express) await page.locator("#globalExpress").check();
}

async function seedCustomItem(page: Page, prefix: string): Promise<void> {
  const key = `${prefix}test-pozycja`;
  await seedAndReload(page, { variant: { key, prefix }, prices: { [key]: 10 } });
}

export const RECIPES_B: FormRecipe[] = [
  {
    name: "laminowanie / Laminowanie",
    route: "laminowanie",
    ruleCategories: ["laminowanie"],
    addButton: "#lam-add-to-cart",
    prepare: async (page) => {
      await settle(page);
      await openLamTab(page, "laminowanie");
      await page.selectOption("#lam-format", "a4");
      await page.fill("#lam-qty", "5");
      await expectActive(page, "#lam-add-to-cart");
    },
  },
  {
    name: "laminowanie / Bindowanie",
    route: "laminowanie",
    ruleCategories: ["laminowanie"],
    addButton: "#bind-add-to-cart",
    prepare: async (page) => {
      await settle(page);
      await openLamTab(page, "bindowanie");
      await page.fill("#bind-qty", "5");
      await page.fill("#bind-pages", "20");
      await expectActive(page, "#bind-add-to-cart");
    },
  },
  {
    name: "laminowanie / Bindowanie — pozycje płaskie",
    route: "laminowanie",
    ruleCategories: ["laminowanie"],
    addButton: "#bind-custom-add",
    prepare: async (page) => {
      await settle(page);
      await seedCustomItem(page, "laminowanie-bindowanie-custom-");
      await openLamTab(page, "bindowanie");
      await expect(page.locator("#bind-custom-group")).toBeVisible();
      await page.fill("#bind-custom-qty", "5");
      await expectActive(page, "#bind-custom-add");
    },
  },
  {
    name: "laminowanie / Oprawy",
    route: "laminowanie",
    ruleCategories: ["laminowanie"],
    addButton: "#opr-add-to-cart",
    prepare: async (page) => {
      await settle(page);
      await openLamTab(page, "oprawy");
      await page.selectOption("#opr-type", "grzbietowa");
      await page.fill("#opr-pages", "20");
      await page.fill("#opr-qty", "5");
      await expectActive(page, "#opr-add-to-cart");
    },
  },
  {
    name: "laminowanie / Oprawy — pozycje płaskie",
    route: "laminowanie",
    ruleCategories: ["laminowanie"],
    addButton: "#opr-custom-add",
    prepare: async (page) => {
      await settle(page);
      await seedCustomItem(page, "laminowanie-oprawa-custom-");
      await openLamTab(page, "oprawy");
      await expect(page.locator("#opr-custom-group")).toBeVisible();
      await page.fill("#opr-custom-qty", "5");
      await expectActive(page, "#opr-custom-add");
    },
  },
  {
    name: "laminowanie / Introligatornia",
    route: "laminowanie",
    ruleCategories: ["laminowanie"],
    addButton: "#intro-add-to-cart",
    prepare: async (page) => {
      await settle(page);
      await openLamTab(page, "introligatornia");
      await page.selectOption("#intro-service", "gilotyna");
      await page.fill("#intro-qty", "5");
      await expectActive(page, "#intro-add-to-cart");
    },
  },
  {
    name: "laminowanie / Foliowanie",
    route: "laminowanie",
    ruleCategories: ["laminowanie"],
    addButton: "#fol-add-to-cart",
    prepare: async (page) => {
      await settle(page);
      await seedAndReload(page, { prices: { "laminowanie-foliowanie-10": 5 } });
      await openLamTab(page, "foliowanie");
      await page.fill("#fol-qty", "5");
      await expectActive(page, "#fol-add-to-cart");
    },
  },
  {
    name: "wlepki-naklejki / tryb szt",
    route: "wlepki-naklejki",
    ruleCategories: ["wlepki"],
    addButton: "#btn-add-to-cart",
    prepare: async (page) => {
      await settle(page);
      await page.selectOption("#wlepki-mode", "szt");
      await page.selectOption("#wlepki-piece-table", "papier-sra3");
      await page.locator(".wlepki-piece-paper").first().check();
      await page.fill("#wlepki-piece-qty", "5");
      await expectActive(page, "#btn-add-to-cart");
    },
  },
  {
    name: "wlepki-naklejki / tryb m²",
    route: "wlepki-naklejki",
    ruleCategories: ["wlepki"],
    addButton: "#btn-add-to-cart",
    prepare: async (page) => {
      await settle(page);
      await page.selectOption("#wlepki-group", "wlepki_standard_folia");
      await page.locator(".wlepki-area-foil").first().check();
      await page.locator(".wlepki-area-foil-finish").first().check();
      await page.fill("#wlepki-area", "1");
      await expectActive(page, "#btn-add-to-cart");
    },
  },
  {
    name: "wycinanie-folii / folia kolorowa",
    route: "wycinanie-folii",
    ruleCategories: ["wycinanie-folii"],
    addButton: "#wf-add-to-cart",
    prepare: async (page) => {
      await settle(page);
      await page.fill("#wf-width", "500");
      await page.fill("#wf-height", "300");
      await page.locator('.wf-foil-type[value="kolorowa"]').check();
      await expectActive(page, "#wf-add-to-cart");
    },
  },
];
