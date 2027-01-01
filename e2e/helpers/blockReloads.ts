import type { BrowserContext, Page } from "@playwright/test";

// docs/init.js przeładowuje stronę po zmianie kontrolera service workera tylko wtedy, gdy strona
// jest starsza niż opublikowana. Przeładowanie w trakcie testu kasuje wpisy albo niszczy kontekst
// wykonania, a podmiana window.location.reload w Chromium nic nie daje, więc stubujemy
// rejestrację service workera.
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
}
