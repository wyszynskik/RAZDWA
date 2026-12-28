/**
 * D-252 F: pozycja z własną jednostką („kpl”) przechodzi tę samą budowę zamówienia
 * i prawdziwy walidator z gas/Code.gs co „szt”, a ilość nie dubluje się w opisie.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendOrderToAppsScript } from "../src/services/orderExportService";
import { loadGasValidator } from "./helpers/gasValidator";
import { item, payloadFor } from "./helpers/orderCases";

const validate = loadGasValidator();

async function sentBody(unit: string, hint: string): Promise<Record<string, any>> {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "application/json" },
    json: async () => ({ ok: true }),
    text: async () => "",
  }));
  (globalThis as any).fetch = fetchMock;
  await sendOrderToAppsScript(
    payloadFor([
      item({
        category: "Offset",
        name: "Teczki",
        quantity: 100,
        unit,
        unitPrice: 2,
        totalPrice: 200,
        optionsHint: hint,
      }),
    ]),
    {
      enabled: true,
      appsScriptUrl: "https://script.google.com/macros/s/test/exec",
      timeoutMs: 5000,
    }
  );
  return JSON.parse(String((fetchMock.mock.calls[0] as any)[1].body));
}

describe("jednostka pozycji w zamówieniu (D-252 F)", () => {
  beforeEach(() => {
    (globalThis as any).fetch = undefined;
  });

  it("„szt”: opis i walidacja jak dotąd", async () => {
    const body = await sentBody("szt", "100 szt, Materiał: Kreda");
    expect(body["Ilosc sztuk"]).toBe("100");
    expect(body["Materiał"]).toBe("Materiał: Kreda");
    expect(validate(body).valid).toBe(true);
  });

  it("„kpl”: przechodzi walidator, ilość nie dubluje się w opisie", async () => {
    const body = await sentBody("kpl", "100 kpl, Materiał: Kreda");
    expect(body["Ilosc sztuk"]).toBe("100");
    expect(body["Materiał"]).toBe("Materiał: Kreda");
    expect(validate(body).valid).toBe(true);
  });

  it("pozycja bez materiału z „kpl” nie zostawia samej jednostki", async () => {
    const body = await sentBody("kpl", "100 kpl");
    expect(body["Materiał"]).toBe("Teczki");
  });
});
