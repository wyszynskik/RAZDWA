import { describe, it, expect, vi, beforeEach } from "vitest";
import { sendOrderToAppsScript } from "../src/services/orderExportService";
import { loadGasValidator } from "./helpers/gasValidator";
import { item, payloadFor } from "./helpers/orderCases";

const validate = loadGasValidator();

async function sentBody(payload: ReturnType<typeof payloadFor>): Promise<Record<string, any>> {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "application/json" },
    json: async () => ({ ok: true }),
    text: async () => "",
  }));
  (globalThis as any).fetch = fetchMock;
  await sendOrderToAppsScript(payload, {
    enabled: true,
    appsScriptUrl: "https://script.google.com/macros/s/test/exec",
    timeoutMs: 5000,
  });
  return JSON.parse(String((fetchMock.mock.calls[0] as any)[1].body));
}

const area = (w: number, h: number) => (w * h) / 1_000_000;

describe("payload wysyłki przechodzi prawdziwy _validateOrderPayload z gas/Code.gs (D-244)", () => {
  beforeEach(() => {
    (globalThis as any).fetch = undefined;
  });

  it("walidator z Code.gs ma naprawione polskie znaki i odrzuca ilość < 1", () => {
    const r = validate({
      RequestID: "a",
      Telefon: "600123456",
      Produkt: "A",
      "Ilosc sztuk": "0.5",
      "Cena za sztukę": "10",
      "Suma (PLN)": 5,
    });
    expect(r.valid).toBe(false);
    expect(r.message).toBe("Ilosc sztuk musi zawierać wartości >= 1.");
  });

  it("Banner 2 m² zwykły: payload jak dotąd (ilość 2, cena 53.00)", async () => {
    const body = await sentBody(
      payloadFor([
        item({
          quantity: 2,
          unitPrice: 53,
          totalPrice: 106,
          optionsHint: "100cm x 200cm (2 m2), bez oczkowania",
        }),
      ])
    );
    expect(body["Ilosc sztuk"]).toBe("2");
    expect(body["Cena za sztukę"]).toBe("53.00");
    expect(body["Materiał"]).toBe("100cm x 200cm (2 m2), bez oczkowania");
    expect(validate(body).valid).toBe(true);
  });

  it("Banner 2 m² + dopłata 15 zł: cena z dopłatą (60.50), suma 121", async () => {
    const body = await sentBody(
      payloadFor([item({ quantity: 2, unitPrice: 53, totalPrice: 121, optionsHint: "2 m2" })])
    );
    expect(body["Cena za sztukę"]).toBe("60.50");
    expect(validate(body)).toEqual({ valid: true });
  });

  it("Banner 2 m² z EXPRESS (+20%)", async () => {
    const body = await sentBody(
      payloadFor([
        item({
          quantity: 2,
          unitPrice: 53,
          totalPrice: 127.2,
          isExpress: true,
          optionsHint: "2 m2, EXPRESS",
        }),
      ])
    );
    expect(validate(body).valid).toBe(true);
  });

  it("Banner 0,5 m²: ilość 1, cena = cała pozycja, '0,5 m²' w Materiale raz", async () => {
    const body = await sentBody(
      payloadFor([
        item({
          quantity: 0.5,
          unitPrice: 60,
          totalPrice: 30,
          optionsHint: "50cm x 100cm (0.5 m2), bez oczkowania",
        }),
      ])
    );
    expect(body["Ilosc sztuk"]).toBe("1");
    expect(body["Cena za sztukę"]).toBe("30.00");
    expect(body["Materiał"]).toBe("0,5 m², 50cm x 100cm, bez oczkowania");
    expect(validate(body).valid).toBe(true);
  });

  it("order-60d81365: Wycinanie, złoto/srebro, 500×500 mm + robocizna 25 zł", async () => {
    const p = payloadFor([
      item({
        category: "Wycinanie z folii",
        name: "Folia złoto/srebro",
        quantity: area(500, 500),
        unitPrice: 55,
        totalPrice: 38.75,
        optionsHint: "500x500 mm, 0,25 m², kolor: złoto/srebro, Robocizna",
      }),
    ]);
    const body = await sentBody(p);
    expect(body["Ilosc sztuk"]).toBe("1");
    expect(body["Cena za sztukę"]).toBe("38.75");
    expect(body["Suma (PLN)"]).toBe(38.75);
    expect(body["Materiał"].startsWith("0,25 m², 500x500 mm")).toBe(true);
    expect(body["Materiał"].match(/0,25 m²/g)).toHaveLength(1);
    expect(validate(body)).toEqual({ valid: true });
  });

  it("Wycinanie 470×500 mm = '0,235 m²', 300×20 mm = '0,006 m²' (bez zaokrąglenia)", async () => {
    const body = await sentBody(
      payloadFor([
        item({
          quantity: area(470, 500),
          totalPrice: 20,
          optionsHint: "470x500 mm, 0,235 m²",
        }),
        item({
          quantity: area(300, 20),
          totalPrice: 5,
          optionsHint: "300x20 mm, 0,006 m²",
          name: "Inna",
        }),
      ])
    );
    expect(body["Materiał"]).toBe("0,235 m², 470x500 mm | 0,006 m², 300x20 mm");
    expect(validate(body).valid).toBe(true);
  });

  it("Solwent i Wlepki m²: wpisane 0,235 dochodzi bez zaokrąglenia", async () => {
    const body = await sentBody(
      payloadFor([
        item({ name: "Solwent", quantity: 0.235, totalPrice: 12, optionsHint: "0.235m2, EXPRESS" }),
        item({
          name: "Wlepki",
          quantity: 0.235,
          totalPrice: 14,
          optionsHint: "0.235 m², Standard",
        }),
      ])
    );
    expect(body["Materiał"]).toBe("0,235 m², EXPRESS | 0,235 m², Standard");
    expect(validate(body).valid).toBe(true);
  });

  it("stripQuantityPrefix: '470 mm' nie jest obcinane do 'm', a 'm²' nie zostaje jako '²'", async () => {
    const body = await sentBody(
      payloadFor([
        item({ quantity: 3, totalPrice: 30, optionsHint: "470 mm, Standard" }),
        item({ name: "W", quantity: 3, totalPrice: 30, optionsHint: "3 m², Standard" }),
      ])
    );
    expect(body["Materiał"]).toBe("470 mm, Standard | Standard");
  });

  it("Ilość ≥ 1 (także 1,5) zostaje w kolumnie ilości", async () => {
    const body = await sentBody(
      payloadFor([item({ quantity: 1.5, totalPrice: 30, optionsHint: "1.5 m2, x" })])
    );
    expect(body["Ilosc sztuk"]).toBe("1.5");
    expect(body["Cena za sztukę"]).toBe("20.00");
    expect(validate(body).valid).toBe(true);
  });

  it("Druk CAD (cena bez składania i skanów): suma z całej pozycji", async () => {
    const body = await sentBody(
      payloadFor([
        item({
          category: "Druk CAD wielkoformatowy",
          name: "A1 CZ-B",
          quantity: 1500,
          unit: "mm",
          unitPrice: 0.01,
          totalPrice: 45,
          optionsHint: "A1, 1500 mm | Składanie: 2 szt. = 5,00 zł",
        }),
      ])
    );
    expect(validate(body).valid).toBe(true);
  });

  it("Druk CAD 3 × A1 ze składaniem: ilość = arkusze, cena za sztukę z pozycji (D-255)", async () => {
    const body = await sentBody(
      payloadFor([
        item({
          category: "Druk CAD wielkoformatowy",
          name: "A1 CZ-B",
          quantity: 841,
          unit: "mm",
          unitPrice: 24 / 841,
          totalPrice: 30,
          optionsHint:
            "A1 (CZ-B), 3 szt, 841 mm, Cena druku: 3 × A1 = 24,00 zł; Składanie (A1): 3 szt = 6,00 zł",
          payload: { sheets: 3 },
        }),
      ])
    );
    expect(body["Ilosc sztuk"]).toBe("3");
    expect(body["Cena za sztukę"]).toBe("10.00");
    expect(body["Suma (PLN)"]).toBe(30);
    expect(body["Materiał"].split(" | ").length).toBe(body["Produkt"].split(" | ").length);
    expect(body["Materiał"]).toContain("841 mm");
    expect(validate(body).valid).toBe(true);
  });

  it("„|” w opisie pozycji zamieniany na „/” (Materiał ma tyle części co Produkt)", async () => {
    const body = await sentBody(
      payloadFor([
        item({ name: "X", quantity: 2, totalPrice: 20, optionsHint: "2 szt, opis | dodatek" }),
      ])
    );
    expect(body["Materiał"]).toBe("opis / dodatek");
    expect(validate(body).valid).toBe(true);
  });

  it("koszyk mieszany z 5 pozycji i rabatem 10%", async () => {
    const items = [
      item({ name: "Banner", quantity: 2, totalPrice: 121, optionsHint: "2 m2" }),
      item({ name: "Wiz", unit: "szt", quantity: 100, totalPrice: 75, optionsHint: "100 szt, A" }),
      item({
        name: "Ulotki",
        unit: "szt",
        quantity: 5000,
        totalPrice: 301,
        optionsHint: "5000 szt",
      }),
      item({ name: "Wyc", quantity: 0.25, totalPrice: 38.75, optionsHint: "500x500 mm, 0,25 m²" }),
      item({ name: "Solw", quantity: 0.5, totalPrice: 22, optionsHint: "0.5m2" }),
    ];
    const body = await sentBody(payloadFor(items, { adjustmentPercent: -10 }));
    expect(body["Rabat/Doliczenie %"]).toBe(-10);
    expect(validate(body)).toEqual({ valid: true });
  });

  it("'|' w nazwie produktu → '/' (liczba pozycji bez zmian)", async () => {
    const body = await sentBody(
      payloadFor([
        item({ name: "A | B", quantity: 2, totalPrice: 20, optionsHint: "2 m2" }),
        item({ name: "C", quantity: 3, totalPrice: 30, optionsHint: "3 m2" }),
      ])
    );
    expect(body["Produkt"]).toBe("A / B | C");
    expect(validate(body).valid).toBe(true);
  });

  function longItems(n: number) {
    return Array.from({ length: n }, (_, i) =>
      item({
        name: `Wycinanie z folii bardzo długa nazwa pozycji numer ${i + 1} ${"x".repeat(60)}`,
        quantity: 0.235 + i / 1000,
        totalPrice: 20 + i,
        optionsHint: `470x500 mm, ${(0.235 + i / 1000).toFixed(3).replace(".", ",")} m², kolor: złoto/srebro, ${"opis ".repeat(15)}, Dopłata: robocizna`,
      })
    );
  }

  it.each([10, 25])("koszyk z %i pozycji < 1 m² z długimi opisami: Materiał ≤ 500", async (n) => {
    const items = longItems(n);
    const total = items.reduce((s, i) => s + i.totalPrice, 0);
    const body = await sentBody(payloadFor(items, { total }));
    const parts = body["Materiał"].split(" | ");
    expect(body["Materiał"].length).toBeLessThanOrEqual(500);
    expect(body["Produkt"].length).toBeLessThanOrEqual(1000);
    expect(parts).toHaveLength(n);
    expect(body["Produkt"].split(" | ")).toHaveLength(n);
    items.forEach((it, i) => {
      const a = `${String(Number(it.quantity.toFixed(6))).replace(".", ",")} m²`;
      expect(parts[i].startsWith(a)).toBe(true);
    });
    expect(validate(body)).toEqual({ valid: true });
    if (n === 10) expect(body["Materiał"]).toContain("…");
    else expect(body["Materiał"]).not.toContain("470x500");
  });

  it("poniżej limitu tekst Materiału bez zmian", async () => {
    const body = await sentBody(
      payloadFor([
        item({ unit: "szt", quantity: 100, totalPrice: 75, optionsHint: "100 szt, Kreda" }),
      ])
    );
    expect(body["Materiał"]).toBe("Kreda");
    expect(body["Cena za sztukę"]).toBe("0.75");
  });

  it("odmowa serwera bez message nie zwraca tekstu sukcesu; z message przekazuje powód", async () => {
    const mk = (body: unknown) =>
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => body,
        text: async () => "",
      }));
    const cfg = {
      enabled: true,
      appsScriptUrl: "https://script.google.com/macros/s/test/exec",
      timeoutMs: 5000,
    };
    const p = payloadFor([item({ quantity: 2, totalPrice: 20, optionsHint: "2 m2" })]);
    (globalThis as any).fetch = mk({ ok: false });
    const r1 = await sendOrderToAppsScript(p, cfg);
    expect(r1.ok).toBe(false);
    expect(r1.errorType).toBe("gas_error");
    expect(r1.message ?? "").not.toMatch(/zapisane/i);
    (globalThis as any).fetch = mk({ ok: false, message: "Firma przekracza limit 120 znaków." });
    const r2 = await sendOrderToAppsScript(p, cfg);
    expect(r2.message).toBe("Firma przekracza limit 120 znaków.");
  });
});
