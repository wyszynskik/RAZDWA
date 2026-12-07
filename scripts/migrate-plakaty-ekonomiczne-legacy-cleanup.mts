/**
 * Jednorazowy, lokalny runner CLI dla zmiany nazwy prefiksu „Plakaty
 * ekonomiczne A4" (130g) z `plakaty-maly-canon-margin-170-...` (odziedziczone
 * po usuniętej kategorii „Mały Canon") na czysty prefiks
 * `plakaty-a4-a3-plakaty-ekonomiczne-a4-`.
 *
 * Wyłącznie operacje na plikach lokalnych. Zero sieci, zero localStorage,
 * zero IndexedDB, zero GAS, zero Google Sheets. Wołający (administrator)
 * decyduje ręcznie, co dalej zrobić z plikiem `--output` — ten skrypt sam
 * nigdy nie wgrywa go do przeglądarki ani do arkusza.
 *
 * Wejście/wyjście: dokładnie ten sam kształt co configBackup.ts::buildConfigExport()
 * / import konfiguracji w Ustawieniach — { format, version, exportedAt, data:
 * { prices, priceLabels, subgroups, variants } }.
 *
 * Jawna decyzja właścicielki z tej rozmowy: NIE kopiować istniejących 6 cen
 * (1,2,5,7,10,13 szt) na nowe klucze — nowy, czysty prefiks powstaje z ceną
 * `null` („do uzupełnienia", D-102) w każdym progu. Ceny wpisze i zapisze
 * ręcznie przez zwykły formularz Ustawień po zaimportowaniu wyniku tego
 * skryptu. Ten runner nigdy nie zgaduje/nie przenosi żadnej ceny.
 *
 * Użycie (przez lokalny, przypięty w devDependencies `tsx` — patrz skrypt npm
 * "migrate:plakaty-ekonomiczne-prefix"):
 *   npm run migrate:plakaty-ekonomiczne-prefix -- --input backup.json --dry-run
 *   npm run migrate:plakaty-ekonomiczne-prefix -- --input backup.json --output after.json --apply
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  planCleanup,
  assertScope,
  CONFIRMED_QTYS,
  buildLegacyKey,
  type CatalogState,
} from "../src/core/migrations/plakatyEkonomiczneLegacyPrefixCleanup.ts";
import type { VariantDefinition } from "../src/services/priceService.ts";

const EXIT_OK = 0;
const EXIT_INVALID_INPUT = 1;
const EXIT_LEGACY_SCOPE_MISMATCH = 2;
const EXIT_B_CONFLICT = 3;
const EXIT_SCOPE_VIOLATION = 4;
const EXIT_USAGE_ERROR = 6;

interface ExportEnvelope {
  format: string;
  version: number;
  exportedAt: string;
  data: {
    prices: Record<string, number | null>;
    priceLabels: Record<string, string>;
    variants: VariantDefinition[];
    subgroups: CatalogState["subgroups"];
  };
}

interface ParsedArgs {
  input: string | null;
  output: string | null;
  mode: "dry-run" | "apply" | null;
}

export function parseArgs(argv: string[]): ParsedArgs {
  const result: ParsedArgs = { input: null, output: null, mode: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input") {
      result.input = argv[++i] ?? null;
    } else if (arg === "--output") {
      result.output = argv[++i] ?? null;
    } else if (arg === "--dry-run") {
      result.mode = "dry-run";
    } else if (arg === "--apply") {
      result.mode = "apply";
    }
  }
  return result;
}

/** Rzuca wyłącznie na wejściu ewidentnie złego kształtu — nigdy nie zgaduje brakujących pól. */
export function parseExportEnvelope(raw: string): ExportEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`INVALID_JSON: ${(err as Error).message}`);
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("INVALID_JSON: root is not an object");
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.format !== "razdwa-configuration") {
    throw new Error(
      `INVALID_FORMAT: expected format "razdwa-configuration", got ${JSON.stringify(obj.format)}`
    );
  }
  const data = obj.data as Record<string, unknown> | undefined;
  if (
    !data ||
    typeof data.prices !== "object" ||
    typeof data.priceLabels !== "object" ||
    !Array.isArray(data.variants) ||
    typeof data.subgroups !== "object"
  ) {
    throw new Error(
      "INVALID_FORMAT: data.{prices,priceLabels,variants,subgroups} missing or malformed"
    );
  }
  return parsed as ExportEnvelope;
}

function toCatalogState(envelope: ExportEnvelope): CatalogState {
  return {
    prices: { ...envelope.data.prices },
    priceLabels: { ...envelope.data.priceLabels },
    variants: envelope.data.variants.map((v) => ({ ...v })),
    subgroups: JSON.parse(JSON.stringify(envelope.data.subgroups)),
  };
}

