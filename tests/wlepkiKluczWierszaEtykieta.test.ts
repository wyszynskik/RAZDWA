/**
 * D-234 (diagnoza tylko do odczytu): wiersz klientki „Rozłożenie wielu
 * projektów” dodany kreatorem do grupy wlepki-standard-folia ma klucz z
 * nienumerycznym sufiksem (slug etykiety). Ten test dowodzi, że taki klucz NIE
 * wpływa na cenę Wlepek m² ani szt. — jest „osierocony”, nie dolicza się do
 * niczego. Klucze z sufiksem liczbowym (np. wlepki-standard-folia-1-5) to
 * progi cennika i wpływają na cenę — celowo nie są tu objęte.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let storage: Record<string, string> = {};
function stubStorage(): void {
  storage = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage[k] ?? null,
    setItem: (k: string, v: string) => {
      storage[k] = String(v);
    },
    removeItem: (k: string) => {
      delete storage[k];
    },
    clear: () => {
      storage = {};
    },
  });
}

async function grid(extraKeys: Record<string, number>): Promise<Record<string, string>> {
  vi.resetModules();
  const ps = await import("../src/services/priceService");
  if (Object.keys(extraKeys).length > 0) {
    const next = { ...(ps.getPrice("defaultPrices") as Record<string, number | null>) };
    Object.assign(next, extraKeys);
    ps.setPrice("defaultPrices", next);
  }
  const wl = await import("../src/categories/wlepki-naklejki");
  const out: Record<string, string> = {};
  for (const g of wl.getWlepkiM2Groups())
    for (const area of [0.5, 1, 2, 6, 30, 80])
      for (const express of [false, true])
        out[`m2|${g.id}|${area}|${express}`] = JSON.stringify(
          wl.calculateWlepki({ groupId: g.id, area, modifiers: [], express })
        );
  for (const t of wl.getWlepkiSztTables())
    for (const qty of [1, 5, 20, 100, 500])
      out[`szt|${t.id}|${qty}`] = JSON.stringify(
        wl.calculateWlepkiSzt({ tableId: t.id, qty, express: false } as never)
      );
  return out;
}

describe("klucz wiersza z etykietą w grupie wlepki-standard-folia", () => {
  beforeEach(stubStorage);
  afterEach(() => vi.unstubAllGlobals());

  it("nienumeryczny sufiks nie zmienia ceny Wlepek", async () => {
    // Kontrola: ta sama ścieżka zapisu (pełna mapa defaultPrices) z kluczem spoza Wlepek —
    // odcina artefakt samego nadpisania mapy od wpływu badanych kluczy.
    const before = await grid({ "zzz-klucz-spoza-wlepek": 5 });
    const after = await grid({
      "wlepki-standard-folia-rozlozenie-wielu-projektow": 5,
      "wlepki-standard-folia-liczba-projektow": 5,
    });
    expect(Object.keys(before).length).toBeGreaterThan(20);
    expect(after).toEqual(before);
  });
});
