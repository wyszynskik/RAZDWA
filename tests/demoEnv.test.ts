import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FAKE_URL = "https://script.google.com/macros/s/FAKE/exec";

async function loadWithEnv(url: string) {
  vi.resetModules();
  vi.stubEnv("RAZDWA_ENV", "demo");
  vi.stubEnv("GOOGLE_APPS_SCRIPT_URL", url);
  return {
    guard: await import("../src/core/startGuard"),
    orders: await import("../src/services/orderExportService"),
  };
}

describe("RAZDWA_ENV=demo", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("startuje bez adresu arkusza, a z adresem odmawia", async () => {
    expect((await loadWithEnv("")).guard.checkStartupConfig()).toEqual({ ok: true });
    expect((await loadWithEnv(FAKE_URL)).guard.checkStartupConfig()).toMatchObject({
      ok: false,
      fatal: true,
    });
  });

  it("żadna operacja nie wykonuje żądania, nawet z adresem w buildzie", async () => {
    const { orders } = await loadWithEnv(FAKE_URL);
    expect(orders.getOrderExportConfig().appsScriptUrl).toBe("");
    const payload = orders.buildOrderExportPayload([], { name: "Test" } as never);
    expect((await orders.sendOrderToAppsScript(payload)).ok).toBe(true);
    const saved = await orders.saveCatalogToAppsScript({
      prices: {},
      variants: [],
      baseRevision: 1,
    });
    expect(saved).toMatchObject({ ok: true, catalogRevision: await orders.fetchCatalogRevision() });
    expect(await orders.verifyPinOnServer()).toMatchObject({ ok: true, firstRun: true });
    expect((await orders.fetchStateFromAppsScript()).ok).toBe(false);
    expect((await orders.setPinOnServer("1234")).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
