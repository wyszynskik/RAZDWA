/**
 * Czysta decyzja shouldAutoApply — serce auto-zastosowania katalogu w tle.
 * Testujemy ją w izolacji (bez sieci, DOM i zegara watchera), bo to ona
 * rozstrzyga, czy wolno podmienić cennik bez kliknięcia.
 */
import { describe, it, expect } from "vitest";
import { shouldAutoApply, AUTO_APPLY_AFTER_MS } from "../src/services/catalogSync";

const NOW = 1_700_000_000_000;

describe("shouldAutoApply — ścieżka 72 h", () => {
  it("przed upływem 72 h: false", () => {
    const behindSince = NOW - (AUTO_APPLY_AFTER_MS - 60_000);
    expect(shouldAutoApply({ behindSince, now: NOW, dirty: false, variantsRemoved: 0 })).toBe(
      false
    );
  });

  it("po 72 h i czysto: true", () => {
    const behindSince = NOW - (AUTO_APPLY_AFTER_MS + 1);
    expect(shouldAutoApply({ behindSince, now: NOW, dirty: false, variantsRemoved: 0 })).toBe(true);
  });

  it("po 72 h, ale dirty: false", () => {
    const behindSince = NOW - (AUTO_APPLY_AFTER_MS + 1);
    expect(shouldAutoApply({ behindSince, now: NOW, dirty: true, variantsRemoved: 0 })).toBe(false);
  });

  it("po 72 h, ale variantsRemoved > 0: false", () => {
    const behindSince = NOW - (AUTO_APPLY_AFTER_MS + 1);
    expect(shouldAutoApply({ behindSince, now: NOW, dirty: false, variantsRemoved: 2 })).toBe(
      false
    );
  });

  it("brak behindSince: false", () => {
    expect(shouldAutoApply({ behindSince: null, now: NOW, dirty: false, variantsRemoved: 0 })).toBe(
      false
    );
  });

  it("dokładnie na granicy 72 h: true (>=)", () => {
    const behindSince = NOW - AUTO_APPLY_AFTER_MS;
    expect(shouldAutoApply({ behindSince, now: NOW, dirty: false, variantsRemoved: 0 })).toBe(true);
  });
});

describe("shouldAutoApply — firstRun (ma priorytet nad 72 h)", () => {
  it("firstRun i czysto: true nawet bez behindSince", () => {
    expect(
      shouldAutoApply({
        behindSince: null,
        now: NOW,
        dirty: false,
        variantsRemoved: 0,
        firstRun: true,
      })
    ).toBe(true);
  });

  it("firstRun, ale variantsRemoved > 0: false (lokalne warianty nieznane arkuszowi)", () => {
    expect(
      shouldAutoApply({
        behindSince: null,
        now: NOW,
        dirty: false,
        variantsRemoved: 1,
        firstRun: true,
      })
    ).toBe(false);
  });

  it("firstRun, ale dirty: false", () => {
    expect(
      shouldAutoApply({
        behindSince: null,
        now: NOW,
        dirty: true,
        variantsRemoved: 0,
        firstRun: true,
      })
    ).toBe(false);
  });
});
