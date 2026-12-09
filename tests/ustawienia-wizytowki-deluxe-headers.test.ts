import { afterEach, describe, it, expect } from "vitest";
import { getCategoryKeys, getCategorySectionTitle } from "../src/ui/views/ustawienia";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import type { PriceCategory } from "../src/core/productCat";
import { setVariantDefinitions } from "../src/services/priceService";

function categoryById(id: string): PriceCategory {
  const found = BASE_PRICE_CATEGORIES.find((c) => c.id === id);
  if (!found) throw new Error(`Brak kategorii ${id} w BASE_PRICE_CATEGORIES`);
  return found;
}

/** Liczy, ile RAZY (nieciągłych wystąpień) każdy tytuł nagłówka pojawia się
 * w kolejności `keys` — jeśli tytuł wystąpił w dwóch różnych blokach, licznik
 * dla niego jest > 1 (to właśnie jest "powtórzony nagłówek"). */
function countHeaderOccurrences(
  keys: string[],
  titleOf: (key: string) => string
): Map<string, number> {
  const counts = new Map<string, number>();
  let previous: string | null = null;
  for (const key of keys) {
    const title = titleOf(key);
    if (title !== previous) {
      counts.set(title, (counts.get(title) ?? 0) + 1);
    }
    previous = title;
  }
  return counts;
}

afterEach(() => {
  setVariantDefinitions([]);
});

describe("Wizytówki DELUXE — nagłówki się nie powtarzają (ustawienia.ts)", () => {
  it("2 typy DELUXE × 3 progi + nowy próg → po 1 nagłówku na typ, bez przeplatania", () => {
    const prices: Record<string, number> = {
      "wizytowki-deluxe_uv3d_gold_softtouch-50szt": 10,
      "wizytowki-deluxe_uv3d_softtouch-50szt": 11,
      "wizytowki-deluxe_uv3d_gold_softtouch-100szt": 12,
      "wizytowki-deluxe_uv3d_softtouch-100szt": 13,
      "wizytowki-deluxe_uv3d_gold_softtouch-200szt": 14,
      "wizytowki-deluxe_uv3d_softtouch-200szt": 15,
      // nowy próg dodany TYLKO dla softtouch (nie gold) — musi lądować pod
      // istniejącym nagłówkiem SOFTTOUCH, nie tworzyć trzeci blok.
      "wizytowki-deluxe_uv3d_softtouch-300szt": 16,
    };

    const category = categoryById("wizytowki");
    const keys = getCategoryKeys(prices, category);
    const titleOf = (key: string) => getCategorySectionTitle(category, key);
    const counts = countHeaderOccurrences(keys, titleOf);

    expect(counts.get("Wizytówki DELUXE – UV 3D + SOFTTOUCH")).toBe(1);
    expect(counts.get("Wizytówki DELUXE – UV 3D + ZŁOCENIE + SOFTTOUCH")).toBe(1);

    // SOFTTOUCH blok musi zawierać wszystkie 4 progi, w tym nowy (300).
    const softKeys = keys.filter((k) => titleOf(k) === "Wizytówki DELUXE – UV 3D + SOFTTOUCH");
    expect(softKeys).toEqual([
      "wizytowki-deluxe_uv3d_softtouch-50szt",
      "wizytowki-deluxe_uv3d_softtouch-100szt",
      "wizytowki-deluxe_uv3d_softtouch-200szt",
      "wizytowki-deluxe_uv3d_softtouch-300szt",
    ]);
  });

  it("DELUXE idzie PO 6 natywnych grupach (standard/foliowane/Soft touch × 2 rozmiary)", () => {
    const prices: Record<string, number> = {
      "wizytowki-deluxe_uv3d_softtouch-50szt": 10,
      "wizytowki-85x55-none-100": 5,
      "wizytowki-90x50-matt_gloss-100": 6,
    };
    const category = categoryById("wizytowki");
    const keys = getCategoryKeys(prices, category);
    expect(keys.indexOf("wizytowki-deluxe_uv3d_softtouch-50szt")).toBeGreaterThan(
      keys.indexOf("wizytowki-85x55-none-100")
    );
    expect(keys.indexOf("wizytowki-deluxe_uv3d_softtouch-50szt")).toBeGreaterThan(
      keys.indexOf("wizytowki-90x50-matt_gloss-100")
    );
  });
});
