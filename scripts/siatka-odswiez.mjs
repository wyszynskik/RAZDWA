// Ręczne odświeżenie wzorca siatki cen (tests/fixtures/siatka-cen.txt) po
// ZAMIERZONEJ zmianie ceny. Nigdy z testu ani z CI. Opis: devdocs/DECYZJE.md (D-249).
import { spawn } from "node:child_process";

const child = spawn(
  process.execPath,
  ["scripts/run-vitest.mjs", "tests/siatkaCenOdswiez.test.ts"],
  { stdio: "inherit", env: { ...process.env, SIATKA_CEN_ODSWIEZ: "1" } }
);
child.on("exit", (code) => process.exit(code ?? 1));