function toExportEnvelope(state: CatalogState, sourceExportedAt: string): ExportEnvelope {
  return {
    format: "razdwa-configuration",
    version: 1,
    exportedAt: sourceExportedAt,
    data: {
      prices: state.prices,
      priceLabels: state.priceLabels,
      variants: state.variants,
      subgroups: state.subgroups,
    },
  };
}

function issueExitCode(code: string): number {
  switch (code) {
    case "LEGACY_SCOPE_MISMATCH":
      return EXIT_LEGACY_SCOPE_MISMATCH;
    case "B_CONFLICT":
      return EXIT_B_CONFLICT;
    case "SCOPE_VIOLATION":
      return EXIT_SCOPE_VIOLATION;
    default:
      return EXIT_INVALID_INPUT;
  }
}

export function run(argv: string[]): number {
  const args = parseArgs(argv);

  if (!args.input) {
    console.error("Błąd użycia: brak --input <plik.json>.");
    return EXIT_USAGE_ERROR;
  }
  if (!args.mode) {
    console.error("Błąd użycia: podaj dokładnie jeden z trybów: --dry-run albo --apply.");
    return EXIT_USAGE_ERROR;
  }
  if (args.mode === "apply" && !args.output) {
    console.error("Błąd użycia: --apply wymaga jawnego --output <plik.json>.");
    return EXIT_USAGE_ERROR;
  }
  if (!existsSync(args.input)) {
    console.error(`Błąd: plik wejściowy nie istnieje: ${args.input}`);
    return EXIT_INVALID_INPUT;
  }

  const raw = readFileSync(args.input, "utf-8");
  let envelope: ExportEnvelope;
  try {
    envelope = parseExportEnvelope(raw);
  } catch (err) {
    console.error(`Błąd formatu wejścia: ${(err as Error).message}`);
    return EXIT_INVALID_INPUT;
  }

  const before = toCatalogState(envelope);
  const result = planCleanup(before);

  console.log("=== Plakaty ekonomiczne — zmiana nazwy prefiksu — raport ===");
  console.log(`Tryb: ${args.mode}`);
  console.log(`Wejście: ${args.input}`);
  console.log(
    `Oczekiwane legacy klucze (${CONFIRMED_QTYS.length}): ${CONFIRMED_QTYS.map(buildLegacyKey).join(", ")}`
  );
  console.log(`ok: ${result.validationReport.ok}`);
  console.log(`legacyRemovalWasNoop: ${result.validationReport.legacyRemovalWasNoop}`);
  console.log(`bCreationWasNoop: ${result.validationReport.bCreationWasNoop}`);

  if (!result.validationReport.ok) {
    console.error("Migracja ZABLOKOWANA — issues:");
    console.error(JSON.stringify(result.validationReport.issues, null, 2));
    return issueExitCode(result.validationReport.issues[0]?.code ?? "");
  }

  const expectedLegacyKeys = result.validationReport.legacyRemovalWasNoop
    ? []
    : CONFIRMED_QTYS.map(buildLegacyKey);
  const scopeIssue = assertScope(result.diff, expectedLegacyKeys);
  if (scopeIssue) {
    console.error("Migracja ZABLOKOWANA po powtórnej weryfikacji scope guard:");
    console.error(JSON.stringify(scopeIssue, null, 2));
    return issueExitCode(scopeIssue.code);
  }

  console.log("\n--- before/after diff ---");
  console.log(JSON.stringify(result.diff, null, 2));
  console.log(
    `\nUWAGA: nowe klucze pod ${CONFIRMED_QTYS.length} progami mają cenę null ("do uzupełnienia") —` +
      " wpisz i zapisz ceny ręcznie w Ustawieniach po zaimportowaniu wyniku."
  );

  if (args.mode === "dry-run") {
    console.log("\nTryb --dry-run: żaden plik nie został utworzony ani zmieniony.");
    return EXIT_OK;
  }

  // --apply od tego miejsca w dół.
  const outputEnvelope = toExportEnvelope(result.after, envelope.exportedAt);
  writeFileSync(args.output as string, JSON.stringify(outputEnvelope, null, 2) + "\n", "utf-8");
  console.log(
    `\nTryb --apply: zapisano nowy plik ${args.output}. Plik wejściowy NIE został zmieniony.`
  );
  console.log(
    "Ten plik jest wyłącznie lokalnym wynikiem migracji — żaden request sieciowy, catalog.save ani zapis do localStorage/IndexedDB nie został wykonany."
  );
  return EXIT_OK;
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  process.exit(run(process.argv.slice(2)));
}
