import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  // Budżet czasu z zapasem na wolnego runnera CI. Scenariusze przechodzące przez
  // pełną ścieżkę zapisu (getRevision → IndexedDB/localStorage → POST catalog.save)
  // ocierały się o 20 s pod obciążeniem i dawały pozorny „flake" na najdłuższym
  // teście, choć sama logika była poprawna — stąd 40 s / 10 s zamiast 20 s / 6 s.
  timeout: 40_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // Jeden retry w CI, widoczny w raporcie (reporter list + html pokazują status
  // „flaky"), żeby realny flake środowiskowy nie blokował bramki, ale NIE był
  // wyciszony — wzorzec retry jest sygnałem do zbadania, nie do zamiecenia.
  retries: process.env.CI ? 1 : 0,
  // W CI jeden worker: runner ma mało CPU, a rywalizacja dwóch równoległych
  // workerów o rdzenie wydłużała pojedyncze kroki ponad limit i sypała timeouty.
  // Lokalnie bez ograniczenia (pełna równoległość).
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: "http://localhost:8081",
    // Trace tylko przy ponowieniu po niepowodzeniu — bez kosztu CPU na zielonych
    // testach, a przy czerwonym daje pełny zapis sieci/DOM do analizy (artefakt
    // wgrywany w CI w kroku „Upload Playwright artifacts").
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npx http-server docs -p 8081 -s -c-1",
    url: "http://localhost:8081",
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
