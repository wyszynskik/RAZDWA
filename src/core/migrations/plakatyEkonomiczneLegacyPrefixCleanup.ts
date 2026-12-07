/**
 * Jednorazowa, w pełni scope'owana migracja: zmiana nazwy (NIE cen) prefiksu
 * podgrupy „Plakaty ekonomiczne A4" (130g) z myślącego tekstu odziedziczonego
 * po usuniętej kategorii „Mały Canon" na czysty, neutralny prefiks.
 *
 * Kontekst: ta sama LEGACY_PREFIX i docelowy B_PREFIX/B_SUBGROUP_LABEL co w
 * core/migrations/plakatyEkonomiczneA2B.ts (inny, wcześniejszy incydent z
 * 2026-08-10 — dwa zdeformowane klucze A1/A2) — ta migracja NIGDY nie
 * została zastosowana na żywym katalogu, więc admin w międzyczasie dalej
 * dopisywał zwykłe progi ilościowe pod tym samym, starym prefiksem przez
 * normalny kreator „Dodaj wariant". Dziś pod LEGACY_PREFIX żyje 6 czystych
 * progów (1, 2, 5, 7, 10, 13 szt) — inny kształt niż zakładał tamten plik.
 *
 * Jawna decyzja właścicielki: NIE kopiować istniejących cen na nowe klucze —
 * nowe klucze powstają z ceną `null` („do uzupełnienia", D-102), a ceny
 * wpisze i zapisze ręcznie przez zwykły formularz Ustawień. Dzięki temu ta
 * migracja nigdy nie zgaduje/nie przenosi żadnej wartości biznesowej — tylko
 * zmienia nazwę klucza i rejestru podgrupy. Etykieta/legenda/materialSizeOptions
 * (opisowe, nie-cenowe) są kopiowane z istniejącego legacy wariantu 1:1.
 *
 * Czysta funkcja: nie czyta/pisze localStorage/IndexedDB/GAS — wołający
 * decyduje, co zrobić z `after` (patrz scripts/migrate-plakaty-ekonomiczne-legacy-cleanup.mts).
 */
import type { VariantDefinition } from "../../services/priceService";
import {
  LEGACY_PREFIX,
  LEGACY_CATEGORY_ID,
  B_PREFIX,
  B_CATEGORY_ID,
  B_SUBGROUP_LABEL,
  computeDiff,
  type CatalogState,
  type CatalogDiff,
} from "./plakatyEkonomiczneA2B";

export { LEGACY_PREFIX, LEGACY_CATEGORY_ID, B_PREFIX, B_CATEGORY_ID, B_SUBGROUP_LABEL };
export type { CatalogState, CatalogDiff };

/** Jawnie potwierdzone przez właścicielkę progi ilościowe pod LEGACY_PREFIX — nie zgadywane. */
export const CONFIRMED_QTYS: readonly number[] = [1, 2, 5, 7, 10, 13];

export function buildLegacyKey(qty: number): string {
  return `${LEGACY_PREFIX}${qty}`;
}

export function buildCleanKey(qty: number): string {
  return `${B_PREFIX}${qty}`;
}

export interface BackupPlan {
  data: {
    prices: Record<string, number | null>;
    priceLabels: Record<string, string>;
    subgroups: CatalogState["subgroups"];
    variants: VariantDefinition[];
  };
  suggestedFilenameSuffix: string;
}

export type ValidationIssue =
  | { code: "LEGACY_SCOPE_MISMATCH"; foundKeys: string[]; expectedKeys: string[] }
  | { code: "B_CONFLICT"; reason: string }
  | { code: "SCOPE_VIOLATION"; detail: string };

export interface ValidationReport {
  ok: boolean;
  issues: ValidationIssue[];
  legacyRemovalWasNoop: boolean;
  bCreationWasNoop: boolean;
}

export interface MigrationResult {
  after: CatalogState;
  diff: CatalogDiff;
  backupPlan: BackupPlan;
  validationReport: ValidationReport;
}

function buildBackupPlan(state: CatalogState): BackupPlan {
  return {
    data: {
      prices: { ...state.prices },
      priceLabels: { ...state.priceLabels },
      subgroups: JSON.parse(JSON.stringify(state.subgroups)),
      variants: state.variants.map((v) => ({ ...v })),
    },
    suggestedFilenameSuffix: "-przed-czyszczenie-prefiksu-plakaty-ekonomiczne",
  };
}

