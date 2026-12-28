import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  // Marginesy dobrane pod wolny, obciążony runner CI: cały zestaw e2e bywał
  // flaky, gdy najdłuższa ścieżka (np. surcharge-global-persist) ocierała się o
  // dawne 20 s pod równoległością. 40 s/10 s daje zapas bez zmiany logiki app.
  timeout: 40_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // W CI jeden worker: eliminuje rywalizację o CPU między testami na
  // współdzielonym runnerze (główne źródło flake'u). Lokalnie domyślnie
  // (cores/2) dla szybkości. Mały zestaw smoke → akceptowalny narzut czasu.
  workers: process.env.CI ? 1 : undefined,
  // Jeden retry w CI, widoczny w raporcie (reporter list + html pokazują status
  // „flaky"), żeby realny flake środowiskowy nie blokował bramki, ale NIE był
  // wyciszony — wzorzec retry jest sygnałem do zbadania, nie do zamiecenia.
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: "http://localhost:8081",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      // Serwujemy .e2e-docs (kopia docs/ z bundlem z atrapą URL Apps Script,
      // scripts/build-e2e.mjs), żeby ścieżki getState/getRevision działały też
      // lokalnie bez sekretu. Bundle budowany ze świeżego src/ przy każdym starcie.
      command: "node scripts/build-e2e.mjs && npx http-server .e2e-docs -p 8081 -s -c-1",
      url: "http://localhost:8081",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // Demo sprzedażowe (scripts/build-demo.mjs) — osobny bundle, więc osobny port.
      command: "node scripts/build-demo.mjs && npx http-server dist-demo -p 8082 -s -c-1",
      url: "http://localhost:8082",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
