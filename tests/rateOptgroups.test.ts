import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { hydrateRateOptgroups } from "../src/ui/rateOptgroups";
import { resetPrices, PRICES_STORAGE_KEY } from "../src/services/priceService";

let storageData: Record<string, string> = {};

beforeEach(() => {
  storageData = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storageData[k] ?? null,
    setItem: (k: string, v: string) => {
      storageData[k] = String(v);
    },
    removeItem: (k: string) => {
      delete storageData[k];
    },
  });
  resetPrices();
});

afterEach(() => {
  storageData = {};
  resetPrices();
  vi.unstubAllGlobals();
});

type FakeOptgroup = {
  dataset: Record<string, string | undefined>;
  label: string;
  setAttribute: (name: string, value: string) => void;
};

function makeOptgroup(dataset: Record<string, string | undefined>, label = ""): FakeOptgroup {
  const el: FakeOptgroup = {
    dataset,
    label,
    setAttribute(name, value) {
      if (name === "label") this.label = value;
    },
  };
  return el;
}

function makeRoot(els: FakeOptgroup[]): ParentNode {
  return {
    querySelectorAll: () => els as unknown as NodeListOf<HTMLElement>,
  } as unknown as ParentNode;
}

describe("hydrateRateOptgroups", () => {
  it("wartość domyślna (brak w localStorage): modifier-satyna 0.12 → 'Satyna (+12%)'", () => {
    const og = makeOptgroup(
      { rateOptgroup: "modifier-satyna", rateDefault: "0.12", rateLabel: "Satyna (+{rate}%)" },
      "Satyna (+12%)"
    );
    hydrateRateOptgroups(makeRoot([og]));
    expect(og.label).toBe("Satyna (+12%)");
  });

  it("nadpisana stawka z localStorage: modifier-satyna 0.2 → 'Satyna (+20%)'", () => {
    storageData[PRICES_STORAGE_KEY] = JSON.stringify({ "modifier-satyna": 0.2 });
    const og = makeOptgroup(
      { rateOptgroup: "modifier-satyna", rateDefault: "0.12", rateLabel: "Satyna (+{rate}%)" },
      "Satyna (+12%)"
    );
    hydrateRateOptgroups(makeRoot([og]));
    expect(og.label).toBe("Satyna (+20%)");
  });

  it("Dyplomy Eko: modifier-satyna-eko domyślnie 0.07 → 'Satyna (+7%)', 0.09 → 'Satyna (+9%)'", () => {
    const def = makeOptgroup(
      {
        rateOptgroup: "modifier-satyna-eko",
        rateDefault: "0.07",
        rateLabel: "Satyna (+{rate}%)",
      },
      "Satyna (+7%)"
    );
    hydrateRateOptgroups(makeRoot([def]));
    expect(def.label).toBe("Satyna (+7%)");

    storageData[PRICES_STORAGE_KEY] = JSON.stringify({ "modifier-satyna-eko": 0.09 });
    const overridden = makeOptgroup(
      {
        rateOptgroup: "modifier-satyna-eko",
        rateDefault: "0.07",
        rateLabel: "Satyna (+{rate}%)",
      },
      "Satyna (+7%)"
    );
    hydrateRateOptgroups(makeRoot([overridden]));
    expect(overridden.label).toBe("Satyna (+9%)");
  });

  it("optgroup bez klucza lub bez szablonu → etykieta nietknięta", () => {
    const noKey = makeOptgroup({ rateLabel: "Satyna (+{rate}%)" }, "Satyna (+12%)");
    const noTpl = makeOptgroup({ rateOptgroup: "modifier-satyna" }, "Satyna (+12%)");
    hydrateRateOptgroups(makeRoot([noKey, noTpl]));
    expect(noKey.label).toBe("Satyna (+12%)");
    expect(noTpl.label).toBe("Satyna (+12%)");
  });
});
