import { describe, it, expect } from "vitest";
import {
  TOMBSTONE_PREFIX,
  TOMBSTONE_ALLOWED_CATEGORIES,
  isTombstoneAllowedForCategory,
  isTombstoneSuppressedKey,
  buildTombstoneKey,
  isTombstoneKey,
  originalKeyFromTombstone,
  isTombstoned,
  collectTombstonedKeys,
  stripTombstonedOriginals,
} from "../src/core/tombstones";

describe("tombstones — budowa i rozpoznanie", () => {
  it("buildTombstoneKey dokleja prefiks", () => {
    expect(buildTombstoneKey("zaproszenia-a6-single-normal-50")).toBe(
      `${TOMBSTONE_PREFIX}zaproszenia-a6-single-normal-50`
    );
  });

  it("isTombstoneKey rozpoznaje po prefiksie, niezależnie od wartości", () => {
    expect(isTombstoneKey("__deleted__zaproszenia-a6-single-normal-50")).toBe(true);
    expect(isTombstoneKey("zaproszenia-a6-single-normal-50")).toBe(false);
    expect(isTombstoneKey("solwent-150g-1")).toBe(false);
  });

  it("originalKeyFromTombstone odwraca budowę", () => {
    expect(originalKeyFromTombstone("__deleted__zaproszenia-a6-single-normal-50")).toBe(
      "zaproszenia-a6-single-normal-50"
    );
    expect(originalKeyFromTombstone("zaproszenia-a6-single-normal-50")).toBeNull();
  });

  it("znacznik nie zaczyna się od prefiksu kategorii zaproszenia-", () => {
    expect(buildTombstoneKey("zaproszenia-a6-single-normal-50").startsWith("zaproszenia-")).toBe(
      false
    );
  });

  it("znacznik nie zawiera kropki (separator bezpieczny dla GAS/IDB)", () => {
    expect(buildTombstoneKey("zaproszenia-a6-single-normal-50").includes(".")).toBe(false);
  });
});

describe("tombstones — isTombstoned / collect", () => {
  it("isTombstoned wykrywa niezależnie od wartości znacznika (także null)", () => {
    expect(isTombstoned({ "__deleted__zaproszenia-x-50": 1 }, "zaproszenia-x-50")).toBe(true);
    expect(isTombstoned({ "__deleted__zaproszenia-x-50": null }, "zaproszenia-x-50")).toBe(true);
    expect(isTombstoned({ "zaproszenia-x-50": 12 }, "zaproszenia-x-50")).toBe(false);
  });

  it("collectTombstonedKeys zwraca klucze oryginalne", () => {
    const set = collectTombstonedKeys({
      "__deleted__zaproszenia-a6-single-normal-50": 1,
      "__deleted__zaproszenia-a6-single-normal-75": null,
      "zaproszenia-a6-single-normal-10": 12,
      "solwent-150g-1": 3,
    });
    expect([...set].sort()).toEqual([
      "zaproszenia-a6-single-normal-50",
      "zaproszenia-a6-single-normal-75",
    ]);
  });
});

describe("tombstones — stripTombstonedOriginals", () => {
  it("usuwa oznaczone oryginały, zostawia znaczniki i resztę", () => {
    const out = stripTombstonedOriginals({
      "zaproszenia-a6-single-normal-50": 12,
      "__deleted__zaproszenia-a6-single-normal-50": 1,
      "zaproszenia-a6-single-normal-10": 8,
      "solwent-150g-1": 3,
    });
    expect(out).toEqual({
      "__deleted__zaproszenia-a6-single-normal-50": 1,
      "zaproszenia-a6-single-normal-10": 8,
      "solwent-150g-1": 3,
    });
  });

  it("bez znaczników zwraca kopię identyczną (nie mutuje wejścia)", () => {
    const input = { "zaproszenia-a6-single-normal-10": 8, "solwent-150g-1": 3 };
    const out = stripTombstonedOriginals(input);
    expect(out).toEqual(input);
    expect(out).not.toBe(input);
  });

  it("re-add: brak znacznika = klucz zostaje (kolizja z kluczem użytkownika)", () => {
    // Po zdjęciu znacznika (lift) oryginał z nową ceną użytkownika przechodzi.
    const afterLift = {
      "zaproszenia-a6-single-normal-50": 99,
      "zaproszenia-a6-single-normal-10": 8,
    };
    expect(stripTombstonedOriginals(afterLift)).toEqual(afterLift);
  });
});

