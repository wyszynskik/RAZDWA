import type { Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import type { FormRecipe } from "./types";
import { waitForCadViewReady } from "../helpers/waitForViewReady";

// Jednostronicowy PDF A4 w pamięci — wystarczy, by CAD Upload policzył wydruk Kolor/CZ-B.
async function uploadA4Pdf(page: Page): Promise<void> {
  await waitForCadViewReady(page);
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const bytes = Buffer.from(await doc.save());
  await page.setInputFiles("#cadFileInput", [
    { name: "minimum.pdf", mimeType: "application/pdf", buffer: bytes },
  ]);
  await page.locator("#results-body tr[data-file-id]").first().waitFor();
}

function cadExtra(
  name: string,
  check: string,
  qty: string,
  add: string,
  value: string
): FormRecipe {
  return {
    name: `cad-upload / ${name}`,
    route: "cad-upload",
    ruleCategories: ["druk-cad"],
    addButton: add,
    prepare: async (page) => {
      await waitForCadViewReady(page);
      await page.locator(check).check();
      await page.locator(qty).fill(value);
    },
  };
}

export const RECIPES_C: FormRecipe[] = [
  {
    name: "dyplomy / standardowy",
    route: "dyplomy",
    ruleCategories: ["dyplomy"],
    addButton: "#addToCartBtn",
    prepare: async (page) => {
      await page.locator("#tabBtn-standard").click();
      await page.locator("#dypFormat").selectOption("A4");
      await page.locator("#dypPaper").selectOption("kreda_200");
      await page.locator("#dypQty").fill("10");
    },
  },
  {
    name: "dyplomy / Eko",
    route: "dyplomy",
    ruleCategories: ["dyplomy-eko"],
    addButton: "#ekoAddToCartBtn",
    prepare: async (page) => {
      await page.locator("#tabBtn-eko").click();
      await page.locator("#ekoFormat").selectOption("A4");
      await page.locator("#ekoPaper").selectOption("kreda_200");
      await page.locator("#ekoQty").fill("10");
    },
  },
  {
    name: "ulotki-cyfrowe / formularz",
    route: "ulotki-cyfrowe",
    ruleCategories: ["ulotki"],
    addButton: "#u-add-to-cart",
    prepare: async (page) => {
      await page.locator('input[name="sides"][value="jednostronne"]').check();
      await page.locator("#u-format").selectOption("A5");
      await page.locator("#u-qty").selectOption("100");
      await page.locator("#u-paper").selectOption("kreda_170");
    },
  },
  {
    name: "vouchery / formularz",
    route: "vouchery",
    ruleCategories: ["vouchery"],
    addButton: "#v-add-to-cart",
    prepare: async (page) => {
      await page.locator('input[name="v-sides"][value="single"]').check();
      await page.locator("#v-format").selectOption("A4");
      await page.locator("#v-paper").selectOption("kreda_200");
      await page.locator("#v-qty").fill("10");
    },
  },
  {
    name: "wizytowki-druk-cyfrowy / standardowe",
    route: "wizytowki-druk-cyfrowy",
    ruleCategories: ["wizytowki"],
    addButton: "#w-add-to-cart",
    prepare: async (page) => {
      await page.locator("#w-family").selectOption("standard");
      await page.locator("#w-size").selectOption("85x55");
      await page.locator("#w-qty").fill("100");
    },
  },
  {
    name: "wizytowki-druk-cyfrowy / DELUXE (cena dosiana)",
    route: "wizytowki-druk-cyfrowy",
    ruleCategories: ["wizytowki"],
    addButton: "#w-add-to-cart",
    prepare: async (page) => {
      // Fabryczny cennik nie ma cen DELUXE (null/brak) — dosiewamy próg do localStorage.
      await page.evaluate(() => {
        const prev = JSON.parse(localStorage.getItem("razdwa_prices") ?? "{}");
        prev["wizytowki-deluxe_uv3d_softtouch-100szt"] = 180;
        localStorage.setItem("razdwa_prices", JSON.stringify(prev));
      });
      await page.reload();
      await page.locator("#w-family").selectOption("deluxe");
      await page.locator("#w-deluxe-size").selectOption("85x55");
      await page.locator("#w-deluxe-qty-softtouch").fill("100");
    },
  },
  {
    name: "zaproszenia-kreda / formularz",
    route: "zaproszenia-kreda",
    ruleCategories: ["zaproszenia"],
    addButton: "#addToCartBtn",
    prepare: async (page) => {
      await page.locator("#zapFormat").selectOption("A6");
      await page.locator("#zapSides").selectOption("1");
      await page.locator("#zapPaper").selectOption("kreda_200");
      await page.locator("#zapQty").fill("50");
    },
  },
  {
    name: "cad-upload / wydruk Kolor",
    route: "cad-upload",
    ruleCategories: ["druk-cad"],
    addButton: "#selectColor",
    prepare: uploadA4Pdf,
  },
  {
    name: "cad-upload / wydruk CZ-B",
    route: "cad-upload",
    ruleCategories: ["druk-cad"],
    addButton: "#selectBw",
    prepare: uploadA4Pdf,
  },
  cadExtra(
    "składanie od klienta",
    "#optKlientSkladanie",
    "#cadUploadKlientSkladanieQty",
    "#cadUploadKlientSkladanieAdd",
    "10"
  ),
  cadExtra(
    "składanie nieformatowych",
    "#optNieformatoweSkladanie",
    "#cadUploadNieformatoweSkladanieQty",
    "#cadUploadNieformatoweSkladanieAdd",
    "2"
  ),
  cadExtra(
    "paski wzmacniające",
    "#optPaskiWzmacniajace",
    "#cadUploadPaskiWzmacniajaceQty",
    "#cadUploadPaskiWzmacniajaceAdd",
    "10"
  ),
];
