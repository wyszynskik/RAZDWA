import { expect, type Page } from "@playwright/test";
import type { FormRecipe } from "./types";

/** Wybiera n-tą (od 0) aktywną opcję z niepustą wartością; opcje bywają dosypywane przez JS. */
async function pickOption(page: Page, selector: string, n = 0): Promise<void> {
  const sel = page.locator(selector);
  await expect
    .poll(async () =>
      sel.evaluate(
        (el) =>
          Array.from((el as HTMLSelectElement).options).filter((o) => o.value && !o.disabled).length
      )
    )
    .toBeGreaterThan(n);
  const value = await sel.evaluate(
    (el, i) =>
      Array.from((el as HTMLSelectElement).options).filter((o) => o.value && !o.disabled)[i].value,
    n
  );
  await sel.selectOption(value);
}

export const RECIPES_A: FormRecipe[] = [
  {
    name: "banner / Banner",
    route: "banner",
    ruleCategories: ["banner"],
    addButton: "#b-add-to-cart",
    prepare: async (page) => {
      await pickOption(page, "#b-material");
      await page.locator("#b-width").fill("200");
      await page.locator("#b-height").fill("100");
    },
  },
  {
    name: "broszury-katalogi / Broszury i katalogi",
    route: "broszury-katalogi",
    ruleCategories: ["broszury-katalogi"],
    addButton: "#bk-add-to-cart",
    prepare: async (page) => {
      // Fabryczny cennik nie ma kluczy Broszur (D-218: właścicielka buduje je w Ustawieniach),
      // więc przepis sam wpisuje cenę do localStorage i przeładowuje stronę.
      await page.evaluate(() => {
        const prices = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
        prices["broszury-katalogi-kreda170-a4-8str-100"] = 500;
        localStorage.setItem("razdwa_prices", JSON.stringify(prices));
        localStorage.setItem("razdwa_prices_ts", String(Date.now()));
      });
      await page.reload();
      await page.locator("#bk-format").selectOption("a4");
      await page.locator("#bk-paper").selectOption("kreda170");
      await page.locator("#bk-pages").selectOption("8");
      await page.locator("#bk-qty").fill("100");
    },
  },
  {
    name: "canvas / Płótno",
    route: "canvas",
    ruleCategories: ["canvas"],
    addButton: "#cv-add",
    prepare: async (page) => {
      await pickOption(page, "#cv-mode");
      await pickOption(page, "#cv-format");
      await page.locator("#cv-qty").fill("1");
    },
  },
  {
    name: "druk-a4-a3-skan / Druk A4-A3 i skan",
    route: "druk-a4-a3-skan",
    ruleCategories: ["druk-a4-a3"],
    addButton: "#d-add-to-cart",
    prepare: async (page) => {
      await page.locator("#d-mode").selectOption("bw");
      await page.locator("#d-format").selectOption("A4");
      await page.locator("#d-print-qty").fill("10");
    },
  },
  {
    name: "druk-cad / Druk CAD",
    route: "druk-cad",
    ruleCategories: ["druk-cad"],
    addButton: "#cad-add-to-cart",
    prepare: async (page) => {
      await page.locator("#cad-mode").selectOption("bw");
      await page.locator("#cad-format").selectOption("A1");
      await page.locator("#cad-length").fill("1000");
      await page.locator("#qty-sheets").fill("1");
    },
  },
  {
    name: "folia-szroniona / Folia szroniona",
    route: "folia-szroniona",
    ruleCategories: ["folia"],
    addButton: "#fs-add-to-cart",
    prepare: async (page) => {
      await pickOption(page, "#fs-service");
      await page.locator("#fs-width").fill("500");
      await page.locator("#fs-height").fill("500");
    },
  },
  {
    name: "plakaty-a4-a3 / Duży Canon",
    route: "plakaty-a4-a3",
    ruleCategories: ["plakaty-a4-a3"],
    addButton: "#pa-add-to-cart",
    prepare: async (page) => {
      await pickOption(page, "#pa-duzy-canon-paper");
      await pickOption(page, "#pa-duzy-canon-finish");
      await pickOption(page, "#pa-duzy-canon-format");
      await page.locator("#pa-duzy-canon-qty").fill("50");
    },
  },
  {
    name: "plakaty / Plakaty A3-A0 (WF)",
    route: "plakaty",
    ruleCategories: ["solwent"],
    addButton: "#p-add-to-cart",
    prepare: async (page) => {
      await pickOption(page, "#p-material");
      await pickOption(page, "#p-format");
      await page.locator("#p-qty").fill("10");
    },
  },
  {
    name: "roll-up / Roll-up",
    route: "roll-up",
    ruleCategories: ["rollup"],
    addButton: "#addToCartBtn",
    prepare: async (page) => {
      await pickOption(page, "#rollUpType");
      await pickOption(page, "#rollUpFormat");
      await page.locator("#rollUpQty").fill("1");
    },
  },
  {
    name: "solwent-plakaty / Solwent",
    route: "solwent-plakaty",
    ruleCategories: ["solwent"],
    addButton: "#add-to-cart",
    prepare: async (page) => {
      await pickOption(page, "#material");
      await page.locator("#area").fill("2");
    },
  },
];
