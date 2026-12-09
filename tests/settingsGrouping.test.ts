import { describe, it, expect } from "vitest";
import { groupContiguousBy } from "../src/core/settingsGrouping";

describe("groupContiguousBy", () => {
  it("skleja przeplatane tytuły w nieprzerwane bloki, zachowując kolejność pierwszego wystąpienia", () => {
    const input = ["a1", "b1", "a2", "b2", "a3", "b3"];
    const titleOf = (x: string) => x[0];
    const out = groupContiguousBy(input, titleOf);
    expect(out).toEqual(["a1", "a2", "a3", "b1", "b2", "b3"]);
  });

  it("zachowuje względną kolejność elementów wewnątrz bloku (stabilność)", () => {
    const input = ["b3", "a1", "b1", "a2", "b2"];
    const out = groupContiguousBy(input, (x) => x[0]);
    expect(out).toEqual(["b3", "b1", "b2", "a1", "a2"]);
  });

  it("jednoelementowe/puste wejście nie wywala się", () => {
    expect(groupContiguousBy([], (x: string) => x)).toEqual([]);
    expect(groupContiguousBy(["x"], (x) => x)).toEqual(["x"]);
  });

  it("żaden tytuł nie występuje w dwóch różnych blokach wyniku (brak powtórzonego nagłówka)", () => {
    const input = ["c1", "a1", "b1", "c2", "a2", "b2", "c3", "a3"];
    const out = groupContiguousBy(input, (x) => x[0]);
    const titles = out.map((x) => x[0]);
    // zbierz granice blokow: każdy tytuł powinien pojawić się w JEDNYM
    // nieprzerwanym segmencie
    const seenClosed = new Set<string>();
    let prev: string | null = null;
    for (const t of titles) {
      if (t !== prev) {
        if (prev !== null) seenClosed.add(prev);
        if (seenClosed.has(t)) {
          throw new Error(`tytuł "${t}" wystąpił w dwóch różnych blokach`);
        }
      }
      prev = t;
    }
    expect(out).toHaveLength(input.length);
    expect([...out].sort()).toEqual([...input].sort());
  });

  it("nie gubi żadnego elementu (sumy się zgadzają)", () => {
    const input = ["z", "y", "z", "x", "y", "z"];
    const out = groupContiguousBy(input, (x) => x);
    expect(out).toHaveLength(input.length);
    expect([...out].sort()).toEqual([...input].sort());
  });
});
