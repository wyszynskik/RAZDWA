import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { prepareKreator, openExtraFields } from "./helpers/kreatorPrepare";

/**
 * D-246: ochrona układu panelu „Nowy wariant / produkt”. Wzorzec zebrany na
 * kodzie sprzed zmian (6dcb3d26): id pól w kolejności DOM oraz opcje list
 * (kategoria, podgrupy każdej kategorii). Po zmianie nic nie może zniknąć ani
 * zmienić kolejności; mogą dojść nowe elementy.
 */
const baseline = JSON.parse(readFileSync("e2e/fixtures/kreator-uklad-wzorzec.json", "utf8")) as {
  ids: string[];
  cats: { value: string; label: string }[];
  subgroups: Record<string, { value: string; text: string }[]>;
};

function isSubsequence(expected: string[], actual: string[]): string | null {
  let i = 0;
  for (const a of actual) if (a === expected[i]) i++;
  return i === expected.length ? null : expected[i];
}

test("układ panelu: id pól i opcje list nie znikają ani nie zmieniają kolejności", async ({
  page,
}) => {
  await prepareKreator(page);
  await page.goto("/#/ustawienia");
  await expect(page.locator("#new-price-category")).toBeVisible();
  await openExtraFields(page);

  const current = await page.evaluate(async () => {
    const ids = [
      ...document.querySelectorAll("details.settings-add-group")[0].querySelectorAll("[id]"),
    ].map((e) => e.id);
    const cats = [...document.querySelectorAll("#new-price-category option")].map((o) => ({
      value: (o as HTMLOptionElement).value,
      label: o.textContent ?? "",
    }));
    const sel = document.querySelector("#new-price-category") as HTMLSelectElement;
    const prefix = document.querySelector("#new-price-prefix") as HTMLSelectElement;
    const subgroups: Record<string, { value: string; text: string }[]> = {};
    for (const c of cats) {
      sel.value = c.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 50));
      subgroups[c.value] = [...prefix.options].map((o) => ({
        value: o.value,
        text: o.textContent ?? "",
      }));
    }
    return { ids, cats, subgroups };
  });

  expect(
    isSubsequence(baseline.ids, current.ids),
    "id pola zniknęło lub zmieniło kolejność"
  ).toBeNull();
  expect(current.cats).toEqual(baseline.cats);
  for (const cat of baseline.cats) {
    const got = current.subgroups[cat.value].filter((o) => o.value !== "");
    expect(got, `podgrupy kategorii ${cat.value}`).toEqual(baseline.subgroups[cat.value]);
  }
});
