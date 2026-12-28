/**
 * Ostrzeżenie „podgrupy wymagają uwagi" w Ustawieniach — filtr raportu
 * klasyfikacji (classifyVariantsIntoProducts) do REALNYCH problemów.
 *
 * Klasyfikator pomija lub odrzuca też klastry, które liczy natywny kalkulator
 * kategorii (kreator zostawia wpis w rejestrze przy dodaniu progu do grupy
 * wbudowanej). Takie „pominięcie" jest poprawne, a pokazanie go klientce było
 * fałszywym alarmem. Tu odsiewamy tylko to, co kalkulator na pewno czyta —
 * w razie wątpliwości klaster ZOSTAJE w ostrzeżeniu.
 *
 * Czysta funkcja: nie czyta localStorage/GAS, nie zmienia klasyfikacji,
 * kluczy, rejestru ani cen. Źródła prawdy (natywne prefiksy kreatora,
 * fabryczne klucze) przekazuje wywołujący.
 */
import { getCategoryUnitForms } from "../config/addItemCategories";
import { DEFAULT_UNIT_FORMS } from "./addItem/unit";
import type { MigrationReport } from "./productModel";
import type { VariantDefinition } from "../services/priceService";
import { buildQuantityKey, buildTierSuffix, parseTierSuffix } from "./variantKeys";
import { isVoucheryBaseKey } from "./voucheryMaterial";
import { SURCHARGE_ASSIGNMENT_PREFIX } from "./dynamicSurcharges";

export type SubgroupWarningKind = "skipped" | "needs-review";

export interface SubgroupWarningKey {
  key: string;
  label: string;
  subgroupLabel: string;
  visibleInCalculator: boolean;
}

export interface SubgroupWarning {
  categoryId: string;
  subcategoryPrefix: string;
  /** Nazwa podgrupy do wyświetlenia (pierwsza niepusta etykieta albo prefiks). */
  subgroupLabel: string;
  kind: SubgroupWarningKind;
  /** Surowy powód z klasyfikatora — tylko do „Szczegółów technicznych". */
  technicalReason: string;
  /** Przyczyna prostym językiem. */
  problem: string;
  /** Co zrobić — bez automatycznej naprawy. */
  action: string;
  keys: SubgroupWarningKey[];
}

export interface SubgroupWarningContext {
  variants: readonly VariantDefinition[];
  /** Fabryczne klucze cen (getFactoryDefaultPricesMap) — liczy się obecność klucza, nie wartość. */
  factoryPrices: Readonly<Record<string, unknown>>;
  /** Czy prefiks jest natywną opcją kreatora tej kategorii (bez podgrup custom). */
  isNativePrefix: (categoryId: string, subcategoryPrefix: string) => boolean;
}

function pluralForm(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  const lastDigit = n % 10;
  const lastTwo = n % 100;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
  return many;
}

export function formatSubgroupWarningHeadline(count: number): string {
  const phrase = pluralForm(count, "podgrupa wymaga", "podgrupy wymagają", "podgrup wymaga");
  return `⚠️ ${count} ${phrase} uwagi`;
}

const ACTION_FIX_LABELS =
  "Co zrobić: ujednolić nazwę i widoczność wszystkich progów tej podgrupy w Ustawieniach albo usunąć te progi.";
const ACTION_REMOVE_OR_READD =
  "Co zrobić: usunąć te progi w Ustawieniach i w razie potrzeby dodać je ponownie kreatorem.";

/**
 * Polski opis powodu z klasyfikatora. Dopasowanie po fragmentach angielskiego
 * tekstu (productModel.ts nie eksportuje kodów powodów); test pilnuje, że każdy
 * znany powód ma własny opis, a nieznany dostaje ogólny tekst zastępczy.
 */
