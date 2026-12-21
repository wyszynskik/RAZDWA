import { test, expect } from "@playwright/test";

/**
 * D-234: w KAŻDEJ kategorii z SURCHARGE_APPLYING_CATEGORY_IDS karta „zł × ilość”
 * leży w tym samym kontenerze (.surcharge-grid) co karta „%” i przed przyciskiem
 * „Dodaj do koszyka” (ta sama pozycja, co ustala D-228). Obie dopłaty są
 * przypisane do wszystkich kategorii, więc karty montują się tam, gdzie widok
 * w ogóle renderuje dopłaty.
 */
const ROUTES: Record<string, string> = {
  banner: "banner",
  "broszury-katalogi": "broszury-katalogi",
  canvas: "canvas",
  "druk-a4-a3": "druk-a4-a3-skan",
  "druk-cad": "druk-cad",
  dyplomy: "dyplomy",
  folia: "folia-szroniona",
  laminowanie: "laminowanie",
  offset: "offset",
  "plakaty-a4-a3": "plakaty-a4-a3",
  rollup: "roll-up",
  solwent: "solwent-plakaty",
  ulotki: "ulotki-cyfrowe",
  vouchery: "vouchery",
  wizytowki: "wizytowki-druk-cyfrowy",
  wlepki: "wlepki-naklejki",
  "wycinanie-folii": "wycinanie-folii",
  zaproszenia: "zaproszenia-kreda",
};

const ALL_CATEGORIES = [
  "banner",
  "broszury-katalogi",
  "canvas",
  "druk-a4-a3",
  "druk-cad",
  "dyplomy",
  "dyplomy-eko",
  "folia",
  "laminowanie",
  "offset",
  "plakaty-a4-a3",
  "rollup",
  "solwent",
  "ulotki",
  "vouchery",
  "wizytowki",
  "wlepki",
  "wycinanie-folii",
  "zaproszenia",
];

test.beforeEach(async ({ page }) => {
  await page.route(/script\.google\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "e2e: GAS zaślepiony" }),
    })
  );
  await page.addInitScript((cats) => {
    const base = {
      categoryId: "modifiers",
      subcategoryPrefix: "__surcharge__",
      subgroupLabel: "",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      appliesToCategoryIds: cats,
    };
    localStorage.setItem(
      "razdwa_variants",
      JSON.stringify([
        { ...base, key: "__surcharge__dwustronne", label: "Dwustronne", legend: "" },
        {
          ...base,
          key: "__surcharge__rozlozenie",
          label: "Rozłożenie wielu projektów",
          legend: "surcharge-cats:wlepki|perqty:Liczba%20projekt%C3%B3w",
        },
      ])
    );
    localStorage.setItem(
      "razdwa_prices",
      JSON.stringify({ "modifier-dyn-dwustronne": 0.4, "modifier-dyn-rozlozenie": 5 })
    );
    localStorage.setItem("razdwa_prices_ts", String(Date.now()));
  }, ALL_CATEGORIES);
});

for (const [categoryId, route] of Object.entries(ROUTES)) {
  test(`pozycja karty zł × ilość: ${categoryId}`, async ({ page }) => {
    // Offset to pusta kategoria (D-220): generyczny renderer nie ma żadnej karty
    // produktu, więc żadna dopłata (ani %, ani zł × ilość) nie ma gdzie się zamontować.
    test.skip(categoryId === "offset", "Offset: pusta kategoria, brak kart z dopłatami");
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(`/#/${route}`);
    await expect(page.locator(".surcharge-qty-card").first()).toBeAttached({ timeout: 15000 });

    await page.waitForLoadState("networkidle");
    // Widok (np. Dyplomy) potrafi przerysować się tuż po starcie — ponawiamy odczyt.
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const isAddBtn = (el: Element): boolean =>
            el.tagName === "BUTTON" && /dodaj do koszyka/i.test(el.textContent ?? "");
          const buttons = Array.from(document.querySelectorAll("button")).filter(isAddBtn);
          const nextButton = (el: Element): Element | null =>
            buttons.find(
              (b) => !!(el.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
            ) ?? null;
          const problems: string[] = [];
          document.querySelectorAll(".surcharge-qty-card").forEach((card) => {
            const grid = card.parentElement;
            if (!grid?.classList.contains("surcharge-grid")) problems.push("poza .surcharge-grid");
            const pct = grid?.querySelector(
              ".surcharge-option:not(.surcharge-qty-card .surcharge-option)"
            );
            if (!pct) problems.push("brak karty % w tym samym kontenerze");
            const next = nextButton(card);
            if (!next) problems.push("brak przycisku Dodaj do koszyka za kartą");
            else if (pct && nextButton(pct) !== next)
              problems.push("karty % i zł przed różnymi przyciskami");
          });
          return problems;
        })
      )
      .toEqual([]);
    expect(errors).toEqual([]);
  });
}
