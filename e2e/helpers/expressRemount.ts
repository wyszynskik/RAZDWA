import { expect, type Page } from "@playwright/test";

// Przełączenie #globalExpress przemontowuje widok: najpierw fetch szablonu, dopiero potem
// podmiana HTML. Do tego czasu stary formularz jest widoczny i przyjmuje wpisy, które giną
// razem z nim. Samo toBeVisible trafiłoby w stary formularz, więc czekamy, aż stary element
// zniknie z DOM; nowy (z już podpiętymi listenerami) oznacza gotowy formularz.
export async function toggleExpressAndWaitForRemount(
  page: Page,
  on: boolean,
  anchor: string
): Promise<void> {
  const before = await page.locator(anchor).elementHandle();
  if (!before) throw new Error(`Brak elementu ${anchor} przed przełączeniem EXPRESS`);
  await page.locator("#globalExpress").setChecked(on);
  await expect.poll(() => before.evaluate((el) => el.isConnected)).toBe(false);
  await expect(page.locator(anchor)).toBeVisible();
}