export function describeSubgroupProblem(
  kind: SubgroupWarningKind,
  reason: string,
  keys: readonly SubgroupWarningKey[],
  unitMany = DEFAULT_UNIT_FORMS.many
): { problem: string; action: string } {
  if (reason.includes("disagree on subgroupLabel or visibleInCalculator")) {
    const labelsDiffer = new Set(keys.map((k) => k.subgroupLabel)).size > 1;
    const visibilityDiffers = new Set(keys.map((k) => k.visibleInCalculator)).size > 1;
    const what =
      labelsDiffer && visibilityDiffers
        ? "różne nazwy podgrupy i różną widoczność w kalkulatorze"
        : visibilityDiffers
          ? "różną widoczność w kalkulatorze"
          : "różne nazwy podgrupy";
    const subject =
      keys.length > 0
        ? `${keys.length} ${pluralForm(keys.length, "próg tej podgrupy ma", "progi tej podgrupy mają", "progów tej podgrupy ma")}`
        : "Progi tej podgrupy mają";
    return {
      problem: `${subject} ${what}, więc kalkulator jej nie pokazuje.`,
      action: ACTION_FIX_LABELS,
    };
  }
  if (reason.includes("does not start with its own subcategoryPrefix")) {
    return {
      problem:
        "Część progów ma klucz niepasujący do tej podgrupy, więc kalkulator jej nie pokazuje.",
      action: ACTION_REMOVE_OR_READD,
    };
  }
  if (reason.includes("different calcScheme values")) {
    return {
      problem:
        "Progi tej podgrupy mają różny sposób liczenia ceny, więc kalkulator jej nie pokazuje.",
      action: ACTION_REMOVE_OR_READD,
    };
  }
  if (reason.includes("different priceFormula values")) {
    return {
      problem:
        "Progi tej podgrupy mają różne powiązanie ceny z inną podgrupą, więc kalkulator jej nie pokazuje.",
      action: ACTION_REMOVE_OR_READD,
    };
  }
  if (reason.includes("pure-integer key suffix")) {
    return {
      problem: `Część progów nie kończy się liczbą ${unitMany}, więc kalkulator jej nie pokazuje.`,
      action: ACTION_REMOVE_OR_READD,
    };
  }
  if (reason.includes("no calcScheme declared")) {
    return {
      problem: "Kalkulator nie czyta tych progów — nie wpływają na żadną cenę.",
      action: ACTION_REMOVE_OR_READD,
    };
  }
  if (reason.includes("empty subcategoryPrefix")) {
    return {
      problem: "Progi nie są przypisane do żadnej podgrupy, więc kalkulator ich nie czyta.",
      action: ACTION_REMOVE_OR_READD,
    };
  }
  return {
    problem:
      kind === "skipped"
        ? "Kalkulator nie może załadować tej podgrupy."
        : "Kalkulator nie może jednoznacznie załadować tej podgrupy.",
    action: ACTION_REMOVE_OR_READD,
  };
}

/**
 * Sygnał 1: natywny prefiks kreatora i KAŻDY klucz w kształcie, który kreator
 * buduje dla progu ilościowego (buildQuantityKey) — tylko taki kalkulator
 * kategorii odczyta (np. "dyplomy-qty-abc" ma natywny prefiks, ale nie jest
 * czytany, więc zostaje w ostrzeżeniu).
 *
 * Tylko kategorie, których kalkulator scala DOWOLNĄ nową ilość spod
 * natywnego prefiksu (każda potwierdzona testem w
 * tests/nativeClusterReads.test.ts). Solwent i Plakaty WF mają natywne
 * prefiksy, ale czytają wyłącznie istniejące progi/formaty — próg z samą
 * liczbą jest tam martwy i musi zostać w ostrzeżeniu.
 */
const NATIVE_ANY_QTY_CONFIRMED_CATEGORIES: ReadonlySet<string> = new Set([
  "dyplomy",
  "dyplomy-eko",
  "ulotki",
  "zaproszenia",
  "wizytowki",
  "broszury-katalogi",
]);

function isNativeQuantityCluster(
  categoryId: string,
  prefix: string,
  keys: readonly string[],
  ctx: SubgroupWarningContext
): boolean {
  if (keys.length === 0 || !NATIVE_ANY_QTY_CONFIRMED_CATEGORIES.has(categoryId)) return false;
  if (!ctx.isNativePrefix(categoryId, prefix)) return false;
  return keys.every((key) => {
    if (!key.startsWith(prefix)) return false;
    const qty = key.slice(prefix.length).match(/^\d+/)?.[0];
    return qty !== undefined && buildQuantityKey(categoryId, prefix, qty) === key;
  });
}

/**
 * Sygnał 2: wszystkie klucze klastra są fabryczne, a kalkulator kategorii
 * czyta je jako nadpisanie wbudowanej ceny. Tylko kategorie z testem odczytu
 * w tests/nativeClusterReads.test.ts (Wlepki standard folia, Wycinanie folii
 * kolorowa — nie mają opcji w kreatorze, więc sygnał 1 ich nie obejmuje).
 * Sama obecność klucza w prices.json nie dowodzi, że kalkulator go czyta,
 * więc fabryczny klaster z innej kategorii zostaje w ostrzeżeniu. Jeden
 * dopisany, niefabryczny klucz unieważnia sygnał dla całego klastra.
 */
const FACTORY_READ_CONFIRMED_CATEGORIES: ReadonlySet<string> = new Set([
  "wlepki",
  "wycinanie-folii",
]);

function isFactoryCluster(
  categoryId: string,
  keys: readonly string[],
  ctx: SubgroupWarningContext
): boolean {
  return (
    FACTORY_READ_CONFIRMED_CATEGORIES.has(categoryId) &&
    keys.length > 0 &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(ctx.factoryPrices, key))
  );
}

