/**
 * D-237: cena w tabeli Ustawień zapisuje się dokładnie taka, jaką wpisano,
 * albo wcale. Czyste funkcje: formatowanie pola i plan zapisu (flush).
 */
import { describe, it, expect } from "vitest";
import {
  formatPriceForInput,
  planPriceFlush,
  type PriceFlushRow,
} from "../src/ui/views/ustawienia";

describe("formatPriceForInput", () => {
  it.each([
    [53, "53.00"],
    [0.125, "0.125"],
    [0.085, "0.085"],
    [0, "0.00"],
    [1234.5, "1234.50"],
    [12.3456789, "12.345679"],
    [0.1 + 0.2, "0.30"],
  ])("%s → %s", (value, expected) => {
    expect(formatPriceForInput(value)).toBe(expected);
  });

  it.each([[null], [undefined], [Number.NaN], [Number.POSITIVE_INFINITY]])(
    "%s → pusty tekst",
    (value) => {
      expect(formatPriceForInput(value as number | null | undefined)).toBe("");
    }
  );
});

function row(raw: string, orig: string, extra: Partial<PriceFlushRow> = {}): PriceFlushRow {
  return { key: "k1", label: "Pozycja 1", raw, orig, disabled: false, ...extra };
}

describe("planPriceFlush", () => {
  it("nietknięty wiersz nie dotyka prices (0.125 zostaje 0.125)", () => {
    const plan = planPriceFlush([row("0.125", "0.125")]);
    expect(plan.updates).toEqual([]);
    expect(plan.errors).toEqual([]);
  });

  it("nietknięty wiersz z białymi znakami też jest pomijany", () => {
    expect(planPriceFlush([row(" 53.00 ", "53.00")]).updates).toEqual([]);
  });

  it.each([
    ["12,5", 12.5],
    ["12.5", 12.5],
    ["  7,25 ", 7.25],
    ["0", 0],
    ["", null],
  ])("zmieniony „%s” → %s", (raw, expected) => {
    const plan = planPriceFlush([row(raw, "99.00")]);
    expect(plan.errors).toEqual([]);
    expect(plan.updates).toEqual([{ key: "k1", value: expected }]);
  });

  it.each([["-10"], ["12-5"], ["abc"], ["12zł"], ["1.2.3"]])(
    "błędny „%s” → błąd, brak update",
    (raw) => {
      const plan = planPriceFlush([row(raw, "99.00")]);
      expect(plan.updates).toEqual([]);
      expect(plan.errors).toEqual([{ key: "k1", label: "Pozycja 1" }]);
    }
  );

  it("pola disabled (cena pochodna) są pomijane nawet przy innym tekście", () => {
    const plan = planPriceFlush([row("abc", "99.00", { disabled: true })]);
    expect(plan.updates).toEqual([]);
    expect(plan.errors).toEqual([]);
  });

  it("błąd w jednym wierszu: poprawne wiersze NIE są w planie (nic nie jest stosowane)", () => {
    const plan = planPriceFlush([
      row("5", "4.00", { key: "a", label: "A" }),
      row("-1", "4.00", { key: "b", label: "B" }),
      row("x", "4.00", { key: "c", label: "C" }),
    ]);
    expect(plan.updates).toEqual([]);
    expect(plan.errors.map((e) => e.key)).toEqual(["b", "c"]);
  });
});
