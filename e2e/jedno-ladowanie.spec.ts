import { test, expect } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve } from "node:path";

/**
 * Kalkulator ładuje się raz, a nowa wersja wchodzi od razu po publikacji.
 *
 * Bez stuba service workera, bez blockReloads i bez page.route() (route wyłącza cache HTTP
 * i zafałszowałoby przypadek z max-age). Własny serwer podaje .e2e-docs i w locie podmienia
 * numer wersji w .html i .js (w tym sw.js), więc „publikację” robi zmiana pola version.
 * Sieć zewnętrzna jest odcięta argumentem przeglądarki, localhost zostaje.
 */

const DOCS_DIR = resolve(".e2e-docs");
const V1 = "900000000001";
const V2 = "900000000002";

test.use({
  launchOptions: {
    args: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost"],
  },
});

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

type Site = {
  url: string;
  version: string;
  cacheControl: string;
  down: boolean;
  close: () => Promise<void>;
};

function readBuiltVersion(): string {
  const html = readFileSync(join(DOCS_DIR, "index.html"), "utf8");
  const match = /<meta name="app-version" content="([\w-]+)"/.exec(html);
  if (!match) throw new Error("Brak meta app-version w .e2e-docs/index.html");
  return match[1];
}

async function startSite(): Promise<Site> {
  if (!existsSync(join(DOCS_DIR, "index.html"))) {
    throw new Error(".e2e-docs nie istnieje: uruchom node scripts/build-e2e.mjs");
  }
  const builtVersion = readBuiltVersion();

  const site: Site = {
    url: "",
    version: V1,
    cacheControl: "no-cache",
    down: false,
    close: async () => {},
  };

  const handler = (req: IncomingMessage, res: ServerResponse) => {
    if (site.down) {
      req.socket.destroy();
      return;
    }
    let pathname = "/";
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    } catch {
      // zły URL: 404 niżej
    }
    if (pathname.endsWith("/")) pathname += "index.html";
    const file = normalize(join(DOCS_DIR, pathname));
    if (!file.startsWith(DOCS_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { "Cache-Control": site.cacheControl });
      res.end("not found");
      return;
    }
    const ext = extname(file).toLowerCase();
    let body: Buffer | string = readFileSync(file);
    if (ext === ".html" || ext === ".js") {
      body = body.toString("utf8").split(builtVersion).join(site.version);
    }
    res.writeHead(200, {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": site.cacheControl,
    });
    res.end(body);
  };

  const server: Server = createServer(handler);
  await new Promise<void>((ok) => server.listen(0, "localhost", ok));
  site.url = `http://localhost:${(server.address() as AddressInfo).port}/`;
  site.close = () =>
    new Promise<void>((ok) => {
      server.closeAllConnections();
      server.close(() => ok());
    });
  return site;
}

function countLoads(page: Page): { count: () => number } {
  let n = 0;
  page.on("domcontentloaded", () => {
    n += 1;
  });
  return { count: () => n };
}

// Strona ma kontrolera i cache bieżącej wersji z app.js i samą stroną: kalkulator otworzy się offline.
async function waitSettled(page: Page, version: string): Promise<void> {
  await page.waitForFunction(async (ver) => {
    if (!navigator.serviceWorker.controller) return false;
    const name = `razdwa-v${ver}`;
    if (!(await caches.keys()).includes(name)) return false;
    const keys = (await (await caches.open(name)).keys()).map((r) => r.url);
    const here = location.href.split("#")[0];
    return keys.some((u) => /assets\/app\.js/.test(u)) && keys.includes(here);
  }, version);
}

async function pageVersion(page: Page): Promise<string> {
  try {
    return (
      (await page.locator('meta[name="app-version"]').getAttribute("content", { timeout: 2000 })) ??
      ""
    );
  } catch {
    return "";
  }
}

async function cacheNames(page: Page): Promise<string[]> {
  return page.evaluate(async () => (await caches.keys()).sort());
}

async function openPage(context: BrowserContext, site: Site) {
  const page = await context.newPage();
  const loads = countLoads(page);
  await page.goto(site.url);
  return { page, loads };
}