/**
 * Wlepki m²: kalkulator czyta nowe zakresy `{prefiks}{od}-{do}` / `{prefiks}{od}+`
 * dopisane do grupy fabrycznej (D-226) obok kluczy fabrycznych. Klucz o innym
 * kształcie (np. sama liczba) jest martwy, więc unieważnia cały klaster.
 */
function isWlepkiNativeRangeCluster(
  categoryId: string,
  prefix: string,
  keys: readonly string[],
  ctx: SubgroupWarningContext
): boolean {
  if (categoryId !== "wlepki" || prefix.startsWith("wlepki-szt-") || keys.length === 0) {
    return false;
  }
  if (!ctx.isNativePrefix(categoryId, prefix)) return false;
  return keys.every((key) => {
    if (Object.prototype.hasOwnProperty.call(ctx.factoryPrices, key)) return true;
    if (!key.startsWith(prefix)) return false;
    const suffix = key.slice(prefix.length);
    const range = parseTierSuffix(suffix);
    return (
      range !== null &&
      range.min >= 1 &&
      (range.max === null || range.max > range.min) &&
      buildTierSuffix(range.min, range.max) === suffix
    );
  });
}

function isSurchargeCluster(categoryId: string, prefix: string, keys: readonly string[]): boolean {
  return (
    categoryId === "modifiers" &&
    prefix === SURCHARGE_ASSIGNMENT_PREFIX &&
    keys.length > 0 &&
    keys.every((key) => key.startsWith(prefix) && key.length > prefix.length)
  );
}

/** Klucze bazowe Voucherów `vouchery-{ilość}-{jed|dwu}` czyta getResolvedBaseTiers (D-207). */
function isVoucheryBaseCluster(categoryId: string, keys: readonly string[]): boolean {
  return categoryId === "vouchery" && keys.length > 0 && keys.every(isVoucheryBaseKey);
}

function clusterKeys(
  categoryId: string,
  prefix: string,
  ctx: SubgroupWarningContext
): SubgroupWarningKey[] {
  return ctx.variants
    .filter((v) => v.categoryId === categoryId && v.subcategoryPrefix === prefix)
    .map((v) => ({
      key: v.key,
      label: v.label || "",
      subgroupLabel: v.subgroupLabel || "",
      visibleInCalculator: v.visibleInCalculator !== false,
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

function buildWarning(
  kind: SubgroupWarningKind,
  categoryId: string,
  prefix: string,
  reason: string,
  keys: SubgroupWarningKey[]
): SubgroupWarning {
  const { problem, action } = describeSubgroupProblem(
    kind,
    reason,
    keys,
    getCategoryUnitForms(categoryId).many
  );
  return {
    categoryId,
    subcategoryPrefix: prefix,
    subgroupLabel: keys.find((k) => k.subgroupLabel)?.subgroupLabel || prefix,
    kind,
    technicalReason: reason,
    problem,
    action,
    keys,
  };
}

export function filterSubgroupWarnings(
  report: MigrationReport,
  ctx: SubgroupWarningContext
): SubgroupWarning[] {
  const out: SubgroupWarning[] = [];

  for (const cluster of report.needsReview) {
    // Sygnały 1/2 celowo NIE dotyczą needs-review: klasyfikator już uznał
    // klaster za niejednoznaczny, a natywny prefiks nie gwarantuje odczytu
    // każdego klucza. Wyjątek: odwrócony format klucza bazowego Voucherów.
    if (isVoucheryBaseCluster(cluster.categoryId, cluster.keys)) continue;
    const keys = clusterKeys(cluster.categoryId, cluster.subcategoryPrefix, ctx);
    out.push(
      buildWarning(
        "needs-review",
        cluster.categoryId,
        cluster.subcategoryPrefix,
        cluster.reason,
        keys
      )
    );
  }

  for (const cluster of report.skipped) {
    const keys = clusterKeys(cluster.categoryId, cluster.subcategoryPrefix, ctx);
    const keyNames = keys.map((k) => k.key);
    if (isSurchargeCluster(cluster.categoryId, cluster.subcategoryPrefix, keyNames)) continue;
    if (isNativeQuantityCluster(cluster.categoryId, cluster.subcategoryPrefix, keyNames, ctx)) {
      continue;
    }
    if (isFactoryCluster(cluster.categoryId, keyNames, ctx)) continue;
    if (isWlepkiNativeRangeCluster(cluster.categoryId, cluster.subcategoryPrefix, keyNames, ctx)) {
      continue;
    }
    out.push(
      buildWarning("skipped", cluster.categoryId, cluster.subcategoryPrefix, cluster.reason, keys)
    );
  }

  return out.sort(
    (a, b) =>
      a.categoryId.localeCompare(b.categoryId) ||
      a.subcategoryPrefix.localeCompare(b.subcategoryPrefix)
  );
}
