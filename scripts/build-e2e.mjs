// Build WYŁĄCZNIE dla Playwrighta: kopia docs/ w .e2e-docs/ z bundlem zbudowanym
// z atrapą GOOGLE_APPS_SCRIPT_URL. Bez URL aplikacja w ogóle nie woła getState/
// getRevision, więc testy „drugi kontekst" (stan z arkusza) nie miały czego
// przechwycić i padały lokalnie. Atrapa trafia tylko w stuby page.route
// (/script\.google\.com/); docs/ i build produkcyjny (npm run build) zostają
// nietknięte — w CI docs/ z prawdziwym sekretem idzie do deployu bez zmian.
import { cpSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";

const OUT_DIR = ".e2e-docs";
const E2E_GAS_URL = "https://script.google.com/macros/s/E2E-STUB/exec";

rmSync(OUT_DIR, { recursive: true, force: true });
cpSync("docs", OUT_DIR, {
  recursive: true,
  filter: (src) => !/[\\/]assets[\\/]app\.js(\.map)?$/.test(src),
});

execFileSync(process.execPath, ["scripts/build.mjs"], {
  stdio: "inherit",
  env: {
    ...process.env,
    GOOGLE_APPS_SCRIPT_URL: E2E_GAS_URL,
    // To samo środowisko co bundle deployowany (deploy.yml: RAZDWA_ENV=client).
    RAZDWA_ENV: "client",
    RAZDWA_BUILD_OUTFILE: `${OUT_DIR}/assets/app.js`,
  },
});