// Krótkie okno obserwacji po osiągnięciu stanu ustalonego: licznik nie może już rosnąć.
async function expectNoMoreLoads(page: Page, loads: { count: () => number }): Promise<number> {
  const before = loads.count();
  await page.waitForTimeout(1500);
  expect(loads.count()).toBe(before);
  return before;
}

test.describe("jedno ładowanie kalkulatora", () => {
  let site: Site;

  test.beforeEach(async () => {
    site = await startSite();
  });

  test.afterEach(async () => {
    await site.close();
  });

  test("1. nowy kontekst: jedno ładowanie, drugie otwarcie: jedno", async ({ context }) => {
    const first = await openPage(context, site);
    await waitSettled(first.page, V1);
    expect(await expectNoMoreLoads(first.page, first.loads)).toBe(1);
    await first.page.close();

    const second = await openPage(context, site);
    await waitSettled(second.page, V1);
    expect(await expectNoMoreLoads(second.page, second.loads)).toBe(1);
  });

  test("2. po zmianie wersji: jedno ładowanie, nowa wersja, tylko nowy cache", async ({
    context,
  }) => {
    const first = await openPage(context, site);
    await waitSettled(first.page, V1);
    await first.page.close();

    site.version = V2;
    const second = await openPage(context, site);
    await waitSettled(second.page, V2);

    expect(await pageVersion(second.page)).toBe(V2);
    await expect(second.page.locator('script[src*="assets/app.js"]')).toHaveAttribute(
      "src",
      new RegExp(`\\?v=${V2}$`)
    );
    await expect.poll(() => cacheNames(second.page)).toEqual([`razdwa-v${V2}`]);
    expect(await expectNoMoreLoads(second.page, second.loads)).toBe(1);
  });

  test("3. po zmianie wersji i wyłączonym serwerze kalkulator się otwiera", async ({ context }) => {
    const first = await openPage(context, site);
    await waitSettled(first.page, V1);
    await first.page.close();

    site.version = V2;
    const second = await openPage(context, site);
    await waitSettled(second.page, V2);
    await expectNoMoreLoads(second.page, second.loads);
    await second.page.close();

    site.down = true;
    const offline = await context.newPage();
    // Ekran główny chowa listę kategorii, więc wchodzimy od razu w kategorię.
    await offline.goto(`${site.url}#/druk-a4-a3`);
    await expect(offline.locator(".category-nav-button").first()).toBeVisible();
    expect(await pageVersion(offline)).toBe(V2);
  });

  test("4. stara karta przeładowuje się raz, nowa ładuje się raz", async ({ context }) => {
    // Karta „otwarta od dawna” to karta, która już miała kontrolera (powrót na stronę).
    const install = await openPage(context, site);
    await waitSettled(install.page, V1);
    await install.page.close();

    const oldTab = await openPage(context, site);
    await waitSettled(oldTab.page, V1);
    const oldBefore = await expectNoMoreLoads(oldTab.page, oldTab.loads);

    site.version = V2;
    const newTab = await openPage(context, site);
    await waitSettled(newTab.page, V2);

    await expect.poll(() => oldTab.loads.count()).toBe(oldBefore + 1);
    await expect.poll(() => pageVersion(oldTab.page)).toBe(V2);
    await waitSettled(oldTab.page, V2);

    expect(await expectNoMoreLoads(oldTab.page, oldTab.loads)).toBe(oldBefore + 1);
    expect(await expectNoMoreLoads(newTab.page, newTab.loads)).toBe(1);
  });

  test("5. index.html z max-age=600 i zmiana wersji: najwyżej 2 ładowania i nowa wersja", async ({
    context,
  }) => {
    site.cacheControl = "public, max-age=600";
    const first = await openPage(context, site);
    await waitSettled(first.page, V1);
    await first.page.close();

    site.version = V2;
    const second = await openPage(context, site);
    await expect.poll(() => pageVersion(second.page)).toBe(V2);
    await waitSettled(second.page, V2);

    // Stara strona z pamięci HTTP może przeładować się raz, gdy service worker dostanie nową wersję.
    await second.page.waitForTimeout(1500);
    expect(second.loads.count()).toBeLessThanOrEqual(2);
    expect(await expectNoMoreLoads(second.page, second.loads)).toBeLessThanOrEqual(2);
  });
});
