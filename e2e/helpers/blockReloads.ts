import type { BrowserContext, Page } from "@playwright/test";

// Świeży kontekst przeładowuje stronę do dwóch razy: docs/init.js po pierwszej rejestracji
// service workera (controllerchange → reload) i docs/cache-buster.js po czyszczeniu cache.
// Przeładowanie w trakcie testu kasuje wpisy albo niszczy kontekst wykonania, a podmiana
// window.location.reload w Chromium nic nie daje, więc odcinamy oba źródła.
export async function blockReloads(target: Page | BrowserContext): Promise<void> {
  await target.addInitScript(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register = () =>
        Promise.resolve({
          installing: null,
          waiting: null,
          active: null,
          addEventListener() {},
          removeEventListener() {},
          unregister: () => Promise.resolve(true),
        } as unknown as ServiceWorkerRegistration);
    }
  });
  await target.route("**/cache-buster.js*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: "" })
  );
}