function buildExpectedCleanVariants(
  legacyVariants: VariantDefinition[],
  nowIso: string
): VariantDefinition[] {
  const legacyByQty = new Map(legacyVariants.map((v) => [v.key.slice(LEGACY_PREFIX.length), v]));
  return CONFIRMED_QTYS.map((qty, index) => {
    const legacy = legacyByQty.get(String(qty));
    const variant: VariantDefinition = {
      key: buildCleanKey(qty),
      categoryId: B_CATEGORY_ID,
      subcategoryPrefix: B_PREFIX,
      subgroupLabel: B_SUBGROUP_LABEL,
      label: legacy?.label || `${qty} szt.`,
      legend: legacy?.legend ?? "",
      visibleInSettings: true,
      visibleInCalculator: true,
      sortOrder: index,
      createdAt: nowIso,
      updatedAt: nowIso,
      calcScheme: "interpolated",
    };
    if (legacy?.materialSizeOptions) {
      variant.materialSizeOptions = legacy.materialSizeOptions;
    }
    return variant;
  });
}

/**
 * Czy istniejący zestaw wariantów pod B_PREFIX odpowiada STRUKTURALNIE
 * oczekiwanemu zestawowi — dokładnie te 6 kluczy, wszystkie pod właściwym
 * categoryId/subcategoryPrefix. Celowo NIE porównuje label/legend/
 * materialSizeOptions/ceny: to opisowe (i cenowe) dane mogły zostać już
 * ręcznie wpisane/zapisane albo zmienione przez właścicielkę w Ustawieniach
 * PO pierwszym uruchomieniu tej migracji — druga/trzecia itd. weryfikacja
 * nigdy nie ma prawa potraktować tego jako konflikt ani ich nadpisać.
 */
function matchesExpectedClean(existing: VariantDefinition[], expectedKeys: string[]): boolean {
  if (existing.length !== expectedKeys.length) return false;
  const expectedSet = new Set(expectedKeys);
  return existing.every(
    (v) =>
      expectedSet.has(v.key) && v.categoryId === B_CATEGORY_ID && v.subcategoryPrefix === B_PREFIX
  );
}

export function planCleanup(before: CatalogState, now?: () => string): MigrationResult {
  const nowIso = now ? now() : new Date().toISOString();
  const issues: ValidationIssue[] = [];

  const expectedLegacyKeys = CONFIRMED_QTYS.map(buildLegacyKey);
  const legacyVariants = before.variants.filter((v) => v.subcategoryPrefix === LEGACY_PREFIX);
  const legacyRemovalWasNoop = legacyVariants.length === 0;

  if (!legacyRemovalWasNoop) {
    const foundKeys = legacyVariants.map((v) => v.key).sort();
    const expectedSorted = [...expectedLegacyKeys].sort();
    if (JSON.stringify(foundKeys) !== JSON.stringify(expectedSorted)) {
      issues.push({ code: "LEGACY_SCOPE_MISMATCH", foundKeys, expectedKeys: expectedSorted });
    }
  }

  const expectedCleanVariants = buildExpectedCleanVariants(legacyVariants, nowIso);
  const expectedCleanKeys = CONFIRMED_QTYS.map(buildCleanKey);
  const existingCleanVariants = before.variants.filter((v) => v.subcategoryPrefix === B_PREFIX);
  const bAlreadyExists = existingCleanVariants.length > 0;
  const bCreationWasNoop =
    bAlreadyExists && matchesExpectedClean(existingCleanVariants, expectedCleanKeys);
  if (bAlreadyExists && !bCreationWasNoop) {
    issues.push({
      code: "B_CONFLICT",
      reason: "existing clean-prefix variants do not match the expected model",
    });
  }

  if (issues.length > 0) {
    return {
      after: before,
      diff: emptyDiff(),
      backupPlan: buildBackupPlan(before),
      validationReport: { ok: false, issues, legacyRemovalWasNoop, bCreationWasNoop },
    };
  }

  const removedKeys = legacyRemovalWasNoop ? [] : expectedLegacyKeys;

  const afterPrices = { ...before.prices };
  for (const key of removedKeys) delete afterPrices[key];
  if (!bCreationWasNoop) {
    // D-102 / decyzja właścicielki: nowe klucze = `null` ("do uzupełnienia"),
    // nigdy kopia starej ceny ani 0.
    for (const qty of CONFIRMED_QTYS) afterPrices[buildCleanKey(qty)] = null;
  }

  const afterPriceLabels = { ...before.priceLabels };
  for (const key of removedKeys) delete afterPriceLabels[key];

  const afterVariants = before.variants.filter(
    (v) => v.subcategoryPrefix !== LEGACY_PREFIX && v.subcategoryPrefix !== B_PREFIX
  );
  afterVariants.push(...(bCreationWasNoop ? existingCleanVariants : expectedCleanVariants));

  const afterSubgroups: CatalogState["subgroups"] = {};
  for (const [categoryId, prefixes] of Object.entries(before.subgroups)) {
    afterSubgroups[categoryId] = { ...prefixes };
  }
  if (!legacyRemovalWasNoop && afterSubgroups[LEGACY_CATEGORY_ID]) {
    delete afterSubgroups[LEGACY_CATEGORY_ID][LEGACY_PREFIX];
  }
  if (!bCreationWasNoop) {
    if (!afterSubgroups[B_CATEGORY_ID]) afterSubgroups[B_CATEGORY_ID] = {};
    afterSubgroups[B_CATEGORY_ID][B_PREFIX] = { label: B_SUBGROUP_LABEL, sortOrder: 0 };
  }

  const after: CatalogState = {
    prices: afterPrices,
    priceLabels: afterPriceLabels,
    variants: afterVariants,
    subgroups: afterSubgroups,
  };

  const diff = computeDiff(before, after);
  const scopeIssue = assertScope(diff, expectedLegacyKeys);
  if (scopeIssue) {
    return {
      after: before,
      diff,
      backupPlan: buildBackupPlan(before),
      validationReport: { ok: false, issues: [scopeIssue], legacyRemovalWasNoop, bCreationWasNoop },
    };
  }

  return {
    after,
    diff,
    backupPlan: buildBackupPlan(before),
    validationReport: { ok: true, issues: [], legacyRemovalWasNoop, bCreationWasNoop },
  };
}