describe("tombstones — zakres kategorii", () => {
  it("dozwolone: zaproszenia, ulotki, dyplomy, dyplomy-eko, plakaty-a4-a3, wizytowki, canvas, wycinanie-folii", () => {
    expect(TOMBSTONE_ALLOWED_CATEGORIES).toEqual([
      "zaproszenia",
      "ulotki",
      "dyplomy",
      "dyplomy-eko",
      "plakaty-a4-a3",
      "wizytowki",
      "canvas",
      "wycinanie-folii",
      // D-224
      "vouchery",
      "wlepki",
      "druk-a4-a3",
      "laminowanie",
      "solwent",
      "banner",
      "rollup",
      "folia",
      // D-231
      "plakaty-wf",
      "druk-cad",
      "artykuly",
      "uslugi",
      "koperty",
      // D-232
      "modifiers",
    ]);
    expect(isTombstoneAllowedForCategory("zaproszenia")).toBe(true);
    expect(isTombstoneAllowedForCategory("ulotki")).toBe(true);
    expect(isTombstoneAllowedForCategory("dyplomy")).toBe(true);
    expect(isTombstoneAllowedForCategory("dyplomy-eko")).toBe(true);
    expect(isTombstoneAllowedForCategory("plakaty-a4-a3")).toBe(true);
    expect(isTombstoneAllowedForCategory("wizytowki")).toBe(true);
    expect(isTombstoneAllowedForCategory("canvas")).toBe(true);
    expect(isTombstoneAllowedForCategory("wycinanie-folii")).toBe(true);
    // D-224: kategorie z progami (solwent, banner, rollup, folia, wlepki, ...).
    expect(isTombstoneAllowedForCategory("solwent")).toBe(true);
    expect(isTombstoneAllowedForCategory("banner")).toBe(true);
    expect(isTombstoneAllowedForCategory("rollup")).toBe(true);
    expect(isTombstoneAllowedForCategory("folia")).toBe(true);
    expect(isTombstoneAllowedForCategory("wlepki")).toBe(true);
    // D-231: pozycje płaskie (rozmiary WF, CAD, artykuły, usługi, koperty) też mają ✕ trwałe.
    expect(isTombstoneAllowedForCategory("plakaty-wf")).toBe(true);
    expect(isTombstoneAllowedForCategory("koperty")).toBe(true);
    // D-232: "modifiers" jest dozwolona, ale rodzina łapie WYŁĄCZNIE zadruk >25% i rabat
    // Zaproszeń; reszta modifier-* zostaje przy ✕ = przywrócenie wartości domyślnej (D-105).
    expect(isTombstoneAllowedForCategory("modifiers")).toBe(true);
    expect(isTombstoneSuppressedKey("modifiers", "modifier-satyna")).toBe(false);
    expect(isTombstoneSuppressedKey("modifiers", "modifier-dyn-abc")).toBe(false);
  });
});

