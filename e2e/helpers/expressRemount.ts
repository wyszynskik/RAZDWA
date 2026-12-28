import type { Page } from "@playwright/test";

// D-255: przełączenie #globalExpress NIE przemontowuje widoku (formularz zawsze bez EXPRESS,
// wpisane dane zostają) — dopłatę zmienia tylko koszyk. Nazwa zostaje, by nie ruszać
// wywołań w specach; `anchor` jest ignorowany.
export async function toggleExpressAndWaitForRemount(
  page: Page,
  on: boolean,
  _anchor?: string
): Promise<void> {
  await page.locator("#globalExpress").setChecked(on);
}
