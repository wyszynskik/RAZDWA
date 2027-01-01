import { describe, it, expect, vi, afterEach } from "vitest";
import { renderLoadError } from "../src/ui/viewHelpers";

type FakeEl = { className: string; textContent: string };

function setup() {
  const box: FakeEl = { className: "", textContent: "" };
  vi.stubGlobal("document", { createElement: vi.fn(() => box) });
  let innerHtmlSet = false;
  const replaceChildren = vi.fn();
  const container = {
    replaceChildren,
    set innerHTML(_v: string) {
      innerHtmlSet = true;
    },
  } as unknown as HTMLElement;
  return { box, container, replaceChildren, wasInnerHtmlSet: () => innerHtmlSet };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("renderLoadError", () => {
  it("wstawia treść wyjątku przez textContent, bez innerHTML", () => {
    const t = setup();
    renderLoadError(t.container, new Error("<img src=x onerror=alert(1)>"));
    expect(t.box.className).toBe("error");
    expect(t.box.textContent).toBe("Błąd ładowania: <img src=x onerror=alert(1)>");
    expect(t.replaceChildren).toHaveBeenCalledWith(t.box);
    expect(t.wasInnerHtmlSet()).toBe(false);
  });

  it("obsługuje err niebędący Error", () => {
    const t = setup();
    renderLoadError(t.container, "<b>x</b>");
    expect(t.box.textContent).toBe("Błąd ładowania: <b>x</b>");
    expect(t.wasInnerHtmlSet()).toBe(false);
  });
});
