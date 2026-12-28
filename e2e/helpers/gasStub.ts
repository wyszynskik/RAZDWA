import type { Page } from "@playwright/test";

/** Zaślepka arkusza z rewizją — żaden test nie dotyka prawdziwego Apps Script. */
export interface GasStub {
  /** Rewizja zwracana przez getRevision; null = brak sieci. */
  revision: number | null;
  /** Odpowiedź na catalog.save; "network" = przerwane połączenie. */
  save: "ok" | "conflict" | "unauthorized" | "reject" | "network";
  /** Opóźnienie odpowiedzi na catalog.save (ms). */
  saveDelayMs: number;
  /** Ciała wysłanych catalog.save. */
  saves: any[];
}

/** Wołaj po prepareKreator (późniejsza trasa ma pierwszeństwo). */
export async function installGasStub(page: Page, init: Partial<GasStub> = {}): Promise<GasStub> {
  const gas: GasStub = { revision: 1, save: "ok", saveDelayMs: 0, saves: [], ...init };
  await page.addInitScript(() => {
    if (localStorage.getItem("razdwa_catalog_revision") === null)
      localStorage.setItem("razdwa_catalog_revision", "1");
  });
  await page.route(/script\.google\.com/, async (route) => {
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    const request = route.request();
    if (request.method() === "GET") {
      if (gas.revision === null) return route.abort("failed");
      if (request.url().includes("action=getRevision"))
        return json({ ok: true, catalogRevision: gas.revision });
      return json({ ok: false, message: "e2e: getState zablokowany" });
    }
    const body = JSON.parse(request.postData() ?? "{}");
    if (body.type !== "catalog.save") return json({ ok: false, message: "e2e" });
    gas.saves.push(body);
    const mode = gas.save;
    if (gas.saveDelayMs) await new Promise((r) => setTimeout(r, gas.saveDelayMs));
    if (mode === "network") return route.abort("failed");
    if (mode === "conflict")
      return json({ ok: false, error: "revision_conflict", catalogRevision: 9 });
    if (mode === "unauthorized")
      return json({ ok: false, error: "unauthorized", message: "Sesja wygasła (e2e)." });
    if (mode === "reject") return json({ ok: false, error: "x", message: "e2e: odrzucono" });
    gas.revision = (gas.revision ?? 0) + 1;
    return json({ ok: true, catalogRevision: gas.revision, catalogUpdatedAt: "2026-01-01" });
  });
  return gas;
}
