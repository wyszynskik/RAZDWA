/**
 * Trwałe usunięcie (tombstone) progu Wizytówek — standard (85x55/90x50 ×
 * none/matt_gloss/softtouch) i DELUXE. Rozszerzenie generalizacji z
 * Zaproszeń/Ulotek/Dyplomów/Plakatów (core/tombstones.ts) na kategorię
 * "wizytowki". Mechanizm odczytu (mergeStoredQuantityTable →
 * tombstonedQuantities z core/compat.ts) jest już tombstone-safe od strony
 * kalkulatora — ten plik dowodzi, że dotyczy to też rzeczywistej ścieżki
 * quoteWizytowki/calculateBusinessCards, nie tylko niskopoziomowego helpera.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { quoteWizytowki } from "../src/categories/wizytowki-druk-cyfrowy";
import { mergeStoredQuantityTable } from "../src/core/compat";
import { resetPrices, setPrice, getPrice } from "../src/services/priceService";
import {
  buildTombstoneKey,
  isTombstoneAllowedForCategory,
  isTombstoneSuppressedKey,
} from "../src/core/tombstones";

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

function tombstone(originalKey: string): void {
  const current = getPrice("defaultPrices") as Record<string, number | null>;
  setPrice("defaultPrices", { ...current, [buildTombstoneKey(originalKey)]: 1 });
}

function lift(originalKey: string): void {
  const current = { ...(getPrice("defaultPrices") as Record<string, number | null>) };
  delete current[buildTombstoneKey(originalKey)];
  setPrice("defaultPrices", current);
}

describe("Wizytówki standard — trwałe usunięcie progu", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("bez znaczników próg 250 szt (85x55, bez folii) jest obecny (baseline)", () => {
    const res = quoteWizytowki({ format: "85x55", folia: "none", qty: 250, express: false });
    expect(res.basePrice).toBe(110);
  });

  it("usuń fabryczny: próg znika z tabeli (nie wraca jako cena domyślna) — cena liczona z interpolacji sąsiadów", () => {
    tombstone("wizytowki-85x55-none-250szt");
    const res = quoteWizytowki({ format: "85x55", folia: "none", qty: 250, express: false });
    // Sąsiedzi 200 szt (96 zł) i 300 szt (125 zł): interpolacja na 250 = 110,5 ≠ 110 (fabryczna).
    expect(res.basePrice).toBe(110.5);
  });

  it("izolacja formatów: usunięcie w 85x55 nie wpływa na 90x50", () => {
    tombstone("wizytowki-85x55-none-250szt");
    const res = quoteWizytowki({ format: "90x50", folia: "none", qty: 250, express: false });
    expect(res.basePrice).toBe(120);
  });

  it("satyna liczona od tej samej (już odfiltrowanej) bazy — usunięcie qty dotyczy też satyny", () => {
    tombstone("wizytowki-85x55-none-250szt");
    const res = quoteWizytowki({
      format: "85x55",
      folia: "none",
      qty: 250,
      express: false,
      isSatin: true,
    });
    expect(res.basePrice).toBe(110.5);
  });

  it("dodaj ponownie: zdjęcie znacznika (lift) przywraca fabryczny próg", () => {
    tombstone("wizytowki-85x55-none-250szt");
    expect(
      quoteWizytowki({ format: "85x55", folia: "none", qty: 250, express: false }).basePrice
    ).toBe(110.5);

    lift("wizytowki-85x55-none-250szt");
    expect(
      quoteWizytowki({ format: "85x55", folia: "none", qty: 250, express: false }).basePrice
    ).toBe(110);
  });

  it("D-102: wszystkie progi 85x55/none usunięte → calculateBusinessCards rzuca (nigdy 0 zł)", () => {
    for (const qty of [50, 100, 150, 200, 250, 300, 400, 500, 1000]) {
      tombstone(`wizytowki-85x55-none-${qty}szt`);
    }
    expect(() =>
      quoteWizytowki({ format: "85x55", folia: "none", qty: 250, express: false })
    ).toThrow();
  });
});

describe("Wizytówki DELUXE — trwałe usunięcie progu (dodany przez admina, bez seedu fabrycznego)", () => {
  beforeEach(() => {
    stubStorage();
  });

  afterEach(() => {
    storage = {};
    resetPrices();
    vi.unstubAllGlobals();
  });

  it("usuń dodany: próg DELUXE dodany przez admina znika po oznaczeniu", () => {
    const current = getPrice("defaultPrices") as Record<string, number | null>;
    setPrice("defaultPrices", {
      ...current,
      "wizytowki-deluxe_uv3d_softtouch-50szt": 120,
      "wizytowki-deluxe_uv3d_softtouch-100szt": 180,
    });
    expect(
      quoteWizytowki({ family: "deluxe", deluxeOpt: "uv3d_softtouch", qty: 50, express: false })
        .basePrice
    ).toBe(120);

    tombstone("wizytowki-deluxe_uv3d_softtouch-50szt");
    // Jeden pozostały punkt (100szt/180zł) → tryb per-unit (qty poniżej jedynego punktu = cena punktu).
    expect(
      quoteWizytowki({ family: "deluxe", deluxeOpt: "uv3d_softtouch", qty: 50, express: false })
        .basePrice
    ).toBe(180);
  });
});

describe("Wizytówki — mergeStoredQuantityTable (niskopoziomowo, bez GAS) nie wskrzesza usuniętej ilości", () => {
  it("usunięta ilość nie wraca jako wpis bazowej tabeli", () => {
    const merged = mergeStoredQuantityTable(
      "wizytowki-85x55-none-",
      { 50: 65, 100: 75, 150: 85 },
      (key) => {
        const m = key.match(/^(?:.*-)?(\d+)szt$/i);
        return m ? Number.parseInt(m[1], 10) : null;
      }
    );
    expect(merged).toEqual({ 50: 65, 100: 75, 150: 85 });
  });
});

describe("Wizytówki jest teraz dozwolona kategoria (TOMBSTONE_ALLOWED_CATEGORIES)", () => {
  it("isTombstoneAllowedForCategory + rodzina kluczy", () => {
    expect(isTombstoneAllowedForCategory("wizytowki")).toBe(true);
    expect(isTombstoneSuppressedKey("wizytowki", "wizytowki-85x55-none-250szt")).toBe(true);
  });
});