describe("tombstones — tylko rodziny kluczy z tłumieniem", () => {
  it("Ulotki: progi ilości tak, inne klucze nie", () => {
    expect(isTombstoneSuppressedKey("ulotki", "ulotki-jed-a6-100")).toBe(true);
    expect(isTombstoneSuppressedKey("ulotki", "ulotki-dwu-a4-1500")).toBe(true);
    expect(isTombstoneSuppressedKey("ulotki", "ulotki-papier-ekstra")).toBe(false);
    expect(isTombstoneSuppressedKey("ulotki", "modifier-dyn-abc")).toBe(false);
  });

  it("Dyplomy i Dyplomy Eko: tylko progi qty", () => {
    expect(isTombstoneSuppressedKey("dyplomy", "dyplomy-qty-10")).toBe(true);
    expect(isTombstoneSuppressedKey("dyplomy", "dyplomy-papier-kreda-a4")).toBe(false);
    expect(isTombstoneSuppressedKey("dyplomy-eko", "dyplomy-eko-A4-qty-50")).toBe(true);
    expect(isTombstoneSuppressedKey("dyplomy-eko", "dyplomy-eko-A4-papier")).toBe(false);
  });

  it("Zaproszenia: cała rodzina; inne kategorie: nigdy", () => {
    expect(isTombstoneSuppressedKey("zaproszenia", "zaproszenia-a6-single-normal-50")).toBe(true);
    expect(isTombstoneSuppressedKey("solwent", "solwent-150g-1")).toBe(false);
    expect(isTombstoneSuppressedKey("modifiers", "modifier-modigliani")).toBe(false);
  });

  it("Plakaty A4-A3: Duży Canon (kreda + satyna) tak, solwent/format nie", () => {
    expect(
      isTombstoneSuppressedKey("plakaty-a4-a3", "plakaty-duzy-canon-a4-170-kreda-130-170-50")
    ).toBe(true);
    expect(
      isTombstoneSuppressedKey("plakaty-a4-a3", "plakaty-duzy-canon-a3-200-kreda-200-100")
    ).toBe(true);
    expect(
      isTombstoneSuppressedKey("plakaty-a4-a3", "plakaty-duzy-canon-a4-200-satyna-200-250")
    ).toBe(true);
    expect(isTombstoneSuppressedKey("plakaty-a4-a3", "solwent-150g-1-50")).toBe(false);
    expect(isTombstoneSuppressedKey("plakaty-a4-a3", "plakaty-format-120g-formatowe-594x841")).toBe(
      false
    );
    expect(isTombstoneSuppressedKey("plakaty-a4-a3", "plakaty-maly-canon-margin-170-A4-10")).toBe(
      false
    );
  });

  it("Wizytówki: standard + softtouch + deluxe tak, modyfikatory nie (D-105)", () => {
    expect(isTombstoneSuppressedKey("wizytowki", "wizytowki-85x55-none-50szt")).toBe(true);
    expect(isTombstoneSuppressedKey("wizytowki", "wizytowki-90x50-matt_gloss-100szt")).toBe(true);
    expect(isTombstoneSuppressedKey("wizytowki", "wizytowki-85x55-softtouch-250szt")).toBe(true);
    expect(isTombstoneSuppressedKey("wizytowki", "wizytowki-deluxe_uv3d_softtouch-50szt")).toBe(
      true
    );
    expect(
      isTombstoneSuppressedKey("wizytowki", "wizytowki-deluxe_uv3d_gold_softtouch-50szt")
    ).toBe(true);
    expect(isTombstoneSuppressedKey("wizytowki", "modifier-satyna")).toBe(false);
    expect(isTombstoneSuppressedKey("wizytowki", "modifier-express")).toBe(false);
  });

  it("Canvas: formaty z/bez oprawy + m² + własny rozmiar tak, EXPRESS nie", () => {
    expect(isTombstoneSuppressedKey("canvas", "canvas-framed-50x30")).toBe(true);
    expect(isTombstoneSuppressedKey("canvas", "canvas-unframed-120x80")).toBe(true);
    expect(isTombstoneSuppressedKey("canvas", "canvas-m2-unframed")).toBe(true);
    expect(isTombstoneSuppressedKey("canvas", "canvas-framed-custom-m2")).toBe(true);
    expect(isTombstoneSuppressedKey("canvas", "canvas-framed-custom-border")).toBe(true);
    expect(isTombstoneSuppressedKey("canvas", "canvas-unframed-custom-m2")).toBe(true);
    // Nie istnieje w kodzie (ramka liczona tylko dla "z oprawą") — regex nie
    // powinien przypadkiem dopasować nic szerszego.
    expect(isTombstoneSuppressedKey("canvas", "canvas-unframed-custom-border")).toBe(false);
    expect(isTombstoneSuppressedKey("canvas", "modifier-express")).toBe(false);
  });

  it("Wycinanie z folii: kolorowa/złoto-srebro (≥1m² i <1m²) tak, inne nie", () => {
    expect(isTombstoneSuppressedKey("wycinanie-folii", "wycinanie-folii-kolorowa")).toBe(true);
    expect(isTombstoneSuppressedKey("wycinanie-folii", "wycinanie-folii-kolorowa-ponizej")).toBe(
      true
    );
    expect(isTombstoneSuppressedKey("wycinanie-folii", "wycinanie-folii-zloto-srebro")).toBe(true);
    expect(
      isTombstoneSuppressedKey("wycinanie-folii", "wycinanie-folii-zloto-srebro-ponizej")
    ).toBe(true);
    expect(isTombstoneSuppressedKey("wycinanie-folii", "modifier-express")).toBe(false);
  });
});
