import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { prepareKreator, pickNewSubgroupInKreator } from "./helpers/kreatorPrepare";

/**
 * D-246 F, krok 8: tabela WSZYSTKICH par kategoria × pozycja listy „Podgrupa”
 * (wzorzec układu zebrany na 6dcb3d26). Dla każdej pary sprawdza zdanie „gdzie
 * się pojawi” względem niezależnej tabeli oczekiwań (ta sama co w PLAN/D-246),
 * a dla podgrup własnych („osobna karta”) — że po zapisie kalkulator naprawdę
 * pokazuje kartę z nazwą podgrupy. Ceny zmyślone.
 */
const baseline = JSON.parse(readFileSync("e2e/fixtures/kreator-uklad-wzorzec.json", "utf8")) as {
  cats: { value: string; label: string }[];
  subgroups: Record<string, { value: string; text: string }[]>;
};

const SENTINEL = "__custom_prefix__";
const NATIVE_WIZARDS = (category: string, prefix: string): boolean =>
  (category === "canvas" && prefix.startsWith("__canvas_size_")) ||
  category === "wlepki" ||
  (category === "broszury-katalogi" && prefix !== SENTINEL) ||
  (category === "zaproszenia" && prefix.startsWith("zaproszenia-szt-"));

type Expected = "form" | "card" | "none" | "unknown" | "hidden";

/** Niezależny opis oczekiwań (ilość testowa = 60, pozycja bez zakresu). */
function expectedFor(category: string, prefix: string): Expected {
  if (NATIVE_WIZARDS(category, prefix)) return "hidden";
  if (prefix === SENTINEL) {
    if (category === "artykuly" || category === "uslugi") return "form";
    if (category === "dyplomy" || category === "vouchery") return "hidden"; // zdanie podaje podpowiedź papieru
    return "card";
  }
  if (category === "solwent") return "none";
  if (prefix.startsWith("plakaty-duzy-canon-"))
    return prefix.includes("-satyna-") ? "none" : "form";
  if (/^ulotki-(jed|dwu)-[a-z0-9]+-$/.test(prefix)) return "form";
  return "unknown";
}

const TEXT: Record<Exclude<Expected, "hidden">, RegExp> = {
  form: /^Pojawi się w formularzu /,
  card: /^Pojawi się jako osobna karta pod formularzem\.$/,
  none: /^Kalkulator nie użyje tej ceny\./,
  unknown: /^Dodano do cennika\. Sprawdź wynik w kalkulatorze\.$/,
};

async function fillPair(page: Page, category: string, prefix: string): Promise<void> {
  await page.selectOption("#new-price-category", category);
  if (prefix === SENTINEL) {
    await pickNewSubgroupInKreator(page);
    await page.fill("#new-price-subgroup", "ZZZ Para testowa");
  } else await page.selectOption("#new-price-prefix", prefix);
  if (
    (await page.locator("#new-price-qty-wrapper").isVisible()) &&
    (await page.locator("#new-price-qty").isEditable())
  ) {
    await page.fill("#new-price-qty", "60");
  }
  const label = page.locator("#new-price-label");
  if (await label.isVisible()) await label.fill("Pozycja testowa");
  await page.fill("#new-price-value", "5");
}

test.describe("tabela par kategoria × podgrupa", () => {
  test.setTimeout(240_000);

  test("zdanie „gdzie się pojawi” zgadza się z tabelą w każdej parze", async ({ page }) => {
    await prepareKreator(page);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    let checked = 0;
    const failures: string[] = [];
    for (const cat of baseline.cats) {
      const prefixes = baseline.subgroups[cat.value].map((o) => o.value);
      for (const prefix of prefixes) {
        await fillPair(page, cat.value, prefix);
        const expected = expectedFor(cat.value, prefix);
        const box = page.locator("#new-price-placement");
        const visible = await box.isVisible();
        const text = visible ? ((await box.textContent()) ?? "") : "";
        const ok =
          expected === "hidden"
            ? !visible || cat.value === "dyplomy" || cat.value === "vouchery"
            : visible && TEXT[expected].test(text);
        if (!ok) failures.push(`${cat.value} | ${prefix} | oczekiwano ${expected}, jest „${text}”`);
        if (expected === "none") {
          if (!(await page.locator("#btn-add-row").isDisabled())) {
            failures.push(`${cat.value} | ${prefix} | blokada nie wyłączyła przycisku`);
          }
        }
        checked++;
      }
    }
    expect(failures).toEqual([]);
    expect(checked).toBeGreaterThanOrEqual(170);
  });
});

/** Trasa kalkulatora dla kategorii, które montują karty podgrup generycznie (router). */
const CARD_ROUTES: Record<string, string> = {
  offset: "offset",
  "druk-a4-a3": "druk-a4-a3",
  "plakaty-wf": "plakaty",
  solwent: "solwent-plakaty",
  wizytowki: "wizytowki-druk-cyfrowy",
  zaproszenia: "zaproszenia-kreda",
  ulotki: "ulotki-cyfrowe",
};

for (const [category, route] of Object.entries(CARD_ROUTES)) {
  test(`„osobna karta”: podgrupa własna w „${category}” faktycznie jest kartą w kalkulatorze`, async ({
    page,
  }) => {
    await prepareKreator(page);
    await page.goto("/#/ustawienia");
    await expect(page.locator("#new-price-category")).toBeVisible();
    await page.selectOption("#new-price-category", category);
    await pickNewSubgroupInKreator(page);
    await page.fill("#new-price-subgroup", "ZZZ Para testowa");
    await page.fill("#new-price-qty", "60");
    await page.fill("#new-price-value", "50");
    await expect(page.locator("#new-price-placement")).toHaveText(TEXT.card);
    await page.click("#btn-add-row");
    await page.fill("#new-price-qty", "100");
    await page.fill("#new-price-value", "80");
    await page.click("#btn-add-row");
    await page.click("#btn-save");
    await expect(page.locator("#save-msg")).toBeVisible();

    await page.goto(`/#/${route}`);
    await expect(
      page.locator("#dyn-subgroups-host h2", { hasText: "ZZZ Para testowa" })
    ).toBeVisible();
  });
}
