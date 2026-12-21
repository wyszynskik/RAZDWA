/**
 * Wycofanie sekcji „Dopłaty i opcje fabryczne” (D-232, poprawka): ta sekcja
 * pokazywała drugi raz te same klucze, które są wierszami zakładek kategorii
 * (CAD wielkoformatowy, Introligatornia, Druk A4/A3, Banner, Roll-up, Wlepki,
 * Dopłaty globalne…). Każdy klucz z rejestru ma mieć JEDNO miejsce edycji i ✕:
 * swoją zakładkę. Kwoty i mechanika ✕ bez zmian.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BASE_PRICE_CATEGORIES } from "../src/core/productCat";
import { FACTORY_OPTIONS } from "../src/core/factorySurcharges";

const USTAWIENIA = readFileSync(resolve(__dirname, "../src/ui/views/ustawienia.ts"), "utf8");

describe("Dopłaty i opcje fabryczne — bez dublowania kluczy", () => {
  it("Ustawienia nie renderują osobnej sekcji fabrycznej (lista, edycja, ✕, przywracanie)", () => {
    for (const marker of [
      'id="factory-options-group"',
      'id="factory-options-list"',
      'id="factory-restore-host"',
      'data-action="edit-factory"',
      'data-action="delete-factory"',
      'data-action="save-factory-edit"',
      "data-factory-row=",
    ]) {
      expect(USTAWIENIA.includes(marker), marker).toBe(false);
    }
  });

  it("przywracanie zostaje w zakładce kategorii", () => {
    expect(USTAWIENIA).toContain('id="restore-tombstoned-host"');
    expect(USTAWIENIA).toContain('data-action="restore-tombstoned"');
  });

  it("każdy klucz z rejestru ma swoją zakładkę, więc nic nie traci miejsca edycji", () => {
    for (const opt of FACTORY_OPTIONS) {
      const tabs = BASE_PRICE_CATEGORIES.filter((c) =>
        c.prefixes.some((p) => opt.key.startsWith(p))
      );
      expect(tabs.length, `${opt.key}: brak zakładki`).toBeGreaterThan(0);
    }
  });

  it("opcje D-231 (CAD, Introligatornia, Druk, Banner, Roll-up, Artykuły) nie należą do Dopłat globalnych", () => {
    const modifiers = BASE_PRICE_CATEGORIES.find((c) => c.id === "modifiers");
    expect(modifiers).toBeDefined();
    const d231 = FACTORY_OPTIONS.filter(
      (o) => !o.key.startsWith("modifier-") && !o.key.startsWith("wlepki-")
    );
    expect(d231.length).toBeGreaterThan(20);
    for (const opt of d231) {
      expect(
        modifiers!.prefixes.some((p) => opt.key.startsWith(p)),
        `${opt.key} nie może być w zakładce Dopłaty globalne`
      ).toBe(false);
    }
  });
});