function emptyDiff(): CatalogDiff {
  return {
    prices: { removed: [], added: [], modified: [] },
    priceLabels: { removed: [], added: [], modified: [] },
    variants: { removed: [], added: [] },
    subgroups: { removed: [], added: [] },
    touchedCategories: [],
  };
}

const EXPECTED_CLEAN_KEYS = new Set(CONFIRMED_QTYS.map(buildCleanKey));

/**
 * Ścisła strażnica zakresu. `allowedLegacyKeys` to DOKŁADNIE te legacy klucze,
 * które planCleanup() znalazł w `before` (nie zawsze pełny CONFIRMED_QTYS —
 * no-op gdy ich zero) — usunięcie czegokolwiek spoza tego zbioru jest
 * naruszeniem zakresu.
 */
export function assertScope(
  diff: CatalogDiff,
  allowedLegacyKeys: string[]
): ValidationIssue | null {
  const allowedDelete = new Set(allowedLegacyKeys);

  for (const key of diff.prices.removed) {
    if (!allowedDelete.has(key))
      return { code: "SCOPE_VIOLATION", detail: `prices.removed: ${key}` };
  }
  for (const key of diff.prices.added) {
    if (!EXPECTED_CLEAN_KEYS.has(key))
      return { code: "SCOPE_VIOLATION", detail: `prices.added: ${key}` };
  }
  if (diff.prices.modified.length > 0) {
    return {
      code: "SCOPE_VIOLATION",
      detail: `prices.modified: ${diff.prices.modified.join(",")}`,
    };
  }

  for (const key of diff.priceLabels.removed) {
    if (!allowedDelete.has(key))
      return { code: "SCOPE_VIOLATION", detail: `priceLabels.removed: ${key}` };
  }
  if (diff.priceLabels.added.length > 0) {
    return {
      code: "SCOPE_VIOLATION",
      detail: `priceLabels.added: ${diff.priceLabels.added.join(",")}`,
    };
  }
  if (diff.priceLabels.modified.length > 0) {
    return {
      code: "SCOPE_VIOLATION",
      detail: `priceLabels.modified: ${diff.priceLabels.modified.join(",")}`,
    };
  }

  for (const key of diff.variants.removed) {
    if (!allowedDelete.has(key))
      return { code: "SCOPE_VIOLATION", detail: `variants.removed: ${key}` };
  }
  for (const key of diff.variants.added) {
    if (!EXPECTED_CLEAN_KEYS.has(key))
      return { code: "SCOPE_VIOLATION", detail: `variants.added: ${key}` };
  }

  for (const entry of diff.subgroups.removed) {
    if (entry.categoryId !== LEGACY_CATEGORY_ID || entry.prefix !== LEGACY_PREFIX) {
      return {
        code: "SCOPE_VIOLATION",
        detail: `subgroups.removed: ${entry.categoryId}::${entry.prefix}`,
      };
    }
  }
  for (const entry of diff.subgroups.added) {
    if (entry.categoryId !== B_CATEGORY_ID || entry.prefix !== B_PREFIX) {
      return {
        code: "SCOPE_VIOLATION",
        detail: `subgroups.added: ${entry.categoryId}::${entry.prefix}`,
      };
    }
  }

  for (const categoryId of diff.touchedCategories) {
    if (categoryId !== "plakaty-a4-a3") {
      return { code: "SCOPE_VIOLATION", detail: `touchedCategory: ${categoryId}` };
    }
  }

  return null;
}
