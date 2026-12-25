import { describe, it, expect, beforeEach } from "vitest";
import {
  quoteArtykulyBiurowe,
  renderArticleItem,
  getRenderedArtykulyBiuroweCategories,
} from "../src/categories/artykuly-biurowe";
import { PRICES_STORAGE_KEY } from "../src/services/priceService";

describe("Artykuły Biurowe Category", () => {
  it("should calculate single item", () => {
    const result = quoteArtykulyBiurowe({
      selectedItems: [
        {
          categoryName: "TECZKI",
          itemId: "teczka-biala-gumka",
          itemName: "Teczka biała z gumką",
          quantity: 1,
          price: 4.0,
        },
      ],
    });
    expect(result.itemsCount).toBe(1);
    expect(result.totalQuantity).toBe(1);
    expect(result.totalPrice).toBe(4.0);
  });

  it("should calculate multiple items with different quantities", () => {
    const result = quoteArtykulyBiurowe({
      selectedItems: [
        {
          categoryName: "TECZKI",
          itemId: "teczka-biala-gumka",
          itemName: "Teczka biała z gumką",
          quantity: 2,
          price: 4.0,
        },
        {
          categoryName: "SKOROSZYT",
          itemId: "skoroszyt-durable",
          itemName: "Skoroszyt DURABLE",
          quantity: 1,
          price: 10.0,
        },
      ],
    });
    expect(result.itemsCount).toBe(2);
    expect(result.totalQuantity).toBe(3);
    expect(result.totalPrice).toBe(18.0); // 2*4 + 1*10
  });

  it("should calculate multiple items with quantities", () => {
    const result = quoteArtykulyBiurowe({
      selectedItems: [
        {
          categoryName: "TECZKI",
          itemId: "teczka-niebieska-twarda",
          itemName: "Teczka niebieska twarda",
          quantity: 5,
          price: 15.0,
        },
        {
          categoryName: "NOŚNIKI",
          itemId: "pendrive-32gb",
          itemName: "PENDRIVE 32GB",
          quantity: 3,
          price: 28.0,
        },
        {
          categoryName: "KOPERTY",
          itemId: "koperta-zwykla",
          itemName: "KOPERTY zwykłe",
          quantity: 10,
          price: 0.65,
        },
      ],
    });
    expect(result.itemsCount).toBe(3);
    expect(result.totalQuantity).toBe(18); // 5 + 3 + 10
    expect(result.totalPrice).toBe(165.5); // 5*15 + 3*28 + 10*0.65 = 75 + 84 + 6.5
  });

  it("should handle high-value items", () => {
    const result = quoteArtykulyBiurowe({
      selectedItems: [
        {
          categoryName: "NOŚNIKI",
          itemId: "pendrive-32gb",
          itemName: "PENDRIVE 32GB",
          quantity: 10,
          price: 28.0,
        },
      ],
    });
    expect(result.itemsCount).toBe(1);
    expect(result.totalQuantity).toBe(10);
    expect(result.totalPrice).toBe(280.0);
  });

  it("should round prices correctly", () => {
    const result = quoteArtykulyBiurowe({
      selectedItems: [
        {
          categoryName: "SEGREGATORY",
          itemId: "segregator-7cm",
          itemName: "SEGREGATOR 7 cm",
          quantity: 3,
          price: 13.0,
        },
        {
          categoryName: "ARTYKUŁY PISZCZE",
          itemId: "dugopis",
          itemName: "Długopis",
          quantity: 7,
          price: 6.0,
        },
      ],
    });
    expect(result.itemsCount).toBe(2);
    expect(result.totalQuantity).toBe(10);
    expect(result.totalPrice).toBe(81.0); // 3*13 + 7*6
  });
});

describe("renderArticleItem — brak ceny (D-102)", () => {
  const item = (price: number | null) => ({ id: "x-1", name: "Pozycja X", price });

  it.each([0, null])("cena %s → „—” i wyłączony przycisk", (price) => {
    const html = renderArticleItem(item(price));
    expect(html).toContain(">—</span>");
    expect(html).not.toContain("0.00 zł");
    expect(html).toContain('data-has-price="0"');
    expect(html).toMatch(/item-add-btn[^>]*disabled/);
    expect(html).toContain("Brak ceny");
  });

  it("cena 4 → „4.00 zł” i aktywny przycisk", () => {
    const html = renderArticleItem(item(4));
    expect(html).toContain("4.00 zł");
    expect(html).toContain('data-has-price="1"');
    expect(html).not.toMatch(/item-add-btn[^>]*disabled/);
    expect(html).not.toContain("Brak ceny");
  });
});

describe("Koperty A–G — render", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    });
  });

  const koperta = () =>
    getRenderedArtykulyBiuroweCategories()
      .flatMap((c) => c.items)
      .find((i) => i.id === "koperty-a")!;

  it("Koperta A bez zapisanej ceny → „—”", () => {
    const html = renderArticleItem(koperta());
    expect(html).toContain(">—</span>");
    expect(html).toMatch(/item-add-btn[^>]*disabled/);
  });

  it("Koperta A z zapisaną ceną 1,50 → „1.50 zł” i aktywny przycisk", () => {
    vi.stubGlobal("localStorage", {
      getItem: (k: string) =>
        k === PRICES_STORAGE_KEY ? JSON.stringify({ "koperty-a": 1.5 }) : null,
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    });
    const html = renderArticleItem(koperta());
    expect(html).toContain("1.50 zł");
    expect(html).not.toMatch(/item-add-btn[^>]*disabled/);
  });
});
