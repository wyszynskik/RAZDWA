import { View, ViewContext } from "../types";
import { escapeHtml } from "../../core/validation";
import { wizytowkiItemLabelFromKey, wizytowkiGroupLabelFromKey } from "../../core/wizytowkiLabels";
import { groupContiguousBy } from "../../core/settingsGrouping";
import { getVoucheryMaterial, detectMaterialToken } from "../../core/voucheryMaterial";
import { parseDyplomyPaperOption } from "../../core/dyplomyPaperTables";
import {
  SUBGROUP_LIST_OTHER_VALUE,
  describePaperTableHint,
  getSubgroupMaterialSizeLists,
  resolveListSelection,
  type SubgroupListOption,
} from "../../core/subgroupPaperLists";
import { variantSchema } from "../../core/variantSchema";
import {
  computeCartResult,
  formatMaterialSizeOption,
  getRenderableProducts,
  isCalculatorCardGroup,
  hasDefinedPriceForQty,
} from "../dynamicSubgroups";
import {
  openAddItemDialog,
  type AddItemDialogHandle,
  type AddItemPort,
  type AddItemPreview,
} from "../addItemDialog";
import { getAddItemCategory } from "../../config/addItemCategories";
import { CATEGORY_REGISTRY } from "../../core/categoryRegistry";
import { evaluatePriceMinimum } from "../../core/priceMinimum";
import {
  type PriceCategory,
  BASE_PRICE_CATEGORIES,
  findOrCreateCategory,
} from "../../core/productCat";
import { categoryAppliesSurcharges } from "../../core/surchargeCategories";
import { computeUnrenderedDeletableKeys } from "../../core/unrenderedPriceKeys";
import {
  getFactoryDefaultPriceKeys,
  getFactoryDefaultPricesMap,
} from "../../core/orphanedPriceKeys";
import { logVariantOperation } from "../../core/variantLogger";
import { deluxeStoragePrefix } from "../../core/compat-logic";
import { clearAdminSession } from "../../core/adminSession";
import { createSingleFlightGuard } from "../../core/singleFlight";
import {
  buildQuantityKey,
  buildUniquePriceKey,
  buildUniqueQuantityKey,
  buildUniqueSubgroupPrefix,
  findVariantBySignature,
  isQuantityBasedCategory,
  isQtyTieredSubgroupCategory,
  hasNativeSubgroupRenderer,
  hasDuplicatedCategoryPrefixSegment,
  hasCrossCategoryPrefixCollision,
  isDuzyCanonOrSatynaLookalikeName,
  isEmptySubgroupSegment,
  normalizePricePrefix,
  slugifyKeySegment,
  buildTierSuffix,
  parseTierSuffix,
  MATERIAL_ASSIGNMENT_PREFIX,
  QUANTITY_BASED_CATEGORIES,
} from "../../core/variantKeys";
import { formatCanvasSizeLabel } from "../../categories/canvas";
import { evaluateRangeKeyAddition } from "../../core/rangeTiers";
import { resolveAddPlacement } from "../../core/addPlacement";
import { getCategoryUnitForms } from "../../config/addItemCategories";
import {
  findPaperFormProblem,
  previewPaperFormPrice,
  resolvePaperFormTarget,
} from "../../core/paperFormTarget";
import { createCardsPanel, type CardsPanel } from "../cardsPanel";
import { inheritedVisibility, pickProductLegend } from "../../core/productFields";
import {
  describeExistingPriceRefusal,
  collectFieldChanges,
  evaluateExistingPrice,
  mergeEffectiveDefinitions,
  collectTiersByKeyShape,
  describeNeighbourWarning,
  describePlacement,
  describeTakenKey,
  findForeignKeyOwner,
  formatUnitPriceLine,
  formatExactPrice,
  overlayPlan,
  parseQuantityInput,
  priceFieldLabel,
  type PlacementPriceState,
  type PriceBasis,
  type AddItemCatalog,
  listExistingProducts,
  type AddItemDraft,
  type AddItemPlan,
} from "../../core/addItem";
import {
  WLEPKI_RESERVED_PREFIX_MESSAGE,
  evaluateWlepkiTierInput,
  getWlepkiAutoLabel,
  getWlepkiDynamicSectionTitle,
  getWlepkiDynamicTierOptions,
  getWlepkiExistingNativeM2Tiers,
  getWlepkiExistingSztQtys,
  getWlepkiNativeM2PrefixOptions,
  getWlepkiNativeSztPrefixOptions,
  getWlepkiNewMaterialOptions,
  hasWithinCategoryReservedPrefixCollision,
  isWlepkiNativeTierPrefix,
  resolveWlepkiWizardTarget,
  type WlepkiExtraMaterial,
  type WlepkiWizardTarget,
} from "../../core/wlepkiWizard";
import {
  getCombinedMaterials,
  buildMaterialAssignmentKey,
  materialTierKeyPrefix,
  type DynamicMaterialCategoryId,
  type MaterialPriceFormula,
} from "../../core/dynamicMaterials";
import {
  getDynamicCadFormats,
  buildCadFormatVariant,
  buildCadFormatAssignmentKey,
  CAD_FORMAT_ASSIGNMENT_PREFIX,
  cadRateKey,
  cadBaseLengthKey,
  cadBaseWidthKey,
} from "../../core/dynamicCadFormats";
import {
  getSurchargeDefinitions,
  buildSurchargeVariant,
  buildUpdatedSurchargeVariant,
  diffRemovedSurchargeCategories,
  findSurchargeNameCollision,
  buildSurchargeAssignmentKey,
  surchargeRateKey,
  resolveSurchargeCategoryIds,
  decodeSurchargeLegend,
  normalizeSurchargeQtyLabel,
  parseSurchargeAmountInput,
  validateSurchargeAmountDefinition,
  formatSurchargeRange,
  type SurchargeRange,
  SURCHARGE_QTY_LABEL_MAX,
  type SurchargeKind,
  buildPriceMinimumVariant,
  isChargeableSurcharge,
  normalizePriceMinimumMessage,
  priceMinimumRuleId,
} from "../../core/dynamicSurcharges";
import {
  PRICE_MINIMUM_DEFAULT_HINT,
  PRICE_MINIMUM_ENFORCING_CATEGORY_IDS,
  composePriceMinimumMessage,
  formatPriceMinimumMessage,
  isPriceMinimumRateKey,
  parsePriceMinimumAmount,
  previewPriceMinimumSentence,
  priceMinimumHintHasBraces,
  priceMinimumHintMax,
  splitPriceMinimumMessage,
} from "../../core/priceMinimum";
import { formatRateFixed } from "../../core/rateLabels";
import {
  getSurchargeDrafts,
  upsertSurchargeDraft,
  removeSurchargeDraftById,
  clearSurchargeDrafts,
} from "../../core/surchargeDrafts";
import {
  getCustomSubgroupDefinitions,
  type PrefixOption,
  type SubgroupRegistry,
} from "../../core/subgroupOptions";
import { BINDOWANIE_PLASTIK_DEFAULT_LABELS } from "../../core/bindowanieLabels";
import { changedPriceKeys, describeThresholdWarning } from "../../core/thresholdWarning";
import {
  getPrice,
  getPriceLabels,
  getPriceSubgroups,
  setPrice,
  deletePriceLabel,
  setPriceLabels,
  setPriceSubgroups,
  resetPrices,
  PRICES_STORAGE_KEY,
  PRICE_LABELS_STORAGE_KEY,
  PRICE_SUBGROUPS_STORAGE_KEY,
  VARIANTS_STORAGE_KEY,
  type VariantDefinition,
  type MaterialSizeOption,
  getVariantDefinitions,
  setVariantDefinitions,
  upsertVariantDefinition,
  deleteVariantDefinition,
  variantsToPriceLabels,
  type VariantCalcScheme,
  type VariantPriceFormula,
  nextVariantSortOrderInSubgroup,
  mergeVariantSubgroupsIntoRegistry,
  createSubgroupRegistryEntry,
  updateSubgroupLabel,
  applySubgroupToVariants,
  resetLocalStorageWriteFailureFlag,
  hadLocalStorageWriteFailure,
} from "../../services/priceService";
import {
  markConfigDirty,
  readConfigDirtyAt,
  clearConfigDirty,
  withConfigDirtySuppressed,
} from "../../services/configSyncState";
import {
  buildConfigExport,
  serializeConfigExport,
  buildConfigExportFilename,
  parseConfigImport,
  describeConfigImport,
} from "../../services/configBackup";
import {
  planSubgroupSortOrderBackfill,
  applySubgroupSortOrderBackfill,
  describeSubgroupBackfillPlan,
} from "../../services/subgroupBackfill";
import {
  fetchStateFromAppsScript,
  fetchCatalogRevision,
  saveCatalogToAppsScript,
} from "../../services/orderExportService";
import { priceStore } from "../../services/priceStore";
import {
  reconcilePriceStore,
  reconcileSinglePrice,
  syncRecordToDefaultPrices,
} from "../../services/priceStoreSync";
import {
  buildTombstoneKey,
  isTombstoneKey,
  isTombstoned,
  isTombstoneAllowedForCategory,
  isTombstoneSuppressedKey,
  stripTombstonedOriginals,
} from "../../core/tombstones";
import {
  FACTORY_OPTIONS,
  factoryInputUnitLabel,
  isProtectedRateKey,
  listRestorableKeys,
  parseFactoryInput,
  protectedRateNote,
  restoreTombstonedKey,
  type FactoryUnit,
} from "../../core/factorySurcharges";
import {
  ZAPROSZENIA_SZT_FORMATS,
  ZAPROSZENIA_SZT_FORMAT_LABELS,
  ZAPROSZENIA_SZT_KEY_PREFIX,
  ZAPROSZENIA_SZT_MATERIALS,
  ZAPROSZENIA_SZT_MATERIAL_LABELS,
  buildZaproszeniaSztPrefix,
  isZaproszeniaSztKeyTaken,
  listZaproszeniaSztCombinations,
  parseZaproszeniaSztKey,
  parseZaproszeniaSztPrefix,
} from "../../core/zaproszeniaSzt";
import {
  BROSZURY_DEFAULT_PAGES,
  BROSZURY_FORMATS,
  BROSZURY_FORMAT_LABELS,
  BROSZURY_MAX_PAGES,
  BROSZURY_PAPERS,
  BROSZURY_PAPER_LABELS,
  buildBroszuryKey,
  buildBroszuryPagesPrefix,
  buildBroszuryPrefix,
  formatBroszuryPages,
  isBroszuryKeyTaken,
  listBroszuryCombinations,
  listBroszuryPageCounts,
  parseBroszuryKey,
  parseBroszuryPagesPrefix,
  parseBroszuryPrefix,
} from "../../core/broszuryCennik";
import {
  checkCatalogRevision,
  ensureAppliedRevision,
  applyRemoteCatalog,
  diffAgainstLocal,
  describeCatalogDiff,
} from "../../services/catalogSync";
import { writeAppliedRevision, writeAppliedUpdatedAt } from "../../services/catalogRevision";
import {
  warmPriceCache,
  getZeroPriceLabels,
  getZeroPriceDefaults,
  getDefaultPricesMap,
} from "../../core/compat";
import {
  classifyVariantsIntoProducts,
  runMigrationDryRun,
  formatMigrationSummary,
} from "../../core/productModel";
import { filterSubgroupWarnings, formatSubgroupWarningHeadline } from "../../core/subgroupWarnings";
import type { PriceRecord } from "../../types/price-schema";
import {
  pushPricesToGas,
  pullPricesFromGas,
  readSyncStatus,
  type SyncStatusCode,
} from "../../services/syncService";

const STORAGE_KEY = PRICES_STORAGE_KEY;

type PriceValue = number | null;
type PriceMap = Record<string, PriceValue>;
type PriceLabelMap = Record<string, string>;
type PriceSubgroupMap = SubgroupRegistry;

const CUSTOM_PREFIX_VALUE = "__custom_prefix__";

/** Wynik zapisu cennika (D-248); `warning` = zapisano, ale z uwagą do pokazania. */
export interface SaveCatalogOutcome {
  status: "ok" | "konflikt" | "niezsynchronizowane" | "brak-sesji" | "zablokowane";
  message: string;
  warning?: string;
}

/**
 * Sentinel-wartości "Podgrupy" dla dodawania rozmiaru Canvas przez zwykły
 * kreator "Dodaj wariant" (zamiast osobnego formularza "Dodaj rozmiar" czy
 * checkboxów w "Dodaj materiał" — decyzja Karola 2026-12-09). Nie są
 * prawdziwymi prefiksami klucza: #btn-add-row/updateKeyPreview/
 * updateAddButtonState rozpoznają je WCZEŚNIEJ niż generyczną ścieżkę
 * qty-mode/name-mode i zapisują przez tryWriteDynamicMaterialAssignment —
 * tę samą funkcję co "Dodaj materiał" dla canvasFramed/canvasUnframed.
 */
const CANVAS_FRAMED_WIZARD_PREFIX = "__canvas_size_framed__";
const CANVAS_UNFRAMED_WIZARD_PREFIX = "__canvas_size_unframed__";

function isCanvasSizeWizardPrefix(prefix: string): boolean {
  return prefix === CANVAS_FRAMED_WIZARD_PREFIX || prefix === CANVAS_UNFRAMED_WIZARD_PREFIX;
}

/**
 * "60x40"/"60×40"/"60 X 40" (cm) → {materialId: "60x40", w: 60, h: 40} | null.
 * Exported for unit tests only.
 */
export function parseCanvasWizardSize(
  raw: string
): { materialId: string; w: number; h: number } | null {
  const m = raw.trim().match(/^(\d+)\s*[x×X]\s*(\d+)$/);
  if (!m) return null;
  const w = Number.parseInt(m[1], 10);
  const h = Number.parseInt(m[2], 10);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return { materialId: `${w}x${h}`, w, h };
}

/**
 * Wykrywa, czy nazwa nowej, "niezależnej" podkategorii prawdopodobnie
 * duplikuje istniejącą pozycję już dostępną w dropdownie "Podgrupa" (np.
 * admin wpisuje "Ulotki dwustronne A4" zamiast wybrać gotową opcję "Ulotki
 * dwustronne A4") — realny incydent: taki wpis tworzy nowy, równoległy
 * prefiks (np. "ulotki-ulotki-dwustronne-a4-"), który nie pasuje do
 * zarejestrowanego prefiksu kategorii i ląduje w "Pozostałe".
 *
 * Dopasowanie po tokenach (nie substring), żeby złapać "ulotki dwustronne
 * a4" vs "Ulotki dwustronne A4" niezależnie od kolejności/wielkości liter,
 * a jednocześnie NIE fałszywie trafiać w legalne nowe nazwy współdzielące
 * tylko jedno słowo (np. placeholder "Ulotki kwadratowe" — overlap=1, nie
 * zgłasza ostrzeżenia).
 *
 * Exported for unit tests only.
 */
export function findLikelySubgroupDuplicate(
  options: Array<{ value: string; label: string }>,
  subgroupName: string
): string | null {
  const tokenize = (s: string): string[] =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

  const typedTokens = new Set(tokenize(subgroupName));
  if (typedTokens.size === 0) return null;

  let bestLabel: string | null = null;
  let bestOverlap = 0;
  for (const option of options) {
    if (option.value === CUSTOM_PREFIX_VALUE || !option.value) continue;
    const optionTokens = tokenize(option.label);
    if (optionTokens.length === 0) continue;
    const overlap = optionTokens.filter((t) => typedTokens.has(t)).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestLabel = option.label;
    }
  }
  if (bestOverlap >= 2 && bestOverlap / typedTokens.size >= 0.6) {
    return bestLabel;
  }
  return null;
}

/**
 * Walidacja pola ceny w kreatorze (Etap 1b, plan-kreator-wariantow.md sekcja 3
 * krok 6, decyzja właściciela P6). Czysta: normalizuje przecinek na kropkę i
 * trimuje, po czym klasyfikuje wejście na trzy stany:
 *  - "ok"              — liczba > 0, wariant gotowy do koszyka;
 *  - "do-uzupelnienia" — puste (value=null) lub 0 (value=0): wariant da się
 *    dodać, ale jest oznaczony „do uzupełnienia" i nie wolno go dodać do
 *    koszyka (D-102: nigdy 0,00, pokazuj „—");
 *  - "blad"            — liczba ujemna albo nieliczbowa: blokada z komunikatem,
 *    bez cichej zamiany na null (R2).
 *
 * Sposób zapisu NIE zmienia się: 0 zostaje 0, puste zostaje null.
 *
 * Exported for unit tests only.
 */
export type PriceInputState = "ok" | "do-uzupelnienia" | "blad";

export interface ParsedPriceInput {
  value: number | null;
  state: PriceInputState;
}

export function parsePriceInput(raw: string): ParsedPriceInput {
  const normalized = String(raw ?? "")
    .trim()
    .replace(",", ".");
  if (normalized === "") return { value: null, state: "do-uzupelnienia" };
  // Odrzuć wszystko, co nie jest czystą liczbą dziesiętną (np. "abc", "12zł",
  // "1.2.3") — parseFloat samo w sobie przyjęłoby "12abc" jako 12.
  if (!/^-?\d*\.?\d+$/.test(normalized)) return { value: null, state: "blad" };
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return { value: null, state: "blad" };
  if (parsed === 0) return { value: 0, state: "do-uzupelnienia" };
  return { value: parsed, state: "ok" };
}

/**
 * Tekst pola ceny w tabeli (D-237): minimum 2 miejsca po kropce, a gdy wartość
 * ma ich więcej — pełna dokładność do 6 (53 → "53.00", 0.125 → "0.125").
 * Dzięki temu zapis bez edycji nie zaokrągla ułamków (stawki dopłat 0,125).
 * Bez separatora tysięcy, zawsze kropka (format zapisu bez zmian).
 *
 * Exported for unit tests only.
 */
export function formatPriceForInput(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  // Przy 6 miejscach szum zmiennoprzecinkowy (0.1+0.2) znika, zera końcowe
  // obcinamy nie niżej niż do 2 miejsc.
  const fixed = value.toFixed(6);
  const [intPart, fracPart = ""] = fixed.split(".");
  let frac = fracPart;
  while (frac.length > 2 && frac.endsWith("0")) frac = frac.slice(0, -1);
  return `${intPart}.${frac}`;
}

export interface PriceFlushRow {
  key: string;
  label: string;
  /** Tekst z pola w chwili flush. */
  raw: string;
  /** Tekst pokazany przy renderze wiersza (data-orig). */
  orig: string;
  /** Cena pochodna (priceFormula) — pole nieedytowalne, flush go nie dotyka. */
  disabled: boolean;
}

export interface PriceFlushPlan {
  updates: Array<{ key: string; value: number | null }>;
  errors: Array<{ key: string; label: string }>;
}

/**
 * Czysta decyzja flushInputs (D-237): cenę przepisujemy do `prices` TYLKO, gdy
 * tekst pola różni się od tego, co pokazano (nietknięty wiersz nie dotyka
 * prices — zapis bez edycji niczego nie zaokrągla). Zmieniony tekst przechodzi
 * przez parsePriceInput. Błąd → wiersz trafia do `errors`, a gdy są jakiekolwiek
 * błędy, `updates` jest puste: nic nie jest stosowane, dopóki wszystko nie jest
 * poprawne (akcja zostaje przerwana przed zmianą stanu).
 *
 * Exported for unit tests only.
 */
export function planPriceFlush(rows: PriceFlushRow[]): PriceFlushPlan {
  const updates: PriceFlushPlan["updates"] = [];
  const errors: PriceFlushPlan["errors"] = [];
  for (const row of rows) {
    if (row.disabled || !row.key) continue;
    if (row.raw.trim() === row.orig.trim()) continue;
    const parsed = parsePriceInput(row.raw);
    // D-242: wiersz reguły minimum przyjmuje tylko kwotę > 0 (max 2 miejsca, ≤ 99 999);
    // usunięcie reguły wyłącznie przez ✕, a nie wyzerowanie pola.
    if (
      parsed.state === "blad" ||
      (isPriceMinimumRateKey(row.key) && parsePriceMinimumAmount(row.raw) === null)
    ) {
      errors.push({ key: row.key, label: row.label });
      continue;
    }
    updates.push({ key: row.key, value: parsed.value });
  }
  return { updates: errors.length > 0 ? [] : updates, errors };
}

/**
 * Dokładny duplikat nazwy podgrupy w tej samej kategorii (Etap 1b, R6, D-106).
 * Normalizacja wielkości liter, spacji i znaków diakrytycznych przez
 * slugifyKeySegment (to samo źródło, z którego powstaje techniczny prefiks),
 * więc „Folia Błyszcząca" == „folia blyszczaca". `existingOptions` to opcje
 * dropdownu „Podgrupa" bieżącej kategorii — zakres kategorii jest wbudowany w
 * samą listę. Twardy blok; podobne (nie dokładne) nazwy zostają miękkim
 * ostrzeżeniem findLikelySubgroupDuplicate.
 *
 * Exported for unit tests only.
 */
export function isExactSubgroupDuplicate(
  subgroupName: string,
  existingOptions: Array<{ value: string; label: string }>
): boolean {
  const target = slugifyKeySegment(subgroupName);
  if (!target) return false;
  return existingOptions.some(
    (option) =>
      option.value !== CUSTOM_PREFIX_VALUE &&
      option.value &&
      slugifyKeySegment(option.label) === target
  );
}

/**
 * Lista brakujących pól dla stałego podglądu klucza (Etap 1b, R7). Czysta:
 * decyduje tylko, czy klucz da się zbudować (missing puste) czy trzeba pokazać
 * „Uzupełnij: …" zamiast chować podgląd. Cena NIE należy do braków — pusta/0
 * cena to „do uzupełnienia", nie blokada budowy klucza.
 *
 * Exported for unit tests only.
 */
export interface KeyPreviewFields {
  mode: "qty" | "name";
  isCustomSubgroup: boolean;
  subgroupNameRaw: string;
  qtyRaw: string;
  labelRaw: string;
}

export function buildKeyPreviewState(fields: KeyPreviewFields): { missing: string[] } {
  const missing: string[] = [];
  if (fields.isCustomSubgroup && !fields.subgroupNameRaw.trim()) {
    missing.push("Nazwa podgrupy");
  }
  if (fields.mode === "qty") {
    if (!fields.qtyRaw.trim()) missing.push("Ilość");
  } else if (!fields.labelRaw.trim()) {
    missing.push("Nazwa wariantu");
  }
  return { missing };
}

/**
 * Komunikat blokady "canon/satyn" w Plakatach A4-A3 (D-208, D-210) — ta sama
 * treść w computeAddDisabledReason, #btn-add-row i bulk-papier, żeby admin
 * widział identyczny tekst niezależnie od tego, które pole go wywołało.
 */
/**
 * Komunikat dla nazwy zaczynającej się od nazwy kategorii (D-246 G): pokazuje
 * początek wpisanej nazwy (tyle słów, ile ma nazwa kategorii), bez słów „prefiks” i „klucz”.
 */
function categoryNameInSubgroupMessage(categoryId: string, typedName: string): string {
  const words = Math.max(1, categoryId.split("-").length);
  const leading = typedName.trim().split(/\s+/).slice(0, words).join(" ");
  return `Nazwa nie może zaczynać się od „${leading}”. Wpisz samą nazwę produktu, np. „Ulotki A4”.`;
}

const OTHER_CATEGORY_NAME_MESSAGE =
  "Nazwa nie może zaczynać się od nazwy innej kategorii. Wpisz nazwę, która nie zaczyna się od nazwy żadnej kategorii.";

const DUZY_CANON_LOOKALIKE_MESSAGE =
  "Duży Canon (także satyna 200g) ma własne pozycje: wybierz w polu Podgrupa «Duży Canon A4/A3 200g satyna». Nowa podkategoria trafia do zakładki Ekonomiczne.";

/**
 * Jedno miejsce łączące WSZYSTKIE przyczyny nieaktywności „Dodaj" (Etap 1b,
 * R3, D-106). Kolejność priorytetów:
 *  1. strażnik z Etapu 1a (guardReason) — ma pierwszeństwo i własny komunikat,
 *     niezależnie od wypełnienia pól;
 *  2. nazwa nowej podgrupy / dokładny duplikat podgrupy;
 *  3. wymagane pole trybu (ilość dla qty, nazwa wariantu dla name);
 *  4. błąd ceny (ujemna/nieliczbowa — „do uzupełnienia" NIE blokuje).
 * Zwraca gotowy tekst tooltipa albo null, gdy można dodać.
 *
 * Exported for unit tests only.
 */
export interface AddDisabledInput {
  guardReason: string | null;
  mode: "qty" | "name";
  isCustomSubgroup: boolean;
  categoryId: string;
  subgroupNameRaw: string;
  duplicateSubgroup: boolean;
  qtyRaw: string;
  labelRaw: string;
  priceState: PriceInputState;
}

export function computeAddDisabledReason(input: AddDisabledInput): string | null {
  if (input.guardReason) return input.guardReason;
  if (input.isCustomSubgroup && !input.subgroupNameRaw.trim()) {
    return "Uzupełnij: Nazwa nowej podgrupy.";
  }
  if (input.isCustomSubgroup && isEmptySubgroupSegment(input.subgroupNameRaw)) {
    return "Nazwa podgrupy musi zawierać przynajmniej jedną literę lub cyfrę.";
  }
  if (input.isCustomSubgroup && input.duplicateSubgroup) {
    return "Podgrupa o tej nazwie już istnieje w tej kategorii — wybierz ją z listy.";
  }
  if (
    input.isCustomSubgroup &&
    hasDuplicatedCategoryPrefixSegment(input.categoryId, input.subgroupNameRaw)
  ) {
    return categoryNameInSubgroupMessage(input.categoryId, input.subgroupNameRaw);
  }
  // Nazwa, której wynikowy prefiks wpadłby w prefiks INNEJ kategorii (np.
  // "Eko A4" w kategorii "dyplomy" → "dyplomy-eko-a4-", prefiks kategorii
  // "dyplomy-eko") — ten sam komunikat/blokada jak przy zdublowanym
  // prefiksie własnej kategorii, zob. hasCrossCategoryPrefixCollision.
  if (
    input.isCustomSubgroup &&
    hasCrossCategoryPrefixCollision(input.categoryId, input.subgroupNameRaw, BASE_PRICE_CATEGORIES)
  ) {
    return OTHER_CATEGORY_NAME_MESSAGE;
  }
  if (
    input.isCustomSubgroup &&
    hasWithinCategoryReservedPrefixCollision(
      input.categoryId,
      input.subgroupNameRaw,
      input.categoryId === "wlepki" ? getWlepkiWizardMaterials() : []
    )
  ) {
    return WLEPKI_RESERVED_PREFIX_MESSAGE;
  }
  if (
    input.isCustomSubgroup &&
    input.categoryId === "plakaty-a4-a3" &&
    isDuzyCanonOrSatynaLookalikeName(input.subgroupNameRaw)
  ) {
    return DUZY_CANON_LOOKALIKE_MESSAGE;
  }
  if (input.mode === "qty") {
    if (!input.qtyRaw.trim()) return "Uzupełnij: Ilość.";
    const parsedQty = parseQuantityInput(input.qtyRaw);
    if (!parsedQty.ok) return parsedQty.message;
  } else if (!input.labelRaw.trim()) {
    return "Uzupełnij: Nazwa wariantu / produktu.";
  }
  if (input.priceState === "blad") {
    return "Cena musi być liczbą ≥ 0 (zostaw puste, aby oznaczyć „do uzupełnienia”).";
  }
  return null;
}

/**
 * Kategorie dostępne w formularzu "Nowy materiał (kilka kategorii naraz)".
 * Typowane przeciw DynamicMaterialCategoryId, więc dopisanie tu wartości
 * nieznanej temu typowi (np. literówki) jest błędem kompilacji — ale samo
 * dopisanie wpisu tutaj NIE wystarcza, żeby dodać nową kategorię: trzeba
 * najpierw rozszerzyć DynamicMaterialCategoryId i PRICE_KEY_PREFIX w
 * dynamicMaterials.ts, inaczej runtime i tak nie będzie wiedział, jak
 * zbudować klucze cenowe dla tej kategorii.
 */
const MATERIAL_CATEGORY_OPTIONS: { value: DynamicMaterialCategoryId; label: string }[] = [
  { value: "banner", label: "Bannery" },
  { value: "solwentPlakaty", label: "Solwent - Plakaty" },
  { value: "foliaSzroniona", label: "Folia szroniona / OWV" },
  { value: "wycinanieFolii", label: "Wycinanie z folii" },
  // canvasFramed/canvasUnframed usunięte z checkboxów DODAWANIA (decyzja
  // Karola 2026-12-09): jedyna droga dodawania rozmiaru to teraz kreator
  // "Dodaj wariant" (Kategoria Canvas → podgrupa "Canvas – z oprawą"/"bez
  // oprawy"). Nadal są w DELETE_MATERIAL_CATEGORY_OPTIONS niżej — usuwanie
  // zostaje osobne, patrz komentarz tam.
  { value: "laminowanieFormat", label: "Laminowanie – format" },
  { value: "laminowanieIntro", label: "Introligatornia – usługa" },
  { value: "rollup", label: "Roll-up – format" },
  { value: "wlepkiM2", label: "Wlepki – grupa m²" },
  { value: "wlepkiSzt", label: "Wlepki – tabela szt" },
  { value: "dyplomyA4", label: "Dyplomy A4 – papier (kreda)" },
  { value: "dyplomyA5", label: "Dyplomy A5 – papier (kreda)" },
];

/**
 * Kategorie dostępne w SELECCIE "Usuń dodany materiał" — nadzbiór
 * MATERIAL_CATEGORY_OPTIONS + canvasFramed/canvasUnframed. Canvas stracił
 * checkboxy w "Dodaj materiał" (patrz wyżej), ale USUWANIE przez ten select
 * musi zostać: to JEDYNA ścieżka, która razem z progiem ceny usuwa też
 * sentinel VariantDefinition (mat__canvasFramed__{id}/mat__canvasUnframed__{id},
 * patrz btnDeleteMaterial/deleteVariantDefinition niżej). Generyczne ✕ w
 * tabeli cennika usuwa TYLKO klucz ceny (jeden próg) — bez tego selecta
 * usunięcie ostatniego progu rozmiaru Canvas tą drogą zostawiałoby sentinel
 * osieroconym na stałe w rejestrze wariantów.
 */
const DELETE_MATERIAL_CATEGORY_OPTIONS: { value: DynamicMaterialCategoryId; label: string }[] = [
  { value: "banner", label: "Bannery" },
  { value: "solwentPlakaty", label: "Solwent - Plakaty" },
  { value: "foliaSzroniona", label: "Folia szroniona / OWV" },
  { value: "wycinanieFolii", label: "Wycinanie z folii" },
  { value: "canvasFramed", label: "Canvas – z oprawą" },
  { value: "canvasUnframed", label: "Canvas – bez oprawy" },
  { value: "laminowanieFormat", label: "Laminowanie – format" },
  { value: "laminowanieIntro", label: "Introligatornia – usługa" },
  { value: "rollup", label: "Roll-up – format" },
  { value: "wlepkiM2", label: "Wlepki – grupa m²" },
  { value: "wlepkiSzt", label: "Wlepki – tabela szt" },
  { value: "dyplomyA4", label: "Dyplomy A4 – papier (kreda)" },
  { value: "dyplomyA5", label: "Dyplomy A5 – papier (kreda)" },
];

/**
 * Kategorie dostępne w bulk-dodawaczu "Dodaj papier do kilku kategorii
 * naraz". Wykluczone celowo:
 *  - "vouchery": buildQuantityKey ma dla niej odwrócony format klucza
 *    (vouchery-{qty}-{jed|dwu}), dopasowywany po istniejącym prefiksie
 *    "vouchery-jed-"/"vouchery-dwu-" — świeżo utworzony bulk-prefiks nigdy
 *    go nie dopasuje, więc wpadłby w zwykły format i zepsuł wyświetlanie.
 *  - "broszury-katalogi": jej ilość bywa zakresem ("51-1000"), osobna logika,
 *    poza zakresem tego formularza. Od D-218 Broszury mają własny cennik
 *    papier × format × liczba stron × nakład i NIE wchodzą do tego formularza
 *    (D-207).
 * Progi ILOŚCIOWE nie są wspólne między kategoriami (każda ma własny,
 * niezależnie wpisany zestaw), więc formularz zbiera osobny zestaw
 * próg+cena PER zaznaczoną kategorię — bulk-dodawacz oszczędza tylko
 * nawigację między zakładkami, nie samo wpisywanie liczb.
 */
const BULK_PAPER_CATEGORY_IDS = [...QUANTITY_BASED_CATEGORIES].filter(
  (id) => id !== "vouchery" && id !== "broszury-katalogi"
);
const BULK_PAPER_CATEGORY_OPTIONS: { value: string; label: string }[] = BULK_PAPER_CATEGORY_IDS.map(
  (id) => ({
    value: id,
    label: BASE_PRICE_CATEGORIES.find((c) => c.id === id)?.label ?? id,
  })
);

/**
 * Custom subgroups ("Nowa podkategoria…") always get their own quantity
 * tier table so the calculator can render a real per-quantity container for
 * them (see ui/dynamicSubgroups.ts) — regardless of whether the parent
 * category is itself in QUANTITY_BASED_CATEGORIES. `selectedPrefixValue` is
 * the raw <select> value: either the CUSTOM_PREFIX_VALUE sentinel (creating
 * a brand-new subgroup) or an already-registered custom prefix (adding
 * another tier to one that exists).
 */
function isCustomSubgroupSelection(categoryId: string, selectedPrefixValue: string): boolean {
  if (selectedPrefixValue === CUSTOM_PREFIX_VALUE) return true;
  return Boolean(customPriceSubgroups[categoryId]?.[selectedPrefixValue]);
}

/**
 * Single source of truth for whether the "Dodaj wariant" form should run in
 * quantity mode (show/require an "ilość" field, build a qty-tiered key) vs
 * name mode (show/require a "nazwa produktu" field, build a label-based
 * key). Previously this exact boolean formula was duplicated inline in
 * three places (DOM field toggling, key-preview, submit validation) with a
 * bug shared by all three: isCustomSubgroupSelection() is true for a new
 * admin-created subgroup in ANY category, including artykuly/uslugi, whose
 * rendering has no quantity-tier concept at all (see
 * legacyFlowCharacterization.test.ts) — so creating a new custom artykuly/
 * uslugi subgroup wrongly asked the admin for a quantity instead of a
 * product name. isQtyTieredSubgroupCategory() narrows "is a custom
 * subgroup" down to "is a custom subgroup in a category whose custom
 * subgroups are actually quantity-tiered" (today: plakaty-a4-a3 only).
 *
 * Exported for unit tests only — not part of this module's public API for
 * other views.
 */
/**
 * Prefiksy pickera „Dodaj wariant", które są progami ilościowymi mimo że ich
 * kategoria NIE jest quantity-based i prefiks NIE jest custom-subgroup. Dziś
 * tylko Foliowanie: usługa w kategorii `laminowanie` z ceną za sztukę wg
 * przedziału ilości (klucz `laminowanie-foliowanie-{qty}`, qty = górna granica
 * przedziału). Bez tej bramki picker poszedłby w tryb nazwy i zapisał klucz
 * `{prefix}{slug}`, którego kalkulator Foliowania nigdy by nie odczytał.
 */
export function isQuantityTieredPickerPrefix(prefix: string | undefined): boolean {
  return prefix === "laminowanie-foliowanie-";
}

export function resolveUseQtyMode(
  categoryId: string,
  isCustomSubgroupSelected: boolean,
  calcScheme?: VariantCalcScheme,
  prefix?: string
): boolean {
  if (isQuantityTieredPickerPrefix(prefix)) return true;
  if (isQuantityBasedCategory(categoryId)) return true;
  if (!isCustomSubgroupSelected) return false;
  // A custom subgroup's mode follows its declared scheme: only "interpolated"
  // (progowy) is quantity-tiered; flat-per-unit/flat-rate are name-mode.
  if (calcScheme) return calcScheme === "interpolated";
  // No explicit scheme (legacy 2-arg callers / native artykuly/uslugi):
  // fall back to the historical category-identity rule.
  return isQtyTieredSubgroupCategory(categoryId);
}

/**
 * The effective calcScheme for the current "Dodaj wariant" form selection:
 *  - native-renderer category (artykuly/uslugi) => undefined (legacy path,
 *    no scheme stored, resolveUseQtyMode falls back to identity)
 *  - creating a NEW custom subgroup => the dropdown value (defaulted per
 *    category)
 *  - adding a tier to an EXISTING custom subgroup => the scheme already
 *    stored on it (or the category default if it predates the field)
 *
 * Exported for unit tests only.
 */
export function resolveFormCalcScheme(
  categoryId: string,
  selectedPrefixValue: string,
  newSubgroupSchemeValue: string,
  existingVariants: VariantDefinition[]
): VariantCalcScheme | undefined {
  if (hasNativeSubgroupRenderer(categoryId)) return undefined;
  if (selectedPrefixValue === CUSTOM_PREFIX_VALUE) {
    return isValidCalcScheme(newSubgroupSchemeValue)
      ? newSubgroupSchemeValue
      : defaultCalcSchemeForCategory(categoryId);
  }
  // Existing subgroup: a stored calcScheme is definitive proof this is a
  // generic custom subgroup (only they carry one). Otherwise fall back to the
  // runtime custom-subgroup registry (isCustomSubgroupSelection) for subgroups
  // that predate the field, defaulting their scheme.
  const existing = existingVariants.find(
    (v) => v.categoryId === categoryId && v.subcategoryPrefix === selectedPrefixValue
  );
  if (existing?.calcScheme) return existing.calcScheme;
  if (isCustomSubgroupSelection(categoryId, selectedPrefixValue)) {
    return defaultCalcSchemeForCategory(categoryId);
  }
  return undefined;
}

function isValidCalcScheme(value: string): value is VariantCalcScheme {
  return value === "interpolated" || value === "flat-per-unit" || value === "flat-rate";
}

/**
 * Mirrors resolveFormCalcScheme(): a priceFormula is a whole-subgroup
 * property (denormalized across every tier sharing a subcategoryPrefix), so
 * adding a tier to an EXISTING relative subgroup must inherit its formula
 * unconditionally rather than let the mode toggle override it per-tier —
 * doing otherwise would immediately trip agreedPriceFormula()'s conflict
 * check in productModel.ts.
 *
 * Deliberate divergence from resolveFormCalcScheme's call site: callers here
 * MUST pass merged saved+draft variants, not saved-only. resolveFormCalcScheme
 * can miss a same-session draft sibling and softly fall back to a category
 * default; missing one here would silently drop the relationship the very
 * next click (adding tier #2 to a brand-new, still-unsaved relative
 * subgroup) — a real correctness bug, not a cosmetic default gap.
 *
 * Exported for unit tests only.
 */
export function resolveFormPriceFormula(
  categoryId: string,
  selectedPrefixValue: string,
  form: { mode: string; basePrefix: string; op: string; rawValue: string },
  existingVariants: VariantDefinition[]
): VariantPriceFormula | undefined {
  if (!isQuantityBasedCategory(categoryId)) return undefined;
  if (selectedPrefixValue === CUSTOM_PREFIX_VALUE) {
    if (form.mode !== "relative" || !form.basePrefix) return undefined;
    const value = Number.parseFloat(form.rawValue.replace(",", "."));
    if (!Number.isFinite(value)) return undefined;
    return {
      baseCategoryId: categoryId,
      basePrefix: form.basePrefix,
      op: form.op === "fixed" ? "fixed" : "percent",
      value,
    };
  }
  return existingVariants.find(
    (v) => v.categoryId === categoryId && v.subcategoryPrefix === selectedPrefixValue
  )?.priceFormula;
}

/**
 * Base prefix for a brand-new, INDEPENDENT custom subgroup ("Nowa,
 * niezależna podkategoria…") — derived only from the category id, never
 * from whatever prefix the admin had selected before switching to this
 * option. Fixes an incident where the previous mechanism (lastBasePrefix,
 * falling back to category.newKeyPrefix) leaked a specific, unrelated
 * product's prefix into a brand-new subgroup's key — historically
 * plakaty-a4-a3's newKeyPrefix was "plakaty-maly-canon-" (a specific
 * hardcoded product, not a neutral category root), so even the old fallback
 * chain would have nested "maly-canon" into an independent subgroup's prefix,
 * not just lastBasePrefix. (Mały Canon was removed in PR-7 / D-205 and the
 * newKeyPrefix is now the neutral "plakaty-duzy-canon-", but deriving the base
 * prefix from the category id — as this function does — is the actual fix.)
 *
 * Exported for unit tests only — not part of this module's public API for
 * other views.
 */
export function resolveNewSubgroupBasePrefix(categoryId: string): string {
  return normalizePricePrefix(categoryId);
}

/**
 * Custom subgroups that carry NOTHING sellable: no price key starts with the
 * subgroup's prefix AND no VariantDefinition references that prefix. These
 * are invisible to the customer (dynamicSubgroups.ts drops tier-less
 * products via `.tiers.length > 0`) yet linger forever in the "Dodaj wariant"
 * prefix dropdown, so the admin needs a way to remove them.
 *
 * A subgroup with ANY variant is intentionally never returned here: deletion
 * from the settings panel is scoped to empty subgroups only, so it can never
 * cascade into losing priced data. This is the structural guard behind that
 * promise — it is the single source of truth the UI both renders from and
 * re-checks on click.
 *
 * Exported for unit tests only — not part of this module's public API for
 * other views.
 */
export function computeEmptySubgroupPrefixes(
  subgroupPrefixes: string[],
  variantPrefixes: string[],
  priceKeys: string[]
): string[] {
  const used = new Set(variantPrefixes);
  return subgroupPrefixes.filter((prefix) => {
    if (used.has(prefix)) return false;
    return !priceKeys.some((key) => key.startsWith(prefix));
  });
}

/**
 * The custom subgroup a price key belongs to: the LONGEST registered prefix the
 * key starts with, so a nested key resolves to its real owner rather than a
 * shorter sibling prefix. Returns undefined when no prefix matches.
 *
 * Exported for unit tests only — not part of this module's public API for
 * other views.
 */
export function resolveOwningSubgroupPrefix(
  subgroupPrefixes: string[],
  key: string
): string | undefined {
  return subgroupPrefixes
    .filter((prefix) => key.startsWith(prefix))
    .sort((a, b) => b.length - a.length)[0];
}

/**
 * Builds the (today, always single-entry) materialSizeOptions array from the
 * admin's raw material/size text inputs when creating a NEW custom subgroup.
 * Returns undefined when both are blank — no invented data, matches
 * dynamicSubgroups.ts's "0 options → render nothing" rule.
 *
 * Exported for unit tests only — not part of this module's public API for
 * other views.
 */
export function buildMaterialSizeOptionsFromInputs(
  material: string,
  size: string
): MaterialSizeOption[] | undefined {
  const trimmedMaterial = material.trim();
  const trimmedSize = size.trim();
  if (!trimmedMaterial && !trimmedSize) return undefined;
  return [{ material: trimmedMaterial, size: trimmedSize }];
}

/**
 * materialSizeOptions is denormalized on EVERY tier of a subgroup (same
 * pattern as subgroupLabel) — the form edits it at the subgroup level, so
 * saving a new value must propagate it onto every OTHER tier sharing the
 * same (categoryId, subcategoryPrefix), not just the tier being
 * added/edited right now. Pure: returns updated copies, does not mutate
 * its input or touch localStorage.
 *
 * Exported for unit tests only.
 */
export function propagateMaterialSizeOptionsToSiblings(
  siblings: VariantDefinition[],
  newMaterialSizeOptions: MaterialSizeOption[] | undefined,
  now: string
): VariantDefinition[] {
  return siblings.map((v) => ({
    ...v,
    materialSizeOptions: newMaterialSizeOptions,
    updatedAt: now,
  }));
}

/**
 * Resolves the label to store on a new/updated VariantDefinition.
 *
 * REGRESSION FIX: adding a qty tier to a plakaty-a4-a3-style custom subgroup
 * (isQtyTieredSubgroupCategory) with both the legend and the optional
 * "Nazwa"/"Opis" field left blank previously fell through to
 * getPriceLabel(key)'s generic fallback (key.replace(/-/g, " ")) — a raw,
 * dash-stripped key shown to the admin instead of a real label (e.g.
 * "plakaty a4 a3 plakaty ekonomiczne a4 20" instead of "20 szt."). Every
 * OTHER qty-based category (dyplomy/ulotki/zaproszenia/broszury-katalogi —
 * isQuantityBasedCategory) already has bespoke getPriceLabel() regex
 * formatting for this and must keep using it unchanged — this fallback is
 * deliberately scoped to ONLY the isQtyTieredCustomSubgroupTier case, which
 * has no such regex anywhere.
 *
 * Exported for unit tests only — not part of this module's public API for
 * other views.
 */
/**
 * Resolves the label to DISPLAY for a price-table row. A VariantDefinition's
 * own stored `label` (when the key has one and it's non-empty) always wins
 * over the derived getPriceLabel(key) fallback chain — the variant's label
 * is the admin's actual saved value (including the resolveVariantLabel()
 * "{qty} szt." fix for qty-tiered custom subgroups); getPriceLabel(key) is
 * only a best-effort guess for keys with no VariantDefinition at all
 * (legacy/hardcoded categories never created through "Dodaj wariant").
 *
 * BUG this fixes: renderTable() previously called getPriceLabel(key)
 * unconditionally, ignoring a saved VariantDefinition.label entirely — so
 * fixing what gets WRITTEN (resolveVariantLabel, see above) had no visible
 * effect on this list, which kept recomputing its own guess from the key.
 *
 * Exported for unit tests only.
 */
export function resolveDisplayLabel(
  variantLabel: string | undefined,
  fallbackKeyLabel: string,
  key?: string
): string {
  // D-240: variant.label identyczny z dawnym auto (surowy klucz, stare oczkowanie)
  // nie jest nazwą klientki — pokazujemy świeże auto. Tylko wyświetlanie.
  if (key && variantLabel && isLegacyAutoLabel(key, variantLabel)) return fallbackKeyLabel;
  return variantLabel && variantLabel.trim() ? variantLabel : fallbackKeyLabel;
}

/**
 * Wyświetlanie etykiety progu Dyplomów/Dyplomów Eko: zapisana etykieta bywa
 * zdublowana („Dyplomy (A4) 250g - 20 szt – 20 szt.”), bo resolveVariantLabel
 * dokleja „– N szt.”, gdy nazwa kończy się na „N szt” bez kropki. Zwijamy to
 * TYLKO przy wyświetlaniu — zapisanej etykiety klientki nie przepisujemy.
 * Dokleja się wyłącznie ta sama liczba; różne liczby zostają bez zmian.
 *
 * Exported for unit tests only.
 */
export function collapseDuplicatedQtySuffix(label: string): string {
  const m = label.match(/^(.*?(?:^|\D)(\d+)\s*szt\.?)\s*[–—-]\s*(\d+)\s*szt\.?\s*$/i);
  if (!m || m[2] !== m[3]) return label;
  return m[1].trim();
}

export function resolveVariantLabel(
  legendText: string,
  productLabel: string,
  isQtyTieredCustomSubgroupTier: boolean,
  qtyValue: string,
  fallbackKeyLabel: string,
  unit = "szt."
): string {
  // D-108/H9: legenda NIE zastępuje nazwy wariantu. Nazwa (productLabel)
  // wygrywa; legenda schodzi na ostatnie miejsce i służy wyłącznie jako
  // zastępcza nazwa, gdy admin nie podał własnej. Osobny tekst legendy i tak
  // trafia do pola VariantDefinition.legend i renderuje się jako podtytuł
  // karty (dynamicSubgroups), więc tu interesuje nas tylko nazwa.

  // Qty-tiered custom subgroups must keep the quantity visible in the label
  // even when the admin ALSO typed a product name for every tier — otherwise
  // every row of the same subgroup renders with an identical label (only the
  // price differs), making rows indistinguishable in the price table. Real
  // incident: admin typed "Dyplomy (A4) 250g" as the name for two different
  // quantity tiers; both rows showed as "Dyplomy (A4) 250g" with no way to
  // tell which price belonged to which quantity.
  if (isQtyTieredCustomSubgroupTier && qtyValue) {
    const qtySuffix = `${qtyValue} ${unit}`;
    if (!productLabel) return qtySuffix;
    // Admin convention seen in practice: typing the qty suffix itself as the
    // "Nazwa wariantu" (e.g. "10 szt.") — appending again would double it to
    // "10 szt. – 10 szt.". Only append when productLabel doesn't already end
    // with the suffix.
    if (productLabel === qtySuffix || productLabel.endsWith(qtySuffix)) return productLabel;
    return `${productLabel} – ${qtySuffix}`;
  }
  if (productLabel) return productLabel;
  if (legendText) return legendText;
  return fallbackKeyLabel;
}

/**
 * Maps a thrown Error's raw (English) message from
 * priceService.ts::updateSubgroupLabel() to a localized, Polish,
 * warning-prefixed status string. Falls back to a generic message for any
 * error text this function doesn't recognize.
 *
 * Exported for unit tests only.
 */
export function resolveRenameSubgroupErrorMessage(rawMessage: string): string {
  if (rawMessage.includes("cannot be empty")) {
    return "⚠️ Nazwa podgrupy nie może być pusta.";
  }
  if (rawMessage.includes("does not exist")) {
    return "⚠️ Wybrana podgrupa już nie istnieje.";
  }
  return "⚠️ Nie udało się zapisać nazwy.";
}

/**
 * Exported for unit tests only — not part of this module's public API for
 * other views, which should go through the add-subgroup-variant upsert flow.
 */
export function findExistingQuantityKey(
  categoryId: string,
  prefix: string,
  qty: string,
  existingKeys: Record<string, unknown>
): string | null {
  const trimmed = qty.trim();
  if (!trimmed) return null;
  const baseKey = buildQuantityKey(categoryId, prefix, trimmed);
  return baseKey in existingKeys ? baseKey : null;
}

const ENVELOPE_PLACEHOLDER_KEYS = [
  "koperty-a",
  "koperty-b",
  "koperty-c",
  "koperty-d",
  "koperty-e",
  "koperty-f",
  "koperty-g",
] as const;

let _cleanup: (() => void) | null = null;
let _lastAddedKey: string | null = null;

let customPriceLabels: PriceLabelMap = Object.create(null);
let customPriceSubgroups: PriceSubgroupMap = Object.create(null);
let _draftVariantDefs: VariantDefinition[] = [];
/** Panel „Karty w kalkulatorze” (D-252); tworzony przy pierwszym renderze danego widoku. */
let _cardsPanel: { host: HTMLElement; panel: CardsPanel } | null = null;
/**
 * Zapisane definicje + niezapisane szkice; szkic wygrywa po kluczu (D-246).
 * Kreator musi widzieć podgrupę dodaną przed „Zapisz cennik” (sposób liczenia,
 * materiał, rozmiar, rodzeństwo progów), nie tylko zapisane definicje.
 */
const SUBGROUP_PLACEHOLDER_REASON = "Wybierz podgrupę z listy „Podgrupa”.";

/** Lista „Podgrupa” pokazuje „— wybierz podgrupę —” (D-246 A). */
function isSubgroupPlaceholderSelected(select: HTMLSelectElement | null | undefined): boolean {
  return Boolean(select && select.options.length > 0 && select.selectedOptions[0]?.value === "");
}

/**
 * Pasek „Dodajesz do: {kategoria} → {podgrupa}” (D-246 A). Teksty z list
 * (textContent), więc nic od użytkownika nie trafia do innerHTML.
 */
function updateAddTargetBar(
  root: HTMLElement,
  categorySelect: HTMLSelectElement | null,
  prefixSelect: HTMLSelectElement | null,
  subgroupInput: HTMLInputElement | null
): void {
  const bar = root.querySelector<HTMLElement>("#new-add-target");
  if (!bar) return;
  if (!categorySelect || !prefixSelect || prefixSelect.options.length === 0) {
    bar.hidden = true;
    bar.textContent = "";
    return;
  }
  const categoryLabel = categorySelect.selectedOptions[0]?.textContent?.trim() ?? "";
  const picked = prefixSelect.selectedOptions[0];
  let target: string;
  if (prefixSelect.value === CUSTOM_PREFIX_VALUE) {
    const typed = subgroupInput?.value.trim() ?? "";
    target = typed ? `${typed} (nowa)` : "nowa podgrupa";
  } else {
    target = picked?.textContent?.trim() || "— wybierz podgrupę —";
  }
  bar.textContent = `Dodajesz do: ${categoryLabel} → ${target}`;
  bar.hidden = false;
}

/**
 * Komunikat o błędnej ilości pod polem „Ilość” (D-246 E/G). Pola zakresów m²
 * (Wlepki: „Do” widoczne) zostają bez zmian — tam „Od” nie jest ilością sztuk.
 */
function updateQtyFieldError(root: HTMLElement): void {
  const error = root.querySelector<HTMLElement>("#new-price-qty-error");
  const input = root.querySelector<HTMLInputElement>("#new-price-qty");
  const wrapper = root.querySelector<HTMLElement>("#new-price-qty-wrapper");
  const maxWrapper = root.querySelector<HTMLElement>("#new-price-max-wrapper");
  if (!error || !input) return;
  const qtyVisible = Boolean(wrapper) && wrapper!.style.display !== "none";
  const rangeMode = Boolean(maxWrapper) && maxWrapper!.style.display !== "none";
  const raw = input.value;
  const parsed = parseQuantityInput(raw);
  const show = qtyVisible && !rangeMode && raw.trim() !== "" && !parsed.ok && !input.readOnly;
  error.hidden = !show;
  error.textContent = show && !parsed.ok ? parsed.message : "";
  input.classList.toggle("settings-input--error", show);
  input.setAttribute("aria-invalid", show ? "true" : "false");
}

/**
 * Za co jest cena w polu „Cena” (D-246 C) — wynika ze sposobu liczenia podgrupy
 * (calcScheme) i z trybu kreatora, nie z nazwy kategorii. null = nie wiadomo,
 * etykieta zostaje neutralna.
 */
function resolvePriceBasis(opts: {
  categoryId: string;
  prefix: string;
  scheme: VariantCalcScheme | undefined;
  useQtyMode: boolean;
  isCanvasSize: boolean;
  isZaproszeniaSzt: boolean;
  wlepkiKind: "m2" | "szt" | null;
}): PriceBasis | null {
  if (opts.isCanvasSize || opts.isZaproszeniaSzt) return "per-unit";
  if (isQuantityTieredPickerPrefix(opts.prefix)) return "per-unit";
  if (opts.wlepkiKind) return opts.wlepkiKind === "m2" ? "per-m2" : "total-qty";
  if (opts.scheme === "interpolated") return "total-qty";
  if (opts.scheme === "flat-per-unit") return "per-unit";
  if (opts.scheme === "flat-rate") return "fixed";
  if (opts.useQtyMode) return "total-qty";
  if (hasNativeSubgroupRenderer(opts.categoryId) && opts.prefix === CUSTOM_PREFIX_VALUE) {
    return "per-unit";
  }
  return null;
}

/**
 * Prefiksy podgrup własnych liczonych za całą wpisaną ilość (schemat progowy):
 * D-249 porównuje ich sąsiednie progi tak samo jak stałe kategorie (D-246 D).
 */
function getWholeQuantityPrefixes(): string[] {
  const prefixes = new Set<string>();
  for (const v of getEffectiveVariantDefinitions()) {
    if (v.calcScheme === "interpolated") prefixes.add(v.subcategoryPrefix);
  }
  return [...prefixes];
}

function getEffectiveVariantDefinitions(): VariantDefinition[] {
  return mergeEffectiveDefinitions(getVariantDefinitions(), _draftVariantDefs);
}
/** Ustawiane przez backfill, czyszczone po udanym zapisie do GAS — steruje
 *  dodatkowym potwierdzeniem, że kolejność podgrup trafiła do arkusza. */
let _subgroupOrderBackfillPending = false;

/**
 * Live view over the module's in-memory state: custom subgroups in a category
 * that have no variants and no priced keys (see computeEmptySubgroupPrefixes
 * for the definition and the safety rationale). Returns {value, label} pairs
 * ready for the settings table's "puste podgrupy" section.
 */
function getEmptyCustomSubgroups(categoryId: string, priceMap: PriceMap): PrefixOption[] {
  const variantPrefixes = getVariantDefinitions()
    .filter((v) => v.categoryId === categoryId)
    .map((v) => v.subcategoryPrefix);
  const emptyPrefixes = new Set(
    computeEmptySubgroupPrefixes(
      getCustomSubgroupDefinitions(categoryId, customPriceSubgroups).map((s) => s.value),
      variantPrefixes,
      Object.keys(priceMap)
    )
  );
  return getCustomSubgroupDefinitions(categoryId, customPriceSubgroups).filter((s) =>
    emptyPrefixes.has(s.value)
  );
}

/**
 * After a variant/price key is deleted, drop its owning custom subgroup prefix
 * if that removal left the subgroup empty (no variant, no price key). Keeps the
 * "Dodaj wariant" dropdown free of orphaned subgroups automatically instead of
 * relying on the manual "Puste podgrupy" delete. Only ever touches a custom
 * subgroup of the given category, and the emptiness re-check is the same guard
 * used everywhere else — a subgroup that still has other variants is never
 * removed. Longest matching prefix wins so nested keys resolve to their real
 * owner. Mutation is in-memory; persisted by "Zapisz" like every other edit.
 */
function autoCleanupEmptySubgroupForKey(
  categoryId: string,
  deletedKey: string,
  priceMap: PriceMap
): void {
  const groups = customPriceSubgroups[categoryId];
  if (!groups) return;
  const owningPrefix = resolveOwningSubgroupPrefix(Object.keys(groups), deletedKey);
  if (!owningPrefix) return;
  if (getEmptyCustomSubgroups(categoryId, priceMap).some((s) => s.value === owningPrefix)) {
    delete groups[owningPrefix];
  }
}

function getCustomSubgroupLabel(categoryId: string, key: string): string | null {
  const groups = customPriceSubgroups[categoryId] ?? Object.create(null);
  const matches = Object.entries(groups)
    .filter(([prefix]) => key.startsWith(prefix))
    .sort((a, b) => b[0].length - a[0].length);
  return matches[0]?.[1]?.label ?? null;
}

/** Exported for unit tests only — nagłówek sekcji dla danego klucza/kategorii. */
export function getCategorySectionTitle(category: PriceCategory, key: string): string {
  // Vouchery: nagłówek najwyższego poziomu jest MATERIAŁEM (kreda/satyna/
  // Modigliani/inne), nie etykietą pojedynczej podgrupy custom — inaczej
  // każda podgrupa klientki (np. "Satyna 300g jednostronna") dostawałaby
  // własny, osobny nagłówek, mimo że dwie podgrupy tego samego materiału
  // (jednostronna/dwustronna) mają trafić pod JEDEN nagłówek materiału
  // (zob. getVoucheryMaterialSectionTitle). Musi więc wyprzedzić ogólny
  // customTitle short-circuit poniżej, który dla innych kategorii zostaje
  // bez zmian.
  if (category.id === "vouchery") {
    return getVoucheryMaterialSectionTitle(key);
  }

  // Dyplomy/Dyplomy Eko: nagłówek najwyższego poziomu jest FORMATEM (A5/A4/A3),
  // nie etykietą podgrupy custom — ten sam powód co Vouchery wyżej (inaczej
  // każda tabela papieru klientki dostawałaby własny, osobny nagłówek z
  // nazwą podgrupy, zamiast grupować się pod formatem).
  if (category.id === "dyplomy") {
    return dyplomyFormatSectionTitle("dyplomy", resolveDyplomyFormatGroup("dyplomy", key));
  }
  if (category.id === "dyplomy-eko") {
    return dyplomyFormatSectionTitle("dyplomy-eko", resolveDyplomyFormatGroup("dyplomy-eko", key));
  }

  // Broszury (D-218): klucz cennika papier × format × strony zawsze pod
  // nagłówkiem papieru, nawet gdy jego prefiks trafił do rejestru podgrup.
  if (category.id === "broszury-katalogi" && parseBroszuryKey(key)) {
    return getBroszuryKatalogiSectionTitle(key);
  }

  const customTitle = getCustomSubgroupLabel(category.id, key);
  if (customTitle) return customTitle;

  switch (category.id) {
    case "druk-a4-a3":
      return getDrukA4A3SkanSectionTitle(key);
    case "solwent":
    case "plakaty-wf":
    case "plakaty-a4-a3":
      return getSolwentPlakatySectionTitle(key);
    case "laminowanie":
      return getLaminowanieSectionTitle(key);
    case "wizytowki":
      return getWizytowkiSectionTitle(key);
    case "wlepki":
      return getWlepkiSectionTitle(key);
    case "banner":
      return getBannerSectionTitle(key);
    case "folia":
      return getFoliaSectionTitle(key);
    case "zaproszenia":
      return getZaproszeniaMaterialTitle(key);
    case "ulotki":
      return getUlotkiSectionTitle(key);
    case "canvas":
      return getCanvasSectionTitle(key);
    case "artykuly":
      return getArtykulySectionTitle(key);
    case "uslugi":
      return getUslugiSectionTitle(key);
    case "broszury-katalogi":
      return getBroszuryKatalogiSectionTitle(key);
    default:
      return category.label.toUpperCase();
  }
}

/**
 * Tytuł nagłówka sekcji TYLKO dla kategorii, które faktycznie renderują
 * nagłówki w renderTable (ten sam zestaw `active.id === "..."` co w pętli
 * poniżej) — `null` dla pozostałych. Używane wyłącznie jako `titleOf` dla
 * groupContiguousBy: `null` → wywołujący podstawia sam klucz, co robi z
 * grupowania no-op (każdy klucz unikalnym, jednoelementowym blokiem) i nie
 * zmienia kolejności kategorii bez nagłówków.
 */
function resolveHeaderGroupTitle(category: PriceCategory, key: string): string | null {
  switch (category.id) {
    case "druk-cad":
      return getCustomSubgroupLabel(category.id, key) ?? getCadSectionTitle(key);
    case "druk-a4-a3":
    case "solwent":
    case "plakaty-wf":
    case "plakaty-a4-a3":
    case "laminowanie":
    case "wlepki":
    case "banner":
    case "folia":
    case "zaproszenia":
    case "ulotki":
    case "canvas":
    case "uslugi":
    case "artykuly":
    case "wizytowki":
    case "vouchery":
    case "dyplomy":
    case "dyplomy-eko":
    case "broszury-katalogi":
      return getCategorySectionTitle(category, key);
    default:
      return null;
  }
}

/**
 * Categories where "Nowa podkategoria…" is offered. Deliberately limited to
 * QUANTITY-based categories, where the generic qty→price card
 * (ui/dynamicSubgroups.ts, mounted by the router) — or, for artykuly/uslugi,
 * their own bespoke renderer — actually fits how the category is priced:
 *   - plakaty-a4-a3, artykuly, uslugi: fully-wired subgroup rendering;
 *   - druk-a4-a3, vouchery, wizytowki, dyplomy(+eko), ulotki, zaproszenia,
 *     broszury-katalogi: nakład / próg ilościowy — a qty→price card is the
 *     right shape (the declared calcScheme drives rendering, see
 *     classifyVariantsIntoProducts / resolveFormCalcScheme).
 * Excluded on purpose: area/length categories (banner, folia, wycinanie-folii,
 * canvas, druk-cad, roll-up) price by m²/mb/wymiar for their OWN native
 * materials, which the generic card cannot reproduce; and "modifiers" (global
 * surcharges, not a product list).
 */
const CUSTOM_SUBGROUP_CATEGORIES: ReadonlySet<string> = new Set([
  "plakaty-a4-a3",
  "artykuly",
  "uslugi",
  "druk-a4-a3",
  "vouchery",
  "wizytowki",
  "dyplomy",
  "dyplomy-eko",
  "ulotki",
  "zaproszenia",
  "broszury-katalogi",
  "offset",
  // Plakaty A3-A0 (wielki format, trasa #/plakaty) oraz Solwent - Plakaty
  // (trasa #/solwent-plakaty) — obie zakładki odblokowane dla kreatora
  // "Dodaj cenę/wariant". Rozdzielone z jednej kategorii "solwent" w
  // listopadzie 2026; router rozwiązuje #/plakaty → "plakaty-wf" i
  // #/solwent-plakaty → "solwent" (patrz ROUTE_TO_PRICE_CATEGORY_ID).
  "plakaty-wf",
  "solwent",
  // Wlepki: materiały m²/tabele szt (getCombinedMaterials, "Nowy materiał")
  // nadal NIE idą przez custom subgroup — ten przełącznik dotyczy tylko
  // DODATKÓW cenionych za sztukę (np. "laminowanie wielkoformatowe"), które
  // nie mają własnego, natywnego prefiksu w getAddablePrefixOptions. Router
  // montuje dla "wlepki" generyczny renderer bezwarunkowo (nie jest w
  // NATIVE_SUBGROUP_RENDERER_CATEGORIES ani VIEW_SELF_MOUNTS_SUBGROUPS), więc
  // nowy custom subgroup trafia do klienta, nie staje się osieroconym kluczem.
  "wlepki",
]);

/**
 * Whether "Nowa podkategoria…" is offered for a category. See
 * CUSTOM_SUBGROUP_CATEGORIES for the rationale behind the narrow allowlist.
 *
 * Exported for unit tests only.
 */
export function categorySupportsCustomSubgroups(categoryId: string): boolean {
  return CUSTOM_SUBGROUP_CATEGORIES.has(categoryId);
}

/**
 * Default price-calculation scheme pre-selected when the admin creates a NEW
 * custom subgroup. Progowy (interpolated) is the general default the product
 * owner picked for the whole app; the admin can switch it per subgroup.
 * Never called for native-renderer categories (artykuly/uslugi), which keep
 * their legacy flat-per-unit name-mode flow untouched.
 *
 * Exported for unit tests only.
 */
export function defaultCalcSchemeForCategory(_categoryId: string): VariantCalcScheme {
  return "interpolated";
}

function getWlepkiWizardMaterials(): WlepkiExtraMaterial[] {
  const found = new Map<string, WlepkiExtraMaterial>();
  const add = (kind: "m2" | "szt", id: string, name: string): void => {
    const mapKey = `${kind}:${id}`;
    if (!found.has(mapKey)) found.set(mapKey, { kind, id, name });
  };
  for (const m of getCombinedMaterials("wlepkiM2")) add("m2", m.id, m.name);
  for (const m of getCombinedMaterials("wlepkiSzt")) add("szt", m.id, m.name);
  for (const def of _draftVariantDefs) {
    if (def.subcategoryPrefix !== MATERIAL_ASSIGNMENT_PREFIX) continue;
    for (const [categoryId, kind] of [
      ["wlepkiM2", "m2"],
      ["wlepkiSzt", "szt"],
    ] as const) {
      const keyPrefix = `mat__${categoryId}__`;
      if (def.categoryId === categoryId && def.key.startsWith(keyPrefix)) {
        const id = def.key.slice(keyPrefix.length);
        if (id) add(kind, id, def.label || id);
      }
    }
  }
  return [...found.values()];
}

function resolveWlepkiTarget(prefixValue: string): WlepkiWizardTarget | null {
  const materials = getWlepkiWizardMaterials();
  return resolveWlepkiWizardTarget(prefixValue, getWlepkiDynamicTierOptions(materials), materials);
}

function getAddablePrefixOptions(category: PriceCategory): PrefixOption[] {
  const options: PrefixOption[] = [];
  switch (category.id) {
    case "druk-a4-a3":
      options.push(
        { value: "druk-bw-a4-", label: "Druk czarno-biały A4" },
        { value: "druk-kolor-a4-", label: "Druk kolorowy A4" },
        { value: "druk-bw-a3-", label: "Druk czarno-biały A3" },
        { value: "druk-kolor-a3-", label: "Druk kolorowy A3" },
        { value: "skan-auto-", label: "Skanowanie automatyczne" },
        { value: "skan-reczne-", label: "Skanowanie ręczne" },
        { value: "druk-email", label: "Dopłata e-mail" },
        { value: "druk-label-sticker", label: "Dopłata naklejka A6" },
        { value: "druk-koszulka", label: "Dopłata koszulka" },
        { value: "modifier-druk-", label: "Dopłaty druk" }
      );
      break;
    case "solwent":
      options.push(
        { value: "solwent-115g-", label: "Solwent 115g matowy" },
        { value: "solwent-150g-", label: "Solwent 150g półmat" },
        { value: "solwent-200g-", label: "Solwent 200g połysk" },
        { value: "solwent-blockout-200g-", label: "Solwent blockout 200g satyna" }
      );
      break;
    case "plakaty-wf":
      options.push(
        { value: "plakaty-format-120g-formatowe-", label: "Plakaty 120g formatowe" },
        { value: "plakaty-format-120g-nieformatowe-", label: "Plakaty 120g nieformatowe" },
        {
          value: "plakaty-format-260g-satyna-formatowe-",
          label: "Fotoplakaty 260g satyna formatowe",
        },
        {
          value: "plakaty-format-260g-satyna-nieformatowe-",
          label: "Fotoplakaty 260g satyna nieformatowe",
        },
        { value: "plakaty-format-180g-pp-formatowe-", label: "Plakaty 180g PP formatowe" },
        { value: "plakaty-format-180g-pp-nieformatowe-", label: "Plakaty 180g PP nieformatowe" }
      );
      break;
    case "plakaty-a4-a3": {
      // Kreda Dużego Canona scala progi fabryczne z ilościami z cennika (D-245,
      // getDuzyCanonEffectiveTiers) — nowa ilość z ceną > 0 jest czytana przez
      // kalkulator i legendę, więc etykieta nie ostrzega już przed „martwym kluczem".
      options.push(
        {
          value: "plakaty-duzy-canon-a4-170-kreda-130-170-",
          label: `Duży Canon A4 130/170g`,
        },
        {
          value: "plakaty-duzy-canon-a3-170-kreda-130-170-",
          label: `Duży Canon A3 130/170g`,
        },
        {
          value: "plakaty-duzy-canon-a4-200-kreda-200-",
          label: `Duży Canon A4 200g`,
        },
        {
          value: "plakaty-duzy-canon-a3-200-kreda-200-",
          label: `Duży Canon A3 200g`,
        },
        {
          value: "plakaty-duzy-canon-a4-200-satyna-200-",
          label: `Duży Canon A4 200g satyna — wpisz ceny przy ilościach z cennika; puste = liczone od kredy 200g`,
        },
        {
          value: "plakaty-duzy-canon-a3-200-satyna-200-",
          label: `Duży Canon A3 200g satyna — wpisz ceny przy ilościach z cennika; puste = liczone od kredy 200g`,
        }
      );
      break;
    }
    case "artykuly":
      options.push(
        { value: "artykuly-teczka-", label: "Teczki" },
        { value: "artykuly-skoroszyt-", label: "Skoroszyty" },
        { value: "artykuly-segregator-", label: "Segregatory" },
        { value: "artykuly-koszulka-", label: "Koszulki na dokumenty" },
        { value: "artykuly-papier-", label: "Papier" },
        { value: "artykuly-dugopis", label: "Artykuły piśmiennicze – długopisy" },
        { value: "artykuly-olowek", label: "Artykuły piśmiennicze – ołówki" },
        { value: "artykuly-pendrive-", label: "Pendrive’y" },
        { value: "artykuly-pudelko-", label: "Pudełka pakowe" },
        { value: "artykuly-plyty-", label: "Płyty CD/DVD" }
      );
      break;
    case "uslugi":
      options.push(
        { value: "uslugi-formatowanie", label: "Formatowanie i archiwizacja" },
        { value: "uslugi-archiwizacja-", label: "Archiwizacja" },
        { value: "uslugi-scalanie-", label: "Scalanie i przetwarzanie plików" },
        { value: "uslugi-poprawki-graficzne", label: "Poprawki graficzne" },
        { value: "uslugi-grafika-", label: "Usługi graficzne" },
        { value: "uslugi-pakiet-", label: "Pakiety graficzne" },
        { value: "uslugi-social-media-", label: "Social media" }
      );
      break;
    case "canvas":
      // Nowy rozmiar (z oprawą / bez oprawy) dodaje się TYM kreatorem (decyzja
      // Karola 2026-12-09): kategoria Canvas → ta podgrupa → rozmiar + cena.
      // #btn-add-row rozpoznaje te 2 sentinel-wartości i zapisuje przez
      // tryWriteDynamicMaterialAssignment (ta sama funkcja i kształt co
      // dawniej formularz "Dodaj materiał" dla canvasFramed/canvasUnframed —
      // kalkulator czyta z getCombinedMaterials() bez zmian).
      // Stawka trybu "cena za m²" to pojedyncza wartość, edytowalna wprost
      // w tabeli cennika poniżej.
      options.push(
        { value: CANVAS_FRAMED_WIZARD_PREFIX, label: "Canvas – z oprawą" },
        { value: CANVAS_UNFRAMED_WIZARD_PREFIX, label: "Canvas – bez oprawy" },
        { value: "canvas-m2-unframed", label: "Canvas bez oprawy – cena za m²" }
      );
      break;
    case "ulotki":
      options.push(
        { value: "ulotki-jed-a5-", label: "Ulotki jednostronne A5" },
        { value: "ulotki-jed-a6-", label: "Ulotki jednostronne A6" },
        { value: "ulotki-jed-dl-", label: "Ulotki jednostronne DL" },
        { value: "ulotki-jed-a4-", label: "Ulotki jednostronne A4" },
        { value: "ulotki-dwu-a5-", label: "Ulotki dwustronne A5" },
        { value: "ulotki-dwu-a6-", label: "Ulotki dwustronne A6" },
        { value: "ulotki-dwu-dl-", label: "Ulotki dwustronne DL" },
        { value: "ulotki-dwu-a4-", label: "Ulotki dwustronne A4" }
      );
      break;
    case "wizytowki":
      options.push(
        { value: "wizytowki-85x55-none-", label: "Wizytówki standard 85×55 mm" },
        { value: "wizytowki-85x55-matt_gloss-", label: "Wizytówki foliowane 85×55 mm" },
        { value: "wizytowki-85x55-softtouch-", label: "Wizytówki Soft touch 85×55 mm" },
        { value: "wizytowki-90x50-none-", label: "Wizytówki standard 90×50 mm" },
        { value: "wizytowki-90x50-matt_gloss-", label: "Wizytówki foliowane 90×50 mm" },
        { value: "wizytowki-90x50-softtouch-", label: "Wizytówki Soft touch 90×50 mm" },
        {
          value: deluxeStoragePrefix("uv3d_softtouch"),
          label: "Wizytówki DELUXE – UV 3D + SOFTTOUCH",
        },
        {
          value: deluxeStoragePrefix("uv3d_gold_softtouch"),
          label: "Wizytówki DELUXE – UV 3D + ZŁOCENIE + SOFTTOUCH",
        }
      );
      break;
    case "broszury-katalogi":
      // Cennik papier × format (D-218). Liczbę stron wybiera się osobnym
      // polem kreatora; klucz = `${prefiks}${strony}str-${nakład}`.
      for (const c of listBroszuryCombinations()) {
        options.push({
          value: buildBroszuryPrefix(c.paper, c.format),
          label: `${BROSZURY_PAPER_LABELS[c.paper]} · ${BROSZURY_FORMAT_LABELS[c.format]}`,
        });
      }
      break;
    case "wlepki":
      // Natywne tabele szt. (progi `wlepki-szt-{tabela}-{ilość}`), progi
      // materiałów dynamicznych i „nowy rodzaj naklejki" (nowy materiał
      // dynamiczny — ten sam zapis co formularz „Nowy materiał"). Pierwsze
      // pozycje to prefiksy natywne, patrz getNativePrefixValues.
      options.push(...getWlepkiNativeSztPrefixOptions());
      options.push(...getWlepkiNativeM2PrefixOptions());
      options.push(...getWlepkiDynamicTierOptions(getWlepkiWizardMaterials()));
      options.push(...getWlepkiNewMaterialOptions());
      break;
    case "banner":
      options.push(
        { value: "banner-powlekany-", label: "Banner powlekany (m²)" },
        { value: "banner-blockout-", label: "Banner blockout (m²)" }
      );
      break;
    case "rollup":
      // Nowy format dodaje się przez formularz "Nowy materiał" (kategoria
      // "Roll-up – format") — kalkulator czyta go z getCombinedMaterials().
      // Stawki wymiany wkładu to 2 pojedyncze wartości, edytowalne wprost w
      // tabeli cennika poniżej.
      options.push({ value: "rollup-wymiana-", label: "Wymiana wkładu roll-up" });
      break;
    case "folia":
      options.push(
        { value: "folia-szroniona-wydruk-", label: "Folia szroniona – wydruk (m²)" },
        { value: "folia-szroniona-oklejanie-", label: "Folia szroniona – oklejanie (m²)" },
        { value: "folia-szroniona-owv-wydruk-", label: "Folia OWV – wydruk (m²)" },
        { value: "folia-szroniona-owv-oklejanie-", label: "Folia OWV – oklejanie (m²)" }
      );
      break;
    case "zaproszenia":
      options.push(
        { value: "zaproszenia-a6-single-normal-", label: "Kreda A6 jednostronne bez składania" },
        { value: "zaproszenia-a6-single-skladane-", label: "Kreda A6 jednostronne składane" },
        { value: "zaproszenia-a6-double-normal-", label: "Kreda A6 dwustronne bez składania" },
        { value: "zaproszenia-a6-double-skladane-", label: "Kreda A6 dwustronne składane" },
        { value: "zaproszenia-a5-single-normal-", label: "Kreda A5 jednostronne bez składania" },
        { value: "zaproszenia-a5-single-skladane-", label: "Kreda A5 jednostronne składane" },
        { value: "zaproszenia-a5-double-normal-", label: "Kreda A5 dwustronne bez składania" },
        { value: "zaproszenia-a5-double-skladane-", label: "Kreda A5 dwustronne składane" },
        { value: "zaproszenia-dl-single-normal-", label: "Kreda DL jednostronne bez składania" },
        { value: "zaproszenia-dl-single-skladane-", label: "Kreda DL jednostronne składane" },
        { value: "zaproszenia-dl-double-normal-", label: "Kreda DL dwustronne bez składania" },
        { value: "zaproszenia-dl-double-skladane-", label: "Kreda DL dwustronne składane" },
        {
          value: "zaproszenia-satyna-a6-single-normal-",
          label: "Satyna A6 jednostronne bez składania",
        },
        {
          value: "zaproszenia-satyna-a6-single-skladane-",
          label: "Satyna A6 jednostronne składane",
        },
        {
          value: "zaproszenia-satyna-a6-double-normal-",
          label: "Satyna A6 dwustronne bez składania",
        },
        { value: "zaproszenia-satyna-a6-double-skladane-", label: "Satyna A6 dwustronne składane" },
        {
          value: "zaproszenia-satyna-a5-single-normal-",
          label: "Satyna A5 jednostronne bez składania",
        },
        {
          value: "zaproszenia-satyna-a5-single-skladane-",
          label: "Satyna A5 jednostronne składane",
        },
        {
          value: "zaproszenia-satyna-a5-double-normal-",
          label: "Satyna A5 dwustronne bez składania",
        },
        { value: "zaproszenia-satyna-a5-double-skladane-", label: "Satyna A5 dwustronne składane" },
        {
          value: "zaproszenia-satyna-dl-single-normal-",
          label: "Satyna DL jednostronne bez składania",
        },
        {
          value: "zaproszenia-satyna-dl-single-skladane-",
          label: "Satyna DL jednostronne składane",
        },
        {
          value: "zaproszenia-satyna-dl-double-normal-",
          label: "Satyna DL dwustronne bez składania",
        },
        { value: "zaproszenia-satyna-dl-double-skladane-", label: "Satyna DL dwustronne składane" }
      );
      // Cennik za sztukę: materiał · format · strony → cena za 1 szt. (klucz -1).
      // Tylko dozwolone kombinacje (Winietka: jednostronna, bez Kredy 200g).
      // Stare prefiksy wyżej zostają — inaczej ich klucze wróciłyby do
      // ostrzeżenia o podgrupach (getNativePrefixValues).
      for (const c of listZaproszeniaSztCombinations()) {
        options.push({
          value: buildZaproszeniaSztPrefix(c.material, c.format, c.sides),
          label: `Za sztukę · ${ZAPROSZENIA_SZT_MATERIAL_LABELS[c.material]} · ${ZAPROSZENIA_SZT_FORMAT_LABELS[c.format]} · ${c.sides === "single" ? "jednostronne" : "dwustronne"}`,
        });
      }
      break;
    case "druk-cad":
      options.push(
        { value: "druk-cad-kolor-fmt-", label: "CAD kolorowy – formatowy" },
        { value: "druk-cad-kolor-mb-", label: "CAD kolorowy – metr bieżący" },
        { value: "druk-cad-bw-fmt-", label: "CAD czarno-biały – formatowy" },
        { value: "druk-cad-bw-mb-", label: "CAD czarno-biały – metr bieżący" },
        { value: "cad-fold-", label: "Składanie CAD (wg formatu)" },
        { value: "cad-", label: "Usługi CAD (inne: skanowanie, paski, klienci)" }
      );
      break;
    case "laminowanie":
      // Nowy format (Laminowanie) i nowa usługa (Introligatornia) dodaje się
      // przez formularz "Nowy materiał" — kalkulator czyta je z
      // getCombinedMaterials(), nie z tego pickera prefiksów.
      options.push(
        { value: "laminowanie-oprawa-grzbietowa-", label: "Oprawa grzbietowa (listwa wsuwana)" },
        { value: "laminowanie-oprawa-kanalowa-", label: "Oprawa kanałowa dyplomowa" },
        { value: "laminowanie-oprawa-zaciskowa-", label: "Oprawa zaciskowa" },
        { value: "laminowanie-oprawa-zbijane-", label: "Oprawa zbijana" },
        {
          value: "laminowanie-oprawa-skrecane-",
          label: "Oprawa skręcana (śruby introligatorskie)",
        },
        { value: "laminowanie-bindowanie-", label: "Bindowanie (plastik / metal)" },
        {
          value: "laminowanie-foliowanie-",
          label: "Foliowanie – nowy próg ilościowy (cena/szt wg przedziału)",
        },
        {
          value: "laminowanie-oprawa-custom-",
          label: "Oprawy – nowa pozycja (etykieta + cena, poza macierzą)",
        },
        {
          value: "laminowanie-bindowanie-custom-",
          label: "Bindowanie – nowa pozycja (etykieta + cena, poza macierzą)",
        }
      );
      break;
    case "vouchery":
      // Etykiety łopatologiczne (D-207 UX): klientka nie wiedziała, że te
      // bazowe progi to kreda, i dodała dla kredy osobną, zduplikowaną
      // podkategorię — "KREDA (cena bazowa)" wprost mówi, co to jest.
      options.push(
        {
          value: "vouchery-jed-",
          label: "KREDA (cena bazowa) – jednostronne: dodaj nowy próg ilości",
        },
        {
          value: "vouchery-dwu-",
          label: "KREDA (cena bazowa) – dwustronne: dodaj nowy próg ilości",
        }
      );
      break;
    case "wycinanie-folii":
      // Nowe warianty (kolory/rodzaje folii) dodaje się przez formularz
      // "Nowy materiał" (kategoria "Wycinanie z folii"), nie przez ten
      // ogólny picker prefiksów – kalkulator czyta je z getCombinedMaterials().
      break;
    case "dyplomy":
      options.push({ value: "dyplomy-qty-", label: "Dyplomy – nowy próg ilościowy" });
      break;
    case "dyplomy-eko":
      options.push({
        value: "dyplomy-eko-A5-qty-",
        label: "Dyplomy Ekonomiczny A5 – nowy próg ilościowy",
      });
      options.push({
        value: "dyplomy-eko-A4-qty-",
        label: "Dyplomy Ekonomiczny A4 – nowy próg ilościowy",
      });
      options.push({
        value: "dyplomy-eko-A3-qty-",
        label: "Dyplomy Ekonomiczny A3 – nowy próg ilościowy",
      });
      break;
    case "koperty":
      options.push(
        { value: "koperty-", label: "Koperta (typ A–G, etykieta = litera)" },
        { value: "artykuly-koperta-", label: "Koperta – pozycja artykułu biurowego" }
      );
      break;
  }

  if (categorySupportsCustomSubgroups(category.id)) {
    options.push(...getCustomSubgroupDefinitions(category.id, customPriceSubgroups));
    // Etykieta TEKSTOWO identyczna dla wszystkich kategorii (e2e wybiera tę
    // opcję po dokładnej etykiecie w wielu miejscach — config-persistence,
    // plakaty-ekonomiczne-a2b-form, settings-delete-confirm, settings-label-override).
    // Dopisek per-kategoria (D-207/D-208 UX) idzie do `title` (tooltip), patrz
    // customSubgroupOptionHint — nie zmienia tekstu <option>, tylko podpowiedź.
    options.push({ value: CUSTOM_PREFIX_VALUE, label: "Nowa, niezależna podkategoria…" });
  }
  return options;
}

/**
 * Same natywne prefiksy kreatora kategorii (bez podgrup custom i bez „Nowa,
 * niezależna podkategoria…") — źródło prawdy dla filtra ostrzeżenia o
 * podgrupach (core/subgroupWarnings.ts): progi pod tymi prefiksami liczy
 * natywny kalkulator kategorii, nie karta podgrupy. Ogon listy (podgrupy
 * custom + CUSTOM_PREFIX_VALUE) odcinamy pozycyjnie, nie po wartości: natywny
 * prefiks, który trafił też do rejestru podgrup (np. przez nadaną etykietę),
 * nadal liczy natywny kalkulator i nie może wrócić do ostrzeżenia.
 */
export function getNativePrefixValues(categoryId: string): string[] {
  const category = BASE_PRICE_CATEGORIES.find((c) => c.id === categoryId);
  if (!category) return [];
  const options = getAddablePrefixOptions(category);
  const tailLength = categorySupportsCustomSubgroups(categoryId)
    ? getCustomSubgroupDefinitions(categoryId, customPriceSubgroups).length + 1
    : 0;
  const nativeValues = options.slice(0, options.length - tailLength).map((o) => o.value);
  return categoryId === "wlepki" ? nativeValues.filter(isWlepkiNativeTierPrefix) : nativeValues;
}

/**
 * Natywny prefiks kreatora albo — w Broszurach — prefiks podgrupy z liczbą
 * stron (`…-{papier}-{format}-{N}str-`), pod którym kreator zapisuje punkty
 * nakładu (D-218). Źródło dla filtra ostrzeżenia o podgrupach (#316): takie
 * punkty liczy natywny kalkulator Broszur, nie karta podgrupy.
 */
export function isNativeWizardPrefix(categoryId: string, prefix: string): boolean {
  if (categoryId === "broszury-katalogi" && parseBroszuryPagesPrefix(prefix)) return true;
  return getNativePrefixValues(categoryId).includes(prefix);
}

/** Wartość opcji „Inna liczba stron…" w kreatorze Broszur. */
export const BROSZURY_OTHER_PAGES_VALUE = "__other__";

/**
 * Liczba stron z pola kreatora Broszur: wybrana opcja albo — przy „Inna
 * liczba stron…" — wpisana liczba. Całkowita w [1; 500], inaczej null.
 * Exported for unit tests.
 */
export function parseBroszuryPagesField(selectValue: string, customValue: string): number | null {
  const raw = selectValue === BROSZURY_OTHER_PAGES_VALUE ? customValue.trim() : selectValue.trim();
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= BROSZURY_MAX_PAGES ? n : null;
}

/** Liczby stron w kreatorze Broszur: 8–64 + liczby stron już obecne w cenniku. */
export function listBroszuryWizardPages(prices: Record<string, unknown>): number[] {
  return [...new Set([...BROSZURY_DEFAULT_PAGES, ...listBroszuryPageCounts(prices)])].sort(
    (a, b) => a - b
  );
}

function readBroszuryPagesField(container: HTMLElement): number | null {
  const select = container.querySelector<HTMLSelectElement>("#new-price-pages-select");
  const custom = container.querySelector<HTMLInputElement>("#new-price-pages-custom");
  return parseBroszuryPagesField(select?.value ?? "", custom?.value ?? "");
}

/**
 * Listy „Materiał"/„Rozmiar" kreatora podgrupy (D-241, tylko Dyplomy i
 * Vouchery). <select> jedynie wypełnia istniejące inputy (te same id) przy
 * ZMIANIE wyboru przez użytkownika; synchronizacja z inputu NIGDY go nie
 * przepisuje — tekst zapisany inaczej („Kreda 250g", „a4") zostaje znak w znak
 * i pokazuje „Inne". W pozostałych kategoriach selecty są ukryte, a pola
 * tekstowe działają jak dotąd.
 */
const SUBGROUP_LIST_FIELDS = [
  { selectId: "#new-subgroup-material-list", inputId: "#new-subgroup-material", kind: "materials" },
  { selectId: "#new-subgroup-size-list", inputId: "#new-subgroup-size", kind: "sizes" },
] as const;

function syncSubgroupMaterialSizeLists(
  container: HTMLElement,
  categoryId: string,
  visible: boolean
): void {
  const lists = visible ? getSubgroupMaterialSizeLists(categoryId) : null;
  for (const field of SUBGROUP_LIST_FIELDS) {
    const select = container.querySelector<HTMLSelectElement>(field.selectId);
    const input = container.querySelector<HTMLInputElement>(field.inputId);
    if (!select || !input) continue;
    if (!lists) {
      select.style.display = "none";
      input.style.display = "";
      select.dataset.listCategory = "";
      continue;
    }
    const options: SubgroupListOption[] = lists[field.kind];
    if (select.dataset.listCategory !== categoryId) {
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = "— nie podano —";
      const other = document.createElement("option");
      other.value = SUBGROUP_LIST_OTHER_VALUE;
      other.textContent = "Inne (wpisz ręcznie)";
      select.replaceChildren(
        empty,
        ...options.map((o) => {
          const option = document.createElement("option");
          option.value = o.value;
          option.textContent = o.label;
          return option;
        }),
        other
      );
      select.dataset.listCategory = categoryId;
    }
    const previous = select.value;
    let resolved = resolveListSelection(options, input.value);
    // „Inne" wybrane świadomie przy pustym polu zostaje, żeby użytkownik mógł wpisać tekst.
    if (resolved === "" && previous === SUBGROUP_LIST_OTHER_VALUE) resolved = previous;
    select.value = resolved;
    select.style.display = "";
    input.style.display = resolved === SUBGROUP_LIST_OTHER_VALUE ? "" : "none";
  }
}

/** Zmiana wyboru z listy przez użytkownika: jedyne miejsce, które zapisuje do inputu. */
function applySubgroupListChoice(select: HTMLSelectElement, input: HTMLInputElement): void {
  if (select.value === SUBGROUP_LIST_OTHER_VALUE) {
    input.style.display = "";
    input.focus();
    return;
  }
  input.value = select.value;
  input.style.display = "none";
}

/**
 * Pole „Liczba stron" kreatora (tylko prefiks Broszur): lista + „Inna liczba
 * stron…", która dopiero wtedy pokazuje pole liczbowe. Etykieta ceny zmienia
 * się na „Cena za cały nakład (zł)".
 */
function syncBroszuryPagesField(
  container: HTMLElement,
  active: boolean,
  prices: Record<string, unknown>
): void {
  const priceLabel = container.querySelector<HTMLElement>("#new-price-value-label");
  if (priceLabel) {
    priceLabel.textContent = active ? `4. ${priceFieldLabel("total-qty")}` : "4. Cena (zł)";
  }
  const wrapper = container.querySelector<HTMLElement>("#new-price-pages-wrapper");
  const select = container.querySelector<HTMLSelectElement>("#new-price-pages-select");
  const custom = container.querySelector<HTMLInputElement>("#new-price-pages-custom");
  if (!wrapper || !select || !custom) return;
  wrapper.style.display = active ? "" : "none";
  if (!active) return;
  const previous = select.value;
  const options = listBroszuryWizardPages(prices).map((n) => {
    const option = document.createElement("option");
    option.value = String(n);
    option.textContent = formatBroszuryPages(n);
    return option;
  });
  const other = document.createElement("option");
  other.value = BROSZURY_OTHER_PAGES_VALUE;
  other.textContent = "Inna liczba stron…";
  select.replaceChildren(...options, other);
  if (Array.from(select.options).some((o) => o.value === previous)) select.value = previous;
  custom.style.display = select.value === BROSZURY_OTHER_PAGES_VALUE ? "" : "none";
}

/**
 * Dopisek-podpowiedź (tooltip `title`) dla opcji „Nowa, niezależna
 * podkategoria…" w konkretnej kategorii — pusty string dla kategorii bez
 * dodatkowego kontekstu. Osobno od etykiety <option>, żeby nie psuć e2e
 * testów wybierających tę opcję po dokładnym tekście (patrz komentarz wyżej).
 *
 * Exported for unit tests only.
 */
export function customSubgroupOptionHint(categoryId: string): string {
  if (categoryId === "vouchery") {
    return "Tylko dla INNEGO papieru niż kreda — kredę wpisuj w KREDA (cena bazowa).";
  }
  if (categoryId === "plakaty-a4-a3") {
    return "Nowa podkategoria pojawi się w zakładce Ekonomiczne.";
  }
  return "";
}

/**
 * Strażnik anty-osieroconego-klucza (plan-kreator-wariantow.md, sekcja 2 R1,
 * opcja 2C). Kategoria jest "bez podgrup w kreatorze" wyłącznie gdy policzony
 * z DANYCH wynik mówi, że kreator nie ma żadnej podgrupy do zaoferowania:
 * nie obsługuje custom podgrup ORAZ getAddablePrefixOptions zwraca pustą listę.
 * Dla takich kategorii submit kreatora robił fallback na newKeyPrefix/
 * prefixes[0]/"nowa-" i zapisywał klucz, którego kalkulator (liczący z
 * getCombinedMaterials) nigdy nie czyta — martwy klucz, wzorzec „Mały Canon".
 *
 * Kolejność warunków celowa: krótkie spięcie najpierw na
 * categorySupportsCustomSubgroups, więc dla kategorii custom nigdy nie wołamy
 * getAddablePrefixOptions (czyta module-level customPriceSubgroups) — funkcja
 * pozostaje deterministyczna i niezależna od stanu montażu.
 *
 * Exported for unit tests only.
 */
export function isCategoryWithoutWizardSubgroups(category: PriceCategory): boolean {
  return (
    !categorySupportsCustomSubgroups(category.id) && getAddablePrefixOptions(category).length === 0
  );
}

/**
 * Lista id kategorii pod strażnikiem — policzona z realnych danych
 * (getAddableCategories + isCategoryWithoutWizardSubgroups), nie z twardej
 * listy. Źródło prawdy dla opisu PR i dla testów.
 *
 * Exported for unit tests only.
 */
export function getWizardGuardedCategoryIds(): string[] {
  return getAddableCategories()
    .filter(isCategoryWithoutWizardSubgroups)
    .map((category) => category.id);
}

/**
 * Model wyceny kategorii na potrzeby placeholderów kreatora (R5): ilościowy
 * (progi sztuk), powierzchniowy (cena za m²/mb przez materiały dynamiczne),
 * nazwowy (produkt/usługa z nazwą). Steruje wyłącznie tekstem podpowiedzi w
 * polach, nigdy liczeniem ceny.
 */
const SURFACE_MODEL_CATEGORIES: ReadonlySet<string> = new Set([
  "banner",
  "canvas",
  "folia",
  "wlepki",
  "wycinanie-folii",
  "rollup",
]);

export type WizardPlaceholderModel = "quantity" | "surface" | "name";

export function wizardPlaceholderModelForCategory(categoryId: string): WizardPlaceholderModel {
  if (isQuantityBasedCategory(categoryId)) return "quantity";
  if (SURFACE_MODEL_CATEGORIES.has(categoryId)) return "surface";
  return "name";
}

export interface WizardPlaceholders {
  name: string;
  subgroup: string;
  legend: string;
}

/**
 * Placeholdery pól kreatora (nazwa wariantu, nazwa nowej podgrupy, opis
 * legendy) zależne od modelu kategorii — zastępują statyczne teksty z Ulotek
 * (R5). Neutralne, bez nazw produktów klientki.
 *
 * Exported for unit tests only.
 */
export function wizardPlaceholdersForCategory(categoryId: string): WizardPlaceholders {
  switch (wizardPlaceholderModelForCategory(categoryId)) {
    case "quantity":
      return {
        name: "np. wariant dwustronny",
        subgroup: "np. nowa podgrupa ilościowa",
        legend: "np. opis widoczny w cenniku",
      };
    case "surface":
      return {
        name: "np. nazwa materiału",
        subgroup: "np. nowa grupa materiałów",
        legend: "np. opis widoczny w cenniku",
      };
    case "name":
      return {
        name: "np. nazwa produktu",
        subgroup: "np. nowa podkategoria",
        legend: "np. opis widoczny w cenniku",
      };
  }
}

function isIconUrl(icon: string): boolean {
  return /^https?:\/\//i.test(icon) || icon.endsWith(".svg");
}

function renderCategoryIcon(icon: string, label: string): string {
  if (isIconUrl(icon)) {
    const safeUrl = escapeHtml(icon);
    const safeLabel = escapeHtml(label);
    return `<img src="${safeUrl}" alt="Ikona ${safeLabel}" loading="lazy" decoding="async" style="width:18px;height:18px;display:block;" />`;
  }
  return escapeHtml(icon);
}

function loadPrices(): PriceMap {
  const loaded = getPrice("defaultPrices") as Record<string, unknown> | undefined;
  const base: PriceMap = {};

  if (loaded && typeof loaded === "object") {
    Object.entries(loaded).forEach(([key, value]) => {
      if (value === null) {
        base[key] = null;
        return;
      }

      const numeric = typeof value === "number" ? value : Number.parseFloat(String(value));
      if (Number.isFinite(numeric)) {
        base[key] = numeric;
      }
    });
  }
  const zaproszenia = getPrice("zaproszeniaKreda") as any;
  const formats = zaproszenia?.formats as Record<string, any> | undefined;
  const satynaFormats = zaproszenia?.satynaFormats as Record<string, any> | undefined;

  const normalizeFold = (fold: string): string => {
    const f = String(fold).toLowerCase();
    if (f === "folded") return "skladane";
    return f;
  };

  const addZaproszeniaFormats = (
    sourceFormats: Record<string, any> | undefined,
    materialPrefix: "" | "satyna"
  ) => {
    if (!sourceFormats) return;

    Object.entries(sourceFormats).forEach(([formatKey, formatData]) => {
      ["single", "double"].forEach((sidesKey) => {
        const foldEntries =
          formatData?.[sidesKey] && typeof formatData[sidesKey] === "object"
            ? Object.entries(formatData[sidesKey] as Record<string, any>)
            : [];

        foldEntries.forEach(([foldKey, tiersRaw]) => {
          const tiers = tiersRaw as Record<string, number> | undefined;
          if (!tiers || typeof tiers !== "object") return;

          const normalizedFold = normalizeFold(foldKey);
          Object.entries(tiers).forEach(([qty, price]) => {
            const key = materialPrefix
              ? `zaproszenia-${materialPrefix}-${formatKey.toLowerCase()}-${sidesKey}-${normalizedFold}-${qty}`
              : `zaproszenia-${formatKey.toLowerCase()}-${sidesKey}-${normalizedFold}-${qty}`;
            // Trwale usunięty próg (znacznik __deleted__) nie wraca z fabrycznych
            // formatów zaproszeń.
            if (isTombstoned(base, key)) return;
            if (!(key in base)) {
              base[key] = Number(price);
            }
          });
        });
      });
    });
  };

  addZaproszeniaFormats(formats, "");
  addZaproszeniaFormats(satynaFormats, "satyna");

  ENVELOPE_PLACEHOLDER_KEYS.forEach((key) => {
    if (!(key in base)) {
      base[key] = null;
    }
  });

  const wycinanieKolorowaSingle = base["wycinanie-folii-kolorowa"];
  if (typeof wycinanieKolorowaSingle !== "number") {
    const fromLegacy =
      base["wycinanie-folii-kolorowa-powyzej-1m2"] ?? base["wycinanie-folii-kolorowa-ponizej-1m2"];
    if (typeof fromLegacy === "number") base["wycinanie-folii-kolorowa"] = fromLegacy;
  }

  const wycinanieZlotoSingle = base["wycinanie-folii-zloto-srebro"];
  if (typeof wycinanieZlotoSingle !== "number") {
    const fromLegacy =
      base["wycinanie-folii-zloto-srebro-powyzej-1m2"] ??
      base["wycinanie-folii-zloto-srebro-ponizej-1m2"];
    if (typeof fromLegacy === "number") base["wycinanie-folii-zloto-srebro"] = fromLegacy;
  }

  delete base["wycinanie-folii-kolorowa-ponizej-1m2"];
  delete base["wycinanie-folii-kolorowa-powyzej-1m2"];
  delete base["wycinanie-folii-zloto-srebro-ponizej-1m2"];
  delete base["wycinanie-folii-zloto-srebro-powyzej-1m2"];

  // Trwałe usunięcia: wytnij otombstonowane oryginały, żeby wiersze zbudowane
  // z defaultPrices (84 fabryczne klucze zaproszenia-*) nie wracały w panelu.
  // Progi re-syntetyzowane z zaproszeniaKreda.formats są pomijane już w
  // addZaproszeniaFormats. Same znaczniki __deleted__ zostają — przetrwają zapis.
  return stripTombstonedOriginals(base);
}

function loadPriceLabels(): PriceLabelMap {
  const loaded = getPriceLabels();
  const labels: PriceLabelMap = Object.create(null);

  Object.entries(loaded).forEach(([key, value]) => {
    if (typeof value === "string") {
      const label = value.trim();
      if (label) labels[key] = label;
    }
  });

  return labels;
}

/** Czytelne opisy polskie dla każdego klucza cennika */
const PRICE_LABELS: Record<string, string> = {
  // Druk A4/A3 czarno-biały
  "druk-bw-a4-1-5": "Druk czarno-biały A4 – 1–5 szt.",
  "druk-bw-a4-6-20": "Druk czarno-biały A4 – 6–20 szt.",
  "druk-bw-a4-21-100": "Druk czarno-biały A4 – 21–100 szt.",
  "druk-bw-a4-101-500": "Druk czarno-biały A4 – 101–500 szt.",
  "druk-bw-a4-501-999": "Druk czarno-biały A4 – 501–999 szt.",
  "druk-bw-a4-1000-4999": "Druk czarno-biały A4 – 1 000–4 999 szt.",
  "druk-bw-a4-5000+": "Druk czarno-biały A4 – 5 000+ szt.",
  "druk-bw-a3-1-5": "Druk czarno-biały A3 – 1–5 szt.",
  "druk-bw-a3-6-20": "Druk czarno-biały A3 – 6–20 szt.",
  "druk-bw-a3-21-100": "Druk czarno-biały A3 – 21–100 szt.",
  "druk-bw-a3-101-500": "Druk czarno-biały A3 – 101–500 szt.",
  "druk-bw-a3-501-999": "Druk czarno-biały A3 – 501–999 szt.",
  "druk-bw-a3-1000-4999": "Druk czarno-biały A3 – 1 000–4 999 szt.",
  "druk-bw-a3-5000+": "Druk czarno-biały A3 – 5 000+ szt.",
  // Druk A4/A3 kolor
  "druk-kolor-a4-1-10": "Druk kolor A4 – 1–10 szt.",
  "druk-kolor-a4-11-40": "Druk kolor A4 – 11–40 szt.",
  "druk-kolor-a4-41-100": "Druk kolor A4 – 41–100 szt.",
  "druk-kolor-a4-101-250": "Druk kolor A4 – 101–250 szt.",
  "druk-kolor-a4-251-500": "Druk kolor A4 – 251–500 szt.",
  "druk-kolor-a4-501-999": "Druk kolor A4 – 501–999 szt.",
  "druk-kolor-a4-1000+": "Druk kolor A4 – 1 000+ szt.",
  "druk-kolor-a3-1-10": "Druk kolor A3 – 1–10 szt.",
  "druk-kolor-a3-11-40": "Druk kolor A3 – 11–40 szt.",
  "druk-kolor-a3-41-100": "Druk kolor A3 – 41–100 szt.",
  "druk-kolor-a3-101-250": "Druk kolor A3 – 101–250 szt.",
  "druk-kolor-a3-251-500": "Druk kolor A3 – 251–500 szt.",
  "druk-kolor-a3-501-999": "Druk kolor A3 – 501–999 szt.",
  "druk-kolor-a3-1000+": "Druk kolor A3 – 1 000+ szt.",
  // Skanowanie
  "skan-auto-1-9": "Skanowanie automatyczne – 1–9 stron",
  "skan-auto-10-49": "Skanowanie automatyczne – 10–49 stron",
  "skan-auto-50-99": "Skanowanie automatyczne – 50–99 stron",
  "skan-auto-100+": "Skanowanie automatyczne – 100+ stron",
  "skan-reczne-1-4": "Skanowanie ręczne – 1–4 strony",
  "skan-reczne-5+": "Skanowanie ręczne – 5+ stron",
  "druk-email": "Dopłata za wysłanie pliku e-mailem",
  "druk-label-sticker": "Dopłata: Naklejka A6",
  "druk-koszulka": "Dopłata: Koszulka (druk A4)",
  "modifier-druk-zadruk25": "Dopłata za duże plamy koloru (zadruk >25%)",
  // CAD wielkoformatowy kolor
  "druk-cad-kolor-fmt-a3": "CAD kolor formatowy – A3",
  "druk-cad-kolor-fmt-a2": "CAD kolor formatowy – A2",
  "druk-cad-kolor-fmt-a1": "CAD kolor formatowy – A1",
  "druk-cad-kolor-fmt-a1plus": "CAD kolor formatowy – A1+ (610)",
  "druk-cad-kolor-fmt-a0": "CAD kolor formatowy – A0",
  "druk-cad-kolor-fmt-a0plus": "CAD kolor formatowy – A0+",
  "druk-cad-kolor-mb-a3": "CAD kolor metr bieżący – A3",
  "druk-cad-kolor-mb-a2": "CAD kolor metr bieżący – A2",
  "druk-cad-kolor-mb-a1": "CAD kolor metr bieżący – A1",
  "druk-cad-kolor-mb-a1plus": "CAD kolor metr bieżący – A1+ (610)",
  "druk-cad-kolor-mb-a0": "CAD kolor metr bieżący – A0",
  "druk-cad-kolor-mb-a0plus": "CAD kolor metr bieżący – A0+",
  "druk-cad-kolor-mb-mb1067": "CAD kolor metr bieżący – rolka 1067 mm",
  // CAD wielkoformatowy czarno-biały
  "druk-cad-bw-fmt-a3": "CAD czarno-biały formatowy – A3",
  "druk-cad-bw-fmt-a2": "CAD czarno-biały formatowy – A2",
  "druk-cad-bw-fmt-a1": "CAD czarno-biały formatowy – A1",
  "druk-cad-bw-fmt-a1plus": "CAD czarno-biały formatowy – A1+ (610)",
  "druk-cad-bw-fmt-a0": "CAD czarno-biały formatowy – A0",
  "druk-cad-bw-fmt-a0plus": "CAD czarno-biały formatowy – A0+",
  "druk-cad-bw-fmt-mb1067": "CAD czarno-biały formatowy – rolka 1067 mm",
  "druk-cad-bw-mb-a3": "CAD czarno-biały metr bieżący – A3",
  "druk-cad-bw-mb-a2": "CAD czarno-biały metr bieżący – A2",
  "druk-cad-bw-mb-a1": "CAD czarno-biały metr bieżący – A1",
  "druk-cad-bw-mb-a1plus": "CAD czarno-biały metr bieżący – A1+ (610)",
  "druk-cad-bw-mb-a0": "CAD czarno-biały metr bieżący – A0",
  "druk-cad-bw-mb-a0plus": "CAD czarno-biały metr bieżący – A0+",
  "druk-cad-bw-mb-mb1067": "CAD czarno-biały metr bieżący – rolka 1067 mm",
  // Składanie CAD
  "cad-fold-a0plus": "Składanie CAD – A0+",
  "cad-fold-a0": "Składanie CAD – A0",
  "cad-fold-a1plus": "Składanie CAD – A1+ (610)",
  "cad-fold-a1": "Składanie CAD – A1",
  "cad-fold-a2": "Składanie CAD – A2",
  "cad-fold-a3": "Składanie CAD – A3",
  "cad-fold-a3l": "Składanie CAD – A3 poprzeczne",
  "cad-klient-skladanie": "Składanie CAD – rysunki od klienta (szt)",
  "cad-nieformatowe-skladanie": "Składanie CAD – nieformatowe (m²)",
  "cad-paski-wzmacniajace": "CAD – doklejanie pasków wzmacniających (szt)",
  "cad-skanowanie": "CAD – skanowanie wielkoformatowe (zł/cm)",
  // Laminowanie
  "laminowanie-a3-1-50": "Laminowanie A3 – 1–50 szt.",
  "laminowanie-a3-51-100": "Laminowanie A3 – 51–100 szt.",
  "laminowanie-a3-101-200": "Laminowanie A3 – 101–200 szt.",
  "laminowanie-a4-1-50": "Laminowanie A4 – 1–50 szt.",
  "laminowanie-a4-51-100": "Laminowanie A4 – 51–100 szt.",
  "laminowanie-a4-101-200": "Laminowanie A4 – 101–200 szt.",
  "laminowanie-a5-1-50": "Laminowanie A5 – 1–50 szt.",
  "laminowanie-a5-51-100": "Laminowanie A5 – 51–100 szt.",
  "laminowanie-a5-101-200": "Laminowanie A5 – 101–200 szt.",
  "laminowanie-a6-1-50": "Laminowanie A6 – 1–50 szt.",
  "laminowanie-a6-51-100": "Laminowanie A6 – 51–100 szt.",
  "laminowanie-a6-101-200": "Laminowanie A6 – 101–200 szt.",
  "laminowanie-intro-gilotyna":
    "Introligatornia – usługi jednostkowe • Cięcie na gilotynie (za 1 cięcie)",
  "laminowanie-intro-trymer":
    "Introligatornia – usługi jednostkowe • Cięcie ręczne (TRYMER) (za 1 cięcie)",
  "laminowanie-intro-dziurkowanie-powyzej-20":
    "Introligatornia – usługi jednostkowe • Dziurkowanie powyżej 20 kartek (za 1 kartkę)",
  "laminowanie-intro-zszywanie":
    "Introligatornia – usługi jednostkowe • Zszywanie kartek (za 1 zszywkę)",
  "laminowanie-intro-broszurowanie":
    "Introligatornia – usługi jednostkowe • Broszurowanie / docinanie (za 1 cięcie)",
  "laminowanie-intro-bigowanie": "Introligatornia – usługi jednostkowe • Bigowanie (za 1 big)",
  "laminowanie-oprawa-grzbietowa-a4-do30": "Oprawa grzbietowa (listwa wsuwana) A4 – do 30 str.",
  "laminowanie-oprawa-grzbietowa-a4-do60": "Oprawa grzbietowa (listwa wsuwana) A4 – do 60 str.",
  "laminowanie-oprawa-grzbietowa-a4-do90": "Oprawa grzbietowa (listwa wsuwana) A4 – do 90 str.",
  "laminowanie-oprawa-grzbietowa-a4-do150": "Oprawa grzbietowa (listwa wsuwana) A4 – do 150 str.",
  "laminowanie-oprawa-grzbietowa-a3-do30": "Oprawa grzbietowa (listwa wsuwana) A3 – do 30 str.",
  "laminowanie-oprawa-grzbietowa-a3-do60": "Oprawa grzbietowa (listwa wsuwana) A3 – do 60 str.",
  "laminowanie-oprawa-grzbietowa-a3-do90": "Oprawa grzbietowa (listwa wsuwana) A3 – do 90 str.",
  "laminowanie-oprawa-grzbietowa-a3-do150": "Oprawa grzbietowa (listwa wsuwana) A3 – do 150 str.",
  "laminowanie-oprawa-kanalowa-standard": "Oprawa kanałowa dyplomowa – standard (z napisem)",
  "laminowanie-oprawa-kanalowa-pozostale": "Oprawa kanałowa dyplomowa – pozostałe kolory",
  "laminowanie-oprawa-kanalowa-bez-napisu": "Oprawa kanałowa dyplomowa – bez napisu",
  "laminowanie-oprawa-kanalowa-wkarta": "Oprawa kanałowa dyplomowa – własna okładka",
  "laminowanie-oprawa-zaciskowa-miekka": "Zaciskowa miękka",
  "laminowanie-oprawa-zaciskowa-thermo-biala": "Biała – zszywka THERMO",
  "laminowanie-oprawa-zaciskowa-skoroszyt-zszywanie": "Skoroszyt + zszywanie",
  // Bindowanie – grupowanie zgodne z tabelą cennika (kolumny = sztuki, wiersze = zakresy kartek)
  // D-249 pkt 6: wiersz = liczba kartek, kolumna = liczba sztuk.
  ...BINDOWANIE_PLASTIK_DEFAULT_LABELS,
  "laminowanie-bindowanie-metal-1-50-do40":
    "BINDOWANIE METAL (spirala metalowa) • 1–50 szt. • do 40 kartek",
  "laminowanie-bindowanie-metal-1-50-do80":
    "BINDOWANIE METAL (spirala metalowa) • 1–50 szt. • do 80 kartek",
  "laminowanie-bindowanie-metal-1-50-do120":
    "BINDOWANIE METAL (spirala metalowa) • 1–50 szt. • do 120 kartek",
  "laminowanie-bindowanie-metal-51-100-do40":
    "BINDOWANIE METAL (spirala metalowa) • 51–100 szt. • do 40 kartek",
  "laminowanie-bindowanie-metal-51-100-do80":
    "BINDOWANIE METAL (spirala metalowa) • 51–100 szt. • do 80 kartek",
  "laminowanie-bindowanie-metal-51-100-do120":
    "BINDOWANIE METAL (spirala metalowa) • 51–100 szt. • do 120 kartek",
  "laminowanie-oprawa-zbijane-printed-here":
    "Oprawa zbijana – dokumentacja drukowana u nas (cena od, do 5 cm)",
  "laminowanie-oprawa-skrecane-printed-here":
    "Oprawa skręcana (śruby introligatorskie) – dokumentacja drukowana u nas (cena od, do 5 cm)",
  "laminowanie-oprawa-zbijane-client-supplied":
    "Oprawa zbijana – dokumentacja dostarczona przez klienta (cena od, do 5 cm)",
  "laminowanie-oprawa-skrecane-client-supplied":
    "Oprawa skręcana (śruby introligatorskie) – dokumentacja dostarczona przez klienta (cena od, do 5 cm)",
  "laminowanie-oprawa-zbijane-extra-per-cm-printed-here":
    "Oprawa zbijana/skręcana – każdy dodatkowy 1 cm powyżej 5 cm (drukowana u nas)",
  "laminowanie-oprawa-zbijane-extra-per-cm-client-supplied":
    "Oprawa zbijana/skręcana – każdy dodatkowy 1 cm powyżej 5 cm (dostarczona przez klienta)",
  "laminowanie-oprawa-twarda-rozszycie": "Oprawy twarde – rozszycie oprawy twardej (25–40 zł)",
  "laminowanie-oprawa-twarda-ponowne-zszycie":
    "Oprawy twarde – ponowne zszycie oprawy twardej (25–40 zł)",
  // Solwent / plakaty
  "solwent-150g-1-3": "Solwent 150g półmat – 1–3 m²",
  "solwent-150g-4-9": "Solwent 150g półmat – 4–9 m²",
  "solwent-150g-10-20": "Solwent 150g półmat – 10–20 m²",
  "solwent-150g-21-40": "Solwent 150g półmat – 21–40 m²",
  "solwent-150g-41+": "Solwent 150g półmat – 41+ m²",
  "solwent-200g-1-3": "Solwent 200g połysk – 1–3 m²",
  "solwent-200g-4-9": "Solwent 200g połysk – 4–9 m²",
  "solwent-200g-10-20": "Solwent 200g połysk – 10–20 m²",
  "solwent-200g-21-40": "Solwent 200g połysk – 21–40 m²",
  "solwent-200g-41+": "Solwent 200g połysk – 41+ m²",
  "solwent-115g-1-3": "Solwent 115g matowy – 1–3 m²",
  "solwent-115g-4-19": "Solwent 115g matowy – 4–19 m²",
  "solwent-115g-20+": "Solwent 115g matowy – 20+ m²",
  "solwent-blockout-200g-1-3": "Plakat blockout 200g – 1–3 m²",
  "solwent-blockout-200g-4-9": "Plakat blockout 200g – 4–9 m²",
  "solwent-blockout-200g-10-20": "Plakat blockout 200g – 10–20 m²",
  "solwent-blockout-200g-21-40": "Plakat blockout 200g – 21–40 m²",
  "solwent-blockout-200g-41+": "Plakat blockout 200g – 41+ m²",
  "plakaty-format-120g-formatowe-297x420": "Plakaty 120g formatowe – A3",
  "plakaty-format-120g-formatowe-420x594": "Plakaty 120g formatowe – A2",
  "plakaty-format-120g-formatowe-610x841": "Plakaty 120g formatowe – A1+",
  "plakaty-format-120g-formatowe-841x1189": "Plakaty 120g formatowe – A0",
  "plakaty-format-120g-formatowe-914x1292": "Plakaty 120g formatowe – A0+",
  "plakaty-format-120g-formatowe-rolka1067": "Plakaty 120g formatowe – rolka 1067",
  "plakaty-format-120g-nieformatowe-297x420": "Plakaty 120g nieformatowe – A3",
  "plakaty-format-120g-nieformatowe-420x594": "Plakaty 120g nieformatowe – A2",
  "plakaty-format-120g-nieformatowe-610x841": "Plakaty 120g nieformatowe – A1+",
  "plakaty-format-120g-nieformatowe-841x1189": "Plakaty 120g nieformatowe – A0",
  "plakaty-format-120g-nieformatowe-914x1292": "Plakaty 120g nieformatowe – A0+",
  "plakaty-format-120g-nieformatowe-rolka1067": "Plakaty 120g nieformatowe – rolka 1067",
  "plakaty-format-260g-satyna-formatowe-297x420": "Fotoplakaty 260g satyna formatowe – A3",
  "plakaty-format-260g-satyna-formatowe-420x594": "Fotoplakaty 260g satyna formatowe – A2",
  "plakaty-format-260g-satyna-formatowe-594x841": "Fotoplakaty 260g satyna formatowe – A1",
  "plakaty-format-260g-satyna-formatowe-841x1189": "Fotoplakaty 260g satyna formatowe – A0",
  "plakaty-format-260g-satyna-formatowe-914x1292": "Fotoplakaty 260g satyna formatowe – A0+",
  "plakaty-format-260g-satyna-nieformatowe-297x420": "Fotoplakaty 260g satyna nieformatowe – A3",
  "plakaty-format-260g-satyna-nieformatowe-420x594": "Fotoplakaty 260g satyna nieformatowe – A2",
  "plakaty-format-260g-satyna-nieformatowe-594x841": "Fotoplakaty 260g satyna nieformatowe – A1",
  "plakaty-format-260g-satyna-nieformatowe-841x1189": "Fotoplakaty 260g satyna nieformatowe – A0",
  "plakaty-format-260g-satyna-nieformatowe-914x1292": "Fotoplakaty 260g satyna nieformatowe – A0+",
  "plakaty-format-180g-pp-formatowe-297x420": "Plakaty 180g PP formatowe – A3",
  "plakaty-format-180g-pp-formatowe-420x594": "Plakaty 180g PP formatowe – A2",
  "plakaty-format-180g-pp-formatowe-610x841": "Plakaty 180g PP formatowe – A1+",
  "plakaty-format-180g-pp-formatowe-841x1189": "Plakaty 180g PP formatowe – A0",
  "plakaty-format-180g-pp-formatowe-914x1292": "Plakaty 180g PP formatowe – A0+",
  "plakaty-format-180g-pp-nieformatowe-297x420": "Plakaty 180g PP nieformatowe – A3",
  "plakaty-format-180g-pp-nieformatowe-420x594": "Plakaty 180g PP nieformatowe – A2",
  "plakaty-format-180g-pp-nieformatowe-610x841": "Plakaty 180g PP nieformatowe – A1+",
  "plakaty-format-180g-pp-nieformatowe-841x1189": "Plakaty 180g PP nieformatowe – A0",
  "plakaty-format-180g-pp-nieformatowe-914x1292": "Plakaty 180g PP nieformatowe – A0+",
  "plakaty-duzy-canon-a4-170-kreda-130-170-10": "Plakaty duży Canon A4 130g/170g – 10 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-20": "Plakaty duży Canon A4 130g/170g – 20 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-30": "Plakaty duży Canon A4 130g/170g – 30 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-40": "Plakaty duży Canon A4 130g/170g – 40 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-50": "Plakaty duży Canon A4 130g/170g – 50 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-60": "Plakaty duży Canon A4 130g/170g – 60 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-70": "Plakaty duży Canon A4 130g/170g – 70 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-80": "Plakaty duży Canon A4 130g/170g – 80 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-90": "Plakaty duży Canon A4 130g/170g – 90 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-100": "Plakaty duży Canon A4 130g/170g – 100 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-125": "Plakaty duży Canon A4 130g/170g – 125 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-150": "Plakaty duży Canon A4 130g/170g – 150 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-175": "Plakaty duży Canon A4 130g/170g – 175 szt.",
  "plakaty-duzy-canon-a4-170-kreda-130-170-200": "Plakaty duży Canon A4 130g/170g – 200 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-10": "Plakaty duży Canon A3 130g/170g – 10 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-20": "Plakaty duży Canon A3 130g/170g – 20 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-30": "Plakaty duży Canon A3 130g/170g – 30 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-40": "Plakaty duży Canon A3 130g/170g – 40 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-50": "Plakaty duży Canon A3 130g/170g – 50 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-60": "Plakaty duży Canon A3 130g/170g – 60 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-70": "Plakaty duży Canon A3 130g/170g – 70 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-80": "Plakaty duży Canon A3 130g/170g – 80 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-90": "Plakaty duży Canon A3 130g/170g – 90 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-100": "Plakaty duży Canon A3 130g/170g – 100 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-125": "Plakaty duży Canon A3 130g/170g – 125 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-150": "Plakaty duży Canon A3 130g/170g – 150 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-175": "Plakaty duży Canon A3 130g/170g – 175 szt.",
  "plakaty-duzy-canon-a3-170-kreda-130-170-200": "Plakaty duży Canon A3 130g/170g – 200 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-10": "Plakaty duży Canon A4 200g – 10 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-20": "Plakaty duży Canon A4 200g – 20 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-30": "Plakaty duży Canon A4 200g – 30 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-40": "Plakaty duży Canon A4 200g – 40 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-50": "Plakaty duży Canon A4 200g – 50 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-60": "Plakaty duży Canon A4 200g – 60 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-70": "Plakaty duży Canon A4 200g – 70 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-80": "Plakaty duży Canon A4 200g – 80 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-90": "Plakaty duży Canon A4 200g – 90 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-100": "Plakaty duży Canon A4 200g – 100 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-125": "Plakaty duży Canon A4 200g – 125 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-150": "Plakaty duży Canon A4 200g – 150 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-175": "Plakaty duży Canon A4 200g – 175 szt.",
  "plakaty-duzy-canon-a4-200-kreda-200-200": "Plakaty duży Canon A4 200g – 200 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-10": "Plakaty duży Canon A3 200g – 10 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-20": "Plakaty duży Canon A3 200g – 20 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-30": "Plakaty duży Canon A3 200g – 30 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-40": "Plakaty duży Canon A3 200g – 40 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-50": "Plakaty duży Canon A3 200g – 50 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-60": "Plakaty duży Canon A3 200g – 60 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-70": "Plakaty duży Canon A3 200g – 70 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-80": "Plakaty duży Canon A3 200g – 80 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-90": "Plakaty duży Canon A3 200g – 90 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-100": "Plakaty duży Canon A3 200g – 100 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-125": "Plakaty duży Canon A3 200g – 125 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-150": "Plakaty duży Canon A3 200g – 150 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-175": "Plakaty duży Canon A3 200g – 175 szt.",
  "plakaty-duzy-canon-a3-200-kreda-200-200": "Plakaty duży Canon A3 200g – 200 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-10": "Plakaty duży Canon A4 200g satyna – 10 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-20": "Plakaty duży Canon A4 200g satyna – 20 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-30": "Plakaty duży Canon A4 200g satyna – 30 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-40": "Plakaty duży Canon A4 200g satyna – 40 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-50": "Plakaty duży Canon A4 200g satyna – 50 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-100": "Plakaty duży Canon A4 200g satyna – 100 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-150": "Plakaty duży Canon A4 200g satyna – 150 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-200": "Plakaty duży Canon A4 200g satyna – 200 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-250": "Plakaty duży Canon A4 200g satyna – 250 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-300": "Plakaty duży Canon A4 200g satyna – 300 szt.",
  "plakaty-duzy-canon-a4-200-satyna-200-500": "Plakaty duży Canon A4 200g satyna – 500 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-10": "Plakaty duży Canon A3 200g satyna – 10 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-20": "Plakaty duży Canon A3 200g satyna – 20 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-30": "Plakaty duży Canon A3 200g satyna – 30 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-40": "Plakaty duży Canon A3 200g satyna – 40 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-50": "Plakaty duży Canon A3 200g satyna – 50 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-100": "Plakaty duży Canon A3 200g satyna – 100 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-150": "Plakaty duży Canon A3 200g satyna – 150 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-200": "Plakaty duży Canon A3 200g satyna – 200 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-250": "Plakaty duży Canon A3 200g satyna – 250 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-300": "Plakaty duży Canon A3 200g satyna – 300 szt.",
  "plakaty-duzy-canon-a3-200-satyna-200-500": "Plakaty duży Canon A3 200g satyna – 500 szt.",
  // Vouchery jednostronne — "KREDA (cena bazowa)" bo klientka nie wiedziała,
  // że te bazowe progi to kreda, i dodała dla kredy osobną, zduplikowaną
  // podkategorię (D-207 UX).
  "vouchery-1-jed": "KREDA (cena bazowa) – jednostronne, 1 szt.",
  "vouchery-2-jed": "KREDA (cena bazowa) – jednostronne, 2 szt.",
  "vouchery-3-jed": "KREDA (cena bazowa) – jednostronne, 3 szt.",
  "vouchery-4-jed": "KREDA (cena bazowa) – jednostronne, 4 szt.",
  "vouchery-5-jed": "KREDA (cena bazowa) – jednostronne, 5 szt.",
  "vouchery-6-jed": "KREDA (cena bazowa) – jednostronne, 6 szt.",
  "vouchery-7-jed": "KREDA (cena bazowa) – jednostronne, 7 szt.",
  "vouchery-8-jed": "KREDA (cena bazowa) – jednostronne, 8 szt.",
  "vouchery-9-jed": "KREDA (cena bazowa) – jednostronne, 9 szt.",
  "vouchery-10-jed": "KREDA (cena bazowa) – jednostronne, 10 szt.",
  "vouchery-15-jed": "KREDA (cena bazowa) – jednostronne, 15 szt.",
  "vouchery-20-jed": "KREDA (cena bazowa) – jednostronne, 20 szt.",
  "vouchery-25-jed": "KREDA (cena bazowa) – jednostronne, 25 szt.",
  "vouchery-30-jed": "KREDA (cena bazowa) – jednostronne, 30 szt.",
  // Vouchery dwustronne
  "vouchery-1-dwu": "KREDA (cena bazowa) – dwustronne, 1 szt.",
  "vouchery-2-dwu": "KREDA (cena bazowa) – dwustronne, 2 szt.",
  "vouchery-3-dwu": "KREDA (cena bazowa) – dwustronne, 3 szt.",
  "vouchery-4-dwu": "KREDA (cena bazowa) – dwustronne, 4 szt.",
  "vouchery-5-dwu": "KREDA (cena bazowa) – dwustronne, 5 szt.",
  "vouchery-6-dwu": "KREDA (cena bazowa) – dwustronne, 6 szt.",
  "vouchery-7-dwu": "KREDA (cena bazowa) – dwustronne, 7 szt.",
  "vouchery-8-dwu": "KREDA (cena bazowa) – dwustronne, 8 szt.",
  "vouchery-9-dwu": "KREDA (cena bazowa) – dwustronne, 9 szt.",
  "vouchery-10-dwu": "KREDA (cena bazowa) – dwustronne, 10 szt.",
  "vouchery-15-dwu": "KREDA (cena bazowa) – dwustronne, 15 szt.",
  "vouchery-20-dwu": "KREDA (cena bazowa) – dwustronne, 20 szt.",
  "vouchery-25-dwu": "KREDA (cena bazowa) – dwustronne, 25 szt.",
  "vouchery-30-dwu": "KREDA (cena bazowa) – dwustronne, 30 szt.",
  // Banner
  "banner-powlekany-1-25": "Banner powlekany (standardowy) – 1–25 m²",
  "banner-powlekany-26-50": "Banner powlekany (standardowy) – 26–50 m²",
  "banner-powlekany-51+": "Banner powlekany (standardowy) – 51+ m²",
  "banner-blockout-1-25": "Banner blockout (nieprzeźroczysty) – 1–25 m²",
  "banner-blockout-26-50": "Banner blockout (nieprzeźroczysty) – 26–50 m²",
  "banner-blockout-51+": "Banner blockout (nieprzeźroczysty) – 51+ m²",
  "banner-oczkowanie": "Dopłata za oczkowanie (zł/m²)",
  // Roll-up
  "rollup-85x200-1-5": "Roll-up 85×200 cm – 1–5 szt.",
  "rollup-85x200-6-10": "Roll-up 85×200 cm – 6–10 szt.",
  "rollup-100x200-1-5": "Roll-up 100×200 cm – 1–5 szt.",
  "rollup-100x200-6-10": "Roll-up 100×200 cm – 6–10 szt.",
  "rollup-120x200-1-5": "Roll-up 120×200 cm – 1–5 szt.",
  "rollup-120x200-6-10": "Roll-up 120×200 cm – 6–10 szt.",
  "rollup-150x200-1-5": "Roll-up 150×200 cm – 1–5 szt.",
  "rollup-150x200-6-10": "Roll-up 150×200 cm – 6–10 szt.",
  "rollup-wymiana-labor": "Wymiana wkładu roll-up – robocizna",
  "rollup-wymiana-m2": "Wymiana wkładu roll-up – druk za m²",
  // Folia szroniona
  "folia-szroniona-wydruk-1-5": "Folia szroniona wydruk – 1–5 m²",
  "folia-szroniona-wydruk-6-25": "Folia szroniona wydruk – 6–25 m²",
  "folia-szroniona-wydruk-26-50": "Folia szroniona wydruk – 26–50 m²",
  "folia-szroniona-wydruk-51+": "Folia szroniona wydruk – 51+ m²",
  "folia-szroniona-oklejanie-1-5": "Folia szroniona oklejanie – 1–5 m²",
  "folia-szroniona-oklejanie-6-10": "Folia szroniona oklejanie – 6–10 m²",
  "folia-szroniona-oklejanie-11-20": "Folia szroniona oklejanie – 11–20 m²",
  "folia-szroniona-owv-wydruk-1-3": "Folia OWV wydruk – 1–3 m²",
  "folia-szroniona-owv-wydruk-4-9": "Folia OWV wydruk – 4–9 m²",
  "folia-szroniona-owv-wydruk-10-20": "Folia OWV wydruk – 10–20 m²",
  "folia-szroniona-owv-wydruk-21-40": "Folia OWV wydruk – 21–40 m²",
  "folia-szroniona-owv-wydruk-41+": "Folia OWV wydruk – 41+ m²",
  "folia-szroniona-owv-oklejanie-1-5": "Folia OWV oklejanie – 1–5 m²",
  "folia-szroniona-owv-oklejanie-6-10": "Folia OWV oklejanie – 6–10 m²",
  "folia-szroniona-owv-oklejanie-11-20": "Folia OWV oklejanie – 11–20 m²",
  // Wycinanie z folii
  "wycinanie-folii-kolorowa": "Wycinanie folii kolorowej (≥1 m²)",
  "wycinanie-folii-kolorowa-ponizej": "Wycinanie folii kolorowej (<1 m²)",
  "wycinanie-folii-zloto-srebro": "Wycinanie folii złoto/srebro (≥1 m²)",
  "wycinanie-folii-zloto-srebro-ponizej": "Wycinanie folii złoto/srebro (<1 m²)",
  // Canvas
  "canvas-framed-50x30": "Canvas z oprawą – 50×30",
  "canvas-framed-50x40": "Canvas z oprawą – 50×40",
  "canvas-framed-70x50": "Canvas z oprawą – 70×50",
  "canvas-framed-100x70": "Canvas z oprawą – 100×70",
  "canvas-framed-120x80": "Canvas z oprawą – 120×80",
  "canvas-unframed-50x30": "Canvas bez oprawy – 50×30",
  "canvas-unframed-50x40": "Canvas bez oprawy – 50×40",
  "canvas-unframed-70x50": "Canvas bez oprawy – 70×50",
  "canvas-unframed-100x70": "Canvas bez oprawy – 100×70",
  "canvas-unframed-120x80": "Canvas bez oprawy – 120×80",
  "canvas-m2-unframed": "Canvas bez oprawy – cena za m²",
  "canvas-framed-custom-m2": "Canvas z oprawą – własny rozmiar – cena za m²",
  "canvas-framed-custom-border": "Canvas z oprawą – własny rozmiar – cena za cmb ramki",
  // Wlepki / naklejki
  "wlepki-obrys-folia-1-5": "Naklejki wycinane po obrysie – 1–5 m²",
  "wlepki-obrys-folia-6-25": "Naklejki wycinane po obrysie – 6–25 m²",
  "wlepki-obrys-folia-26-50": "Naklejki wycinane po obrysie – 26–50 m²",
  "wlepki-obrys-folia-51+": "Naklejki wycinane po obrysie – 51+ m²",
  "wlepki-polipropylen-1-10": "Naklejki polipropylenowe – 1–10 m²",
  "wlepki-polipropylen-11+": "Naklejki polipropylenowe – 11+ m²",
  "wlepki-standard-folia-1-5": "Naklejki standardowe folia – 1–5 m²",
  "wlepki-standard-folia-6-25": "Naklejki standardowe folia – 6–25 m²",
  "wlepki-standard-folia-26-50": "Naklejki standardowe folia – 26–50 m²",
  "wlepki-standard-folia-51+": "Naklejki standardowe folia – 51+ m²",
  "wlepki-szt-papier-sra3-1": "Naklejki papier SRA3 – 1 szt.",
  "wlepki-szt-papier-sra3-2": "Naklejki papier SRA3 – 2 szt.",
  "wlepki-szt-papier-sra3-3": "Naklejki papier SRA3 – 3 szt.",
  "wlepki-szt-papier-sra3-4": "Naklejki papier SRA3 – 4 szt.",
  "wlepki-szt-papier-sra3-5": "Naklejki papier SRA3 – 5 szt.",
  "wlepki-szt-papier-sra3-6": "Naklejki papier SRA3 – 6 szt.",
  "wlepki-szt-papier-sra3-7": "Naklejki papier SRA3 – 7 szt.",
  "wlepki-szt-papier-sra3-8": "Naklejki papier SRA3 – 8 szt.",
  "wlepki-szt-papier-sra3-9": "Naklejki papier SRA3 – 9 szt.",
  "wlepki-szt-papier-sra3-10": "Naklejki papier SRA3 – 10 szt.",
  "wlepki-szt-papier-sra3-15": "Naklejki papier SRA3 – 15 szt.",
  "wlepki-szt-papier-sra3-20": "Naklejki papier SRA3 – 20 szt.",
  "wlepki-szt-papier-sra3-25": "Naklejki papier SRA3 – 25 szt.",
  "wlepki-szt-papier-sra3-30": "Naklejki papier SRA3 – 30 szt.",
  "wlepki-szt-folia-sra3-1": "Naklejki folia SRA3 – 1 szt.",
  "wlepki-szt-folia-sra3-2": "Naklejki folia SRA3 – 2 szt.",
  "wlepki-szt-folia-sra3-3": "Naklejki folia SRA3 – 3 szt.",
  "wlepki-szt-folia-sra3-4": "Naklejki folia SRA3 – 4 szt.",
  "wlepki-szt-folia-sra3-5": "Naklejki folia SRA3 – 5 szt.",
  "wlepki-szt-folia-sra3-6": "Naklejki folia SRA3 – 6 szt.",
  "wlepki-szt-folia-sra3-7": "Naklejki folia SRA3 – 7 szt.",
  "wlepki-szt-folia-sra3-8": "Naklejki folia SRA3 – 8 szt.",
  "wlepki-szt-folia-sra3-9": "Naklejki folia SRA3 – 9 szt.",
  "wlepki-szt-folia-sra3-10": "Naklejki folia SRA3 – 10 szt.",
  "wlepki-szt-folia-sra3-15": "Naklejki folia SRA3 – 15 szt.",
  "wlepki-szt-folia-sra3-20": "Naklejki folia SRA3 – 20 szt.",
  "wlepki-szt-folia-sra3-25": "Naklejki folia SRA3 – 25 szt.",
  "wlepki-szt-folia-sra3-30": "Naklejki folia SRA3 – 30 szt.",
  "wlepki-szt-plotowane-papier-1": "Naklejki plotowane papier – 1 szt.",
  "wlepki-szt-plotowane-papier-2": "Naklejki plotowane papier – 2 szt.",
  "wlepki-szt-plotowane-papier-3": "Naklejki plotowane papier – 3 szt.",
  "wlepki-szt-plotowane-papier-4": "Naklejki plotowane papier – 4 szt.",
  "wlepki-szt-plotowane-papier-5": "Naklejki plotowane papier – 5 szt.",
  "wlepki-szt-plotowane-papier-6": "Naklejki plotowane papier – 6 szt.",
  "wlepki-szt-plotowane-papier-7": "Naklejki plotowane papier – 7 szt.",
  "wlepki-szt-plotowane-papier-8": "Naklejki plotowane papier – 8 szt.",
  "wlepki-szt-plotowane-papier-9": "Naklejki plotowane papier – 9 szt.",
  "wlepki-szt-plotowane-papier-10": "Naklejki plotowane papier – 10 szt.",
  "wlepki-szt-plotowane-papier-15": "Naklejki plotowane papier – 15 szt.",
  "wlepki-szt-plotowane-papier-20": "Naklejki plotowane papier – 20 szt.",
  "wlepki-szt-plotowane-papier-25": "Naklejki plotowane papier – 25 szt.",
  "wlepki-szt-plotowane-papier-30": "Naklejki plotowane papier – 30 szt.",
  "wlepki-szt-plotowane-folia-1": "Naklejki plotowane folia – 1 szt.",
  "wlepki-szt-plotowane-folia-2": "Naklejki plotowane folia – 2 szt.",
  "wlepki-szt-plotowane-folia-3": "Naklejki plotowane folia – 3 szt.",
  "wlepki-szt-plotowane-folia-4": "Naklejki plotowane folia – 4 szt.",
  "wlepki-szt-plotowane-folia-5": "Naklejki plotowane folia – 5 szt.",
  "wlepki-szt-plotowane-folia-6": "Naklejki plotowane folia – 6 szt.",
  "wlepki-szt-plotowane-folia-7": "Naklejki plotowane folia – 7 szt.",
  "wlepki-szt-plotowane-folia-8": "Naklejki plotowane folia – 8 szt.",
  "wlepki-szt-plotowane-folia-9": "Naklejki plotowane folia – 9 szt.",
  "wlepki-szt-plotowane-folia-10": "Naklejki plotowane folia – 10 szt.",
  "wlepki-szt-plotowane-folia-15": "Naklejki plotowane folia – 15 szt.",
  "wlepki-szt-plotowane-folia-20": "Naklejki plotowane folia – 20 szt.",
  "wlepki-szt-plotowane-folia-25": "Naklejki plotowane folia – 25 szt.",
  "wlepki-szt-plotowane-folia-30": "Naklejki plotowane folia – 30 szt.",
  "wlepki-modifier-arkusze": "Naklejki – cena za arkusz (m²)",
  "wlepki-modifier-pojedyncze": "Dopłata za krojenie na pojedyncze",
  "wlepki-modifier-mocny-klej": "Dopłata za mocny klej (za m²)",
  // Artykuły biurowe – jawne etykiety (klucze mają zniekształcone polskie znaki wskutek podwójnego kodowania)
  "artykuly-teczka-biala-gumka": "Teczka biała z gumką",
  "artykuly-teczka-niebieska-twarda": "Teczka niebieska twarda",
  "artykuly-teczka-kolor-gumka": "Teczka kolorowa z gumką",
  "artykuly-teczka-biala-wiezanka": "Teczka biała z wiązką",
  "artykuly-skoroszyt-durable": "Skoroszyt Durable",
  "artykuly-skoroszyt-wasm": "Skoroszyt WASM",
  "artykuly-skoroszyt-wasm-wpinanie": "Skoroszyt WASM (wpinanie)",
  "artykuly-segregator-7cm": "Segregator 7 cm",
  "artykuly-koszulka-dokumenty": "Koszulka na dokumenty",
  "artykuly-papier-ryza-a4": "Papier – ryza A4",
  "artykuly-papier-ryza-a3": "Papier – ryza A3",
  "artykuly-dugopis": "Długopis",
  "artykuly-olowek": "Ołówek",
  "artykuly-pendrive-32gb": "Pendrive 32 GB",
  "artykuly-pendrive-4gb": "Pendrive 4 GB",
  "artykuly-pudelko-pakowe-80": "Pudełko pakowe 80",
  "artykuly-pudelko-pakowe-100": "Pudełko pakowe 100",
  "artykuly-pudelko-pakowe-120": "Pudełko pakowe 120",
  "artykuly-plyty-cd": "Płyty CD",
  "artykuly-plyty-dvd": "Płyty DVD",
  "artykuly-koperta-zwykla": "Koperta zwykła",
  "artykuly-koperta-rozszerzona": "Koperta rozszerzona",
  "artykuly-koperta-wysylkowa": "Koperta wysyłkowa",
  "artykuly-koperta-ozdobna": "Koperta ozdobna",
  // Usługi – jawne etykiety
  "uslugi-formatowanie": "Formatowanie dokumentu",
  "uslugi-archiwizacja-cd": "Archiwizacja na CD",
  "uslugi-archiwizacja-dvd": "Archiwizacja na DVD",
  "uslugi-scalanie-1-9": "Scalanie plików – 1–9 szt.",
  "uslugi-scalanie-9-19": "Scalanie plików – 9–19 szt.",
  "uslugi-scalanie-20+": "Scalanie plików – 20+ szt.",
  "uslugi-poprawki-graficzne": "Poprawki graficzne",
  "uslugi-grafika-baner-prosty": "Grafika – baner prosty",
  "uslugi-grafika-baner-zlozony": "Grafika – baner złożony",
  "uslugi-grafika-wizytowka-jednostronna": "Grafika – wizytówka jednostronna",
  "uslugi-grafika-wizytowka-dwustronna": "Grafika – wizytówka dwustronna",
  "uslugi-grafika-ulotka-jednostronna": "Grafika – ulotka jednostronna",
  "uslugi-grafika-ulotka-dwustronna": "Grafika – ulotka dwustronna",
  "uslugi-grafika-logotyp": "Grafika – logotyp",
  "uslugi-pakiet-prosty": "Pakiet usług prosty",
  "uslugi-pakiet-zlozony": "Pakiet usług złożony",
  "uslugi-social-media-1-projekt": "Social media – 1 projekt",
  "uslugi-social-media-3-projekty": "Social media – 3 projekty",
  // Koperty (struktura wstępna)
  "koperty-a": "Koperta A",
  "koperty-b": "Koperta B",
  "koperty-c": "Koperta C",
  "koperty-d": "Koperta D",
  "koperty-e": "Koperta E",
  "koperty-f": "Koperta F",
  "koperty-g": "Koperta G",
  // Wizytówki (standard / foliowane / Soft touch) — etykiety generuje
  // wizytowkiItemLabelFromKey() z klucza (patrz getAutoPriceLabel), żeby
  // wszystkie 3 grupy miały jeden, spójny wzorzec zamiast ręcznej mapy.
  // Dopłaty globalne
  "modifier-satyna": "Dopłata papier satynowy (mnożnik, 0.12 = +12%)",
  "modifier-express": "Dopłata tryb express (mnożnik, 0.20 = +20%)",
  "modifier-modigliani": "Dopłata papier Modigliani (mnożnik, 0.20 = +20%)",
  "modifier-zaproszenia-rabat": "Zaproszenia za sztukę: rabat od 101 szt. (mnożnik, 0.10 = −10%)",
  "modifier-satyna-eko": "Dopłata satyna – Dyplomy Ekonomiczny (mnożnik, 0.07 = +7%)",
};

function humanizeSegment(value: string): string {
  return value
    .replace(/\+/g, " plus")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Czy zapisana etykieta klucza modifier-dyn jest starą, AUTOMATYCZNĄ wartością
 * (dawny fallback getAutoPriceLabel = key.replace(/-/g," ") → "modifier dyn …"),
 * a nie etykietą wpisaną ręcznie. Taką traktujemy jak auto i zastępujemy nowym
 * formatem „Dopłata globalna: …". Dokładne dopasowanie do dawnego generatora,
 * żeby nie skasować ręcznej etykiety, która przypadkiem zaczyna się podobnie.
 *
 * Exported for unit tests only.
 */
export function isLegacyModifierDynLabel(key: string, label: string): boolean {
  return key.startsWith("modifier-dyn-") && label === key.replace(/-/g, " ");
}

/**
 * Rozstrzyga etykietę wiersza: ręczna (customPriceLabels) wygrywa, chyba że jest
 * to stara auto-etykieta dopłaty globalnej — wtedy wraca do świeżego auto.
 * Czysta (bez DOM/mapy) — wywoływana przez getPriceLabel z customPriceLabels[key].
 *
 * Exported for unit tests only.
 */
/**
 * „Zapisz cennik” utrwala etykietę KAŻDEGO klucza (customPriceLabels[key] ||
 * getPriceLabel(key)), więc rozmiar Canvas zapisany przed czytelną etykietą ma
 * w magazynie surowy fallback „canvas unframed 80x50 1+”. Dokładne dopasowanie
 * do dawnego generatora — etykieta wpisana ręcznie przez klientkę zostaje.
 *
 * Exported for unit tests only.
 */
export function isLegacyCanvasSizeLabel(key: string, label: string): boolean {
  return /^canvas-(?:framed|unframed)-\d+x\d+-/.test(key) && label === key.replace(/-/g, " ");
}

/** Rodziny kluczy, które przy nowym progu bez nazwy dostawały surowy fallback
 * key.replace(/-/g," ") (D-240). Tylko tekst IDENTYCZNY z tym fallbackiem jest
 * uznawany za dawną etykietę automatyczną. */
const LEGACY_RAW_LABEL_FAMILIES: RegExp[] = [
  /^banner-(?:powlekany|blockout)-/,
  /^druk-(?:bw|kolor)-(?:a4|a3)-/,
  /^folia-szroniona-(?:wydruk|oklejanie|owv-wydruk|owv-oklejanie)-/,
  /^laminowanie-(?:a3|a4|a5|a6)-/,
  /^laminowanie-bindowanie-plastik-/,
  /^plakaty-duzy-canon-/,
  /^rollup-(?:85|100|120|150)x200-/,
  /^skan-(?:auto|reczne)-/,
  /^solwent-(?:115g|150g|200g|blockout-200g)-/,
  /^vouchery-\d+-(?:jed|dwu)$/,
];

const LEGACY_OCZKOWANIE_LABEL = "Dopłata za oczkowanie (cena za oczko)";

/**
 * Czy zapisana etykieta jest dawnym tekstem AUTOMATYCZNYM (a nie wpisanym
 * ręcznie): dopłata modifier-dyn, rozmiar Canvas, surowy klucz w rodzinach z
 * LEGACY_RAW_LABEL_FAMILIES albo stary opis oczkowania (D-240). Dokładne
 * dopasowanie — etykieta ręczna, nawet podobna, zostaje nietknięta.
 * Czysta funkcja; używana przy wyświetlaniu, nic nie zapisuje.
 *
 * Exported for unit tests only.
 */
export function isLegacyAutoLabel(key: string, label: string): boolean {
  if (isLegacyModifierDynLabel(key, label) || isLegacyCanvasSizeLabel(key, label)) return true;
  if (key === "banner-oczkowanie") return label === LEGACY_OCZKOWANIE_LABEL;
  return label === key.replace(/-/g, " ") && LEGACY_RAW_LABEL_FAMILIES.some((re) => re.test(key));
}

export function resolvePriceLabelFor(key: string, customLabel: string | undefined): string {
  if (customLabel && !isLegacyAutoLabel(key, customLabel)) {
    return customLabel;
  }
  return getAutoPriceLabel(key);
}

function getPriceLabel(key: string): string {
  return resolvePriceLabelFor(key, customPriceLabels[key]);
}

/** Treść potwierdzenia usunięcia pozycji w Ustawieniach. Wspólna dla wszystkich
 * ścieżek ✕ (cena, pusta podgrupa, materiał, format CAD, dopłata), żeby okno
 * brzmiało tak samo i odwoływało się do „Zapisz cennik” jako momentu utrwalenia.
 *
 * Exported for unit tests only.
 */
export function deleteConfirmMessage(label: string): string {
  return `Usunąć „${label}”? Zmiana zostanie zapisana po „Zapisz cennik”.`;
}

/** Natywny confirm przed usunięciem pozycji. Zwraca true tylko po akceptacji;
 * odmowa (lub zamknięcie okna) daje false i wywołujący musi przerwać bez żadnej
 * mutacji stanu (prices, customPriceLabels, definicje wariantów, podgrupy). */
function confirmDelete(label: string): boolean {
  return window.confirm(deleteConfirmMessage(label));
}

/** Komunikat dla trwałego usunięcia wbudowanej pozycji (znacznik __deleted__). */
export function tombstoneConfirmMessage(label: string): string {
  return (
    `Trwale usunąć wbudowaną pozycję „${label}”?\n\n` +
    `To usunięcie jest trwałe: pozycja NIE wróci po „Odśwież cennik”, po pobraniu ` +
    `z arkusza ani po wyczyszczeniu danych przeglądarki. Zmiana zapisze się po „Zapisz cennik”.`
  );
}

/**
 * D-232: opcje doliczane (checkbox / rabat) po ✕ są niedostępne, a nie „zniknięte”;
 * komunikat mówi to wprost i wymienia pozostałe zakładki tej samej pozycji.
 */
export function optionTombstoneConfirmMessage(label: string, otherTabs: string[]): string {
  const also =
    otherTabs.length > 0
      ? `

Usunie też z: ${otherTabs.join(", ")}.`
      : "";
  return `Opcja „${label}” będzie niedostępna dla klientów, dopóki jej nie przywrócisz.${also}`;
}

/** Klucze usuwalne ✕ (D-232, pkt 1 założeń; EXPRESS od D-239) — mają okno „opcja niedostępna”. */
const D232_OPTION_KEYS: readonly string[] = [
  "modifier-druk-zadruk25",
  "wlepki-modifier-mocny-klej",
  "wlepki-modifier-arkusze",
  "wlepki-modifier-pojedyncze",
  "modifier-zaproszenia-rabat",
  "modifier-express",
];

/** Zakładki (poza `exceptCategoryId`), w których ta sama pozycja jest widoczna. */
function otherTabLabelsForKey(key: string, exceptCategoryId: string): string[] {
  return BASE_PRICE_CATEGORIES.filter(
    (c) => c.id !== exceptCategoryId && keyMatchesCategory(key, c)
  ).map((c) => c.label);
}

/** Natywny confirm przed TRWAŁYM usunięciem wbudowanej pozycji (znacznik). */
function confirmTombstone(label: string): boolean {
  return window.confirm(tombstoneConfirmMessage(label));
}

/**
 * Modal błędu (walidacja/kolizja) dla kreatorów Ustawień: zamiast ulotnego
 * tekstu pod tabelą (showStatus "error") pokazuje okno, którego nie da się
 * przeoczyć. Dostępność: role="alertdialog", aria-modal, fokus na „OK",
 * zamknięcie Esc lub kliknięciem w tło. Po zamknięciu fokus wraca na podany
 * element (np. pole z błędem) albo na poprzednio aktywny. Brak zależności od
 * stanu widoku — korzysta tylko z document, więc może żyć w zasięgu modułu.
 */
function showAddErrorModal(message: string, focusAfter?: HTMLElement | null): void {
  const prevActive = (document.activeElement as HTMLElement | null) ?? null;

  const overlay = document.createElement("div");
  overlay.className = "settings-modal-overlay";

  const dialog = document.createElement("div");
  dialog.className = "settings-modal";
  dialog.setAttribute("role", "alertdialog");
  dialog.setAttribute("aria-modal", "true");

  const msg = document.createElement("p");
  msg.className = "settings-modal-msg";
  msg.id = `settings-modal-msg-${Date.now()}`;
  msg.textContent = message;
  dialog.setAttribute("aria-labelledby", msg.id);

  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "btn-primary settings-modal-ok";
  okBtn.textContent = "OK";

  dialog.appendChild(msg);
  dialog.appendChild(okBtn);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  function close(): void {
    document.removeEventListener("keydown", onKey, true);
    overlay.remove();
    (focusAfter ?? prevActive)?.focus?.();
  }
  function onKey(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }

  okBtn.addEventListener("click", close);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener("keydown", onKey, true);
  okBtn.focus();
}

/**
 * Ilość z pola kreatora w postaci kanonicznej (D-246 E): „1 000 szt” → „1000”.
 * Gdy tekstu nie da się odczytać jako ilości, zwraca go bez zmian (pola
 * zakresów m² i późniejsze walidacje działają jak dotąd).
 */
function canonicalQtyText(raw: string): string {
  const parsed = parseQuantityInput(raw);
  return parsed.ok ? String(parsed.qty) : raw.trim();
}

/**
 * Okno pytania „Zmienić cenę?" (D-246 B) — wzorzec showAddErrorModal z dwoma
 * przyciskami: alertdialog, pułapka fokusu, Esc = Anuluj, fokus startowy na
 * „Anuluj”, bez window.confirm. Po pierwszym kliknięciu oba przyciski są
 * wyłączone, więc podwójny klik albo Enter nie wykona akcji dwa razy.
 */
function showAddConfirmModal(
  message: string,
  confirmLabel: string,
  onConfirm: () => void,
  focusAfter?: HTMLElement | null
): void {
  const prevActive = (document.activeElement as HTMLElement | null) ?? null;
  const overlay = document.createElement("div");
  overlay.className = "settings-modal-overlay";
  const dialog = document.createElement("div");
  dialog.className = "settings-modal";
  dialog.setAttribute("role", "alertdialog");
  dialog.setAttribute("aria-modal", "true");
  const msg = document.createElement("p");
  msg.className = "settings-modal-msg";
  msg.id = `settings-modal-msg-${Date.now()}`;
  msg.textContent = message;
  dialog.setAttribute("aria-labelledby", msg.id);

  const buttons = document.createElement("div");
  buttons.className = "kreator-confirm-buttons";
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn-secondary settings-modal-ok";
  cancelBtn.textContent = "Anuluj";
  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = "btn-primary settings-modal-ok";
  confirmBtn.textContent = confirmLabel;
  buttons.append(cancelBtn, confirmBtn);
  dialog.append(msg, buttons);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  let settled = false;
  function close(): void {
    document.removeEventListener("keydown", onKey, true);
    overlay.remove();
    (focusAfter ?? prevActive)?.focus?.();
  }
  function settle(confirmed: boolean): void {
    if (settled) return;
    settled = true;
    cancelBtn.disabled = true;
    confirmBtn.disabled = true;
    close();
    if (confirmed) onConfirm();
  }
  function onKey(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      settle(false);
    } else if (e.key === "Tab") {
      const order = [cancelBtn, confirmBtn];
      const idx = order.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      const next = e.shiftKey ? (idx <= 0 ? order.length - 1 : idx - 1) : (idx + 1) % order.length;
      order[next].focus();
    }
  }
  cancelBtn.addEventListener("click", () => settle(false));
  confirmBtn.addEventListener("click", () => settle(true));
  document.addEventListener("keydown", onKey, true);
  cancelBtn.focus();
}

/** Rodziny progów (zakres od–do, otwarty „N+”): klucz = {seria}-{próg}. */
const TIER_SERIES_KEY_RES: RegExp[] = [
  /^(banner-(?:powlekany|blockout))-(.+)$/,
  /^(druk-(?:bw|kolor)-(?:a4|a3))-(.+)$/,
  /^(folia-szroniona-(?:owv-wydruk|owv-oklejanie|wydruk|oklejanie))-(.+)$/,
  /^(laminowanie-(?:a3|a4|a5|a6))-(.+)$/,
  /^(rollup-(?:85|100|120|150)x200)-(.+)$/,
  /^(skan-(?:auto|reczne))-(.+)$/,
  /^(solwent-(?:blockout-200g|115g|150g|200g))-(.+)$/,
];

/** Koniec etykiety fabrycznego progu: „…{zakres lub ilość} {jednostka}”. */
const SERIES_LABEL_TAIL_RE = /^(.*?)(\d[\d ]*(?:–\d[\d ]*|\+)?) (szt\.|m²|stron\p{L}*)$/u;

function formatSeriesNumber(n: number): string {
  return n >= 1000 ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") : String(n);
}

function formatSeriesRange(min: number, max: number | null): string {
  return max === null
    ? `${formatSeriesNumber(min)}+`
    : `${formatSeriesNumber(min)}–${formatSeriesNumber(max)}`;
}

/** Podmienia w etykiecie fabrycznego progu TYLKO zakres/ilość; początek i
 * jednostka (szt., m², stron) zostają z serii. null = etykieta nie ma takiego końca. */
function swapSeriesTail(
  siblingLabel: string,
  rangeText: string,
  max: number | null
): string | null {
  const m = siblingLabel.match(SERIES_LABEL_TAIL_RE);
  if (!m) return null;
  let unit = m[3];
  if (unit.startsWith("stron")) unit = max !== null && max <= 4 ? "strony" : "stron";
  return `${m[1]}${rangeText} ${unit}`;
}

/**
 * D-240: etykieta nowego (niefabrycznego) progu z rodzin serii zbudowana z
 * etykiety istniejącego fabrycznego progu tej samej serii (PRICE_LABELS), bez
 * ręcznej listy. null = seria nierozpoznana albo końcówka nie jest progiem.
 */
function getSeriesAutoLabel(key: string): string | null {
  const labelsOf = (prefix: string, tailOk: (tail: string) => boolean): string | null => {
    for (const k of Object.keys(PRICE_LABELS)) {
      if (k.startsWith(prefix) && tailOk(k.slice(prefix.length))) return PRICE_LABELS[k];
    }
    return null;
  };

  for (const re of TIER_SERIES_KEY_RES) {
    const m = key.match(re);
    if (!m) continue;
    const tier = parseTierSuffix(m[2]);
    if (!tier) return null;
    const sibling = labelsOf(`${m[1]}-`, (t) => parseTierSuffix(t) !== null);
    return sibling
      ? swapSeriesTail(sibling, formatSeriesRange(tier.min, tier.max), tier.max)
      : null;
  }

  // Bindowanie plastik: {od}-{do}-{kolumna sztuk / rodzaj}; zmienia się tylko zakres kartek (wiersz).
  const bind = key.match(/^(laminowanie-bindowanie-plastik)-(\d+-\d+|\d+\+)-(.+)$/);
  if (bind) {
    const tier = parseTierSuffix(bind[2]);
    if (!tier) return null;
    const sibling = labelsOf(
      `${bind[1]}-`,
      (t) => /^(?:\d+-\d+|\d+\+)-/.test(t) && t.endsWith(`-${bind[3]}`)
    );
    const m = sibling?.match(/^(.*• )(\d[\d ]*(?:–\d[\d ]*|\+)?)( kartek • .*)$/);
    return m ? `${m[1]}${formatSeriesRange(tier.min, tier.max)}${m[3]}` : null;
  }

  // Ilość pojedyncza: vouchery-{n}-{jed|dwu} oraz plakaty-duzy-canon-…-{n}.
  const qtyMatch =
    key.match(/^vouchery-(\d+)-(jed|dwu)$/) ?? key.match(/^(plakaty-duzy-canon-.+)-(\d+)$/);
  if (qtyMatch) {
    const isVoucher = key.startsWith("vouchery-");
    const qty = Number(isVoucher ? qtyMatch[1] : qtyMatch[2]);
    const sibling = isVoucher
      ? labelsOf("vouchery-", (t) => t.endsWith(`-${qtyMatch[2]}`) && /^\d+-/.test(t))
      : labelsOf(`${qtyMatch[1]}-`, (t) => /^\d+$/.test(t));
    return sibling ? swapSeriesTail(sibling, formatSeriesNumber(qty), qty) : null;
  }
  return null;
}

/** Etykieta wyliczona z klucza, bez nadpisania z customPriceLabels — baseline
 * do porównania w flushInputs(), żeby pusty/niezmieniony input etykiety nie
 * tworzył zbędnego nadpisania identycznego z tym co i tak by się wygenerowało.
 *
 * Exported for unit tests only.
 */
export function getAutoPriceLabel(key: string): string {
  if (PRICE_LABELS[key]) return PRICE_LABELS[key];

  // D-251: szerokość formatu CAD dodanego w Ustawieniach (wartość w mm, nie cena).
  const cadWidthMatch = key.match(/^druk-cad-baza-szerokosc-(.+)$/);
  if (cadWidthMatch) return `Szerokość formatu CAD (mm) – ${cadWidthMatch[1]}`;

  // Wizytówki (standard / foliowane / Soft touch): jeden wzorzec z klucza.
  const wizytowkiLabel = wizytowkiItemLabelFromKey(key);
  if (wizytowkiLabel) return wizytowkiLabel;

  const dyplomyMatch = key.match(/^dyplomy-qty-(\d+)$/);
  if (dyplomyMatch) {
    return `Dyplomy – ${dyplomyMatch[1]} szt.`;
  }

  const dyplomyEkoMatch = key.match(/^dyplomy-eko-(A5|A4|A3)-qty-(\d+)$/);
  if (dyplomyEkoMatch) {
    return `Dyplomy Ekonomiczny ${dyplomyEkoMatch[1]} – ${dyplomyEkoMatch[2]} szt.`;
  }

  const foliowanieMatch = key.match(/^laminowanie-foliowanie-(\d+)$/);
  if (foliowanieMatch) {
    return `Foliowanie do ${foliowanieMatch[1]} szt.`;
  }

  const ulotkiJedMatch = key.match(/^ulotki-jed-([a-z0-9]+)-(\d+)$/);
  if (ulotkiJedMatch) {
    return `Ulotki jednostronne ${ulotkiJedMatch[1].toUpperCase()} – ${ulotkiJedMatch[2]} szt.`;
  }

  const ulotkiDwuMatch = key.match(/^ulotki-dwu-([a-z0-9]+)-(\d+)$/);
  if (ulotkiDwuMatch) {
    return `Ulotki dwustronne ${ulotkiDwuMatch[1].toUpperCase()} – ${ulotkiDwuMatch[2]} szt.`;
  }

  if (parseZaproszeniaSztKey(key)) return "Cena za 1 szt";

  const zaproszeniaMatch = key.match(
    /^zaproszenia-(satyna-)?(a6|a5|dl)-(single|double)-(normal|skladane|folded)-(\d+)$/
  );
  if (zaproszeniaMatch) {
    // Klucz -1 to cena za 1 szt. (tryb per-unit, D-212), nie zwykły próg ilościowy.
    return zaproszeniaMatch[5] === "1" ? "Cena za 1 szt" : `${zaproszeniaMatch[5]} szt.`;
  }

  const broszuryKey = parseBroszuryKey(key);
  if (broszuryKey) return `${broszuryKey.qty} szt.`;

  // Dyplomy — papier (dynamicMaterials, kategorie "dyplomyA4"/"dyplomyA5").
  // Bez tego dopasowania te klucze dostają surowy, nieczytelny fallback
  // "dyplomy papier a4 kreda 250 1 9" — dokładnie ten typ etykiety, który
  // wcześniej już raz pomylił klientkę (nierozróżnialne wiersze cen).
  const dyplomyPapierMatch = key.match(/^dyplomy-papier-(a4|a5)-kreda-(\d+)-(\d+)(?:-(\d+)|(\+))$/);
  if (dyplomyPapierMatch) {
    const format = dyplomyPapierMatch[1].toUpperCase();
    const gramatura = dyplomyPapierMatch[2];
    const tierMin = dyplomyPapierMatch[3];
    const tierSuffix = dyplomyPapierMatch[5]
      ? `${tierMin}+`
      : `${tierMin}–${dyplomyPapierMatch[4]}`;
    return `Dyplomy ${format} – Kreda ${gramatura}g – ${tierSuffix} szt.`;
  }

  // Canvas — rozmiar dodany kreatorem (dynamicMaterials canvasFramed/canvasUnframed,
  // klucz progu canvas-{tryb}-{W}x{H}-{próg}). Bez tego surowy fallback
  // „canvas unframed 80x50 1+” — ten sam błąd co wcześniej przy dyplomy-papier-*.
  const canvasSizeMatch = key.match(/^canvas-(framed|unframed)-(\d+)x(\d+)-(.+)$/);
  const canvasTier = canvasSizeMatch ? parseTierSuffix(canvasSizeMatch[4]) : null;
  if (canvasSizeMatch && canvasTier) {
    const mode = canvasSizeMatch[1] === "framed" ? "z oprawą" : "bez oprawy";
    const base = `Canvas ${mode} – ${canvasSizeMatch[2]}×${canvasSizeMatch[3]}`;
    if (canvasTier.max === null) {
      return canvasTier.min === 1 ? base : `${base} – od ${canvasTier.min} szt.`;
    }
    return `${base} – ${canvasTier.min}–${canvasTier.max} szt.`;
  }

  const wlepkiLabel = getWlepkiAutoLabel(key, resolveWlepkiMaterialName);
  if (wlepkiLabel) return wlepkiLabel;

  if (key.startsWith("artykuly-")) {
    return `Artykuły biurowe – ${humanizeSegment(key.replace("artykuly-", ""))}`;
  }

  if (key.startsWith("uslugi-")) {
    return `Usługi – ${humanizeSegment(key.replace("uslugi-", ""))}`;
  }

  if (key.startsWith("koperty-")) {
    return `Koperta ${key.replace("koperty-", "").toUpperCase()}`;
  }

  // Dopłata globalna (admin-defined): płaski klucz ceny modifier-dyn-{id}.
  // Etykieta czytelna z definicji wariantu; fallback = id z myślnikami i
  // podkreśleniami zamienionymi na spacje (gdy definicja jeszcze niewczytana).
  if (key.startsWith("modifier-dyn-")) {
    const id = key.slice("modifier-dyn-".length);
    const def = getSurchargeDefinitions().find((s) => s.id === id);
    const name = def?.label || id.replace(/[-_]/g, " ");
    // D-234: wartość tego klucza to złotówki za 1 szt., nie ułamek — etykieta to mówi.
    const kind =
      def?.kind ??
      decodeSurchargeLegend(getSurchargeDrafts().find((d) => d.id === id)?.variant.legend).kind;
    if (kind === "minimum") {
      // D-236: reguła minimum to nie dopłata — etykieta wskazuje kategorię.
      const cid =
        def?.categoryIds[0] ??
        decodeSurchargeLegend(getSurchargeDrafts().find((d) => d.id === id)?.variant.legend)
          .categoryIds[0];
      return `Minimalna cena usługi: ${BASE_PRICE_CATEGORIES.find((c) => c.id === cid)?.label ?? cid ?? id}`;
    }
    if (kind === "amount") return `Dopłata globalna (kwota domyślna, zł): ${name}`;
    return kind === "perQty"
      ? `Dopłata globalna (zł × ilość): ${name}`
      : `Dopłata globalna: ${name}`;
  }

  const seriesLabel = getSeriesAutoLabel(key);
  if (seriesLabel) return seriesLabel;

  return key.replace(/-/g, " ");
}

/**
 * Tekst „Kategorie: A, B" (tylko odczyt) dla wiersza dopłaty globalnej. Zwraca
 * null dla kluczy, które nie są dopłatą (modifier-dyn-*). Przy braku przypisania
 * — komunikat „brak przypisanej kategorii". Czyta getSurchargeDefinitions (stan
 * zapisany/zaaplikowany) i dodatkowo surchargeDrafts (stan niezapisany), żeby
 * świeżo dodana dopłata — zanim trafi do arkusza przez „Zapisz cennik" — też
 * pokazywała swoje kategorie, zamiast „brak przypisanej kategorii" (ten sam
 * fallback co w collectSurchargeRows na liście dopłat, linia ~6711).
 */
export function getSurchargeRowCategoriesText(key: string): string | null {
  if (!key.startsWith("modifier-dyn-")) return null;
  const id = key.slice("modifier-dyn-".length);
  const def = getSurchargeDefinitions().find((s) => s.id === id);
  const ids =
    def?.categoryIds ??
    (() => {
      const draft = getSurchargeDrafts().find((d) => d.id === id);
      return draft ? resolveSurchargeCategoryIds(draft.variant) : [];
    })();
  if (ids.length === 0) return "brak przypisanej kategorii";
  const labels = ids.map((cid) => BASE_PRICE_CATEGORIES.find((c) => c.id === cid)?.label ?? cid);
  return `Kategorie: ${labels.join(", ")}`;
}

function getProductGroupLabel(label: string): string {
  // For bindowanie, group by variant type (new format: "Bindowanie – TYPE – qty szt.")
  if (label.startsWith("Bindowanie")) {
    const match = label.match(/^Bindowanie – (.+?) – \d/);
    if (match) return `Bindowanie – ${match[1]}`;
  }
  // For oprawa grzbietowa, group by format (A4 / A3)
  if (label.startsWith("Oprawa grzbietowa")) {
    const match = label.match(/Oprawa grzbietowa .+ (A\d)/);
    if (match) return `Oprawa grzbietowa – ${match[1]}`;
  }

  return label
    .replace(/\s+[–-]\s+\d[\d\s]*(?:[–-]\d[\d\s]*|\+)?\s*(szt\.?|str\.?|stron)\.?$/i, "")
    .trim();
}

function getSolwentPlakatySectionTitle(key: string): string {
  if (key.startsWith("solwent-115g-")) return "SOLWENT 115G MATOWY";
  if (key.startsWith("solwent-150g-")) return "SOLWENT 150G PÓŁMAT";
  if (key.startsWith("solwent-200g-")) return "SOLWENT 200G POŁYSK";
  if (key.startsWith("solwent-blockout-200g-")) return "SOLWENT BLOCKOUT 200G SATYNA";

  if (key.startsWith("plakaty-format-120g-formatowe-")) return "120G FORMATOWE";
  if (key.startsWith("plakaty-format-120g-nieformatowe-")) return "120G NIEFORMATOWE";
  if (key.startsWith("plakaty-format-260g-satyna-formatowe-")) return "260G SATYNA FORMATOWE";
  if (key.startsWith("plakaty-format-260g-satyna-nieformatowe-")) return "260G SATYNA NIEFORMATOWE";
  if (key.startsWith("plakaty-format-180g-pp-formatowe-")) return "180G PP FORMATOWE";
  if (key.startsWith("plakaty-format-180g-pp-nieformatowe-")) return "180G PP NIEFORMATOWE";

  if (key.startsWith("plakaty-duzy-canon-a4-170-kreda-130-170-")) return "DUŻY CANON A4 130G/170G";
  if (key.startsWith("plakaty-duzy-canon-a3-170-kreda-130-170-")) return "DUŻY CANON A3 130G/170G";
  if (key.startsWith("plakaty-duzy-canon-a4-200-kreda-200-")) return "DUŻY CANON A4 200G";
  if (key.startsWith("plakaty-duzy-canon-a3-200-kreda-200-")) return "DUŻY CANON A3 200G";
  if (key.startsWith("plakaty-duzy-canon-a4-200-satyna-200-")) return "DUŻY CANON A4 200G SATYNA";
  if (key.startsWith("plakaty-duzy-canon-a3-200-satyna-200-")) return "DUŻY CANON A3 200G SATYNA";

  return "SOLWENT / PLAKATY";
}

function getCadSectionTitle(key: string): string {
  if (key.startsWith("druk-cad-kolor-fmt-")) return "CAD KOLOROWE – FORMATOWE";
  if (key.startsWith("druk-cad-kolor-mb-")) return "CAD KOLOROWE – NIEFORMATOWE";
  if (key.startsWith("druk-cad-bw-fmt-")) return "CAD CZARNO-BIAŁE – FORMATOWE";
  if (key.startsWith("druk-cad-bw-mb-")) return "CAD CZARNO-BIAŁE – NIEFORMATOWE";
  if (key.startsWith("cad-fold-")) return "SKŁADANIE CAD";
  if (key.startsWith("cad-klient-skladanie")) return "SKŁADANIE CAD";
  if (key.startsWith("cad-nieformatowe-skladanie")) return "SKŁADANIE CAD";
  if (key.startsWith("cad-paski-wzmacniajace")) return "SKŁADANIE CAD";
  if (key.startsWith("cad-skanowanie")) return "SKŁADANIE CAD";
  return "DRUK CAD";
}

function getLaminowanieSectionTitle(key: string): string {
  if (key.startsWith("laminowanie-a3-")) return "LAMINOWANIE";
  if (key.startsWith("laminowanie-a4-")) return "LAMINOWANIE";
  if (key.startsWith("laminowanie-a5-")) return "LAMINOWANIE";
  if (key.startsWith("laminowanie-a6-")) return "LAMINOWANIE";
  if (key.startsWith("laminowanie-foliowanie-")) return "FOLIOWANIE";
  if (key.startsWith("laminowanie-intro-")) return "INTROLIGATORNIA – USŁUGI JEDNOSTKOWE";
  if (key.startsWith("laminowanie-oprawa-grzbietowa-")) return "OPRAWA GRZBIETOWA";
  if (key.startsWith("laminowanie-oprawa-kanalowa-")) return "OPRAWA KANAŁOWA";
  if (key.startsWith("laminowanie-oprawa-zaciskowa-")) return "OPRAWA ZACISKOWA";
  if (
    key.startsWith("laminowanie-oprawa-zbijane-") ||
    key.startsWith("laminowanie-oprawa-skrecane-")
  )
    return "OPRAWA ZBIJANA / SKRĘCANA";
  if (key.startsWith("laminowanie-oprawa-twarda-")) return "OPRAWY TWARDE";
  if (key.startsWith("laminowanie-oprawa-custom-")) return "OPRAWY – DODANE RĘCZNIE";
  if (key.startsWith("laminowanie-bindowanie-custom-")) return "BINDOWANIE – DODANE RĘCZNIE";
  if (key.startsWith("laminowanie-bindowanie-")) return "BINDOWANIE";

  return "LAMINOWANIE";
}

export function isLaminowanieEmphasizedRow(key: string): boolean {
  return key.startsWith("laminowanie-a3-") || key.startsWith("laminowanie-a5-");
}

export function getBindowanieSubgroupTitle(key: string): string {
  if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-(do20(?:-listwa|-spirala)?)$/))
    return "PLASTIK • DO 50 SZT.";
  if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-21-100$/)) return "PLASTIK • 51–100 SZT.";
  if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-100plus$/)) return "PLASTIK • OD 101 SZT.";
  if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do40$/))
    return "METAL (SPIRALA METALOWA) • DO 40 KARTEK";
  if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do80$/))
    return "METAL (SPIRALA METALOWA) • DO 80 KARTEK";
  if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do120$/))
    return "METAL (SPIRALA METALOWA) • DO 120 KARTEK";

  return "";
}

function getWizytowkiSectionTitle(key: string): string {
  // Nagłówek per typ ORAZ rozmiar (6 grup): „Wizytówki standard 85×55 mm" itd.
  return wizytowkiGroupLabelFromKey(key) ?? "Wizytówki";
}

const VOUCHERY_BASE_KEY_RE = /^vouchery-\d+-(jed|dwu)$/;

/**
 * Materiał + podgrupa (strona/custom) dla jednego klucza Vouchera — czyta
 * WYŁĄCZNIE getVariantDefinitions() (nie customPriceSubgroups/registry
 * zależny od mount()), żeby funkcja była czysto testowalna przez
 * setVariantDefinitions() bez montowania widoku. subgroupLabel na wariancie
 * jest tym samym tekstem, który admin wpisał przy tworzeniu podgrupy (D-108
 * pattern — denormalizowany na każdym progu podgrupy).
 *
 * Exported for unit tests only.
 */
export function resolveVoucheryKeyContext(key: string): {
  material: string;
  subgroupTitle: string;
} {
  const base = key.match(VOUCHERY_BASE_KEY_RE);
  if (base) {
    return { material: "KREDA", subgroupTitle: base[1] === "jed" ? "JEDNOSTRONNE" : "DWUSTRONNE" };
  }

  const variant = getVariantDefinitions().find((v) => v.key === key);
  const material = getVoucheryMaterial(key, {
    materialSizeOptionText: variant?.materialSizeOptions?.[0]?.material,
    subcategoryPrefix: variant?.subcategoryPrefix,
    subgroupLabel: variant?.subgroupLabel,
  });
  return { material, subgroupTitle: variant?.subgroupLabel || "" };
}

/** Nagłówek najwyższego poziomu (materiał) dla tabeli cennika Voucherów. */
function getVoucheryMaterialSectionTitle(key: string): string {
  const { material } = resolveVoucheryKeyContext(key);
  if (material === "KREDA") {
    return "KREDA – CENA BAZOWA (wszystkie gramatury kredy; satyna i Modigliani = dopłata % od tej ceny)";
  }
  if (material === "INNE MATERIAŁY") return "INNE MATERIAŁY";
  return `${material} – WŁASNA TABELA CEN`;
}

/** Podnagłówek (strona/custom podgrupa) wewnątrz grupy materiału Vouchera. */
function getVoucherySubgroupTitle(key: string): string {
  return resolveVoucheryKeyContext(key).subgroupTitle;
}

function getDrukA4A3SkanSectionTitle(key: string): string {
  if (key.startsWith("druk-bw-a4-")) return "DRUK CZARNO-BIAŁY A4";
  if (key.startsWith("druk-bw-a3-")) return "DRUK CZARNO-BIAŁY A3";
  if (key.startsWith("druk-kolor-a4-")) return "DRUK KOLOROWY A4";
  if (key.startsWith("druk-kolor-a3-")) return "DRUK KOLOROWY A3";
  if (key.startsWith("skan-auto-")) return "SKANOWANIE AUTOMATYCZNE";
  if (key.startsWith("skan-reczne-")) return "SKANOWANIE RĘCZNE";
  if (key.startsWith("druk-") || key.startsWith("modifier-druk-"))
    return "DOPŁATY I USŁUGI DODATKOWE";
  return "DRUK A4/A3 + SKAN";
}

function resolveWlepkiMaterialName(kind: "m2" | "szt", id: string): string | undefined {
  return getWlepkiWizardMaterials().find((m) => m.kind === kind && m.id === id)?.name;
}

function getWlepkiSectionTitle(key: string): string {
  if (key.startsWith("wlepki-obrys-folia-")) return "WLEPKI PO OBRYSIE (FOLIA BIAŁA/TRANSPARENTNA)";
  if (key.startsWith("wlepki-polipropylen-")) return "WLEPKI PO OBRYSIE – POLIPROPYLEN";
  if (key.startsWith("wlepki-standard-folia-")) return "FOLIA BIAŁA / TRANSPARENTNA (STANDARD)";
  if (key.startsWith("wlepki-szt-papier-sra3-")) return "NAKLEJKI PAPIER SRA3";
  if (key.startsWith("wlepki-szt-folia-sra3-")) return "NAKLEJKI FOLIA SRA3";
  if (key.startsWith("wlepki-szt-plotowane-papier-")) return "NAKLEJKI PLOTOWANE PAPIER";
  if (key.startsWith("wlepki-szt-plotowane-folia-")) return "NAKLEJKI PLOTOWANE FOLIA";
  if (key.startsWith("wlepki-modifier-")) return "DOPŁATY I USŁUGI DODATKOWE";
  return getWlepkiDynamicSectionTitle(key, resolveWlepkiMaterialName) ?? "WLEPKI / NAKLEJKI";
}

function getBannerSectionTitle(key: string): string {
  if (key.startsWith("banner-powlekany-")) return "BANNER POWLEKANY";
  if (key.startsWith("banner-blockout-")) return "BANNER BLOCKOUT";
  return "BANNER";
}

function getFoliaSectionTitle(key: string): string {
  if (key.startsWith("folia-szroniona-owv-wydruk-")) return "FOLIA SZRONIONA OWV – WYDRUK";
  if (key.startsWith("folia-szroniona-owv-oklejanie-")) return "FOLIA SZRONIONA OWV – OKLEJANIE";
  if (key.startsWith("folia-szroniona-wydruk-")) return "FOLIA SZRONIONA – WYDRUK";
  if (key.startsWith("folia-szroniona-oklejanie-")) return "FOLIA SZRONIONA – OKLEJANIE";
  return "FOLIA SZRONIONA / OWV";
}

export const BROSZURY_LEGACY_SECTION_TITLE = "BROSZURY — STARE KLUCZE (DO USUNIĘCIA ✕)";

function getBroszuryKatalogiSectionTitle(key: string): string {
  const parsed = parseBroszuryKey(key);
  if (parsed) return `BROSZURY — ${BROSZURY_PAPER_LABELS[parsed.paper].toUpperCase()}`;
  // Klucz Broszur spoza schematu D-218 (np. stary `broszury-katalogi-a4-1-50`
  // wrócił z arkusza albo został w localStorage): kalkulator go nie czyta,
  // zostaje widoczny tylko po to, żeby dało się go usunąć ✕.
  return BROSZURY_LEGACY_SECTION_TITLE;
}

/** Podnagłówek „{FORMAT} · {N} STRON" klucza cennika Broszur; "" dla innych. */
export function getBroszurySubgroupTitle(key: string): string {
  const parsed = parseBroszuryKey(key);
  if (!parsed) return "";
  return `${BROSZURY_FORMAT_LABELS[parsed.format]} · ${formatBroszuryPages(parsed.pages).toUpperCase()}`;
}

type DyplomyFormatGroup = "A5" | "A4" | "A3" | "FLAT" | "OTHER";

const DYPLOMY_FORMAT_RANK: Record<DyplomyFormatGroup, number> = {
  A5: 0,
  A4: 1,
  A3: 2,
  FLAT: 3,
  OTHER: 4,
};

function dyplomyFormatToken(raw: string): DyplomyFormatGroup | null {
  const m = /^a([345])$/i.exec(raw.trim());
  return m ? (`A${m[1]}` as DyplomyFormatGroup) : null;
}

/**
 * Poziom 1 nagłówka Dyplomów/Dyplomów Eko (format) dla jednego klucza.
 * Kolejność źródeł (D-201, panel klientki): (1) materialSizeOptions wariantu
 * ("Dodaj wariant", tabela papieru) przez parseDyplomyPaperOption; (2) format
 * wprost w kluczu (dyplomy-papier-a4-/-a5-, dyplomy-eko-A5/A4/A3-qty-); (3)
 * token a3/a4/a5 w prefiksie podgrupy albo w jej etykiecie (custom bez
 * materialSizeOptions, np. nazwa podgrupy "A4 ręcznie"); (4) płaski próg
 * dyplomy-qty-N → FLAT (stary cennik, D-111: działa tylko gdy formatowi
 * brakuje tabeli papieru); (5) nic nie pasuje → OTHER ("INNE").
 *
 * Exported for unit tests only.
 */
export function resolveDyplomyFormatGroup(categoryId: string, key: string): DyplomyFormatGroup {
  const variant = getVariantDefinitions().find((v) => v.key === key);
  const option = variant?.materialSizeOptions?.[0];
  if (option) {
    const parsed = parseDyplomyPaperOption(option);
    if (parsed) return parsed.format;
    const sizeToken = dyplomyFormatToken(option.size || "");
    if (sizeToken) return sizeToken;
  }

  const papierMatch = key.match(/^dyplomy-papier-(a4|a5)-/);
  if (papierMatch) return papierMatch[1].toUpperCase() as DyplomyFormatGroup;

  const ekoMatch = key.match(/^dyplomy-eko-(A5|A4|A3)-qty-/);
  if (ekoMatch) return ekoMatch[1] as DyplomyFormatGroup;

  const customLabel = variant?.subgroupLabel ?? getCustomSubgroupLabel(categoryId, key) ?? "";
  const prefixSource = variant?.subcategoryPrefix ?? "";
  const tokenSource = `${key} ${prefixSource} ${customLabel}`.toLowerCase();
  const tokenMatch = tokenSource.match(/\ba([345])\b/);
  if (tokenMatch) return `A${tokenMatch[1]}` as DyplomyFormatGroup;

  if (/^dyplomy-qty-\d+$/.test(key)) return "FLAT";

  return "OTHER";
}

/** Tytuł nagłówka poziomu 1 dla danej grupy formatu. */
function dyplomyFormatSectionTitle(categoryId: string, group: DyplomyFormatGroup): string {
  if (group === "FLAT") {
    return "STARY CENNIK PŁASKI – używany tylko, gdy dla formatu nie ma tabeli papieru";
  }
  if (group === "OTHER") return "INNE";
  return categoryId === "dyplomy-eko" ? `DYPLOMY EKONOMICZNE ${group}` : `DYPLOMY ${group}`;
}

/**
 * Poziom 2 nagłówka (papier) — "" gdy brak podnagłówka (płaskie progi, bez
 * materiału). Te same tokeny co Vouchery (detectMaterialToken), żeby
 * "KREDA 250G"/"SATYNA …"/"MODIGLIANI" było rozpoznawane identycznie w obu
 * kategoriach. Exported for unit tests only.
 */
export function resolveDyplomyPaperSubtitle(categoryId: string, key: string): string {
  const variant = getVariantDefinitions().find((v) => v.key === key);
  const option = variant?.materialSizeOptions?.[0];
  if (option) {
    const parsed = parseDyplomyPaperOption(option);
    if (parsed) return `KREDA ${parsed.gramatura}G (TABELA CEN PAPIERU)`;
    const token = detectMaterialToken(option.material ?? "");
    if (token) return `${token} (TABELA CEN PAPIERU)`;
  }

  const papierMatch = key.match(/^dyplomy-papier-(?:a4|a5)-kreda-(\d+)-/);
  if (papierMatch) return `KREDA ${papierMatch[1]}G (TABELA CEN PAPIERU)`;

  if (/^dyplomy-eko-(?:A5|A4|A3)-qty-\d+$/.test(key)) return "";
  if (/^dyplomy-qty-\d+$/.test(key)) return "";

  const prefixSource = variant?.subcategoryPrefix ?? "";
  const fromPrefix = detectMaterialToken(prefixSource);
  if (fromPrefix) return fromPrefix;

  const customLabel = variant?.subgroupLabel || getCustomSubgroupLabel(categoryId, key);
  if (customLabel) {
    const fromLabel = detectMaterialToken(customLabel);
    return fromLabel ?? customLabel.toUpperCase();
  }

  return "";
}

const DYPLOMY_PAPER_RANK: Record<string, number> = { KREDA: 0, SATYNA: 1, MODIGLIANI: 2 };

function dyplomyPaperRank(subtitle: string): number {
  if (subtitle === "") return -1;
  if (subtitle.startsWith("KREDA")) return DYPLOMY_PAPER_RANK.KREDA;
  if (subtitle.startsWith("SATYNA")) return DYPLOMY_PAPER_RANK.SATYNA;
  if (subtitle.startsWith("MODIGLIANI")) return DYPLOMY_PAPER_RANK.MODIGLIANI;
  return 3;
}

function dyplomyGramaturaOf(subtitle: string): number {
  const m = subtitle.match(/(\d+)G/);
  return m ? Number.parseInt(m[1], 10) : Number.POSITIVE_INFINITY;
}

function dyplomyQtyOf(key: string): number {
  const tierMatch = key.match(/^dyplomy-papier-(?:a4|a5)-kreda-\d+-(\d+)/);
  if (tierMatch) return Number.parseInt(tierMatch[1], 10);
  const flatMatch = key.match(/^(?:dyplomy-qty|dyplomy-eko-(?:A5|A4|A3)-qty)-(\d+)$/);
  if (flatMatch) return Number.parseInt(flatMatch[1], 10);
  const genericMatch = key.match(/-(\d+)$/);
  return genericMatch ? Number.parseInt(genericMatch[1], 10) : Number.POSITIVE_INFINITY;
}

/** Sortowanie Dyplomów/Dyplomów Eko: format → papier → gramatura → próg ilości. */
function sortDyplomyKeysByFormatAndPaper(categoryId: string, keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const fa = DYPLOMY_FORMAT_RANK[resolveDyplomyFormatGroup(categoryId, a)];
    const fb = DYPLOMY_FORMAT_RANK[resolveDyplomyFormatGroup(categoryId, b)];
    if (fa !== fb) return fa - fb;

    const pa = resolveDyplomyPaperSubtitle(categoryId, a);
    const pb = resolveDyplomyPaperSubtitle(categoryId, b);
    const ra = dyplomyPaperRank(pa);
    const rb = dyplomyPaperRank(pb);
    if (ra !== rb) return ra - rb;

    const ga = dyplomyGramaturaOf(pa);
    const gb = dyplomyGramaturaOf(pb);
    if (ga !== gb) return ga - gb;

    const qa = dyplomyQtyOf(a);
    const qb = dyplomyQtyOf(b);
    if (qa !== qb) return qa - qb;

    return a.localeCompare(b, "pl");
  });
}

/** Poziom 2 (podnagłówek papieru) w tabeli Ustawień — "" = brak podnagłówka. */
function getDyplomySubgroupTitle(categoryId: string, key: string): string {
  return resolveDyplomyPaperSubtitle(categoryId, key);
}

function getZaproszeniaMaterialTitle(key: string): string {
  const szt = parseZaproszeniaSztKey(key);
  if (szt) {
    return `ZAPROSZENIA ZA SZTUKĘ — ${ZAPROSZENIA_SZT_MATERIAL_LABELS[szt.material].toUpperCase()}`;
  }
  const m = key.match(
    /^zaproszenia-(satyna-)?(a6|a5|dl)-(single|double)-(normal|skladane|folded)-\d+$/
  );
  if (!m) return "ZAPROSZENIA";
  return m[1] ? "ZAPROSZENIA SATYNA" : "ZAPROSZENIA KREDA";
}

function getZaproszeniaSubgroupTitle(key: string): string {
  const szt = parseZaproszeniaSztKey(key);
  if (szt) {
    return `${ZAPROSZENIA_SZT_FORMAT_LABELS[szt.format].toUpperCase()} ${szt.sides === "single" ? "JEDNOSTRONNE" : "DWUSTRONNE"}`;
  }
  const m = key.match(
    /^zaproszenia-(satyna-)?(a6|a5|dl)-(single|double)-(normal|skladane|folded)-\d+$/
  );
  if (!m) return "";

  const formatLabel = m[2].toUpperCase();
  const sidesLabel = m[3] === "single" ? "JEDNOSTRONNE" : "DWUSTRONNE";
  const foldLabel = m[4] === "skladane" || m[4] === "folded" ? "SKŁADANE" : "BEZ SKŁADANIA";
  return `${formatLabel} ${sidesLabel} ${foldLabel}`;
}

function getUlotkiSectionTitle(key: string): string {
  const m = key.match(/^ulotki-(jed|dwu)-([a-z0-9]+)-\d+$/);
  if (!m) return "ULOTKI";

  const sideLabel = m[1] === "jed" ? "JEDNOSTRONNE" : "DWUSTRONNE";
  const formatLabel = m[2].toUpperCase();
  return `ULOTKI ${sideLabel} ${formatLabel}`;
}

/**
 * Poziom 1 (dwie grupy, decyzja Karola 2026-12-09): Z OPRAWĄ / BEZ OPRAWY.
 * "Własny rozmiar"/"cena za m²" to podgrupy WEWNĄTRZ tych dwóch nagłówków
 * (poziom 2, zob. getCanvasSizeSubgroupTitle) — nie osobne top-level sekcje.
 */
function getCanvasSectionTitle(key: string): string {
  if (key.startsWith("canvas-framed-")) return "CANVAS Z OPRAWĄ";
  if (key.startsWith("canvas-unframed-") || key === "canvas-m2-unframed") {
    return "CANVAS BEZ OPRAWY";
  }
  return "CANVAS / PŁÓTNO";
}

/** Poziom 2: "Rozmiary" (statyczne + dynamiczne) albo "Własny rozmiar…". */
function getCanvasSizeSubgroupTitle(key: string): string {
  if (key.startsWith("canvas-framed-custom-")) {
    return "WŁASNY ROZMIAR (CENA ZA M² I ZA CMB RAMKI)";
  }
  if (key === "canvas-m2-unframed" || key.startsWith("canvas-unframed-custom-")) {
    return "WŁASNY ROZMIAR – CENA ZA M²";
  }
  if (key.startsWith("canvas-framed-") || key.startsWith("canvas-unframed-")) {
    return "ROZMIARY";
  }
  return "";
}

function getArtykulySectionTitle(key: string): string {
  if (key.startsWith("artykuly-koperta-")) return "KOPERTY";
  if (key.startsWith("artykuly-teczka-")) return "TECZKI";
  if (key.startsWith("artykuly-skoroszyt-")) return "SKOROSZYTY";
  if (key.startsWith("artykuly-segregator-")) return "SEGREGATORY";
  if (key.startsWith("artykuly-koszulka-")) return "KOSZULKI NA DOKUMENTY";
  if (key.startsWith("artykuly-papier-")) return "PAPIER";
  if (key.startsWith("artykuly-dugopis") || key.startsWith("artykuly-olowek"))
    return "ARTYKUŁY PIŚMIENNICZE";
  if (key.startsWith("artykuly-pendrive-")) return "PENDRIVE'Y";
  if (key.startsWith("artykuly-pudelko-")) return "PUDEŁKA PAKOWE";
  if (key.startsWith("artykuly-plyty-")) return "PŁYTY CD / DVD";
  return "ARTYKUŁY BIUROWE";
}

export function getUslugiSectionTitle(key: string): string {
  if (key === "uslugi-formatowanie" || key.startsWith("uslugi-archiwizacja-")) {
    return "FORMATOWANIE I ARCHIWIZACJA";
  }

  if (key.startsWith("uslugi-scalanie-")) {
    return "SCALANIE I PRZETWARZANIE PLIKÓW";
  }

  if (
    key.startsWith("uslugi-poprawki-graficzne") ||
    key.startsWith("uslugi-grafika-") ||
    key.startsWith("uslugi-pakiet-") ||
    key.startsWith("uslugi-social-media-")
  ) {
    return "USŁUGI GRAFICZNE I PAKIETY";
  }

  return "USŁUGI";
}

function keyMatchesCategory(key: string, category: PriceCategory): boolean {
  if (category.prefixes.some((prefix) => key.startsWith(prefix))) return true;

  const customPrefixes = Object.keys(customPriceSubgroups[category.id] ?? Object.create(null));
  return customPrefixes.some((prefix) => key.startsWith(prefix));
}

export function getRenderedCategories(prices: PriceMap): PriceCategory[] {
  const categories = [...BASE_PRICE_CATEGORIES];
  const matchedKeys = new Set<string>();

  categories.forEach((category) => {
    Object.keys(prices).forEach((key) => {
      if (keyMatchesCategory(key, category)) {
        matchedKeys.add(key);
      }
    });
  });

  const unmatchedKeys = Object.keys(prices).filter(
    (key) => !matchedKeys.has(key) && !isTombstoneKey(key)
  );
  if (unmatchedKeys.length > 0) {
    categories.push({
      id: "inne",
      label: "Pozostałe",
      icon: "🧩",
      prefixes: unmatchedKeys,
      description: "Klucze, które nie pasują do żadnej z głównych kategorii.",
      newKeyPrefix: "inne-",
    });
  }

  return categories;
}

function getAddableCategories(): PriceCategory[] {
  // "modifiers" (Dopłaty globalne) wyłączone celowo: generyczny "Dodaj
  // wariant" potrafi zapisać nowy klucz modifier-xxx, ale żaden kalkulator
  // nie czyta dynamicznie nazwanych kluczy modifier-* (każda dopłata jest
  // na stałe wpisana w kodzie kategorii, która jej używa) — dodany tu wiersz
  // byłby martwą liczbą bez żadnego efektu. Istniejące dopłaty (express/
  // satyna/modigliani) nadal edytowalne na zwykłej liście cen tej kategorii.
  return BASE_PRICE_CATEGORIES.filter(
    (category) => category.id !== "inne" && category.id !== "modifiers"
  );
}

// Picker dopłat globalnych pokazuje WYŁĄCZNIE kategorie, które realnie wołają
// applySurcharges (H15/ZD-14). Dopłata przypisana do kategorii spoza tego
// zbioru (np. Artykuły, Usługi, Koperty) nic by nie zrobiła — nie wolno jej
// tam przypisać. Wariantowy picker „Dodaj wariant/materiał" używa nadal
// pełnego getAddableCategories().
function getSurchargeAddableCategories(): PriceCategory[] {
  return getAddableCategories().filter((category) => categoryAppliesSurcharges(category.id));
}

const CAD_SETTINGS_ORDER: string[] = [
  // Kolorowe formatowe
  "druk-cad-kolor-fmt-a3",
  "druk-cad-kolor-fmt-a2",
  "druk-cad-kolor-fmt-a1",
  "druk-cad-kolor-fmt-a1plus",
  "druk-cad-kolor-fmt-a0",
  "druk-cad-kolor-fmt-a0plus",
  "druk-cad-kolor-fmt-mb1067",
  // Kolorowe nieformatowe (mb)
  "druk-cad-kolor-mb-a3",
  "druk-cad-kolor-mb-a2",
  "druk-cad-kolor-mb-a1",
  "druk-cad-kolor-mb-a1plus",
  "druk-cad-kolor-mb-a0",
  "druk-cad-kolor-mb-a0plus",
  "druk-cad-kolor-mb-mb1067",
  // Czarno-białe formatowe
  "druk-cad-bw-fmt-a3",
  "druk-cad-bw-fmt-a2",
  "druk-cad-bw-fmt-a1",
  "druk-cad-bw-fmt-a1plus",
  "druk-cad-bw-fmt-a0",
  "druk-cad-bw-fmt-a0plus",
  "druk-cad-bw-fmt-mb1067",
  // Czarno-białe nieformatowe (mb)
  "druk-cad-bw-mb-a3",
  "druk-cad-bw-mb-a2",
  "druk-cad-bw-mb-a1",
  "druk-cad-bw-mb-a1plus",
  "druk-cad-bw-mb-a0",
  "druk-cad-bw-mb-a0plus",
  "druk-cad-bw-mb-mb1067",
  // Składanie
  "cad-fold-a0plus",
  "cad-fold-a0",
  "cad-fold-a1plus",
  "cad-fold-a1",
  "cad-fold-a2",
  "cad-fold-a3",
  "cad-fold-a3l",
  "cad-klient-skladanie",
  "cad-nieformatowe-skladanie",
  "cad-paski-wzmacniajace",
  "cad-skanowanie",
];

const CAD_SETTINGS_ORDER_INDEX = new Map<string, number>(
  CAD_SETTINGS_ORDER.map((key, idx) => [key, idx])
);

/**
 * Sortowanie kluczy CAD wg stałej listy `CAD_SETTINGS_ORDER`. KLUCZOWY
 * inwariant dla sekcji „Pozycje bez zakładki" (unrenderedPriceKeys.ts):
 * ranguje wg indeksu, ale NIGDY nie dropuje kluczy spoza listy (fallback
 * localeCompare) — inaczej żywy dynamiczny format CAD trafiłby do zbioru
 * „nierenderowanych" i dostał przycisk usuń.
 *
 * Exported for unit tests only.
 */
export function sortCadCategoryKeys(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const ai = CAD_SETTINGS_ORDER_INDEX.get(a);
    const bi = CAD_SETTINGS_ORDER_INDEX.get(b);

    if (ai != null && bi != null) return ai - bi;
    if (ai != null) return -1;
    if (bi != null) return 1;
    return a.localeCompare(b, "pl");
  });
}

function getNumericStartFromKey(key: string): number {
  const m = key.match(/-(\d+)(?:-|\+|szt|str)?/i);
  return m ? Number.parseInt(m[1], 10) : Number.POSITIVE_INFINITY;
}

function sortDrukA4A3CategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key.startsWith("druk-bw-a4-")) return 0;
    if (key.startsWith("druk-kolor-a4-")) return 1;
    if (key.startsWith("druk-bw-a3-")) return 2;
    if (key.startsWith("druk-kolor-a3-")) return 3;
    if (key.startsWith("skan-auto-")) return 4;
    if (key.startsWith("skan-reczne-")) return 5;
    if (key === "druk-email") return 6;
    if (key === "druk-label-sticker") return 7;
    if (key === "druk-koszulka") return 8;
    if (key === "modifier-druk-zadruk25") return 9;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    const na = getNumericStartFromKey(a);
    const nb = getNumericStartFromKey(b);
    if (na !== nb) return na - nb;

    return a.localeCompare(b, "pl");
  });
}

/** KREDA pierwsza, inne materiały alfabetycznie, INNE MATERIAŁY na końcu. */
function voucheryMaterialWeight(material: string): number {
  if (material === "KREDA") return 0;
  if (material === "INNE MATERIAŁY") return 2;
  return 1;
}

/** Bazowe jednostronne/dwustronne przed podgrupami custom tego samego materiału. */
function voucherySubgroupWeight(key: string): number {
  if (!VOUCHERY_BASE_KEY_RE.test(key)) return 2;
  return key.endsWith("-jed") ? 0 : 1;
}

function voucheryQtyFromKey(key: string): number {
  const base = key.match(/^vouchery-(\d+)-(jed|dwu)$/);
  if (base) return Number.parseInt(base[1], 10);
  const tail = key.match(/-(\d+)$/);
  return tail ? Number.parseInt(tail[1], 10) : Number.POSITIVE_INFINITY;
}

function sortVoucheryCategoryKeys(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const ca = resolveVoucheryKeyContext(a);
    const cb = resolveVoucheryKeyContext(b);

    if (ca.material !== cb.material) {
      const wa = voucheryMaterialWeight(ca.material);
      const wb = voucheryMaterialWeight(cb.material);
      if (wa !== wb) return wa - wb;
      return ca.material.localeCompare(cb.material, "pl");
    }

    const sa = voucherySubgroupWeight(a);
    const sb = voucherySubgroupWeight(b);
    if (sa !== sb) return sa - sb;

    // Dwie różne podgrupy custom tego samego materiału (np. "Satyna 300g
    // jednostronna" vs "...dwustronna") nie mogą przeplatać się mimo
    // wspólnej wagi (2) — grupujemy je po własnym podtytule.
    if (sa === 2 && ca.subgroupTitle !== cb.subgroupTitle) {
      return ca.subgroupTitle.localeCompare(cb.subgroupTitle, "pl");
    }

    const qa = voucheryQtyFromKey(a);
    const qb = voucheryQtyFromKey(b);
    if (qa !== qb) return qa - qb;

    return a.localeCompare(b, "pl");
  });
}

function sortDyplomyCategoryKeys(keys: string[]): string[] {
  return sortDyplomyKeysByFormatAndPaper("dyplomy", keys);
}

function sortDyplomyEkoCategoryKeys(keys: string[]): string[] {
  return sortDyplomyKeysByFormatAndPaper("dyplomy-eko", keys);
}

function sortUlotkiCategoryKeys(keys: string[]): string[] {
  const formatRank: Record<string, number> = { a6: 0, a5: 1, dl: 2, a4: 3 };

  const parse = (key: string) => {
    const m = key.match(/^ulotki-(jed|dwu)-([a-z0-9]+)-(\d+)$/);
    if (m) {
      return {
        side: m[1] === "jed" ? 0 : 1,
        format: formatRank[m[2]] ?? 99,
        qty: Number.parseInt(m[3], 10),
        raw: key,
      };
    }

    // Niestandardowy klucz (np. nowa, niezależna podkategoria dodana w
    // Ustawieniach) — nie pasuje do natywnego wzorca jed/dwu-a6/a5/dl, ale
    // buildQuantityKey("ulotki", ...) zawsze kończy klucz na "-{ilość}", więc
    // ilość da się wyciągnąć tak samo. Bez tego wszystkie nowe podkategorie
    // dostawały qty=Infinity i sortowały się alfabetycznie po kluczu, nie
    // po ilości (np. "-100" przed "-50").
    const qtyMatch = key.match(/-(\d+)$/);
    return {
      side: 99,
      format: 99,
      qty: qtyMatch ? Number.parseInt(qtyMatch[1], 10) : Number.POSITIVE_INFINITY,
      raw: key,
    };
  };

  return [...keys].sort((a, b) => {
    const pa = parse(a);
    const pb = parse(b);
    if (pa.side !== pb.side) return pa.side - pb.side;
    if (pa.format !== pb.format) return pa.format - pb.format;
    if (pa.qty !== pb.qty) return pa.qty - pb.qty;
    return pa.raw.localeCompare(pb.raw, "pl");
  });
}

function sortCanvasCategoryKeys(keys: string[]): string[] {
  // Rozmiary PRZED "własny rozmiar"/"cena za m²" (poziom 2 w renderTable) —
  // dawniej custom miał rangę 0 (przed rozmiarami), co nie odpowiadało
  // kolejności widocznej klientce w tabeli.
  const typeRank = (key: string): number => {
    if (key.startsWith("canvas-framed-custom-")) return 1;
    if (key.startsWith("canvas-framed-")) return 0;
    if (key.startsWith("canvas-unframed-custom-")) return 3;
    if (key.startsWith("canvas-unframed-")) return 2;
    if (key === "canvas-m2-unframed") return 4;
    return 5;
  };

  const sizeArea = (key: string): number => {
    // Statyczny rozmiar: "canvas-framed-50x30". Dynamiczny (kreator/"Dodaj
    // materiał"): "canvas-framed-60x40-1+" — sufiks progu (buildTierSuffix)
    // dopisany na końcu, więc WxH trzeba wyciągnąć bez wymagania końca
    // stringa, inaczej dynamiczne rozmiary dostają Infinity i spadają na
    // koniec grupy niezależnie od rzeczywistego rozmiaru.
    const m = key.match(/^canvas-(?:framed|unframed)-(\d+)x(\d+)(?:-.+)?$/);
    if (!m) return Number.POSITIVE_INFINITY; // custom albo m2
    return Number.parseInt(m[1], 10) * Number.parseInt(m[2], 10);
  };

  return [...keys].sort((a, b) => {
    const ta = typeRank(a);
    const tb = typeRank(b);
    if (ta !== tb) return ta - tb;

    const sa = sizeArea(a);
    const sb = sizeArea(b);
    if (sa !== sb) return sa - sb;

    return a.localeCompare(b, "pl");
  });
}

function sortWizytowkiCategoryKeys(keys: string[]): string[] {
  // DELUXE to osobne, jednoznaczne rangi PO 6 natywnych grupach (none/matt_gloss/
  // softtouch × 85x55/90x50) — `-softtouch-` (z myślnikami) nie matchuje DELUXE
  // (podkreślniki: "deluxe_uv3d_softtouch"), więc bez tego rozdzielenia obie
  // opcje DELUXE dostawały tę samą rangę 3 i przeplatały się czysto po ilości.
  const laminatRank = (key: string): number => {
    if (key.includes("-none-")) return 0;
    if (key.includes("-matt_gloss-")) return 1;
    if (key.includes("-softtouch-")) return 2;
    if (key.startsWith(deluxeStoragePrefix("uv3d_softtouch"))) return 3;
    if (key.startsWith(deluxeStoragePrefix("uv3d_gold_softtouch"))) return 4;
    return 5; // klucze custom (poza DELUXE/natywnymi) — po wszystkich znanych grupach
  };

  const formatRank = (key: string): number => {
    if (key.includes("-85x55-")) return 0;
    if (key.includes("-90x50-")) return 1;
    return 2;
  };

  const qtyFromKey = (key: string): number => {
    const m = key.match(/^wizytowki-.*-(\d+)szt$/);
    return m ? Number.parseInt(m[1], 10) : Number.POSITIVE_INFINITY;
  };

  return [...keys].sort((a, b) => {
    const la = laminatRank(a);
    const lb = laminatRank(b);
    if (la !== lb) return la - lb;

    // Klucze custom (rank 5): grupowane po właścicielskim prefiksie podgrupy,
    // żeby dwie różne podgrupy nie przeplatały się mimo wspólnej rangi.
    if (la === 5) {
      const oa =
        resolveOwningSubgroupPrefix(Object.keys(customPriceSubgroups["wizytowki"] ?? {}), a) ?? a;
      const ob =
        resolveOwningSubgroupPrefix(Object.keys(customPriceSubgroups["wizytowki"] ?? {}), b) ?? b;
      if (oa !== ob) return oa.localeCompare(ob, "pl");
    }

    const fa = formatRank(a);
    const fb = formatRank(b);
    if (fa !== fb) return fa - fb;

    const qa = qtyFromKey(a);
    const qb = qtyFromKey(b);
    if (qa !== qb) return qa - qb;

    return a.localeCompare(b, "pl");
  });
}

/** Exported for unit tests only. */
export function sortZaproszeniaCategoryKeys(keys: string[]): string[] {
  const formatRank: Record<string, number> = { a6: 0, a5: 1, dl: 2 };

  const parse = (key: string) => {
    // Cennik za sztukę — po starych kluczach, w kolejności materiał → format → strony.
    const szt = parseZaproszeniaSztKey(key);
    if (szt) {
      return {
        material: 2 + ZAPROSZENIA_SZT_MATERIALS.indexOf(szt.material),
        format: ZAPROSZENIA_SZT_FORMATS.indexOf(szt.format),
        sides: szt.sides === "single" ? 0 : 1,
        folded: 0,
        qty: 1,
        raw: key,
      };
    }
    const m = key.match(
      /^zaproszenia-(satyna-)?(a6|a5|dl)-(single|double)-(normal|skladane|folded)-(\d+)$/
    );
    if (!m) {
      return {
        material: 99,
        format: 99,
        sides: 99,
        folded: 99,
        qty: Number.POSITIVE_INFINITY,
        raw: key,
      };
    }

    return {
      material: m[1] ? 1 : 0,
      format: formatRank[m[2]] ?? 99,
      sides: m[3] === "single" ? 0 : 1,
      folded: m[4] === "normal" ? 0 : 1,
      qty: Number.parseInt(m[5], 10),
      raw: key,
    };
  };

  return [...keys].sort((a, b) => {
    const pa = parse(a);
    const pb = parse(b);
    if (pa.material !== pb.material) return pa.material - pb.material;
    if (pa.format !== pb.format) return pa.format - pb.format;
    if (pa.sides !== pb.sides) return pa.sides - pb.sides;
    if (pa.folded !== pb.folded) return pa.folded - pb.folded;
    if (pa.qty !== pb.qty) return pa.qty - pb.qty;
    return pa.raw.localeCompare(pb.raw, "pl");
  });
}

export function sortLaminowanieCategoryKeys(keys: string[]): string[] {
  const getBindowanieSubgroupRank = (key: string): number => {
    if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-(do20(?:-listwa|-spirala)?)$/)) return 0;
    if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-21-100$/)) return 1;
    if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-100plus$/)) return 2;
    if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do40$/)) return 3;
    if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do80$/)) return 4;
    if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do120$/)) return 5;
    return 99;
  };

  // Początek zakresu wiersza (dla plastiku: liczba kartek, dla metalu: liczba sztuk).
  const getBindowanieQtyStart = (key: string): number => {
    const m = key.match(/^laminowanie-bindowanie-(?:plastik|metal)-(\d+)-\d+-/);
    return m ? Number.parseInt(m[1], 10) : Number.POSITIVE_INFINITY;
  };

  const getBindowanieVariantRank = (key: string): number => {
    if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-do20-listwa$/)) return 0;
    if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-do20-spirala$/)) return 1;
    if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-do20$/)) return 2;
    if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-21-100$/)) return 1;
    if (key.match(/^laminowanie-bindowanie-plastik-\d+-\d+-100plus$/)) return 2;
    if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do40$/)) return 0;
    if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do80$/)) return 1;
    if (key.match(/^laminowanie-bindowanie-metal-\d+-\d+-do120$/)) return 2;
    return 99;
  };

  const groupRank = (key: string): number => {
    if (key.startsWith("laminowanie-a3-")) return 0;
    if (key.startsWith("laminowanie-a4-")) return 1;
    if (key.startsWith("laminowanie-a5-")) return 2;
    if (key.startsWith("laminowanie-a6-")) return 3;
    if (key.startsWith("laminowanie-intro-")) return 4;
    if (key.startsWith("laminowanie-foliowanie-")) return 5;
    if (key.startsWith("laminowanie-bindowanie-")) return 50;
    if (key.startsWith("laminowanie-oprawa-grzbietowa-")) return 7;
    if (key.startsWith("laminowanie-oprawa-kanalowa-")) return 8;
    if (key.startsWith("laminowanie-oprawa-zaciskowa-")) return 9;
    if (
      key.startsWith("laminowanie-oprawa-zbijane-") ||
      key.startsWith("laminowanie-oprawa-skrecane-") ||
      key.startsWith("laminowanie-oprawa-twarda-")
    )
      return 10;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    // Bindowanie: najpierw podkategoria (typ), potem ilość, na końcu wariant
    if (ga === 50) {
      const ta = getBindowanieSubgroupRank(a);
      const tb = getBindowanieSubgroupRank(b);
      if (ta !== tb) return ta - tb;

      const qa = getBindowanieQtyStart(a);
      const qb = getBindowanieQtyStart(b);
      if (qa !== qb) return qa - qb;

      const va = getBindowanieVariantRank(a);
      const vb = getBindowanieVariantRank(b);
      if (va !== vb) return va - vb;
    } else if (ga === 7) {
      // Oprawa grzbietowa: A4 before A3, then by qty (do30 < do60 < do90 < do150)
      const aIsA3 = a.includes("-a3-") ? 1 : 0;
      const bIsA3 = b.includes("-a3-") ? 1 : 0;
      if (aIsA3 !== bIsA3) return aIsA3 - bIsA3;
      const aQty = Number.parseInt((a.match(/-do(\d+)$/) || [])[1] ?? "0", 10);
      const bQty = Number.parseInt((b.match(/-do(\d+)$/) || [])[1] ?? "0", 10);
      if (aQty !== bQty) return aQty - bQty;
    } else {
      const na = getNumericStartFromKey(a);
      const nb = getNumericStartFromKey(b);
      if (na !== nb) return na - nb;
    }

    return a.localeCompare(b, "pl");
  });
}

function getPlakatyRangeStart(key: string): number {
  const m = key.match(/-(\d+)(?:-(\d+)|\+)?$/);
  if (!m) return Number.POSITIVE_INFINITY;
  // Use the second capture group (last number) when present (e.g. "...-170-10" → 10)
  return m[2] !== undefined ? Number.parseInt(m[2], 10) : Number.parseInt(m[1], 10);
}

function getPlakatyFormatSizeRank(key: string): number {
  const suffix = key.split("-").pop() ?? "";
  const sizeRank: Record<string, number> = {
    "297x420": 0,
    "420x594": 1,
    "594x841": 2,
    "610x841": 3,
    "841x1189": 4,
    "914x1292": 5,
    rolka1067: 6,
  };

  const known = sizeRank[suffix];
  if (known != null) return known;

  const numericFallback = suffix.match(/(\d+)/);
  return numericFallback ? Number.parseInt(numericFallback[1], 10) : Number.POSITIVE_INFINITY;
}

function getPlakatyDetailOrder(key: string): number {
  if (key.startsWith("plakaty-format-")) {
    return getPlakatyFormatSizeRank(key);
  }

  return getPlakatyRangeStart(key);
}

/**
 * Klucze `plakaty-maly-canon-*` kategorii plakaty-a4-a3, które kalkulator
 * FAKTYCZNIE sprzedaje — czyli trafiają do `report.migrated` w
 * classifyVariantsIntoProducts (sufiks po subcategoryPrefix jest czystym
 * integerem; D-208 nie zmienia tego, kto jest "sprzedawalny", tylko że
 * ekonomiczne plakaty nie są scalane z innymi wariantami plakatów). Martwe
 * klucze (np. historyczny sufiks "-10-szt" z incydentu A2B) kończą jako
 * needsReview i NIE wchodzą do wyniku.
 */
function getSellableMalyCanonKeys(prices: PriceMap): ReadonlySet<string> {
  const malyCanonVariants = getVariantDefinitions().filter(
    (v) => v.categoryId === "plakaty-a4-a3" && v.key.startsWith("plakaty-maly-canon-")
  );
  if (malyCanonVariants.length === 0) return new Set();

  const report = classifyVariantsIntoProducts(malyCanonVariants, prices);
  const sellable = new Set<string>();
  for (const product of report.migrated) {
    for (const entry of product.entries) sellable.add(entry.key);
  }
  return sellable;
}

/**
 * Wycina ogólne klucze `plakaty-maly-canon-*` (bez jawnego formatu `-A4-/-A3-`)
 * z renderu kategorii `plakaty-a4-a3`, Z WYJĄTKIEM kluczy, które kalkulator
 * faktycznie sprzedaje (`sellableLegacyKeys`, patrz getSellableMalyCanonKeys)
 * — te renderują się pod nagłówkiem swojej podgrupy jak każdy inny klucz.
 * Historycznie (bez 2. argumentu) zapobiegało duplikatom względem starszych
 * kluczy ogólnych; sprzedawalne, ale niewielkie-literą klucze były przez to
 * fałszywie wycinane do „Pozycje bez zakładki" (D-208: to osobna, żywa
 * podgrupa — ma mieć osiągalny przycisk ✕ w swojej zakładce). Klucze
 * NIESPRZEDAWALNE są zmatchowane do kategorii (przez custom-subgroup
 * wariantu), więc po odfiltrowaniu nie trafiają też do „Pozostałe" —
 * renderują się NIGDZIE i bez sekcji „Pozycje bez zakładki"
 * (unrenderedPriceKeys.ts) byłyby nieusuwalne.
 *
 * Exported for unit tests only.
 */
export function filterPlakatyA4A3SettingsKeys(
  keys: string[],
  sellableLegacyKeys: ReadonlySet<string> = new Set()
): string[] {
  return keys.filter((key) => {
    if (!key.startsWith("plakaty-maly-canon-")) {
      return true;
    }

    // Klucz legacy, który kalkulator FAKTYCZNIE sprzedaje (sufiks czysto
    // numeryczny → classifyVariantsIntoProducts migruje go do produktu, patrz
    // getSellableMalyCanonKeys) — renderuje się pod nagłówkiem swojej
    // podgrupy mimo braku wielkiego -A4-/-A3- w kluczu. Martwe klucze (np.
    // sufiks "-10-szt", needsReview) nie trafiają do `sellableLegacyKeys` i
    // nadal lądują w „Pozycje bez zakładki".
    if (sellableLegacyKeys.has(key)) {
      return true;
    }

    // W ustawieniach pokazujemy tylko jawne warianty formatu (A4/A3),
    // aby uniknąć duplikatów względem starszych kluczy ogólnych.
    return /-A[34]-/.test(key);
  });
}

function sortPlakatyCategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key.startsWith("solwent-115g-")) return 0;
    if (key.startsWith("solwent-150g-")) return 1;
    if (key.startsWith("solwent-200g-")) return 2;
    if (
      key.startsWith("solwent-blockout-200g-") ||
      key.startsWith("solwent-blockout200g-") ||
      key.startsWith("plakaty-blockout200g-")
    )
      return 3;
    if (key.startsWith("plakaty-format-120g-formatowe-")) return 4;
    if (key.startsWith("plakaty-format-120g-nieformatowe-")) return 5;
    if (key.startsWith("plakaty-format-260g-satyna-formatowe-")) return 6;
    if (key.startsWith("plakaty-format-260g-satyna-nieformatowe-")) return 7;
    if (key.startsWith("plakaty-format-180g-pp-formatowe-")) return 8;
    if (key.startsWith("plakaty-format-180g-pp-nieformatowe-")) return 9;
    if (key.startsWith("plakaty-maly-canon-margin-170-")) return 10;
    if (key.startsWith("plakaty-maly-canon-margin-200-")) return 11;
    if (key.startsWith("plakaty-maly-canon-no-margin-170-")) return 12;
    if (key.startsWith("plakaty-maly-canon-no-margin-200-")) return 13;
    if (key.startsWith("plakaty-duzy-canon-a4-170-kreda-130-170-")) return 14;
    if (key.startsWith("plakaty-duzy-canon-a3-170-kreda-130-170-")) return 15;
    if (key.startsWith("plakaty-duzy-canon-a4-200-kreda-200-")) return 16;
    if (key.startsWith("plakaty-duzy-canon-a3-200-kreda-200-")) return 17;
    if (key.startsWith("plakaty-duzy-canon-a4-200-satyna-200-")) return 18;
    if (key.startsWith("plakaty-duzy-canon-a3-200-satyna-200-")) return 19;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    const na = getPlakatyDetailOrder(a);
    const nb = getPlakatyDetailOrder(b);
    if (na !== nb) return na - nb;

    return a.localeCompare(b, "pl");
  });
}

function sortBannerCategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key.startsWith("banner-powlekany-")) return 0;
    if (key.startsWith("banner-blockout-")) return 1;
    if (key === "banner-oczkowanie") return 2;
    if (key === "banner-express") return 3;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    const na = getNumericStartFromKey(a);
    const nb = getNumericStartFromKey(b);
    if (na !== nb) return na - nb;

    return a.localeCompare(b, "pl");
  });
}

function sortRollupCategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key.startsWith("rollup-85x200-")) return 0;
    if (key.startsWith("rollup-100x200-")) return 1;
    if (key.startsWith("rollup-120x200-")) return 2;
    if (key.startsWith("rollup-150x200-")) return 3;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    const na = getNumericStartFromKey(a);
    const nb = getNumericStartFromKey(b);
    if (na !== nb) return na - nb;

    return a.localeCompare(b, "pl");
  });
}

function sortFoliaSzronionaCategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key.startsWith("folia-szroniona-owv-wydruk-")) return 0;
    if (key.startsWith("folia-szroniona-wydruk-")) return 1;
    if (key.startsWith("folia-szroniona-owv-oklejanie-")) return 2;
    if (key.startsWith("folia-szroniona-oklejanie-")) return 3;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    const na = getNumericStartFromKey(a);
    const nb = getNumericStartFromKey(b);
    if (na !== nb) return na - nb;

    return a.localeCompare(b, "pl");
  });
}

function sortWycinanieFoliiCategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key.startsWith("wycinanie-folii-kolorowa")) return 0;
    if (key.startsWith("wycinanie-folii-zloto-srebro")) return 1;
    if (key === "wycinanie-folii-express") return 2;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    const na = getNumericStartFromKey(a);
    const nb = getNumericStartFromKey(b);
    if (na !== nb) return na - nb;

    return a.localeCompare(b, "pl");
  });
}

function sortWlepkiCategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key.startsWith("wlepki-obrys-folia-")) return 0;
    if (key.startsWith("wlepki-polipropylen-")) return 1;
    if (key.startsWith("wlepki-standard-folia-")) return 2;
    if (key.startsWith("wlepki-szt-papier-sra3-")) return 3;
    if (key.startsWith("wlepki-szt-folia-sra3-")) return 4;
    if (key.startsWith("wlepki-szt-plotowane-papier-")) return 5;
    if (key.startsWith("wlepki-szt-plotowane-folia-")) return 6;
    if (key.startsWith("wlepki-grupa-")) return 7;
    if (key.startsWith("wlepki-szt-tabela-")) return 8;
    if (key.startsWith("wlepki-modifier-")) return 99;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    const na = getNumericStartFromKey(a);
    const nb = getNumericStartFromKey(b);
    if (na !== nb) return na - nb;

    return a.localeCompare(b, "pl");
  });
}

function sortArtykulyCategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key.startsWith("artykuly-koperta-")) return 0;
    if (key.startsWith("artykuly-teczka-")) return 1;
    if (key.startsWith("artykuly-skoroszyt-")) return 2;
    if (key.startsWith("artykuly-segregator-")) return 3;
    if (key.startsWith("artykuly-koszulka-")) return 4;
    if (key.startsWith("artykuly-papier-")) return 5;
    if (key.startsWith("artykuly-dugopis") || key.startsWith("artykuly-olowek")) return 6;
    if (key.startsWith("artykuly-pendrive-")) return 7;
    if (key.startsWith("artykuly-pudelko-")) return 8;
    if (key.startsWith("artykuly-plyty-")) return 9;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;
    return a.localeCompare(b, "pl");
  });
}

export function sortUslugiCategoryKeys(keys: string[]): string[] {
  const groupRank = (key: string): number => {
    if (key === "uslugi-formatowanie" || key.startsWith("uslugi-archiwizacja-")) return 0;
    if (key.startsWith("uslugi-scalanie-")) return 1;
    if (
      key.startsWith("uslugi-poprawki-graficzne") ||
      key.startsWith("uslugi-grafika-") ||
      key.startsWith("uslugi-pakiet-") ||
      key.startsWith("uslugi-social-media-")
    )
      return 2;
    return 99;
  };

  return [...keys].sort((a, b) => {
    const ga = groupRank(a);
    const gb = groupRank(b);
    if (ga !== gb) return ga - gb;

    if (ga === 1) {
      const scalanieRank = (key: string): number => {
        if (key === "uslugi-scalanie-1-9") return 0;
        if (key === "uslugi-scalanie-9-19") return 1;
        if (key === "uslugi-scalanie-20+") return 2;
        return 99;
      };

      const sa = scalanieRank(a);
      const sb = scalanieRank(b);
      if (sa !== sb) return sa - sb;
    }

    return a.localeCompare(b, "pl");
  });
}

/**
 * Kolejność (D-218): papier → format → strony → nakład; potem podgrupy
 * custom; nierozpoznane klucze Broszur („stare klucze") na końcu.
 * Exported for unit tests only.
 */
export function sortBroszuryKatalogiCategoryKeys(keys: string[]): string[] {
  const rank = (key: string): number[] => {
    const p = parseBroszuryKey(key);
    if (p) {
      return [
        0,
        BROSZURY_PAPERS.indexOf(p.paper),
        BROSZURY_FORMATS.indexOf(p.format),
        p.pages,
        p.qty,
      ];
    }
    return [getCustomSubgroupLabel("broszury-katalogi", key) ? 1 : 2, 0, 0, 0, 0];
  };

  return [...keys].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) {
      if (ra[i] !== rb[i]) return ra[i] - rb[i];
    }
    return a.localeCompare(b, "pl", { numeric: true });
  });
}

export function getCategoryKeys(prices: PriceMap, category: PriceCategory): string[] {
  if (category.id === "inne") {
    return Object.keys(prices)
      .filter((key) => category.prefixes.includes(key))
      .sort();
  }

  const keys = Object.keys(prices).filter((key) => keyMatchesCategory(key, category));
  if (category.id === "druk-a4-a3") {
    return sortDrukA4A3CategoryKeys(keys);
  }

  if (category.id === "druk-cad") {
    return sortCadCategoryKeys(keys);
  }

  if (category.id === "vouchery") {
    return sortVoucheryCategoryKeys(keys);
  }

  if (category.id === "dyplomy") {
    return sortDyplomyCategoryKeys(keys);
  }

  if (category.id === "dyplomy-eko") {
    return sortDyplomyEkoCategoryKeys(keys);
  }

  if (category.id === "laminowanie") {
    return sortLaminowanieCategoryKeys(keys);
  }

  if (category.id === "solwent" || category.id === "plakaty-wf") {
    return sortPlakatyCategoryKeys(keys);
  }

  if (category.id === "plakaty-a4-a3") {
    return sortPlakatyCategoryKeys(
      filterPlakatyA4A3SettingsKeys(keys, getSellableMalyCanonKeys(prices))
    );
  }

  if (category.id === "zaproszenia") {
    return sortZaproszeniaCategoryKeys(keys);
  }

  if (category.id === "ulotki") {
    return sortUlotkiCategoryKeys(keys);
  }

  if (category.id === "canvas") {
    return sortCanvasCategoryKeys(keys);
  }

  if (category.id === "wizytowki") {
    return sortWizytowkiCategoryKeys(keys);
  }

  if (category.id === "banner") {
    return sortBannerCategoryKeys(keys);
  }

  if (category.id === "rollup") {
    return sortRollupCategoryKeys(keys);
  }

  if (category.id === "folia") {
    return sortFoliaSzronionaCategoryKeys(keys);
  }

  if (category.id === "wycinanie-folii") {
    return sortWycinanieFoliiCategoryKeys(keys);
  }

  if (category.id === "artykuly") {
    return sortArtykulyCategoryKeys(keys);
  }

  if (category.id === "wlepki") {
    return sortWlepkiCategoryKeys(keys);
  }

  if (category.id === "uslugi") {
    return sortUslugiCategoryKeys(keys);
  }

  if (category.id === "broszury-katalogi") {
    return sortBroszuryKatalogiCategoryKeys(keys);
  }

  return keys.sort();
}

function buildFlatPrices(priceMap: PriceMap): Record<string, number> {
  const flat: Record<string, number> = {};
  for (const [key, value] of Object.entries(priceMap)) {
    if (typeof value === "number" && Number.isFinite(value)) {
      flat[key] = value;
    }
  }
  return flat;
}

export const UstawieniaView: View = {
  id: "ustawienia",
  name: "Ustawienia cen",

  mount(container: HTMLElement, ctx: ViewContext) {
    if (_cleanup) {
      _cleanup();
      _cleanup = null;
    }
    // „Zapisz cennik” kończy się także po wyjściu z widoku, a kontener jest wspólny:
    // stary widok nie może wtedy przerysować zakładek i tabeli nowego (D-253).
    let left = false;
    // Blokada podwójnego kliknięcia "Zapisz cennik" — świeża przy każdym
    // mount(), żeby po powrocie do widoku nikt nie zastał go "zablokowanego".
    const saveGuard = createSingleFlightGuard();
    // Odliczanie 60s po "locked" na #btn-fetch-remote (audyt S3) — czyszczone
    // w _cleanup, żeby nawigacja w trakcie odliczania nie zostawiła interwału.
    let fetchRemoteCooldownTimer: ReturnType<typeof setInterval> | null = null;

    const _badPrices = [...new Set([...getZeroPriceLabels(), ...getZeroPriceDefaults()])];
    if (_badPrices.length > 0) {
      ctx.showToast?.(
        `Uwaga: ${_badPrices.length} pozycji cennika ma cenę 0/null. Sprawdź konfigurację.`,
        "error"
      );
    }

    let prices = loadPrices();

    // Merge legacy localStorage with variants registry (registry takes precedence)
    const _storedVariants = getVariantDefinitions();
    const _legacyLabels = loadPriceLabels();
    const _legacySubgroups = getPriceSubgroups();
    const _variantLabels = variantsToPriceLabels(_storedVariants);
    customPriceLabels = { ..._legacyLabels, ..._variantLabels };
    customPriceSubgroups = mergeVariantSubgroupsIntoRegistry(_legacySubgroups, _storedVariants);

    let renderedCategories = getRenderedCategories(prices);
    let activeCategory = renderedCategories[0]?.id ?? "druk-a4-a3";

    function getActiveCategory(): PriceCategory {
      return (
        renderedCategories.find((category) => category.id === activeCategory) ??
        renderedCategories[0]
      );
    }

    function showStatus(
      message: string,
      tone: "success" | "error" | "pending" = "success",
      persistent = false
    ) {
      const msg = container.querySelector<HTMLElement>("#save-msg");
      if (!msg) return;
      msg.textContent = message;
      msg.dataset.tone = tone;
      msg.style.display = "block";
      if (!persistent) {
        window.setTimeout(() => {
          msg.style.display = "none";
        }, 3200);
      }
    }

    // Zapis lokalny (localStorage/IndexedDB) zawsze kończy się sukcesem, zanim
    // handler btn-save w ogóle spróbuje skontaktować się z GAS — te komunikaty
    // opisują WYŁĄCZNIE stan synchronizacji z arkuszem, nigdy stan zapisu lokalnego.
    // Nie ma automatycznego retry po odzyskaniu połączenia — kolejna próba
    // synchronizacji następuje wyłącznie po ręcznym kliknięciu "Zapisz cennik".
    // Komunikat musi to odzwierciedlać, inaczej obiecuje coś, czego kod nie robi.
    const UNSYNCED_MESSAGE =
      "Zmiany zapisano lokalnie, ale nie zapisano ich w arkuszu. " +
      "Sprawdź połączenie i kliknij „Zapisz cennik”, aby ponowić synchronizację.";
    const CONFLICT_MESSAGE =
      "W arkuszu istnieje nowszy cennik. Twoje zmiany pozostają lokalnie i nie zostały wysłane do arkusza.";

    function showFetchRemoteAction(show: boolean): void {
      const btn = container.querySelector<HTMLButtonElement>("#btn-fetch-remote");
      if (!btn) return;
      btn.style.display = show ? "" : "none";
      if (!show) {
        btn.disabled = false;
        btn.textContent = "📥 Pobierz ceny z arkusza";
      }
    }

    // Bezpieczny odpowiednik #btn-fetch-remote dla stanu "nieznana rewizja":
    // WYŁĄCZNIE GET getRevision, nigdy getState/import/odświeżenie/POST — bez
    // ryzyka dla lokalnych, jeszcze niezapisanych cen (patrz handler poniżej).
    function showRetryRevisionAction(show: boolean): void {
      const btn = container.querySelector<HTMLButtonElement>("#btn-retry-revision");
      if (!btn) return;
      btn.style.display = show ? "" : "none";
      if (!show) {
        btn.disabled = false;
        btn.textContent = "🔄 Spróbuj ponownie pobrać wersję cennika";
      }
    }

    /**
     * Dokłada warianty wskazanej podgrupy do istniejącej listy draftów, żeby
     * licznik "niezsynchronizowane" i tak samo jak dotąd "Zapisz cennik"
     * obejmowały zmiany zrobione poza formularzem "Dodaj wariant"
     * (rename podgrupy, backfill, import). Nie tworzy drugiego mechanizmu —
     * korzysta z tego samego _draftVariantDefs.
     */
    function markDraftFromVariants(
      variants: VariantDefinition[],
      categoryId: string,
      subcategoryPrefix: string
    ): void {
      const touched = variants.filter(
        (v) => v.categoryId === categoryId && v.subcategoryPrefix === subcategoryPrefix
      );
      if (!touched.length) return;
      const touchedKeys = new Set(touched.map((v) => v.key));
      _draftVariantDefs = _draftVariantDefs.filter((d) => !touchedKeys.has(d.key)).concat(touched);
    }

    function markAllVariantsAsDraft(variants: VariantDefinition[]): void {
      const keys = new Set(variants.map((v) => v.key));
      _draftVariantDefs = _draftVariantDefs.filter((d) => !keys.has(d.key)).concat(variants);
    }

    function updateDraftIndicator(): void {
      const el = container.querySelector<HTMLElement>("#draft-indicator");
      if (el)
        el.style.display =
          _draftVariantDefs.length > 0 || readConfigDirtyAt() !== null ? "" : "none";
      updateSyncStatusBlock();
    }

    function updateSyncStatusBlock(): void {
      const root = container.querySelector<HTMLElement>("#sync-status-block");
      if (!root) return;
      const pending = _draftVariantDefs.length;
      // Draft w pamięci ginie po F5; trwały znacznik razdwa_config_dirty_at nie —
      // dopiero suma obu mówi prawdę o tym, czy arkusz zna bieżący stan.
      const dirtyAt = readConfigDirtyAt();
      const isDirty = pending > 0 || dirtyAt !== null;
      const syncedAt = readPricesSyncedAt();
      const lastSync = syncedAt
        ? new Date(syncedAt).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })
        : "—";
      root.classList.toggle("settings-sync-status--dirty", isDirty);
      root.classList.toggle("settings-sync-status--synced", !isDirty);
      const headline = root.querySelector<HTMLElement>(".settings-sync-status-headline");
      const meta = root.querySelector<HTMLElement>(".settings-sync-status-meta");
      const detail = root.querySelector<HTMLElement>(".settings-sync-status-detail");
      if (headline)
        headline.textContent = isDirty ? "Niezapisane zmiany cennika" : "Cennik zsynchronizowany";
      if (meta) meta.textContent = `Ostatnia synchronizacja: ${lastSync}`;
      if (detail) {
        // Ten sam sens niezależnie od tego, czy stan pochodzi z draftu w pamięci
        // (pending > 0), czy wyłącznie z trwałego znacznika po F5 (dirtyAt) —
        // to nie jest wynik porównania z GAS, więc tekst nie sugeruje diffu.
        detail.textContent = isDirty
          ? "Zmiany zostały wprowadzone lokalnie. Aby zapisać je w arkuszu, kliknij „Zapisz cennik”."
          : "Brak nowych zmian z GAS";
      }
    }

    const PRICES_SYNCED_AT_KEY = "razdwa_prices_gas_synced_at";

    function readPricesSyncedAt(): string | null {
      try {
        return localStorage.getItem(PRICES_SYNCED_AT_KEY);
      } catch {
        return null;
      }
    }

    type PricesSyncState = "saving" | "synced" | "unsynced" | "conflict";

    const PRICES_SYNC_UI: Record<PricesSyncState, { icon: string; label: string }> = {
      saving: { icon: "⟳", label: "Zapisywanie…" },
      synced: { icon: "✓", label: "Zsynchronizowano" },
      unsynced: { icon: "⏳", label: "Zapisano lokalnie — oczekuje na sync" },
      conflict: { icon: "⚠", label: "Zapisano lokalnie — konflikt wersji" },
    };

    function renderPricesSync(state: PricesSyncState | null, detail?: string): void {
      const root = container.querySelector<HTMLElement>("#prices-sync");
      if (!root) return;

      if (!state) {
        root.style.display = "none";
        return;
      }

      const ui = PRICES_SYNC_UI[state];
      const labelText =
        (state === "unsynced" || state === "conflict") && detail
          ? `${ui.label}: ${detail}`
          : ui.label;
      root.className = `prices-sync prices-sync--${state}`;
      root.style.display = "";

      const icon = root.querySelector<HTMLElement>(".prices-sync-icon");
      const label = root.querySelector<HTMLElement>(".prices-sync-label");
      const meta = root.querySelector<HTMLElement>(".prices-sync-meta");
      const time = root.querySelector<HTMLElement>(".prices-sync-time");
      if (icon) icon.textContent = ui.icon;
      if (label) label.textContent = labelText;

      const syncedAt = readPricesSyncedAt();
      if (meta) meta.style.display = syncedAt ? "" : "none";
      if (time && syncedAt) time.textContent = new Date(syncedAt).toLocaleString("pl-PL");
    }

    interface PriceFlushIssue {
      key: string;
      label: string;
      input: HTMLInputElement;
    }

    // Stan błędu pola ceny w tabeli (D-237): aria-invalid + ramka + tekst pod
    // polem powiązany aria-describedby. Tekst, nie sam kolor.
    function setPriceFieldError(input: HTMLInputElement, key: string, invalid: boolean): void {
      const hintId = `price-err-${key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
      const existing = input.parentElement?.querySelector<HTMLElement>(".settings-price-error");
      if (!invalid) {
        input.removeAttribute("aria-invalid");
        input.removeAttribute("aria-describedby");
        input.classList.remove("settings-input--error");
        existing?.remove();
        return;
      }
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", hintId);
      input.classList.add("settings-input--error");
      if (!existing) {
        const hint = document.createElement("span");
        hint.className = "settings-price-error";
        hint.id = hintId;
        hint.textContent = "Wpisz liczbę, np. 12,50";
        input.insertAdjacentElement("afterend", hint);
      }
    }

    // Zwraca listę błędnych cen. Przy niepustej liście NIC nie jest zmieniane
    // (ani ceny, ani etykiety) — wywołujący ma przerwać akcję (D-237).
    function flushInputs(excludeKey?: string): PriceFlushIssue[] {
      let variantLabelStaged = false;
      // excludeKey: wiersz właśnie usuwany (✕) — jego cena i etykieta nie są
      // walidowane ani zapisywane, żeby „abc” w usuwanym wierszu nie blokowało
      // usunięcia i klucz nie wracał do prices.
      const rowEls = Array.from(
        container.querySelectorAll<HTMLTableRowElement>("tbody tr[data-key]")
      ).filter((row) => !excludeKey || row.dataset.key !== excludeKey);
      const flushRows = rowEls.map((row) => {
        const input = row.querySelector<HTMLInputElement>("input[data-field='unitPrice']");
        const key = row.dataset.key ?? "";
        const labelText = row
          .querySelector<HTMLInputElement>("input[data-field='label']")
          ?.value.trim();
        return {
          input,
          row: {
            key,
            label: labelText || getPriceLabel(key),
            raw: input?.value ?? "",
            orig: input?.dataset.orig ?? input?.value ?? "",
            disabled: !input || input.disabled,
          } satisfies PriceFlushRow,
        };
      });
      const plan = planPriceFlush(flushRows.map((r) => r.row));
      const errorKeys = new Set(plan.errors.map((e) => e.key));
      flushRows.forEach(({ input, row }) => {
        if (input) setPriceFieldError(input, row.key, errorKeys.has(row.key));
      });
      if (plan.errors.length > 0) {
        return plan.errors.flatMap((e) => {
          const input = flushRows.find((r) => r.row.key === e.key)?.input;
          return input ? [{ key: e.key, label: e.label, input }] : [];
        });
      }
      plan.updates.forEach(({ key, value }) => {
        prices[key] = value;
        const input = flushRows.find((r) => r.row.key === key)?.input;
        // Bez odświeżenia data-orig późniejsze „cofnięcie” do pierwotnego tekstu
        // wyglądałoby na brak zmiany i cicho zostawiło nowszą cenę w prices.
        if (input) input.dataset.orig = input.value.trim();
      });

      rowEls.forEach((row) => {
        const key = row.dataset.key ?? "";
        const labelInput = row.querySelector<HTMLInputElement>("input[data-field='label']");
        if (key && labelInput) {
          const rawLabel = labelInput.value.trim();
          if (labelInput.dataset.labelTarget === "variant") {
            // Podkategoria custom: nazwa mieszka w variant.label. Edycję
            // stage'ujemy do _draftVariantDefs (ten sam kanał, który „Zapisz
            // cennik" commituje i synchronizuje z arkuszem). Stage tylko gdy
            // pole faktycznie zmienione (vs data-orig) i gdy nowa wartość różni
            // się od obecnej — inaczej każdy flush (przełączenie zakładki)
            // oznaczałby zmiany jako niezapisane bez powodu.
            const orig = (labelInput.dataset.orig ?? "").trim();
            if (rawLabel !== orig) {
              const current =
                _draftVariantDefs.find((d) => d.key === key) ??
                getVariantDefinitions().find((v) => v.key === key);
              if (current) {
                // Puste pole (lub wpisana dokładnie etykieta automatyczna) → powrót
                // do etykiety generowanej automatycznie (label=""), spójnie z
                // trybem natywnym poniżej.
                const nextLabel =
                  rawLabel === "" || rawLabel === getAutoPriceLabel(key) ? "" : rawLabel;
                if ((current.label ?? "") !== nextLabel) {
                  _draftVariantDefs = _draftVariantDefs
                    .filter((d) => d.key !== key)
                    .concat({ ...current, label: nextLabel, updatedAt: new Date().toISOString() });
                  variantLabelStaged = true;
                }
              }
            }
          } else {
            // Klucz natywny: etykieta w customPriceLabels (nadpisanie auto).
            if (rawLabel === "" || rawLabel === getAutoPriceLabel(key)) {
              delete customPriceLabels[key];
            } else {
              customPriceLabels[key] = rawLabel;
            }
          }
        }
      });
      if (variantLabelStaged) updateDraftIndicator();
      return [];
    }

    // Flush + komunikat błędu (D-237): true = można działać dalej, false =
    // akcja ma zostać przerwana PRZED jakąkolwiek zmianą stanu / renderem.
    function flushOrReport(excludeKey?: string): boolean {
      const issues = flushInputs(excludeKey);
      if (issues.length === 0) return true;
      const first = issues[0];
      const more = issues.length > 1 ? ` i jeszcze ${issues.length - 1}` : "";
      showStatus(`Popraw cenę: „${first.label}”${more}. Wpisz liczbę, np. 12,50.`, "error", true);
      first.input.focus();
      first.input.scrollIntoView({ block: "center" });
      return false;
    }

    // Czy w tabeli jest cena wpisana i jeszcze niezflushowana (tekst ≠ data-orig).
    // Bez flushu: flush w połowie pisania zapisałby niepełną liczbę (D-237).
    function hasUnflushedPrice(): boolean {
      return Array.from(
        container.querySelectorAll<HTMLInputElement>(
          "tbody tr[data-key] input[data-field='unitPrice']:not([disabled])"
        )
      ).some((input) => input.value.trim() !== (input.dataset.orig ?? input.value).trim());
    }

    container.addEventListener("input", (event) => {
      const target = event.target as HTMLElement | null;
      if (!(target instanceof HTMLInputElement) || target.dataset.field !== "unitPrice") return;
      if (target.getAttribute("aria-invalid") !== "true") return;
      if (parsePriceInput(target.value).state === "blad") return;
      setPriceFieldError(target, target.closest<HTMLElement>("tr")?.dataset.key ?? "", false);
      const msg = container.querySelector<HTMLElement>("#save-msg");
      if (
        msg &&
        msg.textContent?.startsWith("Popraw cenę") &&
        !container.querySelector("input[data-field='unitPrice'][aria-invalid='true']")
      ) {
        msg.style.display = "none";
      }
    });

    function renderTabs(): void {
      if (left) return;
      const tabsEl = container.querySelector<HTMLElement>("#category-tabs");
      if (!tabsEl) return;

      renderedCategories = getRenderedCategories(prices);
      if (!renderedCategories.some((category) => category.id === activeCategory)) {
        activeCategory = renderedCategories[0]?.id ?? activeCategory;
      }

      tabsEl.innerHTML = renderedCategories
        .map((category) => {
          const isActive = category.id === activeCategory;
          const count = getCategoryKeys(prices, category).length;
          return `<button type="button" data-cat="${category.id}" class="settings-tab${isActive ? " settings-tab--active" : ""}">
          <span class="settings-tab-icon">${renderCategoryIcon(category.icon, category.label)}</span>
          <span class="settings-tab-label">${category.label}</span>
          <span class="settings-tab-count">${count}</span>
        </button>`;
        })
        .join("");

      tabsEl.querySelectorAll<HTMLButtonElement>("[data-cat]").forEach((button) => {
        button.addEventListener("click", () => {
          if (!flushOrReport()) return;
          activeCategory = button.dataset.cat ?? activeCategory;
          renderTabs();
          renderTable();
          syncAddCategorySelection();
        });
      });
    }

    /**
     * @param keep po dodaniu progu: kategoria i podgrupa, do której trafił (D-246 A) —
     *   lista „Podgrupa” ma wskazać dokładnie ją, także nowo utworzoną i jeszcze
     *   niezapisaną. Gdy jej nie ma na liście, nie wybieramy po cichu pierwszej.
     */
    /** Podgrupa wybrana w kreatorze: wraca na listę, gdy okno zamknięto bez zapisu (D-253). */
    let kreatorPrefix = "";
    /** Kategoria, w której klientka wybrała zwykły formularz nowej podgrupy zamiast okna. */
    let plainFormCategory: string | null = null;
    function syncAddCategorySelection(keep?: { categoryId: string; prefix: string }): void {
      if (left) return;
      const addCategorySelect = container.querySelector<HTMLSelectElement>("#new-price-category");
      if (!addCategorySelect) return;
      const addPrefixSelect = container.querySelector<HTMLSelectElement>("#new-price-prefix");
      const addSubgroupInput = container.querySelector<HTMLInputElement>("#new-price-subgroup");
      const keepCategoryVisible =
        keep !== undefined &&
        renderedCategories.some((category) => category.id === keep.categoryId);
      const nextValue = keepCategoryVisible
        ? keep.categoryId
        : renderedCategories.some((category) => category.id === activeCategory)
          ? activeCategory
          : (renderedCategories[0]?.id ?? addCategorySelect.value);
      addCategorySelect.value = nextValue;
      // D-234: podpowiedź tylko dla Wlepek — wiersz w grupie cen nie jest dopłatą.
      const wlepkiHint = container.querySelector<HTMLElement>("#new-price-wlepki-surcharge-hint");
      if (wlepkiHint) wlepkiHint.hidden = addCategorySelect.value !== "wlepki";

      if (!addPrefixSelect) return;

      const selectedCategory =
        renderedCategories.find((category) => category.id === addCategorySelect.value) ??
        renderedCategories[0];
      if (!selectedCategory) return;

      const previousPrefix = keepCategoryVisible ? keep.prefix : addPrefixSelect.value;
      const prefixOptions = getAddablePrefixOptions(selectedCategory);
      const keepMissing =
        keepCategoryVisible && !prefixOptions.some((option) => option.value === keep.prefix);
      addPrefixSelect.innerHTML =
        (keepMissing ? `<option value="">— wybierz podgrupę —</option>` : "") +
        prefixOptions
          .map(
            (option) =>
              `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`
          )
          .join("");
      const wantedPrefix = keepMissing
        ? ""
        : prefixOptions.some((option) => option.value === previousPrefix)
          ? previousPrefix
          : (prefixOptions[0]?.value ?? "");
      // D-253: nową podgrupę tworzy okno; w kreatorze jest wybrana tylko po „Zwykły formularz”.
      const nextPrefix =
        wantedPrefix === CUSTOM_PREFIX_VALUE &&
        getAddItemCategory(selectedCategory.id) &&
        plainFormCategory !== selectedCategory.id
          ? prefixOptions[0].value === CUSTOM_PREFIX_VALUE
            ? ""
            : prefixOptions[0].value
          : wantedPrefix;
      if (nextPrefix === "" && !keepMissing) {
        addPrefixSelect.insertAdjacentHTML(
          "afterbegin",
          `<option value="">— wybierz podgrupę —</option>`
        );
      }
      if (nextPrefix !== CUSTOM_PREFIX_VALUE) plainFormCategory = null;
      addPrefixSelect.value = nextPrefix;
      kreatorPrefix = nextPrefix;

      // Podpowiedź "Nowa, niezależna podkategoria…" (D-207/D-208 UX) jako
      // widoczny tekst pod pickerem — `title` na <option> nie jest pokazywany
      // przez przeglądarki w praktyce (klientka go nie widziała).
      const subgroupOptionHintEl = container.querySelector<HTMLElement>("#subgroup-option-hint");
      if (subgroupOptionHintEl) {
        const hint =
          addPrefixSelect.value === CUSTOM_PREFIX_VALUE
            ? customSubgroupOptionHint(selectedCategory.id)
            : "";
        subgroupOptionHintEl.textContent = hint;
        subgroupOptionHintEl.style.display = hint ? "" : "none";
      }

      const renameSubgroupBtn = container.querySelector<HTMLButtonElement>("#btn-rename-subgroup");
      const renameSubgroupWrapper = container.querySelector<HTMLElement>(
        "#rename-subgroup-wrapper"
      );
      if (renameSubgroupBtn) {
        const chosenCatId = addCategorySelect.value;
        const isExistingCustomSubgroup = Boolean(
          customPriceSubgroups[chosenCatId]?.[addPrefixSelect.value]
        );
        renameSubgroupBtn.style.display = isExistingCustomSubgroup ? "" : "none";
      }
      if (renameSubgroupWrapper) {
        renameSubgroupWrapper.style.display = "none";
      }

      const subgroupWrapper = container.querySelector<HTMLElement>("#new-subgroup-wrapper");
      if (subgroupWrapper) {
        const isCustom = addPrefixSelect.value === CUSTOM_PREFIX_VALUE;
        subgroupWrapper.style.display = isCustom ? "" : "none";
        if (!isCustom && addSubgroupInput) {
          addSubgroupInput.value = "";
        }
      }

      // Schemat liczenia: wybierany tylko przy tworzeniu NOWEJ podgrupy w
      // kategorii z generycznym rendererem (artykuly/uslugi mają własny,
      // niezmienny flow). Dla istniejącej podgrupy schemat jest już ustalony.
      const schemeWrapper = container.querySelector<HTMLElement>("#new-subgroup-scheme-wrapper");
      const schemeSelect = container.querySelector<HTMLSelectElement>("#new-subgroup-scheme");
      if (schemeWrapper) {
        const chosenCatId = addCategorySelect.value;
        const showScheme =
          addPrefixSelect.value === CUSTOM_PREFIX_VALUE && !hasNativeSubgroupRenderer(chosenCatId);
        schemeWrapper.style.display = showScheme ? "" : "none";
        if (!showScheme && schemeSelect) {
          schemeSelect.value = defaultCalcSchemeForCategory(chosenCatId);
        }
      }

      // Material/rozmiar renderuje generyczny dynamicSubgroups.ts (montowany
      // centralnie w routerze) dla KAŻDEJ custom podgrupy — pokazuj te pola dla
      // wszystkich kategorii poza natywnymi (artykuly/uslugi mają inny renderer).
      //
      // Pokazywane zarówno przy tworzeniu NOWEJ podgrupy (puste pola) jak i przy
      // dopisywaniu progu do JUŻ ISTNIEJĄCEJ (pola wstępnie wypełnione bieżącą
      // wartością z podgrupy, do ewentualnej korekty) — zapis nadpisuje
      // materialSizeOptions na wszystkich progach tej podgrupy (patrz btn-add-row).
      const materialSizeWrapper = container.querySelector<HTMLElement>(
        "#new-subgroup-materialsize-wrapper"
      );
      if (materialSizeWrapper) {
        const chosenCatId = addCategorySelect.value;
        const isCreatingNew = addPrefixSelect.value === CUSTOM_PREFIX_VALUE;
        const showMaterialSize =
          isCustomSubgroupSelection(chosenCatId, addPrefixSelect.value) &&
          !hasNativeSubgroupRenderer(chosenCatId);
        materialSizeWrapper.style.display = showMaterialSize ? "" : "none";

        const materialInput = container.querySelector<HTMLInputElement>("#new-subgroup-material");
        const sizeInput = container.querySelector<HTMLInputElement>("#new-subgroup-size");
        if (materialInput) materialInput.readOnly = false;
        if (sizeInput) sizeInput.readOnly = false;
        materialSizeWrapper.dataset.multiList = "";
        if (!showMaterialSize) {
          if (materialInput) materialInput.value = "";
          if (sizeInput) sizeInput.value = "";
        } else if (isCreatingNew) {
          // Po istniejącej podgrupie pola trzymają JEJ materiał i rozmiar — nowa
          // podgrupa ma zacząć od pustych. Wpisane już dla nowej zostają.
          if (materialSizeWrapper.dataset.loadedFrom) {
            if (materialInput) materialInput.value = "";
            if (sizeInput) sizeInput.value = "";
          }
        } else {
          const existingVariant = getEffectiveVariantDefinitions().find(
            (v) => v.categoryId === chosenCatId && v.subcategoryPrefix === addPrefixSelect.value
          );
          const existingList = existingVariant?.materialSizeOptions ?? [];
          const existingOption = existingList[0];
          // D-252 E: lista z kilkoma materiałami jest tylko do odczytu (edycja w panelu kart).
          const multi = existingList.length > 1;
          if (materialInput) {
            materialInput.value = multi
              ? existingList
                  .map((o) => o.material)
                  .filter(Boolean)
                  .join(", ")
              : (existingOption?.material ?? "");
            materialInput.readOnly = multi;
          }
          if (sizeInput) {
            sizeInput.value = multi
              ? existingList
                  .map((o) => o.size)
                  .filter(Boolean)
                  .join(", ")
              : (existingOption?.size ?? "");
            sizeInput.readOnly = multi;
          }
          materialSizeWrapper.dataset.multiList = multi ? String(existingList.length) : "";
        }
        materialSizeWrapper.dataset.loadedFrom =
          showMaterialSize && !isCreatingNew ? addPrefixSelect.value : "";
        syncSubgroupMaterialSizeLists(container, chosenCatId, showMaterialSize);
        const panelEl = container.querySelector<HTMLElement>("#new-variant-panel");
        if (panelEl) {
          panelEl.dataset.loadedMaterial = materialInput?.value ?? "";
          panelEl.dataset.loadedSize = sizeInput?.value ?? "";
        }
      }

      const qtyWrapper = container.querySelector<HTMLElement>("#new-price-qty-wrapper");
      const qtyInput = container.querySelector<HTMLInputElement>("#new-price-qty");
      const labelDescEl = container.querySelector<HTMLElement>("#new-price-label-desc");
      if (qtyWrapper) {
        const chosenCatId = addCategorySelect.value;
        const effectiveScheme = resolveFormCalcScheme(
          chosenCatId,
          addPrefixSelect.value,
          schemeSelect?.value ?? "",
          getEffectiveVariantDefinitions()
        );
        const isQtyBased = resolveUseQtyMode(
          chosenCatId,
          isCustomSubgroupSelection(chosenCatId, addPrefixSelect.value),
          effectiveScheme,
          addPrefixSelect.value
        );
        qtyWrapper.style.display = isQtyBased ? "" : "none";
        if (!isQtyBased && qtyInput) qtyInput.value = "";
        // Zaproszenia za sztukę: klucz zawsze -1 (cena za 1 szt.), ilość stała.
        const isZaproszeniaSzt =
          chosenCatId === "zaproszenia" &&
          parseZaproszeniaSztPrefix(addPrefixSelect.value) !== null;
        if (qtyInput) {
          if (isZaproszeniaSzt) qtyInput.value = "1";
          else if (qtyInput.readOnly) qtyInput.value = "";
          qtyInput.readOnly = isZaproszeniaSzt;
        }
        // Broszury (D-218): liczba stron z listy (+ „Inna liczba stron…"),
        // nakład i cena za cały nakład wpisywane.
        const isBroszuryPick =
          chosenCatId === "broszury-katalogi" &&
          parseBroszuryPrefix(addPrefixSelect.value) !== null;
        syncBroszuryPagesField(container, isBroszuryPick, prices);

        const qtyLabelEl = qtyWrapper.querySelector<HTMLElement>("#new-price-qty-label");
        if (qtyLabelEl && qtyInput) {
          const isFoliowanieTier = isQuantityTieredPickerPrefix(addPrefixSelect.value);
          qtyLabelEl.textContent = isZaproszeniaSzt
            ? "3. Ilość: 1 szt. (cena za sztukę)"
            : isBroszuryPick
              ? "3. Nakład (szt.)"
              : isFoliowanieTier
                ? "3. Do ilości (szt.)"
                : `3. Ilość (${getCategoryUnitForms(chosenCatId).unit})`;
          qtyInput.placeholder = isFoliowanieTier ? "górna granica przedziału, np. 5" : "np. 500";
        }

        if (labelDescEl) {
          labelDescEl.textContent = isCanvasSizeWizardPrefix(addPrefixSelect.value)
            ? "3. Rozmiar (szer. x wys., w cm, np. 60x40)"
            : isQtyBased
              ? "Opis (opcjonalnie)"
              : "3. Nazwa wariantu / produktu";
        }
      }

      // Wlepki: próg tabeli szt./grupy m² albo nowy rodzaj naklejki — własne
      // pola (ilość albo od–do w m²), nazwa tylko dla nowego rodzaju.
      const wlepkiTarget =
        addCategorySelect.value === "wlepki" ? resolveWlepkiTarget(addPrefixSelect.value) : null;
      const wlepkiMaxWrapper = container.querySelector<HTMLElement>("#new-price-max-wrapper");
      const wlepkiLabelField = container.querySelector<HTMLElement>("#new-price-label-field");
      if (wlepkiMaxWrapper)
        wlepkiMaxWrapper.style.display = wlepkiTarget?.kind === "m2" ? "" : "none";
      if (wlepkiLabelField) {
        wlepkiLabelField.style.display =
          wlepkiTarget && wlepkiTarget.source !== "new" ? "none" : "";
      }
      if (wlepkiTarget && qtyWrapper) {
        qtyWrapper.style.display = "";
        const qtyLabel = qtyWrapper.querySelector<HTMLElement>("#new-price-qty-label");
        if (qtyLabel) {
          qtyLabel.textContent = wlepkiTarget.kind === "m2" ? "3. Od (m²)" : "3. Ilość (szt.)";
        }
        if (qtyInput) qtyInput.placeholder = wlepkiTarget.kind === "m2" ? "np. 6" : "np. 12";
        if (labelDescEl) labelDescEl.textContent = "3. Nazwa nowego rodzaju naklejki";
        const priceLabel = container.querySelector<HTMLElement>("#new-price-value-label");
        if (priceLabel) {
          priceLabel.textContent =
            wlepkiTarget.kind === "m2"
              ? `4. ${priceFieldLabel("per-m2")}`
              : `4. ${priceFieldLabel("total-qty")}`;
        }
      }

      // Cena relatywna do innego papieru — jednorazowe wyliczenie (nie żywy
      // związek), dostępne tylko dla kategorii ilościowych, bo tam mechanizm
      // buildQuantityKey daje wprost porównywalny klucz ceny dla tej samej
      // ilości u papieru bazowego i pochodnego.
      const priceModeWrapper = container.querySelector<HTMLElement>("#new-price-mode-wrapper");
      const priceModeSelect = container.querySelector<HTMLSelectElement>("#new-price-mode");
      const relativeWrapper = container.querySelector<HTMLElement>("#new-price-relative-wrapper");
      const baseVariantSelect =
        container.querySelector<HTMLSelectElement>("#new-price-base-variant");
      if (priceModeWrapper && priceModeSelect && relativeWrapper && baseVariantSelect) {
        const chosenCatId = addCategorySelect.value;
        const showModeToggle = isQuantityBasedCategory(chosenCatId);
        priceModeWrapper.style.display = showModeToggle ? "" : "none";
        if (!showModeToggle) {
          priceModeSelect.value = "manual";
          relativeWrapper.style.display = "none";
        }

        const previousBaseVariant = baseVariantSelect.value;
        const currentPrefix = addPrefixSelect.value;
        const draftForCategory = _draftVariantDefs.filter((v) => v.categoryId === chosenCatId);
        const savedForCategory = getVariantDefinitions().filter(
          (v) => v.categoryId === chosenCatId
        );
        const basePrefixes = new Map<string, string>();
        for (const v of [...savedForCategory, ...draftForCategory]) {
          if (v.subcategoryPrefix === currentPrefix) continue; // papier nie może być bazowy dla samego siebie
          if (v.priceFormula) continue; // łańcuchowanie zablokowane — patrz resolveEntryPrice w productModel.ts
          basePrefixes.set(v.subcategoryPrefix, v.subgroupLabel || v.label || v.subcategoryPrefix);
        }
        const baseOptions = [...basePrefixes.entries()].sort((a, b) => a[1].localeCompare(b[1]));
        baseVariantSelect.innerHTML = baseOptions
          .map(
            ([prefix, label]) =>
              `<option value="${escapeHtml(prefix)}">${escapeHtml(label)}</option>`
          )
          .join("");
        if (baseOptions.some(([prefix]) => prefix === previousBaseVariant)) {
          baseVariantSelect.value = previousBaseVariant;
        }

        if (showModeToggle && priceModeSelect.value === "relative" && baseOptions.length > 0) {
          relativeWrapper.style.display = "";
        } else if (baseOptions.length === 0) {
          relativeWrapper.style.display = "none";
          priceModeSelect.value = "manual";
        }
      }

      // Placeholdery per model kategorii (R5) — zamiast statycznych z Ulotek.
      const placeholders = wizardPlaceholdersForCategory(selectedCategory.id);
      const labelInputEl = container.querySelector<HTMLInputElement>("#new-price-label");
      const subgroupInputEl = container.querySelector<HTMLInputElement>("#new-price-subgroup");
      const legendInputEl = container.querySelector<HTMLInputElement>("#new-price-legend");
      if (labelInputEl) {
        labelInputEl.placeholder = isCanvasSizeWizardPrefix(addPrefixSelect.value)
          ? "np. 60x40"
          : placeholders.name;
      }
      if (subgroupInputEl) subgroupInputEl.placeholder = placeholders.subgroup;
      if (legendInputEl) legendInputEl.placeholder = placeholders.legend;

      // Strażnik 2C (R1): kategorie powierzchniowe bez podgrup w kreatorze
      // dostają komunikat — handler i tak robi wczesny return, to tylko spójne
      // UI. Sam disabled przycisku „Dodaj" ustawia updateAddButtonState (Etap
      // 1b), które łączy strażnika z walidacją pól/ceny/duplikatu w jednym
      // miejscu — tu nie nadpisujemy go osobno (guard ma tam pierwszeństwo).
      const guardMsg = container.querySelector<HTMLElement>("#wizard-guard-msg");
      const isGuarded = isCategoryWithoutWizardSubgroups(selectedCategory);
      if (guardMsg) guardMsg.style.display = isGuarded ? "" : "none";
      updateAddButtonState();
    }

    // H17: podgrupy odrzucone przez klasyfikację (needsReview/skipped) znikały
    // bez śladu — admin nie wiedział, że coś się nie załadowało. Tylko
    // prezentacja: czyta żywy katalog (runMigrationDryRun), nie zmienia logiki
    // klasyfikacji ani nie naprawia odrzuconych. Tekst z formatMigrationSummary
    // (jedno źródło), wstawiany przez textContent — żadna etykieta/sufiks z
    // katalogu nie trafia do innerHTML (model zagrożeń jak Z-01).
    function refreshNeedsReviewWarning(): void {
      const box = container.querySelector<HTMLElement>("#needsreview-warning");
      if (!box) return;

      const report = runMigrationDryRun();
      // Klastry liczone przez natywny kalkulator kategorii odsiewa filtr
      // (core/subgroupWarnings.ts) — klientka widzi tylko realne problemy.
      const warnings = filterSubgroupWarnings(report, {
        variants: getVariantDefinitions(),
        factoryPrices: getFactoryDefaultPricesMap(),
        isNativePrefix: isNativeWizardPrefix,
      });
      if (warnings.length === 0) {
        box.style.display = "none";
        box.replaceChildren();
        return;
      }

      const headline = document.createElement("strong");
      headline.textContent = formatSubgroupWarningHeadline(warnings.length);

      const list = document.createElement("ul");
      list.className = "needsreview-list";
      list.style.margin = "6px 0 0";
      list.style.paddingLeft = "18px";
      for (const w of warnings) {
        const item = document.createElement("li");
        item.className = "needsreview-item";
        item.style.marginTop = "6px";

        const title = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = `„${w.subgroupLabel}”`;
        const categoryLabel =
          BASE_PRICE_CATEGORIES.find((c) => c.id === w.categoryId)?.label ?? w.categoryId;
        title.append(name, document.createTextNode(` — kategoria: ${categoryLabel}`));

        const problem = document.createElement("div");
        problem.textContent = w.problem;

        const keys = document.createElement("ul");
        keys.style.margin = "2px 0";
        keys.style.paddingLeft = "18px";
        for (const k of w.keys) {
          const keyItem = document.createElement("li");
          const visibility = k.visibleInCalculator
            ? "widoczny w kalkulatorze"
            : "ukryty w kalkulatorze";
          keyItem.textContent = `${k.key} — nazwa podgrupy: „${k.subgroupLabel || "—"}”, etykieta: „${k.label || "—"}”, ${visibility}`;
          keys.append(keyItem);
        }

        const action = document.createElement("div");
        action.textContent = w.action;

        item.append(title, problem, keys, action);
        list.append(item);
      }

      const details = document.createElement("details");
      details.style.marginTop = "6px";
      const summary = document.createElement("summary");
      summary.style.cursor = "pointer";
      summary.textContent = "Szczegóły techniczne";
      const pre = document.createElement("pre");
      pre.style.whiteSpace = "pre-wrap";
      pre.style.margin = "6px 0 0";
      pre.style.fontSize = "12px";
      pre.textContent = formatMigrationSummary(report);
      details.append(summary, pre);

      const note = document.createElement("div");
      note.style.marginTop = "6px";
      note.style.opacity = ".85";
      note.textContent = "Nic nie naprawiono automatycznie.";

      box.replaceChildren(headline, list, details, note);
      box.style.display = "";
    }

    // D-252: panel kart. Zmiany idą do draftów i rejestru w pamięci (jak okno z D-248);
    // do „Zapisz cennik” kalkulator ich nie widzi.
    function renderCardsPanel(): void {
      const host = container.querySelector<HTMLElement>("#cards-panel");
      if (!host) return;
      if (!_cardsPanel || _cardsPanel.host !== host) {
        _cardsPanel = {
          host,
          panel: createCardsPanel(host, {
            categoryId: () => {
              const description = getAddItemCategory(activeCategory);
              return description && description.cardsPanel !== false ? activeCategory : null;
            },
            isCard: (categoryId) => (prefix, variants) =>
              !isNativeWizardPrefix(categoryId, prefix) &&
              isCalculatorCardGroup(categoryId, variants),
            state: () => ({
              variants: getEffectiveVariantDefinitions(),
              registry: customPriceSubgroups,
            }),
            guard: () => flushOrReport(),
            commit: (next) => {
              const before = new Map(getEffectiveVariantDefinitions().map((v) => [v.key, v]));
              const changed = next.variants.filter((v) => before.get(v.key) !== v);
              const keys = new Set(changed.map((v) => v.key));
              _draftVariantDefs = _draftVariantDefs.filter((d) => !keys.has(d.key)).concat(changed);
              customPriceSubgroups = next.registry;
              // Zmiana z panelu to niezapisana zmiana konfiguracji: pobranie z arkusza jej nie nadpisze po cichu.
              markConfigDirty();
              updateDraftIndicator();
              renderTable();
            },
          }),
        };
      }
      _cardsPanel.panel.render();
    }

    function renderTable(): void {
      if (left) return;
      refreshNeedsReviewWarning();
      const active = getActiveCategory();
      // Bezpiecznik: niezależnie od tego, jak kategoryjny sort (np.
      // sortWizytowkiCategoryKeys) poukładał klucze, każdy unikalny tytuł
      // nagłówka trafia do jednego, nieprzerwanego bloku — żaden nagłówek
      // nie może się powtórzyć w tabeli. Dla kategorii bez nagłówków
      // (resolveHeaderGroupTitle → null) to no-op: tytuł = sam klucz, więc
      // każdy blok ma jeden element i kolejność wejścia jest zachowana.
      const keys = groupContiguousBy(
        getCategoryKeys(prices, active),
        (key) => resolveHeaderGroupTitle(active, key) ?? key
      );
      const tbody = container.querySelector<HTMLElement>("#prices-tbody");
      const countEl = container.querySelector<HTMLElement>("#prices-count");
      const activeLabelEl = container.querySelector<HTMLElement>("#active-category-label");
      const activeDescEl = container.querySelector<HTMLElement>("#active-category-desc");
      const totalKeysEl = container.querySelector<HTMLElement>("#all-prices-count");

      if (activeLabelEl) {
        const activeIcon = isIconUrl(active.icon) ? "-" : active.icon;
        activeLabelEl.textContent = `${activeIcon} ${active.label}`;
      }
      if (activeDescEl) {
        activeDescEl.textContent = active.description;
      }
      if (countEl) {
        countEl.textContent = String(keys.length);
      }
      if (totalKeysEl) {
        totalKeysEl.textContent = String(Object.keys(prices).length);
      }
      const addItemBtn = container.querySelector<HTMLButtonElement>("#btn-add-item");
      if (addItemBtn) addItemBtn.hidden = getAddItemCategory(active.id) === null;
      renderCardsPanel();

      if (!tbody) return;

      tbody.dataset.category = active.id;

      // Puste podgrupy (custom prefix bez wariantów i bez ceny) mogą istnieć w
      // każdej kategorii wspierającej custom podgrupy (categorySupportsCustomSubgroups
      // — dziś wszystkie poza "modifiers"). Widoczne w tej sekcji nawet gdy
      // kategoria nie ma jeszcze żadnej wycenionej pozycji (keys.length === 0),
      // bo inaczej nie dałoby się ich usunąć.
      const emptySubgroups = categorySupportsCustomSubgroups(active.id)
        ? getEmptyCustomSubgroups(active.id, prices)
        : [];

      if (keys.length === 0 && emptySubgroups.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="3" class="settings-empty-state">
              W tej kategorii nie ma jeszcze pozycji. Możesz dodać nową cenę przyciskiem poniżej.
            </td>
          </tr>
        `;
        // Sekcja „Pozycje bez zakładki" jest niezależna od aktywnej kategorii —
        // odśwież ją też na pustej zakładce, inaczej zostałaby nieaktualna.
        renderUnrenderedSection();
        refreshFactoryAndRestore();
        return;
      }

      let previousGroup = "";
      let previousSolwentPlakatySection = "";
      let previousLaminowanieSection = "";
      let previousDrukA4A3Section = "";
      let previousWlepkiSection = "";
      let previousZaproszeniaMaterial = "";
      let previousZaproszeniaSubgroup = "";
      let previousBroszurySection = "";
      let previousBroszurySubgroup = "";
      let previousUlotkiSection = "";
      let previousCanvasSection = "";
      let previousCanvasSubgroup = "";
      let previousUslugiSection = "";
      let previousWizytowkiSection = "";
      let previousVoucheryMaterial = "";
      let previousVoucherySubgroup = "";
      let previousDyplomyFormat = "";
      let previousDyplomySubgroup = "";
      let previousBindowanieSubgroup = "";
      let isBoldGroup = false;

      const variantsByKey = new Map(getVariantDefinitions().map((v) => [v.key, v]));

      // Wiersze z priceFormula (żywa cena relatywna) pokazują świeżo wyliczoną
      // wartość, nie prices[key] wprost — ten sam rezolwer co kalkulator
      // klienta, żeby panel nigdy nie pokazywał nieaktualnej/pustej liczby dla
      // wariantu, którego baza właśnie się zmieniła w tej samej sesji, przed
      // "Zapisz cennik" (kiedy prices[key] dostaje trwały snapshot).
      const hasAnyPriceFormula = [...variantsByKey.values()].some((v) => v.priceFormula);
      const liveResolvedByKey = hasAnyPriceFormula
        ? (() => {
            const report = classifyVariantsIntoProducts(
              [...getVariantDefinitions(), ..._draftVariantDefs],
              prices
            );
            const byKey = new Map<string, number | null>();
            for (const product of report.migrated) {
              for (const entry of product.entries) byKey.set(entry.key, entry.price);
            }
            return byKey;
          })()
        : null;

      const rows: string[] = [];
      keys.forEach((key) => {
        if (active.id === "druk-cad") {
          const customTitle = getCustomSubgroupLabel(active.id, key);
          const sectionTitle = customTitle ?? getCadSectionTitle(key);
          if (sectionTitle !== previousGroup) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousGroup = sectionTitle;
          }
        }

        if (active.id === "druk-a4-a3") {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousDrukA4A3Section) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousDrukA4A3Section = sectionTitle;
          }
        }

        if (
          active.id === "solwent" ||
          active.id === "plakaty-wf" ||
          active.id === "plakaty-a4-a3"
        ) {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousSolwentPlakatySection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousSolwentPlakatySection = sectionTitle;
          }
        }

        if (active.id === "laminowanie") {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousLaminowanieSection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousLaminowanieSection = sectionTitle;
            // Reset bold alternation at each new section so groups always start fresh
            isBoldGroup = false;
            previousGroup = "";
            previousBindowanieSubgroup = "";
          }

          if (sectionTitle === "BINDOWANIE") {
            const subgroupTitle = getBindowanieSubgroupTitle(key);
            if (subgroupTitle && subgroupTitle !== previousBindowanieSubgroup) {
              rows.push(`
                <tr class="settings-section-row">
                  <td colspan="3">${escapeHtml(subgroupTitle)}</td>
                </tr>
              `);
              previousBindowanieSubgroup = subgroupTitle;
              isBoldGroup = !isBoldGroup;
            }
          }
        }

        if (active.id === "wlepki") {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousWlepkiSection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousWlepkiSection = sectionTitle;
          }
        }

        if (active.id === "banner") {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousWlepkiSection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousWlepkiSection = sectionTitle;
          }
        }

        if (active.id === "folia") {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousWlepkiSection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousWlepkiSection = sectionTitle;
          }
        }

        if (active.id === "zaproszenia") {
          const materialTitle = getCategorySectionTitle(active, key);
          if (materialTitle !== previousZaproszeniaMaterial) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(materialTitle)}</strong></td>
              </tr>
            `);
            previousZaproszeniaMaterial = materialTitle;
            previousZaproszeniaSubgroup = "";
          }

          const subgroupTitle = getZaproszeniaSubgroupTitle(key);
          if (subgroupTitle && subgroupTitle !== previousZaproszeniaSubgroup) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3">${escapeHtml(subgroupTitle)}</td>
              </tr>
            `);
            previousZaproszeniaSubgroup = subgroupTitle;
          }
        }

        if (active.id === "broszury-katalogi") {
          // Papier → „{FORMAT} · {N} STRON" (D-218); nierozpoznane klucze
          // w osobnej sekcji „STARE KLUCZE (DO USUNIĘCIA ✕)".
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousBroszurySection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousBroszurySection = sectionTitle;
            previousBroszurySubgroup = "";
          }

          const subgroupTitle = getBroszurySubgroupTitle(key);
          if (subgroupTitle && subgroupTitle !== previousBroszurySubgroup) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3">${escapeHtml(subgroupTitle)}</td>
              </tr>
            `);
            previousBroszurySubgroup = subgroupTitle;
          }
        }

        if (active.id === "ulotki") {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousUlotkiSection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousUlotkiSection = sectionTitle;
          }
        }

        if (active.id === "canvas") {
          // Dwupoziomowy nagłówek: Z OPRAWĄ / BEZ OPRAWY jako główny tytuł,
          // "Rozmiary" / "Własny rozmiar…" jako podtytuł (ten sam wzorzec co
          // Vouchery/Zaproszenia).
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousCanvasSection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousCanvasSection = sectionTitle;
            previousCanvasSubgroup = "";
          }

          const subgroupTitle = getCanvasSizeSubgroupTitle(key);
          if (subgroupTitle && subgroupTitle !== previousCanvasSubgroup) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3">${escapeHtml(subgroupTitle)}</td>
              </tr>
            `);
            previousCanvasSubgroup = subgroupTitle;
          }
        }

        if (active.id === "uslugi") {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousUslugiSection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousUslugiSection = sectionTitle;
          }
        }

        if (active.id === "artykuly") {
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousGroup) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousGroup = sectionTitle;
            isBoldGroup = !isBoldGroup;
          }
        }

        if (active.id === "wizytowki") {
          // Nagłówek nad każdą grupą (standard / foliowane / Soft touch × rozmiar).
          // Bez przełączania isBoldGroup — wiersze mają jednolitą wagę czcionki,
          // grupy rozdziela sam nagłówek (wymóg spójności etykiet wizytówek).
          const sectionTitle = getCategorySectionTitle(active, key);
          if (sectionTitle !== previousWizytowkiSection) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(sectionTitle)}</strong></td>
              </tr>
            `);
            previousWizytowkiSection = sectionTitle;
          }
        }

        if (active.id === "vouchery") {
          // Dwupoziomowy nagłówek jak w Zaproszeniach: materiał (kreda/satyna/
          // Modigliani/inne) jako główny tytuł, strona/podgrupa custom jako
          // podtytuł — żeby dwie podgrupy tego samego materiału (np. "Satyna
          // 300g jednostronna/dwustronna") trafiły pod JEDEN nagłówek materiału.
          const materialTitle = getCategorySectionTitle(active, key);
          if (materialTitle !== previousVoucheryMaterial) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(materialTitle)}</strong></td>
              </tr>
            `);
            previousVoucheryMaterial = materialTitle;
            previousVoucherySubgroup = "";
          }

          const subgroupTitle = getVoucherySubgroupTitle(key);
          if (subgroupTitle && subgroupTitle !== previousVoucherySubgroup) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3">${escapeHtml(subgroupTitle)}</td>
              </tr>
            `);
            previousVoucherySubgroup = subgroupTitle;
          }
        }

        if (active.id === "dyplomy" || active.id === "dyplomy-eko") {
          // Dwupoziomowy nagłówek: format (A5/A4/A3/stary cennik/inne) jako
          // główny tytuł, papier (kreda/satyna/Modigliani/custom) jako
          // podtytuł — ten sam wzorzec co Vouchery/Zaproszenia.
          const formatTitle = getCategorySectionTitle(active, key);
          if (formatTitle !== previousDyplomyFormat) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3"><strong>${escapeHtml(formatTitle)}</strong></td>
              </tr>
            `);
            previousDyplomyFormat = formatTitle;
            previousDyplomySubgroup = "";
          }

          const subgroupTitle = getDyplomySubgroupTitle(active.id, key);
          if (subgroupTitle && subgroupTitle !== previousDyplomySubgroup) {
            rows.push(`
              <tr class="settings-section-row">
                <td colspan="3">${escapeHtml(subgroupTitle)}</td>
              </tr>
            `);
            previousDyplomySubgroup = subgroupTitle;
          }
        }

        // Niezapisana edycja nazwy (flushInputs stage'uje do _draftVariantDefs)
        // musi być widoczna po re-renderze tabeli, zanim admin kliknie „Zapisz
        // cennik”. Nadpisujemy WYŁĄCZNIE wyświetlaną etykietę z draftu — reszta
        // (priceFormula, materialSizeOptions, liveResolved) celowo czyta
        // committed variantsByKey, żeby nieczyszczony draft (np. offline / błąd
        // GAS) nie zafałszował ceny relatywnej.
        const draftVariantLabel = _draftVariantDefs.find((d) => d.key === key)?.label;
        const resolvedLabel = resolveDisplayLabel(
          draftVariantLabel ?? variantsByKey.get(key)?.label,
          getPriceLabel(key),
          key
        );
        // Tylko wiersze z etykietą wariantu: tam zapis porównuje pole z
        // data-orig, więc zwinięty tekst nie nadpisze zapisanej etykiety.
        // Klucz natywny zapisuje pole przy każdym flushu — tam nie zwijamy.
        const label =
          (active.id === "dyplomy" || active.id === "dyplomy-eko") && variantsByKey.get(key)
            ? collapseDuplicatedQtySuffix(resolvedLabel)
            : resolvedLabel;
        if (
          active.id !== "druk-cad" &&
          active.id !== "druk-a4-a3" &&
          active.id !== "solwent" &&
          active.id !== "plakaty-wf" &&
          active.id !== "wlepki" &&
          active.id !== "banner" &&
          active.id !== "folia" &&
          active.id !== "zaproszenia" &&
          active.id !== "ulotki" &&
          active.id !== "canvas" &&
          active.id !== "artykuly" &&
          active.id !== "uslugi" &&
          active.id !== "wizytowki" &&
          active.id !== "vouchery" &&
          active.id !== "dyplomy" &&
          active.id !== "dyplomy-eko"
        ) {
          const groupLabel = getProductGroupLabel(label);
          if (groupLabel !== previousGroup) {
            isBoldGroup = !isBoldGroup;
            previousGroup = groupLabel;
          }
        }

        const value = prices[key];
        const useAltLabel =
          active.id === "laminowanie"
            ? isLaminowanieEmphasizedRow(key) ||
              (previousLaminowanieSection === "BINDOWANIE" && isBoldGroup)
            : isBoldGroup;

        const priceFormula = variantsByKey.get(key)?.priceFormula;
        const liveResolved = priceFormula ? liveResolvedByKey?.get(key) : undefined;
        const displayPrice = priceFormula
          ? typeof liveResolved === "number"
            ? liveResolved.toFixed(2)
            : ""
          : formatPriceForInput(value);
        const isUnresolvedFormula = Boolean(priceFormula) && typeof liveResolved !== "number";

        const rowClasses = ["settings-price-row"];
        if (active.id === "zaproszenia") {
          rowClasses.push("settings-price-row--compact");
        }

        const materialSizeOption = variantsByKey.get(key)?.materialSizeOptions?.[0];
        const materialSizeText = materialSizeOption
          ? formatMaterialSizeOption(materialSizeOption)
          : "";

        // Oznaczenie „do uzupełnienia" (Etap 1b, D-102): pusta lub 0 cena
        // (poza wierszami z ceną pochodną, które mają własny status). Tylko
        // prezentacja — nie zmienia wartości w input (flushInputs zachowuje
        // 0/null), więc sposób zapisu zostaje nietknięty.
        const isPriceToComplete =
          !priceFormula && (value === null || value === 0 || !Number.isFinite(value as number));

        // Reguła "tylko natywne klucze mają pole edycji etykiety" miała
        // odróżniać prawdziwe custom-subgroup (etykieta w variant.label jest
        // tam autorytatywna) od zwykłego progu pod ISTNIEJĄCYM, natywnym
        // kluczem kalkulatora — ale "Dodaj wariant" zapisuje VariantDefinition
        // dla KAŻDEGO dodanego wiersza, więc samo variantsByKey.get(key) myli
        // oba przypadki. Dla Wizytówek sprawdzamy wprost 6 realnych, natywnych
        // kształtów klucza (format × laminat × ilość) zamiast gołego prefiksu
        // "wizytowki-", który pasowałby też do freeform kluczy custom-subgroup
        // (np. "wizytowki-wizytowki-85x55-foliowane-50szt").
        const isWizytowkiNativeKey =
          active.id === "wizytowki" &&
          (/^wizytowki-(85x55|90x50)-(none|matt_gloss|softtouch)-\d+szt$/.test(key) ||
            /^wizytowki-deluxe_(uv3d_softtouch|uv3d_gold_softtouch)-\d+szt$/.test(key));
        rows.push(`
          <tr data-key="${escapeHtml(key)}" class="${escapeHtml(rowClasses.join(" "))}">
          <td class="settings-td-product">
            ${
              variantsByKey.get(key) && !isWizytowkiNativeKey
                ? `<input type="text" data-field="label" data-label-target="variant" data-orig="${escapeHtml(label)}" value="${escapeHtml(label)}" title="Nazwa wariantu — edytuj, aby zmienić etykietę pozycji. Legenda (opis pod nazwą) pozostaje osobno. Wyczyść pole, żeby wrócić do automatycznej." class="settings-input settings-input--label settings-product-label${useAltLabel ? " settings-product-label--alt" : ""}">`
                : `<input type="text" data-field="label" value="${escapeHtml(label)}" title="Etykieta generowana automatycznie — edytuj, aby nadpisać. Wyczyść pole, żeby wrócić do automatycznej." class="settings-input settings-input--label settings-product-label${useAltLabel ? " settings-product-label--alt" : ""}">`
            }
            ${materialSizeText ? `<span class="settings-product-materialsize" style="display:block; font-size:0.8em; color:#7a8a9a;">${escapeHtml(materialSizeText)}</span>` : ""}
            ${(() => {
              const catsText = getSurchargeRowCategoriesText(key);
              return catsText
                ? `<span class="settings-product-surcharge-cats" style="display:block; font-size:0.8em; color:#7a8a9a;">${escapeHtml(catsText)}</span>`
                : "";
            })()}
            ${isPriceToComplete ? `<span class="settings-product-todo" title="Cena nie jest wpisana — pozycja nie trafi do koszyka, dopóki nie podasz ceny">⚠️ do uzupełnienia</span>` : ""}
            ${priceFormula ? `<span class="settings-product-materialsize" style="display:block; font-size:0.8em; color:#7a8a9a;" title="Cena liczona na żywo od innego papieru">🔗 ${priceFormula.op === "percent" ? `${priceFormula.value >= 0 ? "+" : ""}${escapeHtml(String(priceFormula.value))}%` : `${priceFormula.value >= 0 ? "+" : ""}${escapeHtml(String(priceFormula.value))} zł`} od bazowego</span>` : ""}
          </td>
          <td class="settings-td-price">
            <input data-field="unitPrice" type="text" inputmode="decimal" autocomplete="off" aria-label="${escapeHtml(`Cena: ${label}`)}" data-orig="${escapeHtml(displayPrice)}" value="${escapeHtml(displayPrice)}" placeholder="${isUnresolvedFormula ? "brak bazy" : "—"}" class="settings-input settings-input--price"${priceFormula ? ` disabled title="${isUnresolvedFormula ? "Brak progu bazowego dla tej ilości — sprawdź papier bazowy albo edytuj ręcznie po usunięciu formuły" : "Cena liczona na żywo — edytuj cenę papieru bazowego"}" style="${isUnresolvedFormula ? "border-color:#dc2626;color:#dc2626;" : "opacity:0.75;"}"` : ""}>
          </td>
          <td class="settings-td-del">
            ${
              isProtectedRateKey(key)
                ? `<span class="settings-protected-note" title="${escapeHtml(protectedRateNote(key))}" style="font-size:0.75em; color:#7a8a9a;">${escapeHtml(protectedRateNote(key))}</span>`
                : `<button type="button" data-action="delete" data-key="${escapeHtml(key)}" data-label="${escapeHtml(label)}" class="settings-btn-del" title="Usuń pozycję">✕</button>`
            }
          </td>
        </tr>
      `);
      });

      if (emptySubgroups.length > 0) {
        rows.push(`
          <tr class="settings-section-row">
            <td colspan="3"><strong>Puste podgrupy (bez wariantów)</strong></td>
          </tr>
        `);
        emptySubgroups.forEach(({ value: prefix, label }) => {
          rows.push(`
            <tr class="settings-price-row settings-empty-subgroup-row" data-subgroup-prefix="${escapeHtml(prefix)}">
              <td class="settings-td-product" colspan="2">
                <span class="settings-product-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
                <span style="display:block; font-size:0.8em; color:#7a8a9a;">Brak wariantów — niewidoczna dla klienta</span>
              </td>
              <td class="settings-td-del">
                <button type="button" data-action="delete-subgroup" data-subgroup-prefix="${escapeHtml(prefix)}" data-label="${escapeHtml(label)}" class="settings-btn-del" title="Usuń pustą podgrupę">✕</button>
              </td>
            </tr>
          `);
        });
      }

      tbody.innerHTML = rows.join("");

      tbody.querySelectorAll<HTMLButtonElement>("[data-action='delete']").forEach((button) => {
        button.addEventListener("click", () => {
          const key = button.dataset.key ?? "";
          if (!key) return;
          const label = button.dataset.label || key;
          // Dopłata globalna: ✕ usuwa CAŁĄ dopłatę (stawkę + wariant), nie samą
          // stawkę — ta sama funkcja co select „Usuń" i ✕ listy.
          if (key.startsWith("modifier-dyn-")) {
            // Flush (z pominięciem usuwanego wiersza) jest w removeGlobalSurcharge,
            // po potwierdzeniu.
            removeGlobalSurcharge(key.slice("modifier-dyn-".length));
            return;
          }
          // Kategorie z listy dozwolonych (dziś: zaproszenia) zapisują znacznik
          // trwałego usunięcia zamiast zwykłego delete — bez tego fabryczny klucz
          // wraca po scaleniu z fabryką/arkuszem. Dla WSZYSTKICH innych kategorii
          // zachowanie ✕ jest niezmienione.
          const useTombstone =
            isTombstoneAllowedForCategory(active.id) && isTombstoneSuppressedKey(active.id, key);
          if (useTombstone && D232_OPTION_KEYS.includes(key)) {
            if (
              !window.confirm(
                optionTombstoneConfirmMessage(label, otherTabLabelsForKey(key, active.id))
              )
            )
              return;
          } else if (useTombstone ? !confirmTombstone(label) : !confirmDelete(label)) return;
          // Zgoda → flush cudzych wierszy (bez usuwanego) → dopiero zmiana (D-237).
          if (!flushOrReport(key)) return;
          delete prices[key];
          delete customPriceLabels[key];
          deleteVariantDefinition(key);
          // Draft kreatora też: inaczej „Zapisz cennik" (upsert każdego draftu)
          // przywraca definicję już bez ceny — „duch" bez wiersza i bez ✕.
          _draftVariantDefs = _draftVariantDefs.filter((d) => d.key !== key);
          updateDraftIndicator();
          if (useTombstone) prices[buildTombstoneKey(key)] = 1;
          autoCleanupEmptySubgroupForKey(active.id, key, prices);
          renderTabs();
          renderTable();
          syncAddCategorySelection();
        });
      });

      // Usuwanie pustej podgrupy: mutacja w pamięci + re-render, dokładnie jak
      // przy usuwaniu wiersza ceny wyżej — utrwalane przez "Zapisz"
      // (setPriceSubgroups(customPriceSubgroups)). Defensywny re-check gwarantuje,
      // że nigdy nie skasujemy podgrupy, która w międzyczasie dostała wariant.
      tbody
        .querySelectorAll<HTMLButtonElement>("[data-action='delete-subgroup']")
        .forEach((button) => {
          button.addEventListener("click", () => {
            const prefix = button.dataset.subgroupPrefix ?? "";
            if (!prefix) return;
            const stillEmpty = getEmptyCustomSubgroups(active.id, prices).some(
              (s) => s.value === prefix
            );
            if (!stillEmpty) {
              if (!flushOrReport()) return;
              renderTable();
              return;
            }
            if (!confirmDelete(button.dataset.label || prefix)) return;
            if (!flushOrReport()) return;
            const groups = customPriceSubgroups[active.id];
            if (groups) delete groups[prefix];
            renderTabs();
            renderTable();
            syncAddCategorySelection();
          });
        });

      renderUnrenderedSection();
      refreshFactoryAndRestore();
    }

    function renderUnrenderedSection(): void {
      const section = container.querySelector<HTMLElement>("#unrendered-section");
      const tbody = container.querySelector<HTMLElement>("#unrendered-tbody");
      if (!section || !tbody) return;

      const rendered = new Set<string>();
      const allVariantDefs = getVariantDefinitions();
      const sellableMalyCanonKeys = getSellableMalyCanonKeys(prices);
      for (const cat of getRenderedCategories(prices)) {
        for (const key of getCategoryKeys(prices, cat)) rendered.add(key);
        // Wariant liczy się jako wyrenderowany TYLKO gdy ma wpis w `prices`:
        // tabela kategorii buduje wiersze wyłącznie z getCategoryKeys
        // (Object.keys(prices)), więc wariant bez wpisu (np. cena "do
        // uzupełnienia" zgubiona w scaleniu z arkusza GAS, applyCatalogState —
        // remotePrices nie zawiera klucza bez ceny, a VariantDefinition
        // przetrwa osobno) nie ma w zakładce ani wiersza, ani ✕. Dawniej
        // dopisywaliśmy go tu po samym dopasowaniu kategorii — powstawał
        // "duch" niewidoczny nigdzie. Teraz trafia do "Pozycje bez zakładki"
        // z ✕; klientka usuwa go i w razie potrzeby dodaje od nowa kreatorem.
        // Wiersze z wpisem (także null "⚠️ do uzupełnienia") bez zmian.
        // Wyłączone dla "inne": jej "prefixes" to lista DOKŁADNYCH
        // nierozpoznanych kluczy cen, nie prawdziwe prefiksy.
        // "plakaty-a4-a3" dostaje TEN SAM filtr jak getCategoryKeys
        // (filterPlakatyA4A3SettingsKeys) — inaczej Mały Canon (martwy klucz,
        // zmatchowany przez custom-subgroup wariantu) wróciłby do `rendered`
        // i zniknąłby z sekcji "Pozycje bez zakładki", którą D-205 specjalnie
        // dla takich kluczy zbudował.
        if (cat.id !== "inne") {
          for (const variant of allVariantDefs) {
            if (!(variant.key in prices)) continue;
            if (!keyMatchesCategory(variant.key, cat)) continue;
            if (
              cat.id === "plakaty-a4-a3" &&
              filterPlakatyA4A3SettingsKeys([variant.key], sellableMalyCanonKeys).length === 0
            ) {
              continue;
            }
            rendered.add(variant.key);
          }
        }
        if (categorySupportsCustomSubgroups(cat.id)) {
          for (const sub of getEmptyCustomSubgroups(cat.id, prices)) rendered.add(sub.value);
        }
      }
      // Dopłaty globalne (ADR-I §2.5 / dynamicSurcharges.ts) mają WŁASNĄ sekcję
      // zarządzania (patrz "Dopłaty globalne" niżej w tym pliku) — ale ich
      // klucz `__surcharge__{id}` to VariantDefinition BEZ odpowiadającego
      // wpisu w `prices` (sama stawka żyje osobno pod `modifier-dyn-{id}`,
      // już łapanym przez prefiks "modifier-" kategorii "modifiers"), więc
      // getCategoryKeys() (która skanuje wyłącznie Object.keys(prices)) nigdy
      // go nie dodaje do `rendered`. Bez tego każda dopłata globalna fałszywie
      // pokazywała się tu jako „do usunięcia", mimo że ma własny, osiągalny
      // przycisk ✕ w sekcji „Dopłaty globalne".
      for (const surcharge of getSurchargeDefinitions()) {
        rendered.add(buildSurchargeAssignmentKey(surcharge.id));
      }
      // Materiały dynamiczne (mat__{kategoria}__{id}) i formaty CAD
      // (__cad_format__{id}) — ta sama sytuacja co dopłaty: wpis rejestru bez
      // wpisu w `prices` (ceny pod osobnymi kluczami progów/stawek). Usuwa się
      // je w „Usuń dodany materiał" / „Usuń format CAD", które kasują wpis
      // RAZEM z cenami; ✕ tutaj skasowałby sam wpis i osierocił ceny. Lista
      // z TEGO SAMEGO źródła co te selecty (getDeletableMaterials po
      // DELETE_MATERIAL_CATEGORY_OPTIONS, getDynamicCadFormats), a klucz
      // budowany jak w ich przyciskach — wpis, którego selecty nie pokazują
      // (prawdziwy sierota), zostaje tu z ✕.
      for (const opt of DELETE_MATERIAL_CATEGORY_OPTIONS) {
        for (const material of getDeletableMaterials(opt.value)) {
          rendered.add(buildMaterialAssignmentKey(opt.value, material.id));
        }
      }
      for (const format of getDynamicCadFormats()) {
        rendered.add(buildCadFormatAssignmentKey(format.id));
      }

      const unrendered = computeUnrenderedDeletableKeys(
        Object.keys(prices),
        allVariantDefs.map((v) => v.key),
        rendered,
        getFactoryDefaultPriceKeys()
      );

      if (unrendered.length === 0) {
        section.style.display = "none";
        tbody.innerHTML = "";
        return;
      }

      section.style.display = "";
      tbody.innerHTML = unrendered
        .map((key) => {
          const label = getPriceLabel(key);
          return `
            <tr class="settings-price-row" data-key="${escapeHtml(key)}">
              <td class="settings-td-product" colspan="2">
                <span class="settings-product-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
                <span style="display:block; font-size:0.75em; color:#9aa7b4;">${escapeHtml(key)}</span>
              </td>
              <td class="settings-td-del">
                <button type="button" data-action="delete-unrendered" data-key="${escapeHtml(key)}" data-label="${escapeHtml(label)}" class="settings-btn-del" title="Usuń pozycję bez zakładki">✕</button>
              </td>
            </tr>
          `;
        })
        .join("");

      tbody
        .querySelectorAll<HTMLButtonElement>("[data-action='delete-unrendered']")
        .forEach((button) => {
          button.addEventListener("click", () => {
            const key = button.dataset.key ?? "";
            if (!key) return;
            if (!confirmDelete(button.dataset.label || key)) return;
            // Wiersze „bez zakładki” nie mają pól ceny; flush chroni wpisy z tabeli.
            if (!flushOrReport()) return;
            const variant = getVariantDefinitions().find((v) => v.key === key);
            delete prices[key];
            delete customPriceLabels[key];
            deleteVariantDefinition(key);
            // Jak przy ✕ wiersza tabeli: bez tego „Zapisz cennik" wskrzesza draft.
            _draftVariantDefs = _draftVariantDefs.filter((d) => d.key !== key);
            updateDraftIndicator();
            if (variant) autoCleanupEmptySubgroupForKey(variant.categoryId, key, prices);
            renderTabs();
            renderTable();
            syncAddCategorySelection();
          });
        });
    }

    async function renderIdbPanel(): Promise<void> {
      const content = container.querySelector<HTMLElement>("#idb-content");
      if (!content) return;

      content.innerHTML = `<p class="idb-loading">Ładowanie rekordów z IDB…</p>`;

      let records: PriceRecord[];
      try {
        records = await priceStore.getAll();
      } catch (err) {
        content.innerHTML = `<p class="idb-error">Nie można załadować IDB: ${escapeHtml(String(err))}</p>`;
        return;
      }

      const visible = records
        .filter((r) => !r._deleted && !isTombstoneKey(r.label))
        .sort(
          (a, b) =>
            a.category.localeCompare(b.category) ||
            a.label.localeCompare(b.label) ||
            a.qtyFrom - b.qtyFrom
        );

      const groups = new Map<string, PriceRecord[]>();
      for (const r of visible) {
        const list = groups.get(r.category) ?? [];
        list.push(r);
        groups.set(r.category, list);
      }

      const sortedCats = [...groups.keys()].sort((a, b) => a.localeCompare(b));
      const dirtyCount = visible.filter((r) => r._dirty).length;

      const syncStatus = readSyncStatus();

      type CalmSyncState = "synced" | "pending" | "syncing" | "error";
      const CALM_BY_CODE: Record<
        SyncStatusCode,
        { state: CalmSyncState; icon: string; label: string }
      > = {
        ok: { state: "synced", icon: "✓", label: "Zsynchronizowany" },
        syncing: { state: "syncing", icon: "⟳", label: "Synchronizacja w toku…" },
        idle: { state: "pending", icon: "○", label: "Oczekuje na synchronizację" },
        unconfirmed: { state: "pending", icon: "○", label: "Oczekuje na synchronizację" },
        no_token: { state: "error", icon: "✕", label: "Błąd synchronizacji" },
        error: { state: "error", icon: "✕", label: "Błąd synchronizacji" },
      };

      let calm = CALM_BY_CODE[syncStatus.code] ?? CALM_BY_CODE.idle;
      // Lokalne zmiany cen czekające na wysyłkę → status „oczekuje", nawet jeśli ostatni sync był OK.
      if (calm.state === "synced" && dirtyCount > 0) {
        calm = { state: "pending", icon: "○", label: "Oczekuje na synchronizację" };
      }

      const lastSync = syncStatus.lastSyncedAt
        ? new Date(syncStatus.lastSyncedAt).toLocaleString("pl-PL")
        : "—";

      let html = `
        <div class="idb-sync-bar">
          <div class="idb-sync-status idb-sync-status--${calm.state}">
            <span class="idb-sync-icon">${calm.icon}</span>
            ${escapeHtml(calm.label)}
          </div>
          <div class="idb-sync-meta">
            Ostatnia aktualizacja: <strong>${escapeHtml(lastSync)}</strong>
            &nbsp;·&nbsp;
            <span class="idb-dirty-badge${dirtyCount > 0 ? " idb-dirty-badge--pending" : ""}">${dirtyCount} do sync</span>
          </div>
          ${syncStatus.message ? `<div class="idb-sync-detail">${escapeHtml(syncStatus.message)}</div>` : ""}
          <div class="idb-sync-actions">
            <button id="idb-btn-push" type="button" class="btn-primary idb-sync-btn">⬆ Push do GAS</button>
            <button id="idb-btn-pull" type="button" class="btn-secondary idb-sync-btn">⬇ Pull z GAS</button>
          </div>
        </div>
        <details class="idb-add-section" open>
          <summary class="idb-add-summary">+ Dodaj nowy rekord</summary>
          <div class="idb-add-form">
            <div class="idb-add-row">
              <label class="idb-add-label">Kategoria *</label>
              <input id="idb-new-category" type="text" class="settings-input idb-add-input" placeholder="np. druk">
            </div>
            <div class="idb-add-row">
              <label class="idb-add-label">Subkategoria</label>
              <input id="idb-new-subcategory" type="text" class="settings-input idb-add-input" placeholder="np. bw-a4">
            </div>
            <div class="idb-add-row">
              <label class="idb-add-label">Label (klucz) *</label>
              <input id="idb-new-label" type="text" class="settings-input idb-add-input" placeholder="np. druk-bw-a4-1-5">
            </div>
            <div class="idb-add-row">
              <label class="idb-add-label">Unit *</label>
              <input id="idb-new-unit" type="text" class="settings-input idb-add-input" value="szt">
            </div>
            <div class="idb-add-row">
              <label class="idb-add-label">qtyFrom (≥ 1) *</label>
              <input id="idb-new-qty-from" type="number" min="1" step="1" class="settings-input idb-add-input" value="1">
            </div>
            <div class="idb-add-row">
              <label class="idb-add-label">qtyTo (puste = brak granicy)</label>
              <input id="idb-new-qty-to" type="number" min="1" step="1" class="settings-input idb-add-input" placeholder="puste = null">
            </div>
            <div class="idb-add-row">
              <label class="idb-add-label">Cena (zł) *</label>
              <input id="idb-new-price" type="text" inputmode="decimal" autocomplete="off" class="settings-input idb-add-input" placeholder="0.00">
            </div>
            <button id="idb-btn-add" type="button" class="btn-success settings-action-btn">Dodaj rekord</button>
          </div>
        </details>
        <div class="idb-groups">
      `;

      for (const cat of sortedCats) {
        const rows = groups.get(cat)!;
        html += `
          <div class="idb-group">
            <div class="idb-group-header">${escapeHtml(cat)} <span class="idb-group-count">(${rows.length})</span></div>
            <table class="idb-table">
              <thead>
                <tr>
                  <th>Label</th>
                  <th class="idb-th-num">qtyFrom</th>
                  <th class="idb-th-num">qtyTo</th>
                  <th class="idb-th-unit">Unit</th>
                  <th class="idb-th-price">Cena</th>
                  <th class="idb-th-active">Aktywny</th>
                  <th class="idb-th-save"></th>
                </tr>
              </thead>
              <tbody>
        `;
        for (const r of rows) {
          html += `
            <tr data-id="${escapeHtml(r.id)}" class="${r.isActive ? "" : "idb-row-inactive"}">
              <td class="idb-td-label">${escapeHtml(r.label)}</td>
              <td class="idb-td-num">${r.qtyFrom}</td>
              <td class="idb-td-num">${r.qtyTo === null ? "∞" : r.qtyTo}</td>
              <td class="idb-td-unit">${escapeHtml(r.unit)}</td>
              <td class="idb-td-price">
                <input type="number" min="0" step="0.01"
                  class="idb-price-input settings-input"
                  data-id="${escapeHtml(r.id)}" value="${r.price}">
              </td>
              <td class="idb-td-active">
                <input type="checkbox" class="idb-active-checkbox"
                  data-id="${escapeHtml(r.id)}"${r.isActive ? " checked" : ""}>
              </td>
              <td class="idb-td-save">
                <button type="button" class="btn-primary idb-btn-save"
                  data-id="${escapeHtml(r.id)}">Zapisz</button>
              </td>
            </tr>
          `;
        }
        html += `
              </tbody>
            </table>
          </div>
        `;
      }

      html += `</div>`;
      content.innerHTML = html;
      bindIdbPanel(records);
    }

    function showIdbStatus(message: string, tone: "success" | "error" = "success"): void {
      const el = container.querySelector<HTMLElement>("#idb-status");
      if (!el) return;
      el.textContent = message;
      el.dataset.tone = tone;
      el.style.display = "block";
      window.setTimeout(() => {
        el.style.display = "none";
      }, 3200);
    }

    function bindIdbPanel(records: PriceRecord[]): void {
      const panel = container.querySelector<HTMLElement>("#idb-panel");
      if (!panel) return;

      const recordMap = new Map<string, PriceRecord>(records.map((r) => [r.id, r]));

      panel.querySelectorAll<HTMLButtonElement>(".idb-btn-save").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.id ?? "";
          const rec = recordMap.get(id);
          if (!rec) return;

          const row = panel.querySelector<HTMLTableRowElement>(`tr[data-id="${id}"]`);
          if (!row) return;

          const priceInput = row.querySelector<HTMLInputElement>(".idb-price-input");
          const activeCheckbox = row.querySelector<HTMLInputElement>(".idb-active-checkbox");

          const newPrice = Number.parseFloat(priceInput?.value.trim() ?? "");
          if (!Number.isFinite(newPrice) || newPrice < 0) {
            showIdbStatus("Błąd: cena musi być liczbą ≥ 0", "error");
            return;
          }

          try {
            await priceStore.put({
              ...rec,
              price: newPrice,
              isActive: activeCheckbox?.checked ?? rec.isActive,
              updatedAt: new Date().toISOString(),
              _dirty: true,
            });
            // Panel IDB pisze do cache’u odczytu; cennik (localStorage +
            // arkusz) jest źródłem prawdy, więc zmiana musi trafić także tam —
            // inaczej cofnęłoby ją najbliższe „Zapisz cennik”.
            syncRecordToDefaultPrices(rec.label, newPrice, activeCheckbox?.checked ?? rec.isActive);
            prices = loadPrices();
            await warmPriceCache();
            showIdbStatus("✓ Zapisano");
            await renderIdbPanel();
          } catch (err) {
            showIdbStatus(`Błąd zapisu: ${String(err)}`, "error");
          }
        });
      });

      const addBtn = panel.querySelector<HTMLButtonElement>("#idb-btn-add");
      addBtn?.addEventListener("click", async () => {
        const get = (id: string) => (panel.querySelector<HTMLInputElement>(id)?.value ?? "").trim();

        const category = get("#idb-new-category");
        const subcategory = get("#idb-new-subcategory");
        const label = get("#idb-new-label");
        const unit = get("#idb-new-unit");
        const qtyFromRaw = get("#idb-new-qty-from");
        const qtyToRaw = get("#idb-new-qty-to");
        const priceRaw = get("#idb-new-price");

        if (!category) {
          showIdbStatus("Błąd: kategoria jest wymagana", "error");
          return;
        }
        if (!label) {
          showIdbStatus("Błąd: label jest wymagany", "error");
          return;
        }
        if (!unit) {
          showIdbStatus("Błąd: unit jest wymagany", "error");
          return;
        }

        const idbPrice = parsePriceInput(priceRaw);
        if (idbPrice.state === "blad" || idbPrice.value === null) {
          showIdbStatus("Błąd: cena musi być liczbą ≥ 0 (np. 12,50)", "error");
          return;
        }
        const price = idbPrice.value;

        const qtyFrom = Number.parseInt(qtyFromRaw, 10);
        if (!Number.isFinite(qtyFrom) || qtyFrom < 1) {
          showIdbStatus("Błąd: qtyFrom musi być liczbą ≥ 1", "error");
          return;
        }

        let qtyTo: number | null = null;
        if (qtyToRaw !== "") {
          const n = Number.parseInt(qtyToRaw, 10);
          if (!Number.isFinite(n)) {
            showIdbStatus("Błąd: qtyTo musi być liczbą lub puste", "error");
            return;
          }
          if (n < qtyFrom) {
            showIdbStatus("Błąd: qtyTo musi być ≥ qtyFrom", "error");
            return;
          }
          qtyTo = n;
        }

        const now = new Date().toISOString();
        const newRecord: PriceRecord = {
          id: crypto.randomUUID(),
          category,
          subcategory,
          label,
          qtyFrom,
          qtyTo,
          unit,
          price,
          isActive: true,
          createdAt: now,
          updatedAt: now,
          syncedAt: null,
          _dirty: true,
          _deleted: false,
        };

        try {
          await priceStore.put(newRecord);
          await warmPriceCache();
          showIdbStatus(`✓ Dodano: ${escapeHtml(label)}`);
          await renderIdbPanel();
        } catch (err) {
          showIdbStatus(`Błąd dodawania: ${String(err)}`, "error");
        }
      });

      const pushBtn = panel.querySelector<HTMLButtonElement>("#idb-btn-push");
      pushBtn?.addEventListener("click", async () => {
        pushBtn.disabled = true;
        try {
          const result = await pushPricesToGas();
          if (!result.ok && result.error === "no_token") {
            clearAdminSession();
            window.location.hash = "#/";
            return;
          }
          showIdbStatus(
            result.ok
              ? `✓ Push: ${result.confirmed ?? 0}/${result.pushed ?? 0} potwierdzonych`
              : `Błąd push: ${result.error ?? "nieznany"}`,
            result.ok ? "success" : "error"
          );
        } finally {
          pushBtn.disabled = false;
        }
        await renderIdbPanel();
      });

      const pullBtn = panel.querySelector<HTMLButtonElement>("#idb-btn-pull");
      pullBtn?.addEventListener("click", async () => {
        pullBtn.disabled = true;
        try {
          const result = await pullPricesFromGas();
          if (!result.ok && result.error === "no_token") {
            clearAdminSession();
            window.location.hash = "#/";
            return;
          }
          showIdbStatus(
            result.ok
              ? `✓ Pull: ${result.pulled ?? 0} rek., scalono ${result.merged ?? 0}`
              : `Błąd pull: ${result.error ?? "nieznany"}`,
            result.ok ? "success" : "error"
          );
        } finally {
          pullBtn.disabled = false;
        }
        await renderIdbPanel();
      });
    }

    const isDebug = new URLSearchParams(window.location.search).get("debug") === "1";
    const _hSyncStatus = readSyncStatus();
    const _hSyncIcons: Record<SyncStatusCode, string> = {
      idle: "●",
      syncing: "●",
      ok: "●",
      no_token: "●",
      error: "●",
      unconfirmed: "●",
    };
    const _hLastSync = _hSyncStatus.lastSyncedAt
      ? new Date(_hSyncStatus.lastSyncedAt).toLocaleString("pl-PL")
      : "—";
    container.innerHTML = `
      <div class="settings-wrap">
        <div class="settings-header">
          <div>
            <h2 class="settings-title">⚙️ Ustawienia cen</h2>
            <p class="settings-subtitle">Cennik jest podzielony na kategorie. Wybierz sekcję i zmieniaj tylko te ceny, które do niej należą.</p>
          </div>
          ${
            isDebug
              ? `<div class="idb-mode-switcher">
            <button id="btn-mode-legacy" type="button" class="btn-secondary idb-mode-btn idb-mode-btn--active">Cennik (legacy)</button>
            <button id="btn-mode-idb" type="button" class="btn-secondary idb-mode-btn">Panel IDB</button>
          </div>`
              : ""
          }
          <button id="btn-price-overview" type="button" class="btn-secondary idb-sync-btn" style="min-height:44px">Podgląd cennika</button>
          <div class="settings-sync-mini">
            <span class="settings-sync-mini-status settings-sync-mini-status--${_hSyncStatus.code}">${_hSyncIcons[_hSyncStatus.code]} ${escapeHtml(_hSyncStatus.message)}</span>
            <span class="settings-sync-mini-ts">Sync: <strong>${escapeHtml(_hLastSync)}</strong></span>
            <button id="settings-btn-logout" type="button" class="btn-secondary idb-sync-btn">🔒 Wyloguj</button>
          </div>
        </div>

        <div id="needsreview-warning" class="settings-warning" style="display:none; margin:12px 0; padding:8px 10px; border-radius:6px; border:1px solid #f59e0b; background:#fffbeb; color:#92400e; font-size:13px;"></div>

        <div id="idb-panel" style="display:none">
          <div id="idb-status" class="idb-status" style="display:none"></div>
          <div id="idb-content"></div>
        </div>

        <div class="settings-layout">
          <div class="settings-main-col">
            <div id="category-tabs" class="settings-tabs"></div>

            <div class="settings-active-meta">
              <div>
                <div id="active-category-label" class="settings-active-label">—</div>
                <div id="active-category-desc" class="settings-active-desc"></div>
              </div>
              <div class="add-item-meta">
                <button type="button" id="btn-add-item" class="btn-primary" hidden>+ Dodaj nową rzecz</button>
                <div class="settings-count-badge">Pozycji: <span id="prices-count">0</span></div>
              </div>
            </div>

            <section id="cards-panel" class="cards-panel" hidden></section>

            <div class="settings-table-wrap">
              <table class="settings-table">
                <thead>
                  <tr>
                    <th class="settings-th-product">Produkt / opis</th>
                    <th class="settings-th-price">Cena (zł)</th>
                    <th class="settings-th-del">Usuń</th>
                  </tr>
                </thead>
                <tbody id="prices-tbody"></tbody>
              </table>
            </div>

            <div id="restore-tombstoned-host"></div>

            <div id="unrendered-section" class="settings-unrendered" style="display:none">
              <div class="settings-unrendered-head">
                <strong>Pozycje bez zakładki (do usunięcia)</strong>
                <span class="hint" style="display:block; font-size:0.8em; color:#7a8a9a;">
                  Klucze/warianty, które nie pasują do żadnej kategorii i nie renderują się
                  nigdzie w cenniku (np. „Mały Canon"). Niewidoczne dla klienta. Usuń je tutaj —
                  zmiana utrwala się po „Zapisz cennik".
                </span>
              </div>
              <div class="settings-table-wrap">
                <table class="settings-table">
                  <tbody id="unrendered-tbody"></tbody>
                </table>
              </div>
            </div>
          </div>

          <aside class="settings-actions-panel">
            <div class="settings-actions">
              <details class="settings-add-group kreator-panel kreator-collapsed" id="new-variant-panel" open>
                <summary class="settings-wizard-header settings-wizard-header--collapsible">
                  <span class="settings-wizard-title">Nowy wariant / produkt</span>
                  <span id="pending-count-badge" class="settings-pending-badge" style="display:none"></span>
                </summary>

                <div class="hint" style="margin-bottom:8px;">
                  Dodaj cenę dla nowej ilości albo nowy produkt.
                </div>
                <details class="kreator-how">
                  <summary>Jak to działa?</summary>
                  <div class="hint" style="margin-bottom:8px;">
                    Tu dodajesz nowy próg ilościowy do istniejącego produktu albo całkiem nową,
                    niezależną podkategorię (opcja "Nowa, niezależna podkategoria…" w punkcie 2).
                    Nowy papier/materiał widoczny w kilku kategoriach naraz → sekcja "Dodaj
                    materiał" niżej. Nowy format w druku CAD → sekcja "Dodaj format CAD" niżej.
                  </div>
                </details>

                <label class="settings-field">
                  <span class="settings-action-label">1. Kategoria</span>
                  <select id="new-price-category" class="settings-input">
                    ${getAddableCategories()
                      .map(
                        (category) => `<option value="${category.id}">${category.label}</option>`
                      )
                      .join("")}
                  </select>
                </label>
                <div id="new-price-wlepki-surcharge-hint" class="hint" hidden>
                  Dopłatę liczoną od ilości (np. za projekt) dodaj w Dopłatach globalnych → „+zł × ilość”. Wiersz w grupie cen nie dolicza się do niczego.
                </div>

                <label class="settings-field">
                  <span class="settings-action-label">2. Podgrupa</span>
                  <div class="settings-prefix-row" style="display:flex; gap:6px; align-items:center;">
                    <select id="new-price-prefix" class="settings-input" style="flex:1;"></select>
                    <button type="button" id="btn-rename-subgroup" class="settings-icon-btn" title="Zmień nazwę podgrupy" style="display:none">✎</button>
                  </div>
                  <div id="subgroup-option-hint" class="hint" style="display:none; margin-top:6px;"></div>
                  <div id="wizard-guard-msg" class="hint" style="display:none; color:#b45309; margin-top:6px;">
                    <span>Ta kategoria dodaje materiały przez «Nowy materiał» — kreator wariantów nie prowadzi dla niej podgrup.</span>
                    <button type="button" id="btn-wizard-guard-goto" class="btn-secondary settings-action-btn" style="width:auto; margin-top:6px; white-space:nowrap;">Przejdź do „Dodaj materiał”</button>
                  </div>
                </label>

                <div id="new-add-target" class="kreator-add-target" role="status" hidden></div>

                <div id="rename-subgroup-wrapper" class="settings-field" style="display:none">
                  <span class="settings-action-label">Nowa nazwa podgrupy</span>
                  <div style="display:flex; flex-wrap:wrap; gap:6px;">
                    <input id="rename-subgroup-input" type="text" class="settings-input" style="flex:1 1 160px; min-width:120px;">
                    <button type="button" id="btn-rename-subgroup-save" class="btn-success settings-action-btn" style="width:auto; flex:0 0 auto; white-space:nowrap;">Zapisz nazwę</button>
                    <button type="button" id="btn-rename-subgroup-cancel" class="btn-secondary settings-action-btn" style="width:auto; flex:0 0 auto; white-space:nowrap;">Anuluj</button>
                  </div>
                </div>

                <div id="new-subgroup-wrapper" class="settings-field" style="display:none">
                  <span class="settings-action-label">Nazwa nowej podgrupy</span>
                  <input id="new-price-subgroup" type="text" class="settings-input" placeholder="np. nowa podkategoria">
                  <div id="new-subgroup-dupe-hint" class="hint" style="display:none; color:#f59e0b; margin-top:4px;"></div>
                  <div id="new-reason-subgroup" class="kreator-field-error" hidden></div>
                </div>

                <div id="new-subgroup-scheme-wrapper" class="settings-field" style="display:none">
                  <span class="settings-action-label">Za co podajesz cenę?</span>
                  <select id="new-subgroup-scheme" class="settings-input">
                    <option value="interpolated">Za wpisaną ilość (np. 500 szt. = 180 zł)</option>
                    <option value="flat-per-unit">Za sztukę (cena × ilość)</option>
                    <option value="flat-rate">Jedna stała cena</option>
                  </select>
                </div>

                <div id="new-subgroup-materialsize-wrapper" class="settings-field kreator-extra-existing" style="display:none">
                  <span id="new-subgroup-material-label" class="settings-action-label">Materiał — opcjonalnie</span>
                  <select id="new-subgroup-material-list" class="settings-input" aria-labelledby="new-subgroup-material-label" style="display:none"></select>
                  <input id="new-subgroup-material" type="text" class="settings-input" aria-labelledby="new-subgroup-material-label" placeholder="np. 130g">
                  <span id="new-subgroup-size-label" class="settings-action-label">Rozmiar — opcjonalnie</span>
                  <select id="new-subgroup-size-list" class="settings-input" aria-labelledby="new-subgroup-size-label" style="display:none"></select>
                  <input id="new-subgroup-size" type="text" class="settings-input" aria-labelledby="new-subgroup-size-label" placeholder="np. A4">
                  <div id="new-subgroup-materialsize-note" class="hint" hidden></div>
                  <div id="new-subgroup-paper-hint" class="hint" role="status" style="display:none; margin-top:4px;"></div>
                </div>

                <div id="new-price-pages-wrapper" class="settings-field" style="display:none">
                  <span class="settings-action-label">Liczba stron</span>
                  <select id="new-price-pages-select" class="settings-input"></select>
                  <input id="new-price-pages-custom" type="number" min="1" max="500" step="1" inputmode="numeric" class="settings-input" style="display:none; margin-top:6px;" placeholder="np. 36">
                </div>

                <div id="new-price-qty-wrapper" class="settings-field" style="display:none">
                  <span id="new-price-qty-label" class="settings-action-label">3. Ilość (szt.)</span>
                  <input id="new-price-qty" type="text" inputmode="numeric" class="settings-input" placeholder="np. 500" aria-describedby="new-price-qty-error">
                  <div id="new-price-qty-error" class="hint kreator-field-error" hidden></div>
                  <div id="new-reason-qty" class="kreator-field-error" hidden></div>
                </div>

                <div id="new-price-max-wrapper" class="settings-field" style="display:none">
                  <span class="settings-action-label">Do (m²) — puste = bez górnej granicy</span>
                  <input id="new-price-max" type="text" inputmode="numeric" class="settings-input" placeholder="np. 25">
                </div>

                <label id="new-price-label-field" class="settings-field kreator-extra-optional">
                  <span id="new-price-label-desc" class="settings-action-label">3. Nazwa wariantu / produktu</span>
                  <input id="new-price-label" type="text" class="settings-input" placeholder="np. nazwa produktu">
                  <div id="new-price-label-help" class="hint" hidden>Nazwa wiersza w cenniku. Puste: nazwa utworzy się sama.</div>
                  <div id="new-reason-label" class="kreator-field-error" hidden></div>
                </label>

                <div id="new-price-mode-wrapper" class="settings-field kreator-extra" style="display:none">
                  <span class="settings-action-label">Sposób wpisania ceny</span>
                  <select id="new-price-mode" class="settings-input">
                    <option value="manual">Ręcznie</option>
                    <option value="relative">Relatywnie do innego papieru</option>
                  </select>
                </div>

                <div id="new-price-relative-wrapper" class="settings-field kreator-extra" style="display:none">
                  <span class="settings-action-label">Papier bazowy</span>
                  <select id="new-price-base-variant" class="settings-input"></select>
                  <div style="display:flex; gap:6px; margin-top:6px;">
                    <select id="new-price-relative-op" class="settings-input" style="flex:1;">
                      <option value="percent">% od ceny bazowej</option>
                      <option value="fixed">kwota do ceny bazowej (zł)</option>
                    </select>
                    <input id="new-price-relative-value" type="number" step="0.01" class="settings-input" style="width:100px;" placeholder="np. 20">
                  </div>
                  <div id="new-price-relative-error" class="hint" style="display:none; color:#dc2626; margin-top:4px;"></div>
                </div>

                <label class="settings-field">
                  <span id="new-price-value-label" class="settings-action-label">4. Cena (zł)</span>
                  <input id="new-price-value" type="text" inputmode="decimal" autocomplete="off" class="settings-input" placeholder="np. 45.00">
                  <div id="new-price-error" class="hint" style="display:none; color:#dc2626; margin-top:4px;"></div>
                  <div id="new-reason-price" class="kreator-field-error" hidden></div>
                  <div id="new-price-unit-line" class="hint kreator-unit-line" hidden></div>
                  <div id="new-price-empty-hint" class="hint" hidden></div>
                  <div id="new-price-warning" class="kreator-warning" role="status" hidden></div>
                </label>


                <label id="new-price-legend-field" class="settings-field kreator-extra">
                  <span class="settings-action-label">5. Opis legendy — opcjonalnie</span>
                  <input id="new-price-legend" type="text" class="settings-input" placeholder="np. opis widoczny w cenniku">
                  <div class="hint">Podpis pod nazwą produktu w kalkulatorze.</div>
                </label>

                <button type="button" id="new-extra-fields-toggle" class="btn-secondary settings-action-btn kreator-extra-toggle" aria-expanded="false" aria-controls="new-subgroup-materialsize-wrapper new-price-label-field new-price-legend-field new-price-mode-wrapper" hidden></button>

                <div id="new-price-placement" class="kreator-placement" role="status" hidden></div>
                <div id="new-reason-general" class="kreator-field-error" hidden></div>

                <div id="key-preview-wrap" class="settings-key-preview" style="display:none">
                  <details class="kreator-tech">
                    <summary>Szczegóły techniczne</summary>
                    <div class="kreator-tech-body">
                      <span class="settings-key-preview-label">Klucz:</span>
                      <code id="key-preview-value" class="settings-key-preview-code"></code>
                    </div>
                  </details>
                </div>

                <button id="btn-add-row" type="button" class="btn-success settings-action-btn" aria-describedby="new-price-placement">+ Dodaj wariant</button>
              </details>

              <hr class="settings-divider">

              <div class="settings-add-group" id="add-multi-category-group">
                <div class="settings-wizard-header">
                  <span class="settings-wizard-title">Nowy produkt do kilku kategorii naraz</span>
                </div>
                <div class="hint" style="margin-bottom:8px;">
                  Sposób wyceny decyduje, do jakich kategorii można dodać produkt — obie ceny nie
                  łączą się w jednym formularzu, bo liczą się zupełnie inaczej.
                </div>

                <div class="settings-tabs" id="multi-category-mode-tabs" role="tablist">
                  <button type="button" class="settings-tab settings-tab--active" data-mode="m2" role="tab" aria-selected="true">
                    <span class="settings-tab-label">Cena za m² (Banner / Solwent-Plakaty / Folia szroniona)</span>
                  </button>
                  <button type="button" class="settings-tab" data-mode="qty" role="tab" aria-selected="false">
                    <span class="settings-tab-label">Cena za sztukę (Dyplomy / Ulotki / Zaproszenia / Wizytówki / Plakaty)</span>
                  </button>
                </div>

              <details class="settings-add-group" id="add-material-group" style="margin-top:12px;">
                <summary class="settings-wizard-header settings-wizard-header--collapsible"><span class="settings-wizard-title">Dodaj materiał</span></summary>
                <div class="hint" style="margin-bottom:8px;">
                  Dodaje materiał (np. nowy papier) od razu do wybranych kategorii — pojawi się
                  w ich formularzach bez ręcznej edycji HTML.
                </div>

                <label class="settings-field">
                  <span class="settings-action-label">Nazwa materiału</span>
                  <input id="new-material-name" type="text" class="settings-input" placeholder="np. Papier 250g mat">
                </label>

                <div class="settings-field">
                  <span class="settings-action-label">Dostępny w kategoriach</span>
                  <details class="settings-multiselect" id="new-material-category-picker">
                    <summary id="new-material-category-summary" class="settings-input">Wybierz kategorie (0 zaznaczonych)</summary>
                    <div class="settings-multiselect-options">
                      ${MATERIAL_CATEGORY_OPTIONS.map(
                        (opt) => `
                      <label style="display:flex; align-items:center; gap:8px; margin:4px 0;">
                        <input type="checkbox" class="new-material-category" value="${opt.value}"> ${opt.label}
                      </label>`
                      ).join("")}
                    </div>
                  </details>
                </div>

                <div id="new-material-price-mode-wrapper" class="settings-field" style="display:none">
                  <span class="settings-action-label">Sposób wpisania ceny</span>
                  <select id="new-material-price-mode" class="settings-input">
                    <option value="manual">Ręcznie (progi od/do m²)</option>
                    <option value="relative">Relatywnie do innego materiału</option>
                  </select>
                </div>

                <div id="new-material-relative-wrapper" class="settings-field" style="display:none">
                  <span class="settings-action-label">Materiał bazowy</span>
                  <select id="new-material-base" class="settings-input"></select>
                  <div style="display:flex; gap:6px; margin-top:6px;">
                    <select id="new-material-relative-op" class="settings-input" style="flex:1;">
                      <option value="percent">% od ceny bazowej</option>
                      <option value="fixed">kwota do ceny bazowej (zł)</option>
                    </select>
                    <input id="new-material-relative-value" type="number" step="0.01" class="settings-input" style="width:100px;" placeholder="np. 20">
                  </div>
                  <div class="hint" style="margin-top:4px;">Progi (od/do m²) są przejmowane z materiału bazowego — cena przelicza się automatycznie, także po jego zmianie. Materiał bazowy musi być już zapisany („Zapisz cennik”).</div>
                  <div id="new-material-relative-error" class="hint" style="display:none; color:#dc2626; margin-top:4px;"></div>
                </div>

                <div id="new-material-tiers-group" class="settings-field">
                  <span class="settings-action-label">Progi cenowe (od m² / do m² — puste = bez górnej granicy / cena zł)</span>
                  <div id="new-material-tiers"></div>
                  <button type="button" id="btn-add-material-tier" class="btn-secondary settings-action-btn">+ Dodaj próg</button>
                </div>

                <button id="btn-add-material" type="button" class="btn-success settings-action-btn">+ Dodaj materiał</button>

                <hr class="settings-divider" style="margin:10px 0;">
                <div class="settings-field">
                  <span class="settings-action-label">Usuń dodany materiał</span>
                  <select id="delete-material-category" class="settings-input">
                    <option value="">— wybierz kategorię —</option>
                    ${DELETE_MATERIAL_CATEGORY_OPTIONS.map(
                      (opt) => `<option value="${opt.value}">${opt.label}</option>`
                    ).join("")}
                  </select>
                  <select id="delete-material-select" class="settings-input" style="margin-top:6px;" disabled>
                    <option value="">— najpierw wybierz kategorię —</option>
                  </select>
                  <button id="btn-delete-material" type="button" class="btn-secondary settings-action-btn" style="margin-top:6px;" disabled>✕ Usuń materiał (wraz z progami cen)</button>
                </div>
              </details>

              <details class="settings-add-group" id="add-cad-format-group" style="margin-top:12px;">
                <summary class="settings-wizard-header settings-wizard-header--collapsible"><span class="settings-wizard-title">Dodaj format CAD</span></summary>
                <div class="hint" style="margin-bottom:8px;">
                  Dodaje nowy format CAD (np. inny rozmiar rolki) — pojawi się od razu w
                  formularzu druku CAD. Format niesie własną długość bazową (do rozpoznania
                  druku formatowego vs. za metr bieżący) i do 4 stawek — wypełnij tylko te
                  tryby/rodzaje rozliczenia, które mają obowiązywać.
                </div>

                <label class="settings-field">
                  <span class="settings-action-label">Nazwa formatu</span>
                  <input id="new-cad-format-name" type="text" class="settings-input" placeholder="np. Rolka 1372">
                </label>

                <label class="settings-field">
                  <span class="settings-action-label">Szerokość (mm) — do rozpoznania w CAD Upload</span>
                  <input id="new-cad-format-base-width" type="number" min="1" step="1" class="settings-input" placeholder="np. 1372">
                  <span class="hint">Plik wgrany w CAD Upload dostanie ten format, gdy jego krótszy bok pasuje do szerokości (±3 mm).</span>
                </label>

                <label class="settings-field">
                  <span class="settings-action-label">Długość bazowa (mm) — do rozpoznania formatowe/za mb</span>
                  <input id="new-cad-format-base-length" type="number" min="1" step="1" class="settings-input" placeholder="np. 1000">
                </label>

                <div class="settings-field">
                  <span class="settings-action-label">Stawki (puste = tryb/rodzaj niedostępny dla tego formatu)</span>
                  <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; margin-top:6px;">
                    <label style="display:flex; flex-direction:column; gap:4px;">
                      <span style="font-size:12px;">Cz-B, formatowa (zł/szt)</span>
                      <input id="new-cad-format-bw-fmt" type="text" inputmode="decimal" autocomplete="off" class="settings-input">
                    </label>
                    <label style="display:flex; flex-direction:column; gap:4px;">
                      <span style="font-size:12px;">Cz-B, za mb (zł/mb)</span>
                      <input id="new-cad-format-bw-mb" type="text" inputmode="decimal" autocomplete="off" class="settings-input">
                    </label>
                    <label style="display:flex; flex-direction:column; gap:4px;">
                      <span style="font-size:12px;">Kolor, formatowa (zł/szt)</span>
                      <input id="new-cad-format-color-fmt" type="text" inputmode="decimal" autocomplete="off" class="settings-input">
                    </label>
                    <label style="display:flex; flex-direction:column; gap:4px;">
                      <span style="font-size:12px;">Kolor, za mb (zł/mb)</span>
                      <input id="new-cad-format-color-mb" type="text" inputmode="decimal" autocomplete="off" class="settings-input">
                    </label>
                  </div>
                </div>

                <button id="btn-add-cad-format" type="button" class="btn-success settings-action-btn">+ Dodaj format CAD</button>

                <hr class="settings-divider" style="margin:10px 0;">
                <div class="settings-field">
                  <span class="settings-action-label">Usuń dodany format</span>
                  <select id="delete-cad-format-select" class="settings-input">
                    <option value="">— wybierz format —</option>
                  </select>
                  <button id="btn-delete-cad-format" type="button" class="btn-secondary settings-action-btn" style="margin-top:6px;" disabled>✕ Usuń format</button>
                </div>
              </details>

              <details class="settings-add-group" id="add-surcharge-group" style="margin-top:12px;">
                <summary class="settings-wizard-header settings-wizard-header--collapsible"><span class="settings-wizard-title">Dodaj dopłatę globalną</span></summary>
                <div class="hint" style="margin-bottom:8px;">
                  Nowa dopłata — „+% do ceny” (np. "Dwustronne +40%") albo „+zł × ilość” (np.
                  5 zł za każdy projekt, ilość wpisuje się przy zamówieniu) albo „+zł kwota wpisywana” (kwota
                  domyślna z zakresem min–max, np. 20 zł w zakresie 20–50 zł, wpisywana przy zamówieniu) — pojawi się jako
                  checkbox w każdej zaznaczonej kategorii i doliczy się automatycznie po zaznaczeniu.
                  Zadziała TYLKO w kategoriach, które mają już wpisany w kodzie odczyt dopłat
                  (sprawdź przy danej kategorii, czy checkbox się pojawia po zapisaniu).
                  Typu dopłaty nie da się zmienić po dodaniu — wystarczy ją usunąć (✕) i dodać od nowa.
                </div>

                <fieldset class="settings-field surcharge-kind-fieldset">
                  <legend class="settings-action-label">Typ dopłaty</legend>
                  <label style="display:inline-flex; align-items:center; gap:6px; margin-right:16px;">
                    <input type="radio" name="new-surcharge-kind" value="percent" checked> +% do ceny
                  </label>
                  <label style="display:inline-flex; align-items:center; gap:6px; margin-right:16px;">
                    <input type="radio" name="new-surcharge-kind" value="perqty"> +zł × ilość
                  </label>
                  <label style="display:inline-flex; align-items:center; gap:6px;">
                    <input type="radio" name="new-surcharge-kind" value="amount"> +zł kwota wpisywana (zakres)
                  </label>
                </fieldset>

                <label class="settings-field">
                  <span class="settings-action-label">Nazwa dopłaty</span>
                  <input id="new-surcharge-name" type="text" class="settings-input" placeholder="np. Dwustronne" aria-describedby="new-surcharge-name-hint">
                </label>
                <div class="hint" id="new-surcharge-name-hint" style="margin:0 0 8px;">Krótko, bez ceny. Cenę dopiszemy sami, np. Rozłożenie wielu projektów (5,00 zł/szt.)</div>
                <div class="settings-field" id="new-surcharge-preview-field">
                  <span class="settings-action-label">Podgląd karty u klienta</span>
                  <div class="surcharge-grid" id="new-surcharge-preview" aria-live="polite"></div>
                </div>

                <label class="settings-field" id="new-surcharge-percent-field">
                  <span class="settings-action-label">Wysokość (%)</span>
                  <input id="new-surcharge-percent" type="number" min="0" step="0.1" class="settings-input" placeholder="np. 40">
                </label>

                <label class="settings-field" id="new-surcharge-amount-field" hidden>
                  <span class="settings-action-label">Kwota za 1 szt. (zł)</span>
                  <input id="new-surcharge-amount" type="text" inputmode="decimal" class="settings-input" placeholder="np. 5,00">
                </label>

                <div id="new-surcharge-range-fields" hidden>
                  <label class="settings-field">
                    <span class="settings-action-label">Kwota domyślna (zł)</span>
                    <input id="new-surcharge-default" type="text" inputmode="decimal" class="settings-input" placeholder="np. 20">
                  </label>
                  <label class="settings-field">
                    <span class="settings-action-label">Minimum (zł)</span>
                    <input id="new-surcharge-min" type="text" inputmode="decimal" class="settings-input" placeholder="np. 20">
                  </label>
                  <label class="settings-field">
                    <span class="settings-action-label">Maksimum (zł)</span>
                    <input id="new-surcharge-max" type="text" inputmode="decimal" class="settings-input" placeholder="np. 50">
                  </label>
                </div>

                <label class="settings-field" id="new-surcharge-qtylabel-field" hidden>
                  <span class="settings-action-label">Etykieta pola ilości</span>
                  <input id="new-surcharge-qtylabel" type="text" maxlength="${SURCHARGE_QTY_LABEL_MAX}" class="settings-input" placeholder="np. Liczba projektów (domyślnie: Ilość (szt.))">
                </label>

                <div class="settings-field">
                  <span class="settings-action-label">Dotyczy kategorii</span>
                  <details class="settings-multiselect" id="new-surcharge-category-picker">
                    <summary id="new-surcharge-category-summary" class="settings-input">Wybierz kategorie (0 zaznaczonych)</summary>
                    <div class="settings-multiselect-options">
                      ${getSurchargeAddableCategories()
                        .map((cat) => {
                          // „solwent" nalicza dopłaty dla obu rozdzielonych
                          // zakładek (patrz surchargeCategoryIdFor) — picker to
                          // sygnalizuje, żeby owner wiedział, że dopłata obejmie
                          // też „Plakaty A3-A0". Tylko warstwa wyświetlania —
                          // label kategorii w zakładce zostaje „Solwent - Plakaty".
                          const pickerLabel =
                            cat.id === "solwent" ? "Solwent - Plakaty i Plakaty A3-A0" : cat.label;
                          return `
                      <label style="display:flex; align-items:center; gap:8px; margin:4px 0;">
                        <input type="checkbox" class="new-surcharge-category" value="${escapeHtml(cat.id)}"> ${escapeHtml(pickerLabel)}
                      </label>`;
                        })
                        .join("")}
                    </div>
                  </details>
                </div>

                <button id="btn-add-surcharge" type="button" class="btn-success settings-action-btn">+ Dodaj dopłatę</button>

                <hr class="settings-divider" style="margin:10px 0;">
                <div class="settings-field">
                  <span class="settings-action-label">Istniejące dopłaty</span>
                  <div id="surcharge-list" class="surcharge-list"></div>
                </div>

                <hr class="settings-divider" style="margin:10px 0;">
                <div class="settings-field">
                  <span class="settings-action-label">Usuń dodaną dopłatę</span>
                  <select id="delete-surcharge-select" class="settings-input">
                    <option value="">— wybierz dopłatę —</option>
                  </select>
                  <button id="btn-delete-surcharge" type="button" class="btn-secondary settings-action-btn" style="margin-top:6px;" disabled>✕ Usuń dopłatę</button>
                </div>

                <div id="surcharge-mismatch-warning" class="settings-warning" style="display:none; margin-top:10px; padding:8px 10px; border-radius:6px; border:1px solid #f59e0b; background:#fffbeb; color:#92400e; font-size:13px;"></div>
              </details>

              <details class="settings-add-group" id="add-price-minimum-group" style="margin-top:12px;">
                <summary class="settings-wizard-header settings-wizard-header--collapsible"><span class="settings-wizard-title">Minimalna cena usługi (blokada koszyka)</span></summary>
                <div class="hint" style="margin-bottom:8px;">
                  Gdy cena samej usługi (przed dopłatami i EXPRESS) jest niższa niż minimum, kalkulator
                  pokazuje komunikat, NIE podnosi ceny i blokuje „Dodaj do koszyka”. Jedna reguła na kategorię
                  obejmuje wszystkie jej formularze; kategorii nie zmienia się w edycji (usuń ✕ i dodaj od nowa).
                  Wpisujesz tylko kwotę i — jeśli chcesz — podpowiedź dla klienta; resztę zdania ułoży program.
                </div>

                <label class="settings-field">
                  <span class="settings-action-label">Kategoria</span>
                  <select id="new-pm-category" class="settings-input">
                    ${getAddableCategories()
                      .filter((category) => PRICE_MINIMUM_ENFORCING_CATEGORY_IDS.has(category.id))
                      .map(
                        (category) =>
                          `<option value="${escapeHtml(category.id)}">${escapeHtml(category.label)}</option>`
                      )
                      .join("")}
                  </select>
                </label>

                <label class="settings-field">
                  <span class="settings-action-label">Minimalna cena (zł)</span>
                  <input id="new-pm-amount" type="text" inputmode="decimal" class="settings-input" placeholder="np. 30">
                </label>

                <label class="settings-field">
                  <span class="settings-action-label">Podpowiedź dla sprzedawcy (opcjonalnie)</span>
                  <textarea id="new-pm-message" class="settings-input" rows="2" maxlength="${priceMinimumHintMax()}" aria-describedby="new-pm-message-hint">${escapeHtml(PRICE_MINIMUM_DEFAULT_HINT)}</textarea>
                  <span id="new-pm-message-hint" class="hint" role="status"></span>
                </label>
                <div class="hint" style="margin:4px 0 8px;">Tak zobaczy to klient: <strong id="new-pm-preview"></strong></div>

                <button id="btn-add-price-minimum" type="button" class="btn-success settings-action-btn">+ Dodaj minimalną cenę</button>

                <div id="price-minimum-legacy-hint" class="hint" style="margin-top:10px;" hidden></div>

                <hr class="settings-divider" style="margin:10px 0;">
                <div class="settings-field">
                  <span class="settings-action-label">Ustawione minimalne ceny</span>
                  <div id="price-minimum-list" class="surcharge-list"></div>
                </div>

                <div id="price-minimum-warning" class="settings-warning" style="display:none; margin-top:10px; padding:8px 10px; border-radius:6px; border:1px solid #f59e0b; background:#fffbeb; color:#92400e; font-size:13px;"></div>
              </details>

              <details class="settings-add-group" id="add-bulk-paper-group" style="display:none; margin-top:12px;">
                <summary class="settings-wizard-header settings-wizard-header--collapsible"><span class="settings-wizard-title">Dodaj papier do kilku kategorii naraz</span></summary>
                <div class="hint" style="margin-bottom:8px;">
                  Tworzy nową, niezależną podkategorię o tej samej nazwie w każdej zaznaczonej
                  kategorii — progi ilość/cena wpisujesz osobno dla każdej (nie są współdzielone).
                </div>

                <label class="settings-field">
                  <span class="settings-action-label">Nazwa papieru / podkategorii</span>
                  <input id="bulk-paper-name" type="text" class="settings-input" placeholder="np. Kreda 250g">
                </label>

                <div class="settings-field">
                  <span class="settings-action-label">Dodaj do kategorii</span>
                  <details class="settings-multiselect" id="bulk-paper-category-picker">
                    <summary id="bulk-paper-category-summary" class="settings-input">Wybierz kategorie (0 zaznaczonych)</summary>
                    <div class="settings-multiselect-options">
                      ${BULK_PAPER_CATEGORY_OPTIONS.map(
                        (opt) => `
                      <label style="display:flex; align-items:center; gap:8px; margin:4px 0;">
                        <input type="checkbox" class="bulk-paper-category" value="${opt.value}"> ${escapeHtml(opt.label)}
                      </label>`
                      ).join("")}
                    </div>
                  </details>
                </div>

                <div id="bulk-paper-category-blocks"></div>

                <button id="btn-add-bulk-paper" type="button" class="btn-success settings-action-btn">+ Dodaj papier do zaznaczonych kategorii</button>
              </details>
              </div>

              <hr class="settings-divider">

              <div class="settings-persist-group">
                <button id="btn-save" type="button" class="btn-primary settings-action-btn">💾 Zapisz cennik</button>
                <button id="btn-reset" type="button" class="btn-secondary settings-action-btn">🔄 Przywróć</button>

                <div id="sync-status-block" class="settings-sync-status settings-sync-status--synced">
                  <span class="settings-sync-status-headline">Cennik zsynchronizowany</span>
                  <span class="settings-sync-status-meta">Ostatnia synchronizacja: —</span>
                  <span class="settings-sync-status-detail">Brak nowych zmian z GAS</span>
                </div>
              </div>

              <div id="draft-indicator" class="draft-indicator" style="display:none">● Niezapisane zmiany — kliknij „Zapisz cennik", aby utrwalić</div>

              <hr class="settings-divider">

              <details class="settings-add-group settings-backup-group">
                <summary class="settings-wizard-header settings-wizard-header--collapsible"><span class="settings-wizard-title">Kopia zapasowa i konserwacja</span></summary>
                <button id="btn-config-export" type="button" class="btn-secondary settings-action-btn">⬇ Pobierz kopię konfiguracji</button>
                <button id="btn-config-import" type="button" class="btn-secondary settings-action-btn">⬆ Wczytaj kopię konfiguracji</button>
                <button id="btn-subgroup-backfill" type="button" class="btn-secondary settings-action-btn">↕ Uzupełnij kolejność podgrup</button>
                <input id="config-import-file" type="file" accept="application/json,.json" style="display:none">
                <p class="settings-action-hint">Kopia zawiera wyłącznie cennik, warianty i podgrupy — bez PIN-u, tokenów i zamówień. Wczytanie kopii zapisuje dane lokalnie; do arkusza trafiają dopiero po „Zapisz cennik”.</p>
                <p class="settings-action-hint">Do importu wskaż wcześniej pobrany plik kopii konfiguracji. Po potwierdzeniu aplikacja automatycznie pobierze dodatkową kopię bezpieczeństwa bieżącego stanu z dopiskiem „-przed-importem” — nie musisz jej wybierać ani porównywać z importowanym plikiem; służy wyłącznie do ewentualnego cofnięcia tego importu w przyszłości.</p>
              </details>

              <div id="prices-sync" class="prices-sync" style="display:none">
                <div class="prices-sync-state"><span class="prices-sync-icon"></span><span class="prices-sync-label"></span></div>
                <div class="prices-sync-meta">Ostatnia aktualizacja: <strong class="prices-sync-time"></strong></div>
              </div>

              <div id="save-msg" class="settings-save-msg" style="display:none;"></div>
              <button id="btn-retry-revision" type="button" class="btn-secondary settings-action-btn" style="display:none;">🔄 Spróbuj ponownie pobrać wersję cennika</button>
              <button id="btn-fetch-remote" type="button" class="btn-secondary settings-action-btn" style="display:none;">📥 Pobierz ceny z arkusza</button>
            </div>
          </aside>
        </div>
      </div>
    `;

    const scrollTopButton = document.createElement("button");
    scrollTopButton.type = "button";
    scrollTopButton.className = "settings-scroll-top-btn";
    scrollTopButton.setAttribute("aria-label", "Wróć na górę");
    scrollTopButton.title = "Wróć na górę";
    scrollTopButton.textContent = "↑";
    scrollTopButton.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    container.appendChild(scrollTopButton);

    const _settingsLogoutBtn = container.querySelector<HTMLButtonElement>("#settings-btn-logout");
    _settingsLogoutBtn?.addEventListener("click", () => {
      clearAdminSession();
      window.location.hash = "#/";
    });

    // D-232: deklaracja PRZED pierwszym renderTable() (TDZ) — renderTable odświeża
    // też „Przywróć usuniętą pozycję" w zakładce kategorii.
    // Sekcję „Dopłaty i opcje fabryczne" wycofano: dublowała wiersze zakładek
    // (CAD, Introligatornia, Druk…); każda pozycja jest edytowalna i usuwalna ✕
    // tylko w swojej zakładce.
    const categoryRestoreHost = container.querySelector<HTMLElement>("#restore-tombstoned-host");

    renderTabs();
    renderTable();
    syncAddCategorySelection();
    updateDraftIndicator();

    const _btnModeLegacy = container.querySelector<HTMLButtonElement>("#btn-mode-legacy");
    const _btnModeIdb = container.querySelector<HTMLButtonElement>("#btn-mode-idb");
    const _idbPanel = container.querySelector<HTMLElement>("#idb-panel");
    const _legacyLayout = container.querySelector<HTMLElement>(".settings-layout");

    _btnModeLegacy?.addEventListener("click", () => {
      if (_idbPanel) _idbPanel.style.display = "none";
      if (_legacyLayout) _legacyLayout.style.display = "";
      _btnModeLegacy.classList.add("idb-mode-btn--active");
      _btnModeIdb?.classList.remove("idb-mode-btn--active");
    });

    _btnModeIdb?.addEventListener("click", () => {
      if (_idbPanel) _idbPanel.style.display = "";
      if (_legacyLayout) _legacyLayout.style.display = "none";
      _btnModeIdb.classList.add("idb-mode-btn--active");
      _btnModeLegacy?.classList.remove("idb-mode-btn--active");
      void renderIdbPanel();
    });

    // Asynchronicznie pobierz świeży stan z GAS (nie blokuje UI)
    fetchStateFromAppsScript()
      .then((fetched) => {
        if (!fetched.ok) return;
        const remote = fetched.state;

        let changed = false;

        // Ceny z GAS stosujemy tylko gdy localStorage jest pusty (bootstrap na nowym urządzeniu).
        // Jeśli localStorage zawiera już overrides, lokalny stan jest nowszy lub niezapisany –
        // nie nadpisujemy, żeby nowo dodane warianty nie znikały po reloadzie.
        if (Object.keys(remote.prices).length > 0) {
          try {
            const hasLocalPrices = Boolean(
              typeof localStorage !== "undefined" && localStorage.getItem(PRICES_STORAGE_KEY)
            );
            if (!hasLocalPrices) {
              withConfigDirtySuppressed(() =>
                setPrice("defaultPrices", remote.prices as Record<string, number | null>)
              );
              prices = loadPrices();
              changed = true;
            }
          } catch {
            /* ignore */
          }
        }

        if (remote.variants.length > 0) {
          // Warianty z GAS stosujemy tylko gdy localStorage jest pusty (bootstrap na nowym urządzeniu).
          // Jeśli localStorage zawiera już warianty, lokalny stan jest nowszy lub niezapisany –
          // nie nadpisujemy, żeby nowo dodane warianty nie znikały po reloadzie.
          const hasLocalVariants = Boolean(
            typeof localStorage !== "undefined" && localStorage.getItem(VARIANTS_STORAGE_KEY)
          );
          if (!hasLocalVariants) {
            // Zapis danych POCHODZĄCYCH z arkusza — bez zapalania znacznika dirty.
            withConfigDirtySuppressed(() => setVariantDefinitions(remote.variants));
            customPriceSubgroups = mergeVariantSubgroupsIntoRegistry(
              customPriceSubgroups,
              remote.variants
            );
            Object.assign(customPriceLabels, variantsToPriceLabels(remote.variants));
            changed = true;
          }
        }

        if (changed) {
          renderTabs();
          renderTable();
          syncAddCategorySelection();
        }
      })
      .catch(() => {
        /* offline – OK */
      });

    const addCategorySelect = container.querySelector<HTMLSelectElement>("#new-price-category");
    const addPrefixSelect = container.querySelector<HTMLSelectElement>("#new-price-prefix");
    const addSubgroupInput = container.querySelector<HTMLInputElement>("#new-price-subgroup");
    const addLabelInput = container.querySelector<HTMLInputElement>("#new-price-label");
    const addPriceInput = container.querySelector<HTMLInputElement>("#new-price-value");
    const addLegendInput = container.querySelector<HTMLInputElement>("#new-price-legend");
    const addQtyInput = container.querySelector<HTMLInputElement>("#new-price-qty");
    const addSubgroupMaterialInput =
      container.querySelector<HTMLInputElement>("#new-subgroup-material");
    const addSubgroupSizeInput = container.querySelector<HTMLInputElement>("#new-subgroup-size");
    const addSchemeSelect = container.querySelector<HTMLSelectElement>("#new-subgroup-scheme");
    const renameSubgroupBtn = container.querySelector<HTMLButtonElement>("#btn-rename-subgroup");
    const renameSubgroupWrapper = container.querySelector<HTMLElement>("#rename-subgroup-wrapper");
    const renameSubgroupInput = container.querySelector<HTMLInputElement>("#rename-subgroup-input");
    const renameSubgroupSaveBtn = container.querySelector<HTMLButtonElement>(
      "#btn-rename-subgroup-save"
    );
    const renameSubgroupCancelBtn = container.querySelector<HTMLButtonElement>(
      "#btn-rename-subgroup-cancel"
    );

    renameSubgroupBtn?.addEventListener("click", () => {
      const chosenCatId = addCategorySelect?.value || activeCategory;
      const prefix = addPrefixSelect?.value ?? "";
      const currentLabel = customPriceSubgroups[chosenCatId]?.[prefix]?.label ?? "";
      if (renameSubgroupInput) renameSubgroupInput.value = currentLabel;
      if (renameSubgroupWrapper) renameSubgroupWrapper.style.display = "";
    });

    renameSubgroupCancelBtn?.addEventListener("click", () => {
      if (renameSubgroupWrapper) renameSubgroupWrapper.style.display = "none";
      if (renameSubgroupInput) renameSubgroupInput.value = "";
    });

    renameSubgroupSaveBtn?.addEventListener("click", () => {
      if (!flushOrReport()) return;
      const chosenCatId = addCategorySelect?.value || activeCategory;
      const prefix = addPrefixSelect?.value ?? "";
      const newLabel = renameSubgroupInput?.value ?? "";
      try {
        customPriceSubgroups = updateSubgroupLabel(
          chosenCatId,
          prefix,
          newLabel,
          customPriceSubgroups
        );
        setPriceSubgroups(customPriceSubgroups);

        // Sam rejestr podgrup nigdy nie trafia do arkusza — nazwa przeżyje czyste
        // localStorage tylko wtedy, gdy wejdzie na KAŻDY próg tej podgrupy
        // (subgroupLabel jest zdenormalizowany). Bez tego rename ginął przy
        // odtworzeniu konfiguracji z danych GAS.
        const updatedVariants = applySubgroupToVariants(
          chosenCatId,
          prefix,
          { label: newLabel },
          getVariantDefinitions()
        );
        setVariantDefinitions(updatedVariants);
        markDraftFromVariants(updatedVariants, chosenCatId, prefix);

        if (renameSubgroupWrapper) renameSubgroupWrapper.style.display = "none";
        showStatus(
          "✓ Nazwa podgrupy zapisana lokalnie. Kliknij „Zapisz cennik”, aby zsynchronizować z arkuszem.",
          "success",
          true
        );
        renderTabs();
        renderTable();
        syncAddCategorySelection();
        updateDraftIndicator();
      } catch (err) {
        showStatus(resolveRenameSubgroupErrorMessage((err as Error)?.message ?? ""), "error");
      }
    });

    function updateKeyPreview(): void {
      const previewWrap = container.querySelector<HTMLElement>("#key-preview-wrap");
      const previewValue = container.querySelector<HTMLElement>("#key-preview-value");
      const chosenCategoryId = addCategorySelect?.value || activeCategory;
      const chosenCategory = findOrCreateCategory(
        renderedCategories,
        chosenCategoryId,
        getActiveCategory()
      );
      const selectedPrefix =
        addPrefixSelect?.value ||
        chosenCategory.newKeyPrefix ||
        chosenCategory.prefixes[0] ||
        "nowa-";
      const subgroupName = addSubgroupInput?.value.trim() || "";
      const productLabel = addLabelInput?.value.trim() || "";
      const qty = canonicalQtyText(
        container.querySelector<HTMLInputElement>("#new-price-qty")?.value ?? ""
      );

      // Canvas — kreator "Dodaj rozmiar": kształt klucza (dynamicMaterials)
      // jest inny niż buildUniqueQuantityKey/buildUniquePriceKey poniżej, więc
      // podgląd liczymy osobno, krótkim wczesnym returnem.
      if (chosenCategoryId === "canvas" && isCanvasSizeWizardPrefix(selectedPrefix)) {
        if (previewWrap) previewWrap.style.display = "";
        if (previewValue) {
          const parsedSize = parseCanvasWizardSize(productLabel);
          if (!parsedSize) {
            previewValue.textContent = "Uzupełnij: Rozmiar";
            previewValue.dataset.state = "incomplete";
          } else {
            const modeId = selectedPrefix === CANVAS_FRAMED_WIZARD_PREFIX ? "framed" : "unframed";
            const priceState = parsePriceInput(addPriceInput?.value ?? "").state;
            const preview = `canvas-${modeId}-${parsedSize.materialId}-1+`;
            previewValue.textContent =
              priceState === "do-uzupelnienia" ? `${preview}  ⚠️ cena do uzupełnienia` : preview;
            previewValue.dataset.state = priceState === "do-uzupelnienia" ? "to-complete" : "ready";
          }
        }
        return;
      }

      const wlepkiPreview = readWlepkiWizard();
      if (wlepkiPreview) {
        if (previewWrap) previewWrap.style.display = "";
        if (previewValue) {
          const { tierKey, error } = wlepkiPreview.evaluation;
          previewValue.textContent = tierKey ?? (error ? `Uzupełnij: ${error}` : "");
          previewValue.dataset.state = tierKey ? "ready" : "incomplete";
        }
        return;
      }

      // Broszury (D-218): klucz `${prefiks}${strony}str-${nakład}`.
      const broszuryPreviewPick =
        chosenCategoryId === "broszury-katalogi" ? parseBroszuryPrefix(selectedPrefix) : null;
      if (broszuryPreviewPick) {
        if (previewWrap) previewWrap.style.display = "";
        if (previewValue) {
          const pages = readBroszuryPagesField(container);
          const qtyOk = /^\d+$/.test(qty) && Number(qty) >= 1;
          if (pages === null || !qtyOk) {
            previewValue.textContent =
              pages === null ? "Uzupełnij: Liczba stron" : "Uzupełnij: Nakład";
            previewValue.dataset.state = "incomplete";
          } else {
            previewValue.textContent = buildBroszuryKey(
              broszuryPreviewPick.paper,
              broszuryPreviewPick.format,
              pages,
              Number(qty)
            );
            previewValue.dataset.state = "ready";
          }
        }
        return;
      }

      const dupeHint = container.querySelector<HTMLElement>("#new-subgroup-dupe-hint");
      if (dupeHint) {
        const existingOptions =
          selectedPrefix === CUSTOM_PREFIX_VALUE && subgroupName && addPrefixSelect
            ? Array.from(addPrefixSelect.options).map((o) => ({
                value: o.value,
                label: o.textContent ?? "",
              }))
            : [];
        const likelyMatch =
          existingOptions.length > 0
            ? findLikelySubgroupDuplicate(existingOptions, subgroupName)
            : null;
        if (likelyMatch) {
          dupeHint.textContent = `⚠️ Czy nie chodzi Ci o istniejącą pozycję "${likelyMatch}"? Wybierz ją z listy "Podgrupa" powyżej zamiast tworzyć nową, osobną podkategorię — inaczej te ceny wylądują w „Pozostałe”, poza "${chosenCategory.label}".`;
          dupeHint.style.display = "";
        } else {
          dupeHint.style.display = "none";
        }
      }

      const previewScheme = resolveFormCalcScheme(
        chosenCategoryId,
        selectedPrefix,
        addSchemeSelect?.value ?? "",
        getEffectiveVariantDefinitions()
      );
      const isCustom = selectedPrefix === CUSTOM_PREFIX_VALUE;
      const previewMode = resolveUseQtyMode(
        chosenCategoryId,
        isCustomSubgroupSelection(chosenCategoryId, selectedPrefix),
        previewScheme,
        selectedPrefix
      )
        ? "qty"
        : "name";

      // Podgląd klucza jest ZAWSZE widoczny (R7). Gdy brakuje wymaganego pola,
      // pokazuje „Uzupełnij: …" zamiast cicho znikać (display:none).
      const { missing } = buildKeyPreviewState({
        mode: previewMode,
        isCustomSubgroup: isCustom,
        subgroupNameRaw: subgroupName,
        qtyRaw: qty,
        labelRaw: productLabel,
      });
      if (previewWrap) previewWrap.style.display = "";
      if (!previewValue) return;

      if (missing.length > 0) {
        previewValue.textContent = `Uzupełnij: ${missing.join(", ")}`;
        previewValue.dataset.state = "incomplete";
        return;
      }

      const chosenPrefix = isCustom
        ? buildUniqueSubgroupPrefix(
            resolveNewSubgroupBasePrefix(chosenCategory.id),
            subgroupName,
            prices,
            customPriceSubgroups[chosenCategory.id] ?? {}
          )
        : selectedPrefix;
      const existingPreviewKey = isCustom
        ? null
        : previewMode === "qty" && !isQuantityBasedCategory(chosenCategoryId)
          ? findExistingQuantityKey(chosenCategoryId, chosenPrefix, qty, prices)
          : findVariantBySignature(chosenCategoryId, chosenPrefix, productLabel, qty, prices);
      const preview =
        existingPreviewKey ??
        (previewMode === "qty"
          ? buildUniqueQuantityKey(chosenCategoryId, chosenPrefix, qty, prices)
          : buildUniquePriceKey(chosenPrefix, productLabel, prices));

      // Pusta/0 cena = „do uzupełnienia" (D-102): klucz powstaje, ale podgląd
      // oznacza, że wariant nie trafi do koszyka zanim cena zostanie wpisana.
      const priceState = parsePriceInput(addPriceInput?.value ?? "").state;
      previewValue.textContent =
        priceState === "do-uzupelnienia" ? `${preview}  ⚠️ cena do uzupełnienia` : preview;
      previewValue.dataset.state = priceState === "do-uzupelnienia" ? "to-complete" : "ready";
    }

    // Wlepki: wspólna ocena pól kreatora (przycisk, podgląd klucza i zapis
    // czytają to samo). Zapytania lokalne — wołane też przed inicjalizacją
    // outer-constów (jak updateAddButtonState).
    function readWlepkiWizard(): {
      target: WlepkiWizardTarget;
      evaluation: ReturnType<typeof evaluateWlepkiTierInput>;
    } | null {
      const categoryValue =
        container.querySelector<HTMLSelectElement>("#new-price-category")?.value || activeCategory;
      if (categoryValue !== "wlepki") return null;
      const prefixValue =
        container.querySelector<HTMLSelectElement>("#new-price-prefix")?.value ?? "";
      const target = resolveWlepkiTarget(prefixValue);
      if (!target) return null;
      const materials = getWlepkiWizardMaterials();
      const existingSztQtys =
        target.kind === "szt" && target.source !== "new"
          ? [
              ...getWlepkiExistingSztQtys(target.prefix, prices),
              ...(target.source === "dynamic"
                ? (
                    getCombinedMaterials("wlepkiSzt").find((m) => m.id === target.materialId)
                      ?.tiers ?? []
                  ).map((t) => t.max ?? t.min)
                : []),
            ]
          : [];
      const existingM2Tiers =
        target.kind === "m2" && target.source === "dynamic" && target.materialId
          ? collectWlepkiDynamicM2Tiers(target.materialId)
          : target.kind === "m2" && target.source === "native"
            ? getWlepkiExistingNativeM2Tiers(target.prefix, prices)
            : [];
      const evaluation = evaluateWlepkiTierInput({
        target,
        nameRaw: container.querySelector<HTMLInputElement>("#new-price-label")?.value ?? "",
        fromRaw: canonicalQtyText(
          container.querySelector<HTMLInputElement>("#new-price-qty")?.value ?? ""
        ),
        toRaw: container.querySelector<HTMLInputElement>("#new-price-max")?.value ?? "",
        price: parsePriceInput(
          container.querySelector<HTMLInputElement>("#new-price-value")?.value ?? ""
        ),
        existingSztQtys,
        existingM2Tiers,
        takenMaterialIds: materials.filter((m) => m.kind === target.kind).map((m) => m.id),
      });
      return { target, evaluation };
    }

    // Jedno miejsce łączące wszystkie przyczyny nieaktywności „Dodaj"
    // (strażnik 1a ma pierwszeństwo) — wołane z każdego miejsca, które zmienia
    // pola kreatora. Nie nadpisuje stanu strażnika osobno; guardReason wchodzi
    // do computeAddDisabledReason jako przyczyna o najwyższym priorytecie.
    // D-246: przycisk + podpowiedzi panelu (pasek „Dodajesz do”, błąd ilości,
    // etykieta ceny, cena sztuki, ostrzeżenie o sąsiednich progach).
    function updateAddButtonState(): void {
      updateAddButtonStateCore();
      refreshAddPanelHints();
    }

    function refreshAddPanelHints(): void {
      const categorySelect = container.querySelector<HTMLSelectElement>("#new-price-category");
      const prefixSelect = container.querySelector<HTMLSelectElement>("#new-price-prefix");
      const subgroupInput = container.querySelector<HTMLInputElement>("#new-price-subgroup");
      updateAddTargetBar(container, categorySelect, prefixSelect, subgroupInput);
      updateQtyFieldError(container);
      updatePlacementBox();
      syncExtraFields();
      updatePricePresentation();
      routeDisabledReason();
    }

    // D-246 J: „Dodatkowe pola” — ukrywa je osobna klasa panelu (CSS), bez ruszania
    // style.display ustawianego przez syncAddCategorySelection. Pole wymagane nigdy
    // nie jest ukryte; ukryte pole z wartością albo błędem wymusza otwarcie panelu.
    function syncExtraFields(): void {
      const panel = container.querySelector<HTMLElement>("#new-variant-panel");
      const toggle = container.querySelector<HTMLButtonElement>("#new-extra-fields-toggle");
      if (!panel || !toggle) return;
      const prefixSelect = container.querySelector<HTMLSelectElement>("#new-price-prefix");
      const categorySelect = container.querySelector<HTMLSelectElement>("#new-price-category");
      const shown = (id: string): boolean =>
        (container.querySelector<HTMLElement>(`#${id}`)?.style.display ?? "none") !== "none";
      const guardActive = shown("wizard-guard-msg");
      const categoryId = categorySelect?.value ?? "";
      const pickedPrefix = prefixSelect?.value ?? "";
      const isNewSub = pickedPrefix === CUSTOM_PREFIX_VALUE;
      const scheme = resolveFormCalcScheme(
        categoryId,
        pickedPrefix,
        container.querySelector<HTMLSelectElement>("#new-subgroup-scheme")?.value ?? "",
        getEffectiveVariantDefinitions()
      );
      const useQtyMode = resolveUseQtyMode(
        categoryId,
        isCustomSubgroupSelection(categoryId, pickedPrefix),
        scheme,
        pickedPrefix
      );
      const wlepkiTarget = categoryId === "wlepki" ? resolveWlepkiTarget(pickedPrefix) : null;
      const labelRequired =
        !useQtyMode ||
        (categoryId === "canvas" && isCanvasSizeWizardPrefix(pickedPrefix)) ||
        wlepkiTarget?.source === "new";
      panel.classList.toggle("kreator-new-sub", isNewSub);
      panel.classList.toggle("kreator-label-required", labelRequired);

      const materialSizeAvailable = shown("new-subgroup-materialsize-wrapper");
      const labelOptionalAvailable = !labelRequired && shown("new-price-label-field");
      const modeAvailable = shown("new-price-mode-wrapper");
      const helpEl = container.querySelector<HTMLElement>("#new-price-label-help");
      if (helpEl) helpEl.hidden = !labelOptionalAvailable;
      const noteEl = container.querySelector<HTMLElement>("#new-subgroup-materialsize-note");
      if (noteEl) {
        const show = materialSizeAvailable && !isNewSub;
        noteEl.hidden = !show;
        const multiCount = container.querySelector<HTMLElement>(
          "#new-subgroup-materialsize-wrapper"
        )?.dataset.multiList;
        noteEl.textContent = show
          ? multiCount
            ? `Materiałów do wyboru: ${multiCount}. Zmienisz w „Karty w kalkulatorze”.`
            : `Zmiana obejmie wszystkie nakłady w „${prefixSelect?.selectedOptions[0]?.textContent?.trim() ?? ""}”.`
          : "";
      }

      const hiddenMaterialSize = materialSizeAvailable && !isNewSub;
      const parts: string[] = [];
      if (hiddenMaterialSize) parts.push("materiał", "rozmiar");
      if (labelOptionalAvailable) parts.push("opisy");
      else parts.push("opis legendy");
      if (modeAvailable) parts.push("sposób wpisania ceny");
      toggle.hidden = guardActive;

      const value = (id: string): string =>
        container.querySelector<HTMLInputElement>(`#${id}`)?.value ?? "";
      const forced =
        !guardActive &&
        (value("new-price-legend").trim() !== "" ||
          (labelOptionalAvailable && value("new-price-label").trim() !== "") ||
          (modeAvailable && value("new-price-mode") !== "manual") ||
          container.querySelector<HTMLElement>("#new-price-relative-error")?.style.display === "" ||
          (hiddenMaterialSize &&
            (value("new-subgroup-material") !== (panel.dataset.loadedMaterial ?? "") ||
              value("new-subgroup-size") !== (panel.dataset.loadedSize ?? ""))));
      const open = forced || panel.dataset.userOpen === "1";
      panel.classList.toggle("kreator-collapsed", !open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-disabled", forced ? "true" : "false");
      toggle.textContent = open ? "Ukryj dodatkowe pola" : `Dodatkowe pola: ${parts.join(", ")}`;
    }

    // D-246 G: powód nieaktywnego „Dodaj” pod właściwym polem, zawsze widoczny
    // (title zostaje) i powiązany przez aria-describedby.
    function routeDisabledReason(): void {
      const addBtn = container.querySelector<HTMLButtonElement>("#btn-add-row");
      const targets: Record<string, string> = {
        subgroup: "new-reason-subgroup",
        qty: "new-reason-qty",
        label: "new-reason-label",
        price: "new-reason-price",
        general: "new-reason-general",
      };
      const reason =
        addBtn?.disabled && !addBtn.title.startsWith("Kalkulator nie użyje") ? addBtn.title : "";
      let route = "";
      if (reason) {
        if (reason === SUBGROUP_PLACEHOLDER_REASON) route = "general";
        else if (/^Wpisz cenę|^Cena /.test(reason)) route = "price";
        else if (/podgrup|Nazwa nie może|Nazwa zaczyna się/i.test(reason)) route = "subgroup";
        else if (/ilo[śs]ć|nakład/i.test(reason)) route = "qty";
        else if (/cen[aęy]/i.test(reason)) route = "price";
        else if (/nazw|rozmiar|opis/i.test(reason)) route = "label";
        else route = "general";
      }
      const qtyError = container.querySelector<HTMLElement>("#new-price-qty-error");
      for (const [name, id] of Object.entries(targets)) {
        const el = container.querySelector<HTMLElement>(`#${id}`);
        if (!el) continue;
        const show = name === route && !(name === "qty" && qtyError && !qtyError.hidden);
        el.textContent = show ? reason : "";
        el.hidden = !show;
      }
      const describedBy: Record<string, string> = {
        subgroup: "new-price-subgroup",
        qty: "new-price-qty",
        label: "new-price-label",
        price: "new-price-value",
      };
      for (const [name, inputId] of Object.entries(describedBy)) {
        const input = container.querySelector<HTMLElement>(`#${inputId}`);
        if (!input) continue;
        const id = targets[name];
        const ids = (input.getAttribute("aria-describedby") ?? "")
          .split(/\s+/)
          .filter((x) => x && x !== id);
        if (name === route && reason) ids.push(id);
        if (ids.length) input.setAttribute("aria-describedby", ids.join(" "));
        else input.removeAttribute("aria-describedby");
      }
      if (addBtn) {
        const ids = ["new-price-placement"];
        if (route) ids.push(targets[route]);
        addBtn.setAttribute("aria-describedby", ids.join(" "));
      }
    }

    /** Stan ceny do zdania „gdzie się pojawi” (D-246 P1). */
    function readPlacementPriceState(categoryId: string): PlacementPriceState {
      if (hasNativeSubgroupRenderer(categoryId)) return "given";
      const price = parsePriceInput(
        container.querySelector<HTMLInputElement>("#new-price-value")?.value ?? ""
      );
      if (price.state !== "do-uzupelnienia") return "given";
      return price.value === null ? "empty" : "zero";
    }

    // D-246 F: jedno zdanie „gdzie się pojawi” przed dodaniem; „kalkulator nie
    // użyje tej ceny” blokuje przycisk (powód widać w ramce, bez najeżdżania).
    function updatePlacementBox(): void {
      const box = container.querySelector<HTMLElement>("#new-price-placement");
      const addBtn = container.querySelector<HTMLButtonElement>("#btn-add-row");
      if (!box) return;
      const hide = (): void => {
        box.hidden = true;
        box.textContent = "";
        box.className = "kreator-placement";
        box.dataset.missingPrice = "";
      };
      const categorySelect = container.querySelector<HTMLSelectElement>("#new-price-category");
      const prefixSelect = container.querySelector<HTMLSelectElement>("#new-price-prefix");
      if (!categorySelect || !prefixSelect || prefixSelect.options.length === 0) return hide();
      if (isSubgroupPlaceholderSelected(prefixSelect)) return hide();
      const categoryId = categorySelect.value;
      const pickedPrefix = prefixSelect.value;
      // Kreatory z własną walidacją (Canvas, Wlepki, Broszury, Zaproszenia za sztukę)
      // sprawdzają swoje przypadki same — tu bez zdania.
      if (
        (categoryId === "canvas" && isCanvasSizeWizardPrefix(pickedPrefix)) ||
        categoryId === "wlepki" ||
        (categoryId === "broszury-katalogi" && parseBroszuryPrefix(pickedPrefix) !== null) ||
        (categoryId === "zaproszenia" && parseZaproszeniaSztPrefix(pickedPrefix) !== null)
      ) {
        return hide();
      }
      const scheme = resolveFormCalcScheme(
        categoryId,
        pickedPrefix,
        container.querySelector<HTMLSelectElement>("#new-subgroup-scheme")?.value ?? "",
        getEffectiveVariantDefinitions()
      );
      const isCustom = isCustomSubgroupSelection(categoryId, pickedPrefix);
      const useQtyMode = resolveUseQtyMode(categoryId, isCustom, scheme, pickedPrefix);
      const parsedQty = parseQuantityInput(
        container.querySelector<HTMLInputElement>("#new-price-qty")?.value ?? ""
      );
      const label =
        container.querySelector<HTMLInputElement>("#new-price-label")?.value.trim() ?? "";
      if (useQtyMode ? !parsedQty.ok : !label) return hide();
      // Dyplomy/Vouchery: zdanie podaje już „#new-subgroup-paper-hint” (jedna podpowiedź).
      const paperHint = container.querySelector<HTMLElement>("#new-subgroup-paper-hint");
      if (paperHint && paperHint.style.display !== "none" && paperHint.textContent) return hide();
      const categoryLabel = categorySelect.selectedOptions[0]?.textContent?.trim() ?? "";
      const qty = parsedQty.ok ? parsedQty.qty : null;
      const probeKey = useQtyMode
        ? buildQuantityKey(categoryId, pickedPrefix, String(qty ?? ""))
        : `${normalizePricePrefix(pickedPrefix)}${slugifyKeySegment(label)}`;
      const placement = resolveAddPlacement({
        categoryId,
        categoryLabel,
        prefix: pickedPrefix,
        isCustomSubgroup: pickedPrefix === CUSTOM_PREFIX_VALUE || isCustom,
        scheme,
        useQtyMode,
        qty,
        probeKey,
        rangeEvaluation: evaluateRangeKeyAddition(categoryId, probeKey, prices, !useQtyMode),
        subgroupName: container.querySelector<HTMLInputElement>("#new-price-subgroup")?.value ?? "",
        material: container.querySelector<HTMLInputElement>("#new-subgroup-material")?.value ?? "",
        size: container.querySelector<HTMLInputElement>("#new-subgroup-size")?.value ?? "",
      });
      if (!placement) return hide();
      // P1: pozycja bez ceny nie daje karty. Kategorie, które pokazują ją z „—”,
      // zostają przy zwykłym zdaniu i linii „Puste: …”.
      const priceState = readPlacementPriceState(categoryId);
      const described = describePlacement(placement, priceState);
      const pricePlacement = placement.kind === "form" || placement.kind === "card";
      box.dataset.missingPrice = pricePlacement && priceState !== "given" ? "1" : "";
      box.textContent = described.text;
      box.hidden = false;
      box.className = `kreator-placement kreator-placement--${
        described.blocks
          ? "block"
          : placement.kind === "unknown" || box.dataset.missingPrice
            ? "unknown"
            : "ok"
      }`;
      if (described.blocks && addBtn) {
        addBtn.disabled = true;
        addBtn.title = described.text;
      }
    }

    // Etykieta ceny (za co jest cena), cena sztuki, „Puste: …” i ostrzeżenie o
    // tańszym większym nakładzie — wszystko z funkcji src/core/addItem.
    function updatePricePresentation(): void {
      const labelEl = container.querySelector<HTMLElement>("#new-price-value-label");
      const unitEl = container.querySelector<HTMLElement>("#new-price-unit-line");
      const emptyEl = container.querySelector<HTMLElement>("#new-price-empty-hint");
      const warnEl = container.querySelector<HTMLElement>("#new-price-warning");
      const categorySelect = container.querySelector<HTMLSelectElement>("#new-price-category");
      const prefixSelect = container.querySelector<HTMLSelectElement>("#new-price-prefix");
      const priceEl = container.querySelector<HTMLInputElement>("#new-price-value");
      const qtyEl = container.querySelector<HTMLInputElement>("#new-price-qty");
      const addBtn = container.querySelector<HTMLButtonElement>("#btn-add-row");
      if (!labelEl || !categorySelect || !prefixSelect || !priceEl) return;
      const categoryId = categorySelect.value;
      const pickedPrefix = prefixSelect.value;
      const scheme = resolveFormCalcScheme(
        categoryId,
        pickedPrefix,
        container.querySelector<HTMLSelectElement>("#new-subgroup-scheme")?.value ?? "",
        getEffectiveVariantDefinitions()
      );
      const isCustom = isCustomSubgroupSelection(categoryId, pickedPrefix);
      const useQtyMode = resolveUseQtyMode(categoryId, isCustom, scheme, pickedPrefix);
      const wlepkiTarget = categoryId === "wlepki" ? resolveWlepkiTarget(pickedPrefix) : null;
      const basis = resolvePriceBasis({
        categoryId,
        prefix: pickedPrefix,
        scheme,
        useQtyMode,
        isCanvasSize: categoryId === "canvas" && isCanvasSizeWizardPrefix(pickedPrefix),
        isZaproszeniaSzt:
          categoryId === "zaproszenia" && parseZaproszeniaSztPrefix(pickedPrefix) !== null,
        wlepkiKind: wlepkiTarget?.kind ?? null,
      });
      labelEl.textContent = `4. ${basis ? priceFieldLabel(basis, getCategoryUnitForms(categoryId)) : "Cena (zł)"}`;

      const price = parsePriceInput(priceEl.value);
      const parsedQty = parseQuantityInput(qtyEl?.value ?? "");
      const qtyShown =
        container.querySelector<HTMLElement>("#new-price-qty-wrapper")?.style.display !== "none";
      const totalPrice = price.state === "ok" ? price.value : null;
      if (unitEl) {
        const line =
          basis === "total-qty" &&
          qtyShown &&
          parsedQty.ok &&
          totalPrice !== null &&
          !addBtn?.title.startsWith("Kalkulator nie użyje")
            ? formatUnitPriceLine(totalPrice, parsedQty.qty, getCategoryUnitForms(categoryId))
            : null;
        unitEl.textContent = line ?? "";
        unitEl.hidden = !line;
      }
      if (emptyEl) {
        const saidAlready =
          container.querySelector<HTMLElement>("#new-price-placement")?.dataset.missingPrice ===
            "1" ||
          container.querySelector<HTMLElement>("#new-subgroup-paper-hint")?.dataset.missingPrice ===
            "1";
        const show =
          priceEl.value.trim() === "" && Boolean(addBtn) && !addBtn!.disabled && !saidAlready;
        emptyEl.textContent = show ? "Puste: klient zobaczy „—” i nie doda do koszyka." : "";
        emptyEl.hidden = !show;
      }
      if (warnEl) {
        let warning: string | null = null;
        if (basis === "total-qty" && parsedQty.ok && totalPrice !== null && totalPrice > 0) {
          const broszuryPick =
            categoryId === "broszury-katalogi" ? parseBroszuryPrefix(pickedPrefix) : null;
          const pages = broszuryPick ? readBroszuryPagesField(container) : null;
          const effectivePrefix =
            broszuryPick && pages !== null
              ? buildBroszuryPagesPrefix(broszuryPick.paper, broszuryPick.format, pages)
              : pickedPrefix;
          if (effectivePrefix !== CUSTOM_PREFIX_VALUE && !(broszuryPick && pages === null)) {
            const keyForQty = (q: string) => buildQuantityKey(categoryId, effectivePrefix, q);
            const tiers = collectTiersByKeyShape(
              prices,
              keyForQty,
              (k) => prices[buildTombstoneKey(k)] !== undefined
            ).filter((t) => t.qty !== parsedQty.qty);
            tiers.push({ qty: parsedQty.qty, price: totalPrice });
            warning = describeNeighbourWarning(tiers, parsedQty.qty);
          }
        }
        warnEl.textContent = warning ?? "";
        warnEl.hidden = !warning;
      }
    }

    function updateAddButtonStateCore(): void {
      // Zapytania lokalne (jak syncAddCategorySelection), NIE outer-const
      // addCategorySelect itd. — ta funkcja jest wołana z syncAddCategorySelection
      // już przy montażu, zanim te consty się zainicjalizują (TDZ).
      const addRowBtn = container.querySelector<HTMLButtonElement>("#btn-add-row");
      if (!addRowBtn) return;
      const categorySelect = container.querySelector<HTMLSelectElement>("#new-price-category");
      const prefixSelect = container.querySelector<HTMLSelectElement>("#new-price-prefix");
      const subgroupInput = container.querySelector<HTMLInputElement>("#new-price-subgroup");
      const schemeSelect = container.querySelector<HTMLSelectElement>("#new-subgroup-scheme");
      const qtyInput = container.querySelector<HTMLInputElement>("#new-price-qty");
      const labelInput = container.querySelector<HTMLInputElement>("#new-price-label");
      const priceInputEl = container.querySelector<HTMLInputElement>("#new-price-value");

      const chosenCategoryId = categorySelect?.value || activeCategory;
      const chosenCategory = findOrCreateCategory(
        renderedCategories,
        chosenCategoryId,
        getActiveCategory()
      );
      const guardReason = isCategoryWithoutWizardSubgroups(chosenCategory)
        ? "Ta kategoria dodaje materiały przez «Nowy materiał» — kreator wariantów jej nie prowadzi."
        : null;
      const selectedPrefix =
        prefixSelect?.value || chosenCategory.newKeyPrefix || chosenCategory.prefixes[0] || "nowa-";

      // D-246 A: placeholder „— wybierz podgrupę —” (wybranej podgrupy nie ma na liście).
      if (isSubgroupPlaceholderSelected(prefixSelect)) {
        addRowBtn.disabled = true;
        addRowBtn.title = SUBGROUP_PLACEHOLDER_REASON;
        return;
      }

      // Canvas — kreator "Dodaj rozmiar": reguły inne niż generyczny
      // qty/name-mode poniżej (rozmiar zamiast ilości/nazwy, cena wymagana —
      // zob. komentarz przy tryWriteDynamicMaterialAssignment).
      if (chosenCategoryId === "canvas" && isCanvasSizeWizardPrefix(selectedPrefix)) {
        const sizeRaw = labelInput?.value.trim() ?? "";
        const priceState = parsePriceInput(priceInputEl?.value ?? "").state;
        const reason = !sizeRaw
          ? "Uzupełnij: Rozmiar."
          : !parseCanvasWizardSize(sizeRaw)
            ? "Rozmiar musi być w formacie SZEROKOŚĆxWYSOKOŚĆ w cm, np. 60x40."
            : priceState === "blad"
              ? "Cena musi być liczbą ≥ 0."
              : priceState === "do-uzupelnienia"
                ? "Wpisz cenę za sztukę — ten kreator wymaga ceny, żeby rozmiar był widoczny w kalkulatorze."
                : null;
        addRowBtn.disabled = reason !== null;
        addRowBtn.title = reason ?? "";
        return;
      }

      const wlepkiState = readWlepkiWizard();
      if (wlepkiState) {
        addRowBtn.disabled = wlepkiState.evaluation.error !== null;
        addRowBtn.title = wlepkiState.evaluation.error ?? "";
        return;
      }

      // Broszury (D-218): liczba stron, nakład i cena > 0 wymagane.
      if (chosenCategoryId === "broszury-katalogi" && parseBroszuryPrefix(selectedPrefix)) {
        const qtyRaw = canonicalQtyText(qtyInput?.value ?? "");
        const priceInput = parsePriceInput(priceInputEl?.value ?? "");
        const reason =
          readBroszuryPagesField(container) === null
            ? "Wybierz liczbę stron (liczba całkowita od 1 do 500)."
            : !/^\d+$/.test(qtyRaw) || !(Number(qtyRaw) >= 1)
              ? "Wpisz nakład (liczba całkowita większa od 0)."
              : priceInput.state !== "ok" || !((priceInput.value ?? 0) > 0)
                ? "Wpisz cenę za wpisaną ilość sztuk (liczba większa od 0)."
                : null;
        addRowBtn.disabled = reason !== null;
        addRowBtn.title = reason ?? "";
        return;
      }

      const isCustom = selectedPrefix === CUSTOM_PREFIX_VALUE;
      const subgroupNameRaw = subgroupInput?.value ?? "";
      const existingOptions =
        isCustom && prefixSelect
          ? Array.from(prefixSelect.options).map((o) => ({
              value: o.value,
              label: o.textContent ?? "",
            }))
          : [];
      const scheme = resolveFormCalcScheme(
        chosenCategoryId,
        selectedPrefix,
        schemeSelect?.value ?? "",
        getEffectiveVariantDefinitions()
      );
      const mode = resolveUseQtyMode(
        chosenCategoryId,
        isCustomSubgroupSelection(chosenCategoryId, selectedPrefix),
        scheme,
        selectedPrefix
      )
        ? "qty"
        : "name";
      const reason = computeAddDisabledReason({
        guardReason,
        mode,
        isCustomSubgroup: isCustom,
        categoryId: chosenCategoryId,
        subgroupNameRaw,
        duplicateSubgroup: isExactSubgroupDuplicate(subgroupNameRaw, existingOptions),
        qtyRaw: qtyInput?.value ?? "",
        labelRaw: labelInput?.value ?? "",
        priceState: parsePriceInput(priceInputEl?.value ?? "").state,
      });
      addRowBtn.disabled = reason !== null;
      addRowBtn.title = reason ?? "";
    }

    // Wspólny refresh: podgląd klucza + stan przycisku zawsze liczone razem z
    // tych samych pól, żeby nie rozjechały się przy żadnej ścieżce zmiany.
    // Walidacja pola ceny na poziomie pola (DoD p.1): błąd (ujemna/nieliczbowa)
    // = czerwona ramka + komunikat pod polem. „do uzupełnienia"/„ok" czyszczą
    // oba. Osobno od disabled/tooltipu przycisku — tu feedback przy samym polu.
    function updatePriceFieldValidity(): void {
      const priceInputEl = container.querySelector<HTMLInputElement>("#new-price-value");
      const priceErrorEl = container.querySelector<HTMLElement>("#new-price-error");
      if (!priceInputEl) return;
      const isError = parsePriceInput(priceInputEl.value).state === "blad";
      priceInputEl.classList.toggle("settings-input--error", isError);
      if (priceErrorEl) {
        priceErrorEl.textContent = isError
          ? "Cena musi być liczbą ≥ 0. Zostaw puste pole, aby oznaczyć „do uzupełnienia”."
          : "";
        priceErrorEl.style.display = isError ? "" : "none";
      }
    }

    // Podpowiedź (D-241): czy cena trafi do głównego formularza Dyplomów/Voucherów,
    // czy utworzy osobną kartę. Te same funkcje co kalkulator; tylko informacja.
    function updatePaperTableHint(): void {
      const hintEl = container.querySelector<HTMLElement>("#new-subgroup-paper-hint");
      if (!hintEl) return;
      const wrapper = container.querySelector<HTMLElement>("#new-subgroup-materialsize-wrapper");
      const categoryId = addCategorySelect?.value ?? "";
      const prefix = addPrefixSelect?.value ?? "";
      let hint: ReturnType<typeof describePaperTableHint> = null;
      if (wrapper && wrapper.style.display !== "none") {
        const name =
          prefix === CUSTOM_PREFIX_VALUE
            ? (addSubgroupInput?.value ?? "")
            : (customPriceSubgroups[categoryId]?.[prefix]?.label ?? "");
        hint = describePaperTableHint({
          categoryId,
          scheme: resolveFormCalcScheme(
            categoryId,
            prefix,
            addSchemeSelect?.value ?? "",
            getEffectiveVariantDefinitions()
          ),
          name,
          material: addSubgroupMaterialInput?.value ?? "",
          size: addSubgroupSizeInput?.value ?? "",
          price: readPlacementPriceState(categoryId),
        });
      }
      hintEl.dataset.missingPrice =
        hint && readPlacementPriceState(categoryId) !== "given" ? "1" : "";
      hintEl.textContent = hint?.text ?? "";
      hintEl.style.display = hint ? "" : "none";
    }

    function refreshWizardState(): void {
      updatePaperTableHint();
      updateKeyPreview();
      updateAddButtonState();
      updatePriceFieldValidity();
    }

    // D-246 J: zmiana kategorii lub podgrupy zwija dodatkowe pola i czyści wpisane w nich
    // niezapisane wartości (materiał i rozmiar wczytuje sync z istniejącej podgrupy — H).
    function resetExtraFields(): void {
      const panel = container.querySelector<HTMLElement>("#new-variant-panel");
      if (panel) panel.dataset.userOpen = "";
      if (addLegendInput) addLegendInput.value = "";
      const modeSelect = container.querySelector<HTMLSelectElement>("#new-price-mode");
      if (modeSelect) modeSelect.value = "manual";
      const relativeWrapper = container.querySelector<HTMLElement>("#new-price-relative-wrapper");
      if (relativeWrapper) relativeWrapper.style.display = "none";
      const relativeValue = container.querySelector<HTMLInputElement>("#new-price-relative-value");
      if (relativeValue) relativeValue.value = "";
    }

    function clearOptionalLabelAfterChange(): void {
      const panel = container.querySelector<HTMLElement>("#new-variant-panel");
      if (panel && !panel.classList.contains("kreator-label-required") && addLabelInput) {
        addLabelInput.value = "";
        refreshWizardState();
      }
    }

    container
      .querySelector<HTMLButtonElement>("#new-extra-fields-toggle")
      ?.addEventListener("click", () => {
        const panel = container.querySelector<HTMLElement>("#new-variant-panel");
        const toggle = container.querySelector<HTMLButtonElement>("#new-extra-fields-toggle");
        if (!panel || toggle?.getAttribute("aria-disabled") === "true") return;
        panel.dataset.userOpen = panel.dataset.userOpen === "1" ? "" : "1";
        refreshWizardState();
      });

    addCategorySelect?.addEventListener("change", () => {
      if (!flushOrReport()) {
        // Błędna cena: selektor wraca do aktywnej kategorii, tabela bez zmian.
        addCategorySelect.value = activeCategory;
        return;
      }
      activeCategory = addCategorySelect.value || activeCategory;
      resetExtraFields();
      renderTabs();
      renderTable();
      syncAddCategorySelection();
      refreshWizardState();
      clearOptionalLabelAfterChange();
    });

    addPrefixSelect?.addEventListener("change", () => {
      const pickedCategoryId = addCategorySelect?.value ?? "";
      if (addPrefixSelect.value === CUSTOM_PREFIX_VALUE && getAddItemCategory(pickedCategoryId)) {
        // Wpisane w kreatorze dane zostają: lista wraca do podgrupy, której dotyczą.
        addPrefixSelect.value = kreatorPrefix;
        openAddItem(pickedCategoryId, addPrefixSelect, true);
        return;
      }
      // Was a duplicate, partial copy of syncAddCategorySelection() that
      // only toggled #new-subgroup-wrapper and never re-synced
      // #new-price-qty-wrapper — so selecting an existing custom subgroup
      // prefix (or switching between prefixes generally) never re-showed
      // the "Ilość" field, even though submit-time validation correctly
      // required it. Calling the canonical sync function here fixes that
      // and removes the duplicate implementation so the two can't drift
      // apart again. Safe: previousPrefix stays selected after the
      // options rebuild (it's still in the freshly generated list), and
      // programmatic .value assignment doesn't re-fire "change".
      resetExtraFields();
      syncAddCategorySelection();
      refreshWizardState();
      clearOptionalLabelAfterChange();
    });

    addSchemeSelect?.addEventListener("change", () => {
      // Scheme drives qty-mode vs name-mode — re-sync so the "Ilość" /
      // "Nazwa" field toggles live when the admin changes the scheme.
      syncAddCategorySelection();
      refreshWizardState();
    });

    addSubgroupInput?.addEventListener("input", refreshWizardState);
    for (const field of SUBGROUP_LIST_FIELDS) {
      const listSelect = container.querySelector<HTMLSelectElement>(field.selectId);
      const listInput = container.querySelector<HTMLInputElement>(field.inputId);
      listSelect?.addEventListener("change", () => {
        if (listInput) applySubgroupListChoice(listSelect, listInput);
        refreshWizardState();
      });
      listInput?.addEventListener("input", refreshWizardState);
    }
    addQtyInput?.addEventListener("input", refreshWizardState);
    container
      .querySelector<HTMLInputElement>("#new-price-max")
      ?.addEventListener("input", refreshWizardState);
    addLabelInput?.addEventListener("input", refreshWizardState);
    addPriceInput?.addEventListener("input", refreshWizardState);
    const broszuryPagesSelect =
      container.querySelector<HTMLSelectElement>("#new-price-pages-select");
    const broszuryPagesCustom =
      container.querySelector<HTMLInputElement>("#new-price-pages-custom");
    broszuryPagesSelect?.addEventListener("change", () => {
      if (broszuryPagesCustom) {
        broszuryPagesCustom.style.display =
          broszuryPagesSelect.value === BROSZURY_OTHER_PAGES_VALUE ? "" : "none";
        if (broszuryPagesSelect.value === BROSZURY_OTHER_PAGES_VALUE) broszuryPagesCustom.focus();
      }
      refreshWizardState();
    });
    broszuryPagesCustom?.addEventListener("input", refreshWizardState);

    // Początkowy render: podgląd klucza jest widoczny od razu („Uzupełnij: …")
    // i przycisk ma poprawny stan. Tu, nie przy montażowym syncAddCategorySelection,
    // bo updateKeyPreview korzysta z outer-constów zadeklarowanych wyżej (TDZ).
    refreshWizardState();

    // Cena relatywna do papieru bazowego — jednorazowe wyliczenie (patrz komentarz
    // przy syncAddCategorySelection). Wypełnia #new-price-value tak jak admin
    // wpisałby cenę ręcznie; pole zostaje edytowalne, to tylko autouzupełnienie.
    function recomputeRelativePrice(): void {
      const modeSelect = container.querySelector<HTMLSelectElement>("#new-price-mode");
      const relativeError = container.querySelector<HTMLElement>("#new-price-relative-error");
      if (!modeSelect || modeSelect.value !== "relative") {
        if (relativeError) relativeError.style.display = "none";
        return;
      }

      const chosenCategoryId = addCategorySelect?.value || activeCategory;
      const baseVariantSelect =
        container.querySelector<HTMLSelectElement>("#new-price-base-variant");
      const opSelect = container.querySelector<HTMLSelectElement>("#new-price-relative-op");
      const valueInput = container.querySelector<HTMLInputElement>("#new-price-relative-value");
      const qty = canonicalQtyText(addQtyInput?.value ?? "");
      const basePrefix = baseVariantSelect?.value || "";
      const op = opSelect?.value === "fixed" ? "fixed" : "percent";
      const rawValue = valueInput?.value.trim() || "";

      if (!basePrefix || !qty || rawValue === "") {
        if (relativeError) relativeError.style.display = "none";
        return;
      }

      const coefficient = Number.parseFloat(rawValue.replace(",", "."));
      if (!Number.isFinite(coefficient)) {
        if (relativeError) {
          relativeError.textContent = "⚠️ Wpisz poprawną liczbę.";
          relativeError.style.display = "";
        }
        return;
      }

      const baseKey = buildQuantityKey(chosenCategoryId, basePrefix, qty);
      const basePrice = prices[baseKey];

      if (typeof basePrice !== "number" || !Number.isFinite(basePrice)) {
        if (relativeError) {
          relativeError.textContent = `⚠️ Brak ceny papieru bazowego dla ilości "${qty}" — wpisz cenę ręcznie albo wybierz inną ilość.`;
          relativeError.style.display = "";
        }
        return;
      }

      if (relativeError) relativeError.style.display = "none";
      const computed =
        op === "percent" ? basePrice * (1 + coefficient / 100) : basePrice + coefficient;
      if (addPriceInput) addPriceInput.value = String(parseFloat(computed.toFixed(2)));
      // Programmatic .value nie odpala zdarzenia "input" — odśwież ręcznie.
      refreshWizardState();
    }

    const priceModeSelectEl = container.querySelector<HTMLSelectElement>("#new-price-mode");
    const baseVariantSelectEl =
      container.querySelector<HTMLSelectElement>("#new-price-base-variant");
    const relativeOpSelectEl = container.querySelector<HTMLSelectElement>("#new-price-relative-op");
    const relativeValueInputEl = container.querySelector<HTMLInputElement>(
      "#new-price-relative-value"
    );

    priceModeSelectEl?.addEventListener("change", () => {
      const relativeWrapper = container.querySelector<HTMLElement>("#new-price-relative-wrapper");
      if (relativeWrapper) {
        const hasBaseOptions = (baseVariantSelectEl?.options.length ?? 0) > 0;
        if (priceModeSelectEl.value === "relative" && !hasBaseOptions) {
          // syncAddCategorySelection() już to ukrywa przy zmianie kategorii/prefiksu,
          // ale samo przełączenie trybu z tego <select> omijało tę kontrolę —
          // pokazywało pustą listę "Papier bazowy" bez wyjaśnienia dlaczego.
          priceModeSelectEl.value = "manual";
          relativeWrapper.style.display = "none";
          showStatus(
            "⚠️ Brak innych papierów w tej kategorii — najpierw dodaj drugi, osobny papier (podkategorię), żeby móc ustawić cenę względną.",
            "error"
          );
        } else {
          relativeWrapper.style.display = priceModeSelectEl.value === "relative" ? "" : "none";
        }
      }
      recomputeRelativePrice();
    });
    baseVariantSelectEl?.addEventListener("change", recomputeRelativePrice);
    relativeOpSelectEl?.addEventListener("change", recomputeRelativePrice);
    relativeValueInputEl?.addEventListener("input", recomputeRelativePrice);
    addQtyInput?.addEventListener("input", recomputeRelativePrice);

    container.querySelector("#btn-wizard-guard-goto")?.addEventListener("click", () => {
      const materialGroup = container.querySelector<HTMLDetailsElement>("#add-material-group");
      if (materialGroup) {
        materialGroup.open = true;
        materialGroup.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });

    container.querySelector("#btn-add-row")?.addEventListener("click", () => {
      if (!flushOrReport()) return;
      if (isSubgroupPlaceholderSelected(addPrefixSelect)) {
        showStatus(`⚠️ ${SUBGROUP_PLACEHOLDER_REASON}`, "error");
        addPrefixSelect?.focus();
        return;
      }
      const chosenCategoryId = addCategorySelect?.value || activeCategory;
      const chosenCategory = findOrCreateCategory(
        renderedCategories,
        chosenCategoryId,
        getActiveCategory()
      );

      // Canvas — kreator "Dodaj rozmiar" (decyzja Karola 2026-12-09): kształt
      // zapisu CAŁKOWICIE inny niż generyczna ścieżka qty/name-mode poniżej
      // (dynamicMaterials, nie buildUniqueQuantityKey/buildUniquePriceKey) —
      // early return PRZED strażnikiem i resztą handlera, żaden fallback na
      // newKeyPrefix/prefixes[0]/"nowa-" nie może jej dotknąć (strażnik 2C).
      const earlySelectedPrefix = addPrefixSelect?.value ?? "";
      if (chosenCategoryId === "canvas" && isCanvasSizeWizardPrefix(earlySelectedPrefix)) {
        const modeId: "framed" | "unframed" =
          earlySelectedPrefix === CANVAS_FRAMED_WIZARD_PREFIX ? "framed" : "unframed";
        const dynCategoryId: DynamicMaterialCategoryId =
          modeId === "framed" ? "canvasFramed" : "canvasUnframed";
        const sizeRaw = addLabelInput?.value.trim() ?? "";
        if (!sizeRaw) {
          showStatus("⚠️ Wpisz rozmiar (np. 60x40).", "error");
          addLabelInput?.focus();
          return;
        }
        const parsedSize = parseCanvasWizardSize(sizeRaw);
        if (!parsedSize) {
          showStatus(
            "⚠️ Rozmiar musi być w formacie SZEROKOŚĆxWYSOKOŚĆ w cm (np. 60x40).",
            "error"
          );
          addLabelInput?.focus();
          return;
        }
        const canvasPriceInput = parsePriceInput(addPriceInput?.value.trim() ?? "");
        if (canvasPriceInput.state === "blad") {
          showStatus("⚠️ Cena musi być liczbą ≥ 0.", "error");
          addPriceInput?.focus();
          return;
        }
        if (canvasPriceInput.state === "do-uzupelnienia") {
          showStatus(
            "⚠️ Wpisz cenę za sztukę — mechanizm materiałów Canvas (ten sam co „Dodaj materiał”) wymaga ceny, inaczej rozmiar nie zostanie zapisany.",
            "error"
          );
          addPriceInput?.focus();
          return;
        }
        const alreadyExists =
          getCombinedMaterials(dynCategoryId).some((m) => m.id === parsedSize.materialId) ||
          _draftVariantDefs.some(
            (d) =>
              d.categoryId === dynCategoryId &&
              d.key === buildMaterialAssignmentKey(dynCategoryId, parsedSize.materialId)
          );
        if (alreadyExists) {
          showStatus("⚠️ Ten rozmiar już jest w tej grupie.", "error");
          addLabelInput?.focus();
          return;
        }
        const result = tryWriteDynamicMaterialAssignment(
          dynCategoryId,
          parsedSize.materialId,
          parsedSize.materialId,
          [{ min: 1, max: null, price: canvasPriceInput.value as number }]
        );
        if (!result.success) {
          showStatus(result.message, "error");
          return;
        }
        logVariantOperation({
          action: "add",
          key: buildMaterialAssignmentKey(dynCategoryId, parsedSize.materialId),
          categoryId: dynCategoryId,
          prefix: MATERIAL_ASSIGNMENT_PREFIX,
          label: parsedSize.materialId,
          qty: "",
          price: canvasPriceInput.value,
          timestamp: new Date().toISOString(),
        });
        showStatus(
          `✓ Dodano rozmiar Canvas (niezapisany): ${parsedSize.materialId} — ${modeId === "framed" ? "Z OPRAWĄ" : "BEZ OPRAWY"}`
        );
        updateDraftIndicator();
        if (addLabelInput) addLabelInput.value = "";
        if (addPriceInput) addPriceInput.value = "";
        renderTabs();
        renderTable();
        syncAddCategorySelection();
        ctx?.emit?.("prices-updated", { timestamp: Date.now() });
        return;
      }

      const wlepkiSubmit = readWlepkiWizard();
      if (wlepkiSubmit) {
        const { target, evaluation } = wlepkiSubmit;
        if (
          evaluation.error ||
          !evaluation.tierKey ||
          !evaluation.tier ||
          evaluation.price === null
        ) {
          showStatus(`⚠️ ${evaluation.error ?? "Uzupełnij pola kreatora."}`, "error");
          return;
        }
        const nameRaw = addLabelInput?.value.trim() ?? "";
        if (target.source === "new" && evaluation.newMaterial) {
          const result = tryWriteDynamicMaterialAssignment(
            evaluation.newMaterial.categoryId,
            evaluation.newMaterial.materialId,
            nameRaw,
            [{ ...evaluation.tier, price: evaluation.price }]
          );
          if (!result.success) {
            showStatus(result.message, "error");
            return;
          }
          logVariantOperation({
            action: "add",
            key: evaluation.newMaterial.variantKey,
            categoryId: evaluation.newMaterial.categoryId,
            prefix: MATERIAL_ASSIGNMENT_PREFIX,
            label: nameRaw,
            qty: String(evaluation.tier.min),
            price: evaluation.price,
            timestamp: new Date().toISOString(),
          });
          showStatus(`✓ Dodano rodzaj naklejki (niezapisany): ${nameRaw}`);
        } else {
          prices[evaluation.tierKey] = evaluation.price;
          delete prices[buildTombstoneKey(evaluation.tierKey)];
          logVariantOperation({
            action: "add",
            key: evaluation.tierKey,
            categoryId: "wlepki",
            prefix: target.prefix,
            label: "",
            qty: String(evaluation.tier.min),
            price: evaluation.price,
            timestamp: new Date().toISOString(),
          });
          showStatus(`✓ Dodano próg (niezapisany): ${evaluation.tierKey}`);
        }
        updateDraftIndicator();
        if (addLabelInput) addLabelInput.value = "";
        if (addPriceInput) addPriceInput.value = "";
        if (addQtyInput) addQtyInput.value = "";
        const maxInputAfterAdd = container.querySelector<HTMLInputElement>("#new-price-max");
        if (maxInputAfterAdd) maxInputAfterAdd.value = "";
        renderTabs();
        renderTable();
        syncAddCategorySelection();
        refreshWizardState();
        ctx?.emit?.("prices-updated", { timestamp: Date.now() });
        return;
      }

      // Strażnik 2C (R1): kategorie bez podgrup w kreatorze nie zapisują nic —
      // wczesny return przed jakąkolwiek mutacją (customPriceSubgroups /
      // _draftVariantDefs). Blokada dotyczy WYŁĄCZNIE kategorii pod strażnikiem;
      // pozostałe kategorie nadal korzystają z fallbacku selectedPrefix poniżej.
      if (isCategoryWithoutWizardSubgroups(chosenCategory)) {
        showStatus(
          "⚠️ Ta kategoria dodaje materiały przez «Nowy materiał» — użyj sekcji „Dodaj materiał”.",
          "error"
        );
        return;
      }
      const pickedPrefix =
        addPrefixSelect?.value ||
        chosenCategory.newKeyPrefix ||
        chosenCategory.prefixes[0] ||
        "nowa-";
      // Broszury (D-218): liczba stron jest częścią prefiksu podgrupy, więc
      // klucz = `${prefiks}${strony}str-${nakład}` (buildQuantityKey).
      const broszuryPick =
        chosenCategoryId === "broszury-katalogi" ? parseBroszuryPrefix(pickedPrefix) : null;
      const broszuryPages = broszuryPick ? readBroszuryPagesField(container) : null;
      const selectedPrefix =
        broszuryPick && broszuryPages !== null
          ? buildBroszuryPagesPrefix(broszuryPick.paper, broszuryPick.format, broszuryPages)
          : pickedPrefix;
      const subgroupName = addSubgroupInput?.value.trim() || "";
      const productLabel = addLabelInput?.value.trim() || "";
      const priceValueRaw = addPriceInput?.value.trim() || "";
      const legendText = addLegendInput?.value.trim() || "";

      // Zaproszenia za sztukę (materiał · format · strony): klucz zawsze
      // `${prefiks}1`; ilość z formularza ignorowana.
      const isZaproszeniaSztPrefix =
        chosenCategoryId === "zaproszenia" && selectedPrefix.startsWith(ZAPROSZENIA_SZT_KEY_PREFIX);
      const rawQtyValue = canonicalQtyText(addQtyInput?.value ?? "");
      // Broszury: nakład w kluczu bez zer wiodących (klucz kanoniczny).
      const qtyValue = isZaproszeniaSztPrefix
        ? "1"
        : broszuryPick && /^\d+$/.test(rawQtyValue)
          ? String(Number(rawQtyValue))
          : rawQtyValue;

      // Cena ujemna/nieliczbowa (R2): twarda blokada z komunikatem, PRZED
      // jakąkolwiek mutacją (rejestr podgrup niżej), żeby odrzucona cena nie
      // zostawiła osieroconej podgrupy. Pusta/0 cena przechodzi dalej jako
      // „do uzupełnienia" (D-102, P6) — nie jest to „blad".
      const priceInput = parsePriceInput(priceValueRaw);
      if (priceInput.state === "blad") {
        showStatus(
          "⚠️ Cena musi być liczbą ≥ 0. Zostaw puste pole, aby oznaczyć „do uzupełnienia”.",
          "error"
        );
        addPriceInput?.focus();
        return;
      }

      // Broszury: walidacja PRZED jakąkolwiek mutacją; istniejąca cena NIE
      // jest nadpisywana (zamiast upsertu).
      if (broszuryPick) {
        if (broszuryPages === null) {
          showStatus("⚠️ Wybierz liczbę stron (liczba całkowita od 1 do 500).", "error");
          return;
        }
        if (!/^\d+$/.test(qtyValue) || !(Number(qtyValue) >= 1)) {
          showStatus("⚠️ Wpisz nakład (liczba całkowita większa od 0).", "error");
          addQtyInput?.focus();
          return;
        }
        if (priceInput.state !== "ok" || !((priceInput.value ?? 0) > 0)) {
          showStatus("⚠️ Wpisz cenę za wpisaną ilość sztuk (liczba większa od 0).", "error");
          addPriceInput?.focus();
          return;
        }
        const broszuryKey = buildBroszuryKey(
          broszuryPick.paper,
          broszuryPick.format,
          broszuryPages,
          Number(qtyValue)
        );
        if (isBroszuryKeyTaken(prices, broszuryKey)) {
          const takenPrice = prices[broszuryKey];
          showStatus(
            `⚠️ ${describeExistingPriceRefusal(typeof takenPrice === "number" ? takenPrice : null)}`,
            "error"
          );
          return;
        }
      }

      if (isZaproszeniaSztPrefix) {
        if (!parseZaproszeniaSztPrefix(selectedPrefix)) {
          showStatus(
            "⚠️ Ta kombinacja nie istnieje — Winietka jest tylko jednostronna i bez Kredy 200g.",
            "error"
          );
          return;
        }
        if (priceInput.state !== "ok" || !((priceInput.value ?? 0) > 0)) {
          showStatus("⚠️ Wpisz cenę za 1 szt. (liczba większa od 0).", "error");
          addPriceInput?.focus();
          return;
        }
        // Istniejąca cena za sztukę NIE jest nadpisywana (zamiast upsertu).
        if (isZaproszeniaSztKeyTaken(prices, `${selectedPrefix}1`)) {
          const takenPrice = prices[`${selectedPrefix}1`];
          showStatus(
            `⚠️ ${describeExistingPriceRefusal(typeof takenPrice === "number" ? takenPrice : null)}`,
            "error"
          );
          return;
        }
      }

      const isCustomSubgroupForCategory = isCustomSubgroupSelection(
        chosenCategoryId,
        selectedPrefix
      );
      const effectiveScheme = resolveFormCalcScheme(
        chosenCategoryId,
        selectedPrefix,
        addSchemeSelect?.value ?? "",
        getEffectiveVariantDefinitions()
      );
      const useQtyMode = resolveUseQtyMode(
        chosenCategoryId,
        isCustomSubgroupForCategory,
        effectiveScheme,
        selectedPrefix
      );
      const priceModeSelectForSubmit =
        container.querySelector<HTMLSelectElement>("#new-price-mode");
      const baseVariantSelectForSubmit =
        container.querySelector<HTMLSelectElement>("#new-price-base-variant");
      const relativeOpSelectForSubmit =
        container.querySelector<HTMLSelectElement>("#new-price-relative-op");
      const relativeValueInputForSubmit = container.querySelector<HTMLInputElement>(
        "#new-price-relative-value"
      );
      const effectivePriceFormula = resolveFormPriceFormula(
        chosenCategoryId,
        selectedPrefix,
        {
          mode: priceModeSelectForSubmit?.value ?? "manual",
          basePrefix: baseVariantSelectForSubmit?.value ?? "",
          op: relativeOpSelectForSubmit?.value ?? "percent",
          rawValue: relativeValueInputForSubmit?.value.trim() ?? "",
        },
        [...getVariantDefinitions(), ..._draftVariantDefs]
      );
      // A custom subgroup handled by the generic renderer (not artykuly/uslugi).
      // Carries a calcScheme and, optionally, material/size — both denormalized
      // across every tier of the subgroup.
      const isGenericCustomSubgroupTier =
        isCustomSubgroupForCategory && !hasNativeSubgroupRenderer(chosenCategoryId);
      // Quantity-tiered (progowy) generic subgroup — drives the qty-based label
      // fallback ("10 szt.") that name-mode products don't use.
      const isQtyTieredCustomSubgroupTier =
        isGenericCustomSubgroupTier && effectiveScheme === "interpolated";

      if (useQtyMode) {
        if (!qtyValue) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus("⚠️ Wpisz ilość.", "error");
          addQtyInput?.focus();
          return;
        }
        const parsedQtyValue = parseQuantityInput(addQtyInput?.value ?? "");
        if (!parsedQtyValue.ok) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus(`⚠️ ${parsedQtyValue.message}`, "error");
          addQtyInput?.focus();
          return;
        }
      } else if (!productLabel) {
        logVariantOperation({
          action: "skip",
          key: "",
          categoryId: chosenCategoryId,
          prefix: selectedPrefix,
          label: productLabel,
          qty: qtyValue,
          price: null,
          timestamp: new Date().toISOString(),
        });
        showStatus("⚠️ Wpisz nazwę wariantu / produktu.", "error");
        addLabelInput?.focus();
        return;
      }

      let chosenPrefix = selectedPrefix;
      let pendingSubgroupRegistry: typeof customPriceSubgroups | null = null;
      if (selectedPrefix === CUSTOM_PREFIX_VALUE) {
        if (!subgroupName) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus("⚠️ Wpisz nazwę nowej podgrupy.", "error");
          addSubgroupInput?.focus();
          return;
        }
        if (isEmptySubgroupSegment(subgroupName)) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus(
            "⚠️ Nazwa podgrupy musi zawierać przynajmniej jedną literę lub cyfrę.",
            "error"
          );
          addSubgroupInput?.focus();
          return;
        }
        // Dokładny duplikat nazwy podgrupy (R6, D-106): twardy blok, żeby nie
        // powstała równoległa podkategoria lądująca w „Pozostałe". Normalizacja
        // wielkości liter/spacji/diakrytyków w isExactSubgroupDuplicate.
        const existingSubgroupOptions = addPrefixSelect
          ? Array.from(addPrefixSelect.options).map((o) => ({
              value: o.value,
              label: o.textContent ?? "",
            }))
          : [];
        if (isExactSubgroupDuplicate(subgroupName, existingSubgroupOptions)) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus(
            "⚠️ Podgrupa o tej nazwie już istnieje w tej kategorii — wybierz ją z listy „Podgrupa” zamiast tworzyć duplikat.",
            "error"
          );
          addSubgroupInput?.focus();
          return;
        }
        // Prefiks nowej podgrupy = kategoria + slugify(nazwa podgrupy)
        // (resolveNewSubgroupBasePrefix) — nazwa zaczynająca się od nazwy
        // kategorii podwoiłaby ten segment w kluczu, zob.
        // hasDuplicatedCategoryPrefixSegment w core/variantKeys.ts.
        if (hasDuplicatedCategoryPrefixSegment(chosenCategoryId, subgroupName)) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus(
            `⚠️ ${categoryNameInSubgroupMessage(chosenCategoryId, subgroupName)}`,
            "error"
          );
          addSubgroupInput?.focus();
          return;
        }
        // Kolizja z prefiksem INNEJ kategorii (np. "Eko A4" w "dyplomy" →
        // "dyplomy-eko-a4-", prefiks kategorii "dyplomy-eko") — ten sam
        // blokujący wzorzec jak przy zdublowanym prefiksie własnej kategorii
        // wyżej, zob. hasCrossCategoryPrefixCollision w core/variantKeys.ts.
        if (
          hasCrossCategoryPrefixCollision(chosenCategoryId, subgroupName, BASE_PRICE_CATEGORIES)
        ) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus(`⚠️ ${OTHER_CATEGORY_NAME_MESSAGE}`, "error");
          addSubgroupInput?.focus();
          return;
        }
        if (
          hasWithinCategoryReservedPrefixCollision(
            chosenCategoryId,
            subgroupName,
            getWlepkiWizardMaterials()
          )
        ) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus(`⚠️ ${WLEPKI_RESERVED_PREFIX_MESSAGE}`, "error");
          addSubgroupInput?.focus();
          return;
        }
        // Blokada "canon/satyn" w Plakatach A4-A3 (D-208, D-210): nowa
        // podkategoria o takiej nazwie lądowałaby w zakładce Ekonomiczne
        // zamiast w natywnej pozycji Dużego Canonu — zob.
        // isDuzyCanonOrSatynaLookalikeName w core/variantKeys.ts.
        if (
          chosenCategoryId === "plakaty-a4-a3" &&
          isDuzyCanonOrSatynaLookalikeName(subgroupName)
        ) {
          logVariantOperation({
            action: "skip",
            key: "",
            categoryId: chosenCategoryId,
            prefix: selectedPrefix,
            label: productLabel,
            qty: qtyValue,
            price: null,
            timestamp: new Date().toISOString(),
          });
          showStatus(`⚠️ ${DUZY_CANON_LOOKALIKE_MESSAGE}`, "error");
          addSubgroupInput?.focus();
          return;
        }
        chosenPrefix = buildUniqueSubgroupPrefix(
          resolveNewSubgroupBasePrefix(chosenCategory.id),
          subgroupName,
          prices,
          customPriceSubgroups[chosenCategory.id] ?? {}
        );
        // D-246 B: rejestr podgrup przypisujemy dopiero przy zapisie progu —
        // odrzucony zakres, Anuluj albo błąd walidacji nie zostawiają osieroconej podgrupy.
        pendingSubgroupRegistry = createSubgroupRegistryEntry(
          chosenCategory.id,
          chosenPrefix,
          subgroupName,
          customPriceSubgroups
        );
      }

      // Sposób zapisu bez zmian: 0 zostaje 0, puste zostaje null (P6). Stan
      // „blad" został już odrzucony wyżej, więc tu zostaje tylko ok/do-uzupełnienia.
      const newVariantPrice = priceInput.value;

      // Zakres w Druku/Solwencie/Bannerze/Rollupie/Foli: nakładanie na aktywny zakres
      // odrzucamy PRZED mutacją (inaczej zapisałby się martwy klucz — kalkulator
      // pomija nakładające się zakresy). Klucze spoza rodziny zakresów przechodzą.
      {
        const probeKey = useQtyMode
          ? buildQuantityKey(chosenCategoryId, chosenPrefix, qtyValue)
          : `${normalizePricePrefix(chosenPrefix)}${slugifyKeySegment(productLabel)}`;
        const rangeCheck = evaluateRangeKeyAddition(
          chosenCategoryId,
          probeKey,
          prices,
          !useQtyMode
        );
        if (!rangeCheck.ok) {
          showStatus(`⚠️ ${rangeCheck.message}`, "error");
          addLabelInput?.focus();
          return;
        }
      }

      // Idempotent upsert: jeśli wariant o tej samej sygnaturze już istnieje, rób update zamiast tworzyć nowy klucz.
      // Kategorie natywnie ilościowe (vouchery/wizytówki mają własny format klucza) idą przez
      // findVariantBySignature jak dotychczas; nowe podgrupy w kategoriach nieilościowych (np.
      // Plakaty A4-A3) mają zawsze prosty format {prefix}{qty}, więc nie mogą użyć tej samej ścieżki.
      // D-246 B: istniejąca cena zmienia się tylko po „Zmień”. Po potwierdzeniu
      // sprawdzamy jeszcze raz, czy pozycja ma nadal tę cenę, którą pokazało pytanie
      // (synchronizacja mogła ją zmienić) — jeśli nie, pytamy ponownie.
      const attemptAdd = (
        confirmed: { key: string; oldPrice: number | null; message: string } | null
      ): void => {
        const existingKey: string | null =
          useQtyMode && !isQuantityBasedCategory(chosenCategoryId)
            ? findExistingQuantityKey(chosenCategoryId, chosenPrefix, qtyValue, prices)
            : findVariantBySignature(
                chosenCategoryId,
                chosenPrefix,
                productLabel,
                qtyValue,
                prices
              );
        // D-252 E: grupa z kilkoma materiałami zachowuje całą listę (edycja w panelu kart);
        // pola kreatora jej nie skracają i nie dają fałszywego pytania o zmianę.
        const groupMaterialList =
          selectedPrefix === CUSTOM_PREFIX_VALUE
            ? []
            : (getEffectiveVariantDefinitions().find(
                (v) => v.categoryId === chosenCategoryId && v.subcategoryPrefix === chosenPrefix
              )?.materialSizeOptions ?? []);
        const keepMaterialList = groupMaterialList.length > 1;
        // D-252: klucz tej ilości należy do produktu z innym początkiem klucza (stare dane
        // „…-2” dzielą przestrzeń kluczy z „…-”): nic nie zapisujemy i nie pytamy o zmianę ceny.
        const ownedByCustom = (pendingSubgroupRegistry ?? customPriceSubgroups)[chosenCategory.id];
        if (ownedByCustom?.[chosenPrefix]) {
          const foreign = findForeignKeyOwner(
            existingKey ??
              (useQtyMode
                ? buildQuantityKey(chosenCategoryId, chosenPrefix, qtyValue)
                : `${normalizePricePrefix(chosenPrefix)}${slugifyKeySegment(productLabel)}`),
            chosenPrefix,
            getEffectiveVariantDefinitions().filter((v) => v.categoryId === chosenCategoryId),
            ownedByCustom
          );
          if (foreign) {
            showStatus(
              `⚠️ ${describeTakenKey(
                { key: "", qty: null, ownerName: foreign.name },
                ownedByCustom[chosenPrefix].label || chosenPrefix
              )}`,
              "error"
            );
            return;
          }
        }
        // P3: pozycja, która już jest w cenniku (nie usunięta ✕) — puste opisy
        // znaczą dla niej „bez zmian”.
        const isLiveExisting =
          existingKey !== null &&
          existingKey in prices &&
          !(buildTombstoneKey(existingKey) in prices);
        const savedDef = isLiveExisting
          ? (_draftVariantDefs.find((v) => v.key === existingKey) ??
            getVariantDefinitions().find((v) => v.key === existingKey))
          : undefined;
        const savedLabel = isLiveExisting ? (savedDef?.label ?? getPriceLabel(existingKey)) : "";
        if (isLiveExisting) {
          const storedPrice = prices[existingKey];
          const oldPrice = typeof storedPrice === "number" ? storedPrice : null;
          const savedOption = groupMaterialList[0];
          const decision = evaluateExistingPrice({
            oldPrice,
            newPrice: newVariantPrice,
            itemText: useQtyMode
              ? `${qtyValue} ${getCategoryUnitForms(chosenCategoryId).unit}`
              : `„${productLabel}”`,
            subgroupLabel:
              (pendingSubgroupRegistry ?? customPriceSubgroups)[chosenCategory.id]?.[chosenPrefix]
                ?.label ||
              addPrefixSelect?.selectedOptions[0]?.textContent?.trim() ||
              chosenPrefix,
            changedFields: collectFieldChanges([
              ...(isGenericCustomSubgroupTier && !keepMaterialList
                ? [
                    {
                      name: "materiał",
                      saved: savedOption?.material ?? "",
                      typed: addSubgroupMaterialInput?.value ?? "",
                      showsSaved: true,
                    },
                    {
                      name: "rozmiar",
                      saved: savedOption?.size ?? "",
                      typed: addSubgroupSizeInput?.value ?? "",
                      showsSaved: true,
                    },
                  ]
                : []),
              {
                name: useQtyMode ? "opis wariantu" : "nazwa",
                saved: savedLabel,
                typed: productLabel
                  ? resolveVariantLabel(
                      "",
                      productLabel,
                      isQtyTieredCustomSubgroupTier,
                      qtyValue,
                      "",
                      getCategoryUnitForms(chosenCategoryId).unit
                    )
                  : "",
              },
              { name: "opis legendy", saved: savedDef?.legend ?? "", typed: legendText },
            ]),
          });
          // Zgoda dotyczy dokładnie tego, co pokazało okno: ta sama pozycja, cena i pola.
          const agreed =
            confirmed !== null &&
            confirmed.key === existingKey &&
            confirmed.oldPrice === oldPrice &&
            confirmed.message === decision.message;
          if (!agreed) {
            if (decision.kind === "ask") {
              const { message } = decision;
              showAddConfirmModal(
                message,
                decision.confirmLabel,
                () => attemptAdd({ key: existingKey, oldPrice, message }),
                addPriceInput
              );
            } else {
              showStatus(
                decision.kind === "same" ? `ℹ️ ${decision.message}` : `⚠️ ${decision.message}`,
                decision.kind === "same" ? undefined : "error"
              );
            }
            return;
          }
        }
        const isUpdate = existingKey !== null;
        const newKey = isUpdate
          ? existingKey
          : useQtyMode
            ? buildUniqueQuantityKey(chosenCategoryId, chosenPrefix, qtyValue, prices)
            : buildUniquePriceKey(chosenPrefix, productLabel, prices);

        // Draft: tylko aktualizacja in-memory; localStorage nie jest dotykany do momentu "Zapisz cennik"
        const existingDef = isUpdate
          ? (_draftVariantDefs.find((v) => v.key === newKey) ??
            getVariantDefinitions().find((v) => v.key === newKey))
          : undefined;
        const _now = new Date().toISOString();
        // D-252: opis i widoczność są cechami produktu — nowy nakład dziedziczy oba od
        // pozostałych nakładów tej podgrupy (ukryty produkt nie odkrywa się sam).
        const otherTiers =
          useQtyMode && isGenericCustomSubgroupTier
            ? getEffectiveVariantDefinitions().filter(
                (v) =>
                  v.categoryId === chosenCategoryId &&
                  v.subcategoryPrefix === chosenPrefix &&
                  v.key !== newKey
              )
            : [];
        const _variantDef: VariantDefinition = {
          key: newKey,
          categoryId: chosenCategoryId,
          subcategoryPrefix: chosenPrefix,
          subgroupLabel:
            selectedPrefix === CUSTOM_PREFIX_VALUE
              ? subgroupName
              : ((pendingSubgroupRegistry ?? customPriceSubgroups)[chosenCategory.id]?.[
                  chosenPrefix
                ]?.label ??
                existingDef?.subgroupLabel ??
                ""),
          label:
            isLiveExisting && !productLabel
              ? savedLabel
              : resolveVariantLabel(
                  legendText,
                  productLabel,
                  isQtyTieredCustomSubgroupTier,
                  qtyValue,
                  getPriceLabel(newKey),
                  getCategoryUnitForms(chosenCategoryId).unit
                ),
          legend:
            legendText ||
            (isLiveExisting ? (savedDef?.legend ?? "") : "") ||
            pickProductLegend(otherTiers, chosenPrefix),
          visibleInSettings: true,
          visibleInCalculator:
            otherTiers.length > 0
              ? inheritedVisibility(otherTiers)
              : existingDef?.visibleInCalculator !== false,
          sortOrder:
            existingDef?.sortOrder ??
            nextVariantSortOrderInSubgroup(chosenCategoryId, chosenPrefix, [
              ...getVariantDefinitions(),
              ..._draftVariantDefs,
            ]),
          createdAt: existingDef?.createdAt ?? _now,
          updatedAt: _now,
          calcScheme: isGenericCustomSubgroupTier ? effectiveScheme : existingDef?.calcScheme,
          // Pozycja CAŁEJ podgrupy w kategorii, zdenormalizowana na progu — jedyna
          // droga, którą kolejność podgrup dojeżdża do arkusza (rejestr podgrup
          // zostaje wyłącznie lokalny). Bierzemy ją z rejestru, żeby nowy próg
          // dołożony do istniejącej podgrupy nie zmienił jej miejsca.
          subgroupSortOrder:
            (pendingSubgroupRegistry ?? customPriceSubgroups)[chosenCategory.id]?.[chosenPrefix]
              ?.sortOrder ?? existingDef?.subgroupSortOrder,
          materialSizeOptions: keepMaterialList
            ? groupMaterialList.map((o) => ({ ...o }))
            : isGenericCustomSubgroupTier
              ? buildMaterialSizeOptionsFromInputs(
                  addSubgroupMaterialInput?.value ?? "",
                  addSubgroupSizeInput?.value ?? ""
                )
              : existingDef?.materialSizeOptions,
          priceFormula: effectivePriceFormula,
        };

        const _variantValidation = variantSchema.safeParse(_variantDef);
        if (!_variantValidation.success) {
          showStatus(
            `⚠️ Nieprawidłowe dane wariantu: ${_variantValidation.error.issues[0]?.message ?? "nieznany błąd"}`,
            "error"
          );
          return;
        }

        if (pendingSubgroupRegistry) customPriceSubgroups = pendingSubgroupRegistry;

        // prices/customPriceLabels dopisywane dopiero PO udanej walidacji, żeby
        // odrzucony wariant nie zostawiał osieroconego klucza w prices bez
        // odpowiadającego VariantDefinition (audyt: ten sam bug, który łapie
        // orphanedPriceKeys.ts).
        prices[newKey] = newVariantPrice;
        // LIFT znacznika trwałego usunięcia: jawne dodanie ceny o tym samym kluczu
        // zdejmuje ewentualny __deleted__ (inaczej nowa cena byłaby tłumiona).
        delete prices[buildTombstoneKey(newKey)];
        _lastAddedKey = newKey;
        const typedLabel = isLiveExisting ? productLabel : legendText || productLabel;
        if (typedLabel) customPriceLabels[newKey] = typedLabel;

        _draftVariantDefs = _draftVariantDefs
          .filter((d) => d.key !== _variantDef.key)
          .concat(_variantDef);

        // materialSizeOptions i calcScheme są zdenormalizowane na KAŻDYM progu
        // podgrupy (ten sam wzorzec co subgroupLabel) — formularz edytuje je na
        // poziomie podgrupy, więc zapis musi rozpropagować nowe wartości na
        // wszystkie POZOSTAŁE progi tej samej (categoryId, subcategoryPrefix),
        // nie tylko na próg właśnie dodawany/edytowany. Spójny calcScheme jest
        // konieczny, by klasyfikacja nie uznała progów za sprzeczne (needs-review).
        if (isGenericCustomSubgroupTier) {
          const siblingKeys = getEffectiveVariantDefinitions()
            .filter(
              (v) =>
                v.categoryId === chosenCategoryId &&
                v.subcategoryPrefix === chosenPrefix &&
                v.key !== newKey
            )
            .map((v) => v.key);
          const siblingDefs = siblingKeys
            .map(
              (key) =>
                _draftVariantDefs.find((d) => d.key === key) ??
                getVariantDefinitions().find((v) => v.key === key)
            )
            .filter((v): v is VariantDefinition => Boolean(v));
          const updatedSiblings = propagateMaterialSizeOptionsToSiblings(
            siblingDefs,
            _variantDef.materialSizeOptions,
            _now
          ).map((v) => ({
            ...v,
            calcScheme: _variantDef.calcScheme,
            priceFormula: _variantDef.priceFormula,
            // D-252: wpisany opis obowiązuje cały produkt; puste pole nic nie zmienia.
            ...(useQtyMode && legendText ? { legend: legendText } : {}),
          }));
          for (const updated of updatedSiblings) {
            _draftVariantDefs = _draftVariantDefs
              .filter((d) => d.key !== updated.key)
              .concat(updated);
          }
        }
        logVariantOperation({
          action: isUpdate ? "update" : "add",
          key: newKey,
          categoryId: chosenCategoryId,
          prefix: chosenPrefix,
          label: productLabel || legendText,
          qty: qtyValue,
          price: newVariantPrice,
          timestamp: _now,
        });

        // D-249 pkt 9: ostrzeżenie o właśnie dodanym progu (tańszy od mniejszej / droższy od większej ilości).
        const addedThresholdWarning = describeThresholdWarning(
          prices as Record<string, number | null | undefined>,
          [newKey],
          getWholeQuantityPrefixes()
        );
        showStatus(
          `${isUpdate ? `✓ Zaktualizowano (niezapisane): ${newKey}` : `✓ Dodano (niezapisane): ${newKey}`}${addedThresholdWarning ? ` ${addedThresholdWarning}` : ""}`
        );
        updateDraftIndicator();

        // Po utworzeniu nowej podgrupy przełącz selektor na jej realny prefiks, żeby kolejne
        // "Dodaj wariant" (bez dotykania selektora) dopisywały kolejne progi do TEJ SAMEJ podgrupy,
        // zamiast tworzyć nową podgrupę o tej samej nazwie za każdym razem (buildUniqueSubgroupPrefix
        // dostałby ponownie CUSTOM_PREFIX_VALUE i wygenerowałby "-2", "-3"...).
        // (D-246 A) Przypisanie wartości PRZED przebudową listy nie działało — opcji
        // jeszcze nie było, więc sync wybierał pierwszą pozycję. Docelową podgrupę
        // przekazujemy do sync, który wybiera ją PO zbudowaniu listy.
        renderTabs();
        renderTable();
        syncAddCategorySelection({
          categoryId: chosenCategoryId,
          prefix: selectedPrefix === CUSTOM_PREFIX_VALUE ? chosenPrefix : pickedPrefix,
        });
        ctx?.emit?.("prices-updated", { timestamp: Date.now() });

        if (addLabelInput) addLabelInput.value = "";
        if (addPriceInput) addPriceInput.value = "";
        if (addLegendInput) addLegendInput.value = "";
        if (addQtyInput) addQtyInput.value = "";
        const priceModeSelectAfterAdd =
          container.querySelector<HTMLSelectElement>("#new-price-mode");
        if (priceModeSelectAfterAdd) priceModeSelectAfterAdd.value = "manual";
        const relativeWrapperAfterAdd = container.querySelector<HTMLElement>(
          "#new-price-relative-wrapper"
        );
        if (relativeWrapperAfterAdd) relativeWrapperAfterAdd.style.display = "none";
        const relativeValueAfterAdd = container.querySelector<HTMLInputElement>(
          "#new-price-relative-value"
        );
        if (relativeValueAfterAdd) relativeValueAfterAdd.value = "";
        refreshWizardState();

        // Podświetlenie + przewinięcie nowo dodanego wiersza (R8). Odczyt
        // _lastAddedKey (ustawianego wyżej) zamienia dawną martwą zmienną w żywe
        // źródło celu. Klucze są slug-bezpieczne (a-z0-9-), więc bezpośredni
        // selektor atrybutowy jest bezpieczny. Gdy wariant trafił do innej
        // kategorii niż aktywna zakładka, wiersza nie ma — highlight pomijany.
        const addedRow = _lastAddedKey
          ? container.querySelector<HTMLTableRowElement>(`tbody tr[data-key="${_lastAddedKey}"]`)
          : null;
        if (addedRow) {
          addedRow.scrollIntoView({ behavior: "smooth", block: "center" });
          addedRow.classList.add("settings-row--just-added");
          window.setTimeout(() => addedRow.classList.remove("settings-row--just-added"), 2000);
          const addedPriceInput = addedRow.querySelector<HTMLInputElement>(
            "input[data-field='unitPrice']"
          );
          if (addedPriceInput) {
            addedPriceInput.focus();
            addedPriceInput.select();
          } else {
            addLabelInput?.focus();
          }
        } else {
          addLabelInput?.focus();
        }
      };
      attemptAdd(null);
    });

    // ── Przełącznik "Cena za m² / Cena za sztukę" — czysto wizualny toggle
    // nad dwoma niezależnymi formularzami poniżej. Pokazuje jeden, ukrywa
    // drugi; nie dotyka żadnej logiki zapisu — to wyłącznie rozwiązanie
    // problemu, że oba formularze wyglądały jak duplikat obok siebie.
    const multiCategoryModeTabs = container.querySelectorAll<HTMLButtonElement>(
      "#multi-category-mode-tabs .settings-tab"
    );
    const addMaterialGroupEl = container.querySelector<HTMLElement>("#add-material-group");
    const addBulkPaperGroupEl = container.querySelector<HTMLElement>("#add-bulk-paper-group");
    multiCategoryModeTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const mode = tab.dataset.mode;
        multiCategoryModeTabs.forEach((t) => {
          t.classList.toggle("settings-tab--active", t === tab);
          t.setAttribute("aria-selected", t === tab ? "true" : "false");
        });
        if (addMaterialGroupEl) addMaterialGroupEl.style.display = mode === "m2" ? "" : "none";
        if (addBulkPaperGroupEl) addBulkPaperGroupEl.style.display = mode === "qty" ? "" : "none";
      });
    });

    // ── "Dodaj materiał" — przypisanie jednego materiału do kilku kategorii ──
    // Osobny, samodzielny formularz (nie dzieli stanu z "Dodaj wariant"), bo
    // to inny kształt danych: jeden materiał -> N wpisów VariantDefinition
    // (sentinel, patrz dynamicMaterials.ts) + N zestawów kluczy cenowych,
    // po jednym na zaznaczoną kategorię. Zero zmian w Google Apps Script —
    // każdy sentinel-wpis leci istniejącym kanałem catalog.save jak zwykły
    // wariant, a jego ceny progów lecą płaską mapą defaultPrices.
    const materialTiersContainer = container.querySelector<HTMLElement>("#new-material-tiers");
    const materialNameInput = container.querySelector<HTMLInputElement>("#new-material-name");

    function addMaterialTierRow(): void {
      if (!materialTiersContainer) return;
      const row = document.createElement("div");
      row.className = "material-tier-row";
      row.style.cssText =
        "display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px; align-items:center;";
      row.innerHTML = `
        <input type="number" min="0" step="1" class="settings-input tier-min" placeholder="od" style="flex:1 1 70px; min-width:70px;">
        <input type="number" min="0" step="1" class="settings-input tier-max" placeholder="do (puste = +)" style="flex:1 1 90px; min-width:90px;">
        <input type="text" inputmode="decimal" autocomplete="off" class="settings-input tier-price" placeholder="cena zł" style="flex:1 1 80px; min-width:80px;">
        <button type="button" class="btn-secondary settings-icon-btn btn-remove-material-tier" title="Usuń próg">✕</button>
      `;
      row.querySelector(".btn-remove-material-tier")?.addEventListener("click", () => {
        if (materialTiersContainer.children.length > 1) row.remove();
      });
      materialTiersContainer.appendChild(row);
    }

    const materialCategorySummary = container.querySelector<HTMLElement>(
      "#new-material-category-summary"
    );

    function refreshMaterialCategorySummary(): void {
      if (!materialCategorySummary) return;
      const checkedCount = container.querySelectorAll<HTMLInputElement>(
        ".new-material-category:checked"
      ).length;
      materialCategorySummary.textContent =
        checkedCount === 0
          ? "Wybierz kategorie (0 zaznaczonych)"
          : `Wybrano kategorii: ${checkedCount}`;
    }

    // ── Cena relatywna dla "Dodaj materiał" ──
    // Ograniczona do DOKŁADNIE JEDNEJ zaznaczonej kategorii: baza jest zawsze
    // materiałem w jednej konkretnej kategorii (getCombinedMaterials(catId)),
    // a "między kategoriami" nie ma wspólnego materiału bazowego do wskazania
    // (patrz Krok 1 tego samego planu — ten sam wniosek dla progów ilościowych).
    const materialPriceModeWrapper = container.querySelector<HTMLElement>(
      "#new-material-price-mode-wrapper"
    );
    const materialPriceModeSelect = container.querySelector<HTMLSelectElement>(
      "#new-material-price-mode"
    );
    const materialRelativeWrapper = container.querySelector<HTMLElement>(
      "#new-material-relative-wrapper"
    );
    const materialBaseSelect = container.querySelector<HTMLSelectElement>("#new-material-base");
    const materialRelativeOpSelect = container.querySelector<HTMLSelectElement>(
      "#new-material-relative-op"
    );
    const materialRelativeValueInput = container.querySelector<HTMLInputElement>(
      "#new-material-relative-value"
    );
    const materialRelativeError = container.querySelector<HTMLElement>(
      "#new-material-relative-error"
    );
    const materialTiersGroup = container.querySelector<HTMLElement>("#new-material-tiers-group");

    function materialIdsWithFormula(categoryId: DynamicMaterialCategoryId): Set<string> {
      const ids = new Set<string>();
      for (const v of [...getVariantDefinitions(), ..._draftVariantDefs]) {
        if (
          v.categoryId === categoryId &&
          v.subcategoryPrefix === MATERIAL_ASSIGNMENT_PREFIX &&
          v.materialPriceFormula
        ) {
          const id = parseMaterialAssignmentKeyForCategory(v.key, categoryId);
          if (id) ids.add(id);
        }
      }
      return ids;
    }

    function parseMaterialAssignmentKeyForCategory(
      key: string,
      categoryId: DynamicMaterialCategoryId
    ): string | null {
      const prefix = `mat__${categoryId}__`;
      return key.startsWith(prefix) ? key.slice(prefix.length) || null : null;
    }

    function refreshMaterialPriceModeVisibility(): void {
      if (!materialPriceModeWrapper || !materialPriceModeSelect || !materialRelativeWrapper) return;
      const checkedCategories = Array.from(
        container.querySelectorAll<HTMLInputElement>(".new-material-category:checked")
      ).map((cb) => cb.value as DynamicMaterialCategoryId);

      if (checkedCategories.length !== 1) {
        materialPriceModeWrapper.style.display = "none";
        materialPriceModeSelect.value = "manual";
        materialRelativeWrapper.style.display = "none";
        if (materialTiersGroup) materialTiersGroup.style.display = "";
        return;
      }

      materialPriceModeWrapper.style.display = "";
      const [categoryId] = checkedCategories;
      const formulaIds = materialIdsWithFormula(categoryId);
      const baseOptions = getCombinedMaterials(categoryId).filter((m) => !formulaIds.has(m.id));

      if (materialBaseSelect) {
        const previous = materialBaseSelect.value;
        materialBaseSelect.innerHTML = baseOptions
          .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`)
          .join("");
        if (baseOptions.some((m) => m.id === previous)) materialBaseSelect.value = previous;
      }

      if (materialPriceModeSelect.value === "relative" && baseOptions.length === 0) {
        materialPriceModeSelect.value = "manual";
        showStatus(
          "⚠️ Brak innych ZAPISANYCH materiałów w tej kategorii — cena względna wymaga materiału " +
            "bazowego, który przetrwał „Zapisz cennik” (materiał dodany w tej samej, niezapisanej " +
            "sesji jeszcze się tu nie pojawi).",
          "error"
        );
      }

      const isRelative = materialPriceModeSelect.value === "relative";
      materialRelativeWrapper.style.display = isRelative ? "" : "none";
      if (materialTiersGroup) materialTiersGroup.style.display = isRelative ? "none" : "";
      if (materialRelativeError) materialRelativeError.style.display = "none";
    }

    container.querySelectorAll<HTMLInputElement>(".new-material-category").forEach((cb) =>
      cb.addEventListener("change", () => {
        refreshMaterialCategorySummary();
        refreshMaterialPriceModeVisibility();
      })
    );
    materialPriceModeSelect?.addEventListener("change", refreshMaterialPriceModeVisibility);

    /**
     * Zapis JEDNEGO materiału dynamicznego (VariantDefinition z
     * subcategoryPrefix=MATERIAL_ASSIGNMENT_PREFIX + progi ceny pod
     * materialTierKeyPrefix) — wspólna funkcja dla formularza "Dodaj
     * materiał" (6 kategorii: banner, solwentPlakaty, foliaSzroniona,
     * wycinanieFolii, laminowanieFormat/Intro, rollup, wlepki, dyplomyA4/A5,
     * canvasFramed/Unframed) ORAZ kreatora "Dodaj rozmiar Canvas"
     * (CANVAS_FRAMED_WIZARD_PREFIX/CANVAS_UNFRAMED_WIZARD_PREFIX) — zero
     * drugiej ścieżki zapisu, kalkulator czyta oba przez identyczny
     * getCombinedMaterials(). Walidacja PRZED mutacją (ten sam porządek co
     * oryginalny handler) — odrzucony wariant nie zostawia osieroconego
     * klucza w `prices`.
     */
    function tryWriteDynamicMaterialAssignment(
      categoryId: DynamicMaterialCategoryId,
      materialId: string,
      name: string,
      tiers: Array<{ min: number; max: number | null; price: number }>,
      materialPriceFormula?: MaterialPriceFormula
    ): { success: true } | { success: false; message: string } {
      const now = new Date().toISOString();
      const key = buildMaterialAssignmentKey(categoryId, materialId);
      const variantDef: VariantDefinition = {
        key,
        categoryId,
        subcategoryPrefix: MATERIAL_ASSIGNMENT_PREFIX,
        subgroupLabel: "",
        label: name,
        legend: "",
        visibleInSettings: true,
        visibleInCalculator: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
        materialPriceFormula,
      };

      const validation = variantSchema.safeParse(variantDef);
      if (!validation.success) {
        return {
          success: false,
          message: `⚠️ Nieprawidłowe dane materiału: ${validation.error.issues[0]?.message ?? "nieznany błąd"}`,
        };
      }

      _draftVariantDefs = _draftVariantDefs.filter((d) => d.key !== key).concat(variantDef);

      if (!materialPriceFormula) {
        const tierKeyPrefix = materialTierKeyPrefix(categoryId, materialId);
        for (const tier of tiers) {
          const tierKey = `${tierKeyPrefix}${buildTierSuffix(tier.min, tier.max)}`;
          prices[tierKey] = tier.price;
          // LIFT: jawne dodanie ceny zdejmuje ewentualny znacznik usunięcia.
          delete prices[buildTombstoneKey(tierKey)];
        }
      }

      return { success: true };
    }

    function resetMaterialForm(): void {
      if (materialNameInput) materialNameInput.value = "";
      container
        .querySelectorAll<HTMLInputElement>(".new-material-category")
        .forEach((cb) => (cb.checked = false));
      refreshMaterialCategorySummary();
      const picker = container.querySelector<HTMLDetailsElement>("#new-material-category-picker");
      if (picker) picker.open = false;
      if (materialTiersContainer) materialTiersContainer.innerHTML = "";
      addMaterialTierRow();
      if (materialPriceModeSelect) materialPriceModeSelect.value = "manual";
      if (materialRelativeValueInput) materialRelativeValueInput.value = "";
      if (materialRelativeError) materialRelativeError.style.display = "none";
      refreshMaterialPriceModeVisibility();
    }

    addMaterialTierRow();
    container
      .querySelector("#btn-add-material-tier")
      ?.addEventListener("click", addMaterialTierRow);

    container.querySelector("#btn-add-material")?.addEventListener("click", () => {
      if (!flushOrReport()) return;
      const name = (materialNameInput?.value ?? "").trim();
      if (!name) {
        showAddErrorModal("⚠️ Wpisz nazwę materiału.", materialNameInput);
        return;
      }

      const materialId = slugifyKeySegment(name);
      if (!materialId) {
        showAddErrorModal(
          "⚠️ Nazwa materiału musi zawierać przynajmniej jedną literę lub cyfrę.",
          materialNameInput
        );
        return;
      }

      const checkedCategories = Array.from(
        container.querySelectorAll<HTMLInputElement>(".new-material-category:checked")
      ).map((cb) => cb.value as DynamicMaterialCategoryId);
      if (checkedCategories.length === 0) {
        showAddErrorModal("⚠️ Zaznacz przynajmniej jedną kategorię.");
        return;
      }

      // Dyplomy A4/A5: kalkulator rozpoznaje papier po DOKŁADNYM wzorcu
      // "kreda-{gramatura}" (np. "kreda-250") — bez tego nic nie policzy się
      // nowym mechanizmem i po cichu wróci do starych, płaskich cen. Blokujemy
      // tu, zamiast pozwolić powtórzyć incydent z "ulotki-ulotki-..." (zła
      // nazwa → dane istnieją, ale kalkulator ich nigdy nie znajdzie).
      const needsKredaPattern = checkedCategories.some(
        (c) => c === "dyplomyA4" || c === "dyplomyA5"
      );
      if (needsKredaPattern && !/^kreda-\d+$/.test(materialId)) {
        showAddErrorModal(
          `⚠️ Dla Dyplomów A4/A5 nazwa materiału musi być dokładnie w formacie "kreda-250" lub "kreda-350" (sama liczba, bez "g" ani innych znaków). Wpisano: "${name}" → "${materialId}".`,
          materialNameInput
        );
        return;
      }

      const isRelativeMode =
        checkedCategories.length === 1 && materialPriceModeSelect?.value === "relative";

      const tiers: Array<{ min: number; max: number | null; price: number }> = [];
      let materialPriceFormula: MaterialPriceFormula | undefined;

      if (isRelativeMode) {
        const baseMaterialId = materialBaseSelect?.value ?? "";
        const opValue = materialRelativeOpSelect?.value === "fixed" ? "fixed" : "percent";
        const rawValue = (materialRelativeValueInput?.value ?? "").replace(",", ".");
        const value = Number.parseFloat(rawValue);
        if (!baseMaterialId) {
          showAddErrorModal("⚠️ Wybierz materiał bazowy.");
          return;
        }
        if (!Number.isFinite(value)) {
          showAddErrorModal(
            "⚠️ Wpisz poprawną wartość ceny relatywnej.",
            materialRelativeValueInput
          );
          return;
        }
        materialPriceFormula = { baseMaterialId, op: opValue, value };
      } else {
        const tierRows =
          materialTiersContainer?.querySelectorAll<HTMLElement>(".material-tier-row") ?? [];
        let tierNumber = 0;
        for (const row of tierRows) {
          tierNumber += 1;
          const minRaw = row.querySelector<HTMLInputElement>(".tier-min")?.value ?? "";
          const maxRaw = row.querySelector<HTMLInputElement>(".tier-max")?.value ?? "";
          const priceEl = row.querySelector<HTMLInputElement>(".tier-price");
          const priceRaw = (priceEl?.value ?? "").trim();
          // Błędna cena (tekst, ujemna) nie jest już cicho pomijana (D-237);
          // całkiem puste wiersze progów dalej są pomijane.
          const priceParsed = parsePriceInput(priceRaw);
          if (priceParsed.state === "blad") {
            showAddErrorModal(
              `⚠️ Próg ${tierNumber}: popraw cenę. Wpisz liczbę, np. 12,50.`,
              priceEl
            );
            return;
          }
          if (minRaw === "" || priceRaw === "") continue;

          const min = Number.parseInt(minRaw, 10);
          const max = maxRaw === "" ? null : Number.parseInt(maxRaw, 10);
          const price = priceParsed.value;
          if (!Number.isFinite(min) || min < 0) continue;
          if (max !== null && (!Number.isFinite(max) || max <= min)) continue;
          if (price === null) continue;

          tiers.push({ min, max, price });
        }

        if (tiers.length === 0) {
          showAddErrorModal("⚠️ Dodaj przynajmniej jeden poprawny próg cenowy (od / cena).");
          return;
        }
      }

      // Sprawdzamy zarówno zapisany stan (getCombinedMaterials, czyta
      // getVariantDefinitions z localStorage) JAK I niezapisany draft
      // (_draftVariantDefs) — inaczej dwukrotne "Dodaj materiał" dla tej
      // samej nazwy w JEDNEJ sesji przed "Zapisz cennik" przechodziłoby
      // walidację, a stare klucze cen progów z pierwszego wpisu (inny
      // podział progów) zostawałyby osierocone w `prices`, dając w efekcie
      // wewnętrznie sprzeczny cennik po zapisie.
      const collisions = checkedCategories.filter(
        (categoryId) =>
          getCombinedMaterials(categoryId).some((m) => m.id === materialId) ||
          _draftVariantDefs.some(
            (d) =>
              d.categoryId === categoryId &&
              d.key === buildMaterialAssignmentKey(categoryId, materialId)
          )
      );
      if (collisions.length > 0) {
        showAddErrorModal(
          `⚠️ Materiał o takiej nazwie już istnieje/jest w niezapisanym drafcie w: ${collisions.join(", ")}. ` +
            "Wybierz inną nazwę albo najpierw kliknij „Zapisz cennik”, jeśli chcesz poprawić ceny."
        );
        return;
      }

      for (const categoryId of checkedCategories) {
        const result = tryWriteDynamicMaterialAssignment(
          categoryId,
          materialId,
          name,
          tiers,
          materialPriceFormula
        );
        if (!result.success) {
          showAddErrorModal(result.message);
          return;
        }
      }

      logVariantOperation({
        action: "add",
        key: buildMaterialAssignmentKey(checkedCategories[0], materialId),
        categoryId: checkedCategories.join(","),
        prefix: MATERIAL_ASSIGNMENT_PREFIX,
        label: name,
        qty: "",
        price: isRelativeMode ? null : (tiers[0]?.price ?? null),
        timestamp: new Date().toISOString(),
      });

      showStatus(
        `✓ Dodano materiał (niezapisany): "${name}" w ${checkedCategories.length} ${checkedCategories.length === 1 ? "kategorii" : "kategoriach"}`
      );
      updateDraftIndicator();
      renderTable();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
      resetMaterialForm();
    });

    // ── „Wlepki — dodaj próg do grupy/tabeli" — dopisanie progu do JUŻ
    // ISTNIEJĄCEJ dynamicznej grupy m² albo tabeli szt. (patrz devdocs/DECYZJE.md
    // D-215). Zwykły zapis do prices[prefiks+sufiks] + LIFT ewentualnego
    // tombstone — bez nowego VariantDefinition (materiał już go ma). Fabryczne
    // 3 grupy m² / 4 tabele szt. CELOWO pominięte: edytuje się je wprost w
    // cenniku poniżej (D-215 interpolacja/ekstrapolacja dotyczy wyłącznie
    // dynamicznych grup/tabel, patrz src/categories/wlepki-naklejki.ts).
    type WlepkiTierBoundary = { min: number; max: number | null };

    function collectWlepkiDynamicM2Tiers(
      materialId: string
    ): Array<WlepkiTierBoundary & { price: number }> {
      const fromSaved =
        getCombinedMaterials("wlepkiM2").find((m) => m.id === materialId)?.tiers ?? [];
      const prefix = materialTierKeyPrefix("wlepkiM2", materialId);
      const merged = new Map<string, WlepkiTierBoundary & { price: number }>();
      for (const t of fromSaved) merged.set(`${t.min}|${t.max}`, t);
      for (const [key, value] of Object.entries(prices)) {
        if (typeof value !== "number" || !key.startsWith(prefix)) continue;
        const parsed = parseTierSuffix(key.slice(prefix.length));
        if (parsed) merged.set(`${parsed.min}|${parsed.max}`, { ...parsed, price: value });
      }
      return [...merged.values()];
    }

    function collectWlepkiDynamicSztQtys(materialId: string): number[] {
      const fromSaved = (
        getCombinedMaterials("wlepkiSzt").find((m) => m.id === materialId)?.tiers ?? []
      ).map((t) => t.max ?? t.min);
      const prefix = materialTierKeyPrefix("wlepkiSzt", materialId);
      const fromDraft: number[] = [];
      for (const [key, value] of Object.entries(prices)) {
        if (typeof value !== "number" || !key.startsWith(prefix)) continue;
        const parsed = parseTierSuffix(key.slice(prefix.length));
        if (parsed) fromDraft.push(parsed.max ?? parsed.min);
      }
      return [...new Set([...fromSaved, ...fromDraft])];
    }

    function wlepkiM2RangesOverlap(a: WlepkiTierBoundary, b: WlepkiTierBoundary): boolean {
      const aMax = a.max ?? Number.POSITIVE_INFINITY;
      const bMax = b.max ?? Number.POSITIVE_INFINITY;
      return a.min <= bMax && b.min <= aMax;
    }

    function refreshWlepkiTierTargetOptions(): void {
      const select = container.querySelector<HTMLSelectElement>("#wlepki-tier-target");
      if (!select) return;

      const dynamicM2 = getCombinedMaterials("wlepkiM2");
      const dynamicSzt = getCombinedMaterials("wlepkiSzt");
      const previous = select.value;

      const groupsHtml = dynamicM2.length
        ? `<optgroup label="Grupy m²">${dynamicM2
            .map((g) => `<option value="m2:${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`)
            .join("")}</optgroup>`
        : "";
      const tablesHtml = dynamicSzt.length
        ? `<optgroup label="Tabele szt.">${dynamicSzt
            .map((t) => `<option value="szt:${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`)
            .join("")}</optgroup>`
        : "";

      select.innerHTML =
        groupsHtml + tablesHtml ||
        `<option value="">— brak dynamicznych grup/tabel (dodaj przez „Nowy materiał”) —</option>`;

      if ([...select.options].some((o) => o.value === previous)) select.value = previous;
      refreshWlepkiTierFieldsVisibility();
    }

    function refreshWlepkiTierFieldsVisibility(): void {
      const select = container.querySelector<HTMLSelectElement>("#wlepki-tier-target");
      const m2Fields = container.querySelector<HTMLElement>("#wlepki-tier-m2-fields");
      const sztFields = container.querySelector<HTMLElement>("#wlepki-tier-szt-fields");
      const isSzt = (select?.value ?? "").startsWith("szt:");
      if (m2Fields) m2Fields.style.display = isSzt ? "none" : "";
      if (sztFields) sztFields.style.display = isSzt ? "" : "none";
    }

    refreshWlepkiTierTargetOptions();
    container
      .querySelector("#wlepki-tier-target")
      ?.addEventListener("change", refreshWlepkiTierFieldsVisibility);

    container.querySelector("#btn-add-wlepki-tier")?.addEventListener("click", () => {
      const targetSelect = container.querySelector<HTMLSelectElement>("#wlepki-tier-target");
      const targetValue = targetSelect?.value ?? "";
      const separatorIndex = targetValue.indexOf(":");
      if (separatorIndex === -1) {
        showAddErrorModal(
          "⚠️ Wybierz grupę m² albo tabelę szt. (jeśli lista jest pusta, dodaj ją najpierw przez „Nowy materiał”)."
        );
        return;
      }
      const kind = targetValue.slice(0, separatorIndex) as "m2" | "szt";
      const materialId = targetValue.slice(separatorIndex + 1);

      const priceInputEl = container.querySelector<HTMLInputElement>("#wlepki-tier-price");
      const priceParsed = parsePriceInput(priceInputEl?.value ?? "");
      if (priceParsed.state !== "ok") {
        // Próg bez ceny nie ma tu jak istnieć (zwykły, płaski prices[klucz] —
        // brak osobnego rekordu "próg bez ceny", w odróżnieniu od
        // VariantDefinition) — więc w tym jednym formularzu cena NIE jest
        // opcjonalna, inaczej niż w "Dodaj wariant"/"Nowy materiał".
        showAddErrorModal("⚠️ Podaj cenę większą od 0, aby dodać nowy próg.", priceInputEl);
        return;
      }
      const price = priceParsed.value as number;

      let tierKey: string;

      if (kind === "m2") {
        const minInput = container.querySelector<HTMLInputElement>("#wlepki-tier-min");
        const maxInput = container.querySelector<HTMLInputElement>("#wlepki-tier-max");
        const minRaw = (minInput?.value ?? "").trim();
        const maxRaw = (maxInput?.value ?? "").trim();
        const min = Number.parseFloat(minRaw.replace(",", "."));
        if (minRaw === "" || !Number.isFinite(min) || min < 0) {
          showAddErrorModal("⚠️ Podaj „od” (m²) — liczba ≥ 0.", minInput);
          return;
        }
        const max = maxRaw === "" ? null : Number.parseFloat(maxRaw.replace(",", "."));
        if (max !== null && (!Number.isFinite(max) || max <= min)) {
          showAddErrorModal(
            "⚠️ „Do” (m²) musi być większe niż „od” (albo puste = bez górnej granicy).",
            maxInput
          );
          return;
        }

        const overlapping = collectWlepkiDynamicM2Tiers(materialId).some((t) =>
          wlepkiM2RangesOverlap(t, { min, max })
        );
        if (overlapping) {
          showAddErrorModal(
            "⚠️ Ten zakres nakłada się z istniejącym progiem tej grupy. Wybierz zakres, który nie pokrywa się z żadnym innym."
          );
          return;
        }

        tierKey = `${materialTierKeyPrefix("wlepkiM2", materialId)}${buildTierSuffix(min, max)}`;
      } else {
        const qtyInput = container.querySelector<HTMLInputElement>("#wlepki-tier-qty");
        const qtyRaw = (qtyInput?.value ?? "").trim();
        const qty = Number.parseInt(qtyRaw, 10);
        if (qtyRaw === "" || !Number.isFinite(qty) || qty <= 0) {
          showAddErrorModal("⚠️ Podaj ilość (liczba całkowita > 0).", qtyInput);
          return;
        }

        if (collectWlepkiDynamicSztQtys(materialId).includes(qty)) {
          showAddErrorModal(
            `⚠️ Próg dla ${qty} szt już istnieje w tej tabeli. Wybierz inną ilość albo popraw istniejący próg w cenniku poniżej.`
          );
          return;
        }

        tierKey = `${materialTierKeyPrefix("wlepkiSzt", materialId)}${buildTierSuffix(qty, null)}`;
      }

      prices[tierKey] = price;
      // LIFT: jawne dodanie progu zdejmuje ewentualny znacznik usunięcia —
      // bezpieczne niezależnie od TOMBSTONE_ALLOWED_CATEGORIES (Wlepki nie są
      // na tej liście — zwykły klucz tombstone po prostu nigdy tu nie powstanie
      // normalną ścieżką ✕, ale usunięcie go, jeśli jednak istnieje, jest
      // zawsze bezpieczne i tanie).
      delete prices[buildTombstoneKey(tierKey)];

      showStatus(
        `✓ Dodano próg (niezapisany) do: ${targetSelect?.options[targetSelect.selectedIndex]?.text ?? materialId}`
      );
      updateDraftIndicator();
      renderTable();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });

      if (priceInputEl) priceInputEl.value = "";
      const minInputReset = container.querySelector<HTMLInputElement>("#wlepki-tier-min");
      const maxInputReset = container.querySelector<HTMLInputElement>("#wlepki-tier-max");
      const qtyInputReset = container.querySelector<HTMLInputElement>("#wlepki-tier-qty");
      if (minInputReset) minInputReset.value = "";
      if (maxInputReset) maxInputReset.value = "";
      if (qtyInputReset) qtyInputReset.value = "";
    });

    container.querySelector("#btn-add-cad-format")?.addEventListener("click", () => {
      if (!flushOrReport()) return;
      const nameInput = container.querySelector<HTMLInputElement>("#new-cad-format-name");
      const baseLengthInput = container.querySelector<HTMLInputElement>(
        "#new-cad-format-base-length"
      );
      const baseWidthInput = container.querySelector<HTMLInputElement>(
        "#new-cad-format-base-width"
      );
      const bwFmtInput = container.querySelector<HTMLInputElement>("#new-cad-format-bw-fmt");
      const bwMbInput = container.querySelector<HTMLInputElement>("#new-cad-format-bw-mb");
      const colorFmtInput = container.querySelector<HTMLInputElement>("#new-cad-format-color-fmt");
      const colorMbInput = container.querySelector<HTMLInputElement>("#new-cad-format-color-mb");

      const name = (nameInput?.value ?? "").trim();
      if (!name) {
        showAddErrorModal("⚠️ Wpisz nazwę formatu.", nameInput);
        return;
      }

      const formatId = slugifyKeySegment(name);
      if (!formatId) {
        showAddErrorModal(
          "⚠️ Nazwa formatu musi zawierać przynajmniej jedną literę lub cyfrę.",
          nameInput
        );
        return;
      }

      const baseLengthRaw = (baseLengthInput?.value ?? "").replace(",", ".");
      const baseLengthMm = Number.parseFloat(baseLengthRaw);
      if (!Number.isFinite(baseLengthMm) || baseLengthMm <= 0) {
        showAddErrorModal("⚠️ Podaj poprawną długość bazową (mm).", baseLengthInput);
        return;
      }

      const baseWidthRaw = (baseWidthInput?.value ?? "").replace(",", ".");
      const baseWidthMm = Number.parseFloat(baseWidthRaw);
      if (!Number.isFinite(baseWidthMm) || baseWidthMm <= 0) {
        showAddErrorModal("⚠️ Podaj poprawną szerokość (mm).", baseWidthInput);
        return;
      }

      const parseRate = (input: HTMLInputElement | null): number | null => {
        return parsePriceInput(input?.value ?? "").value;
      };

      // Błędna stawka (tekst, ujemna) nie jest już cicho traktowana jak puste
      // pole (D-237). Puste = tryb niedostępny, jak dotąd.
      const rateFields: Array<[HTMLInputElement | null, string]> = [
        [bwFmtInput, "Cz-B, formatowa"],
        [bwMbInput, "Cz-B, za mb"],
        [colorFmtInput, "Kolor, formatowa"],
        [colorMbInput, "Kolor, za mb"],
      ];
      for (const [rateInput, rateName] of rateFields) {
        if (parsePriceInput(rateInput?.value ?? "").state === "blad") {
          showAddErrorModal(
            `⚠️ Stawka „${rateName}”: popraw cenę. Wpisz liczbę, np. 12,50.`,
            rateInput
          );
          return;
        }
      }

      const bwFmt = parseRate(bwFmtInput);
      const bwMb = parseRate(bwMbInput);
      const colorFmt = parseRate(colorFmtInput);
      const colorMb = parseRate(colorMbInput);

      if (bwFmt === null && bwMb === null && colorFmt === null && colorMb === null) {
        showAddErrorModal("⚠️ Wypełnij przynajmniej jedną stawkę (Cz-B lub kolor).");
        return;
      }

      const variantKey = buildCadFormatAssignmentKey(formatId);
      const isStaticCollision = Boolean((getPrice("drukCAD.base") as any)?.[formatId]);
      const isDynamicCollision =
        getDynamicCadFormats().some((f) => f.id === formatId) ||
        _draftVariantDefs.some((d) => d.categoryId === "druk-cad" && d.key === variantKey);
      if (isStaticCollision || isDynamicCollision) {
        showAddErrorModal(
          "⚠️ Format o takiej nazwie już istnieje/jest w niezapisanym drafcie. Wybierz inną nazwę albo najpierw kliknij „Zapisz cennik”."
        );
        return;
      }

      const variantDef = buildCadFormatVariant(formatId, name);

      const cadFormatValidation = variantSchema.safeParse(variantDef);
      if (!cadFormatValidation.success) {
        showAddErrorModal(
          `⚠️ Nieprawidłowe dane formatu CAD: ${cadFormatValidation.error.issues[0]?.message ?? "nieznany błąd"}`
        );
        return;
      }

      _draftVariantDefs = _draftVariantDefs
        .filter((d) => d.key !== variantDef.key)
        .concat(variantDef);

      prices[cadBaseLengthKey(formatId)] = baseLengthMm;
      prices[cadBaseWidthKey(formatId)] = baseWidthMm;
      if (bwFmt !== null) prices[cadRateKey("bw", "fmt", formatId)] = bwFmt;
      if (bwMb !== null) prices[cadRateKey("bw", "mb", formatId)] = bwMb;
      if (colorFmt !== null) prices[cadRateKey("color", "fmt", formatId)] = colorFmt;
      if (colorMb !== null) prices[cadRateKey("color", "mb", formatId)] = colorMb;

      logVariantOperation({
        action: "add",
        key: variantDef.key,
        categoryId: "druk-cad",
        prefix: CAD_FORMAT_ASSIGNMENT_PREFIX,
        label: name,
        qty: "",
        price: bwFmt ?? bwMb ?? colorFmt ?? colorMb ?? null,
        timestamp: variantDef.createdAt,
      });

      showStatus(`✓ Dodano format CAD (niezapisany): "${name}"`);
      updateDraftIndicator();
      renderTable();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });

      if (nameInput) nameInput.value = "";
      if (baseLengthInput) baseLengthInput.value = "";
      if (baseWidthInput) baseWidthInput.value = "";
      if (bwFmtInput) bwFmtInput.value = "";
      if (bwMbInput) bwMbInput.value = "";
      if (colorFmtInput) colorFmtInput.value = "";
      if (colorMbInput) colorMbInput.value = "";
    });

    // ── Usuń materiał (M1) — generyczny wiersz-delete w tabeli cen czyści
    // jeden klucz ceny, ale sentinel VariantDefinition materiału
    // (mat__{kategoria}__{id}, patrz dynamicMaterials.ts) nie ma własnego
    // wiersza w tabeli cen (nie ma przypisanej ceny) — bez tego przycisku
    // usunięcie wszystkich progów jednego po drugim zostawiało sentinel
    // osieroconym na stałe (reconstructDynamicMaterial zwraca null przy 0
    // progów, ale sam sentinel nigdy nie jest kasowany).
    const deleteMaterialCategorySelect = container.querySelector<HTMLSelectElement>(
      "#delete-material-category"
    );
    const deleteMaterialSelect =
      container.querySelector<HTMLSelectElement>("#delete-material-select");
    const btnDeleteMaterial = container.querySelector<HTMLButtonElement>("#btn-delete-material");

    function getDeletableMaterials(
      categoryId: DynamicMaterialCategoryId
    ): { id: string; label: string }[] {
      const assignmentPrefix = buildMaterialAssignmentKey(categoryId, "");
      const result: { id: string; label: string }[] = [];
      for (const v of getVariantDefinitions()) {
        if (v.categoryId !== categoryId || v.subcategoryPrefix !== MATERIAL_ASSIGNMENT_PREFIX) {
          continue;
        }
        const id = v.key.slice(assignmentPrefix.length);
        if (!id) continue;
        const label = v.label || id;
        const isCanvas = categoryId === "canvasFramed" || categoryId === "canvasUnframed";
        result.push({ id, label: isCanvas ? formatCanvasSizeLabel(label) : label });
      }
      return result;
    }

    function refreshDeleteMaterialSelect(): void {
      if (!deleteMaterialSelect || !btnDeleteMaterial) return;
      const categoryId = deleteMaterialCategorySelect?.value ?? "";
      if (!categoryId) {
        deleteMaterialSelect.innerHTML = `<option value="">— najpierw wybierz kategorię —</option>`;
        deleteMaterialSelect.disabled = true;
        btnDeleteMaterial.disabled = true;
        return;
      }
      const materials = getDeletableMaterials(categoryId as DynamicMaterialCategoryId);
      if (materials.length === 0) {
        deleteMaterialSelect.innerHTML = `<option value="">— brak dodanych materiałów —</option>`;
        deleteMaterialSelect.disabled = true;
        btnDeleteMaterial.disabled = true;
        return;
      }
      deleteMaterialSelect.innerHTML = materials
        .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`)
        .join("");
      deleteMaterialSelect.disabled = false;
      btnDeleteMaterial.disabled = false;
    }

    deleteMaterialCategorySelect?.addEventListener("change", refreshDeleteMaterialSelect);
    refreshDeleteMaterialSelect();

    btnDeleteMaterial?.addEventListener("click", () => {
      const categoryId = (deleteMaterialCategorySelect?.value ?? "") as
        | DynamicMaterialCategoryId
        | "";
      const materialId = deleteMaterialSelect?.value ?? "";
      if (!categoryId || !materialId) return;

      const materialLabel = deleteMaterialSelect?.selectedOptions[0]?.textContent ?? materialId;
      if (!confirmDelete(materialLabel)) {
        return;
      }
      if (!flushOrReport()) return;

      const assignmentKey = buildMaterialAssignmentKey(categoryId, materialId);
      const tierPrefix = materialTierKeyPrefix(categoryId, materialId);
      for (const key of Object.keys(prices)) {
        if (key.startsWith(tierPrefix)) {
          delete prices[key];
          delete customPriceLabels[key];
        }
      }
      deleteVariantDefinition(assignmentKey);
      _draftVariantDefs = _draftVariantDefs.filter((d) => d.key !== assignmentKey);

      showStatus(`✓ Usunięto materiał "${materialLabel}".`);
      updateDraftIndicator();
      renderTabs();
      renderTable();
      refreshDeleteMaterialSelect();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
    });

    // ── Usuń format CAD (M1b) — analogicznie: sentinel __cad_format__{id}
    // (dynamicCadFormats.ts) nie ma własnego wiersza ceny, usuwamy go razem
    // z do 5 kluczy stawek/długości bazowej jednym kliknięciem.
    const deleteCadFormatSelect = container.querySelector<HTMLSelectElement>(
      "#delete-cad-format-select"
    );
    const btnDeleteCadFormat = container.querySelector<HTMLButtonElement>("#btn-delete-cad-format");

    function refreshDeleteCadFormatSelect(): void {
      if (!deleteCadFormatSelect || !btnDeleteCadFormat) return;
      const formats = getDynamicCadFormats();
      if (formats.length === 0) {
        deleteCadFormatSelect.innerHTML = `<option value="">— brak dodanych formatów —</option>`;
        deleteCadFormatSelect.disabled = true;
        btnDeleteCadFormat.disabled = true;
        return;
      }
      // D-251: format bez szerokości (dodany przed D-251) nie działa w CAD Upload.
      deleteCadFormatSelect.innerHTML = formats
        .map((f) => {
          const note =
            f.baseWidthMm == null
              ? " — bez szerokości: nie działa w CAD Upload, dodaj go ponownie"
              : "";
          return `<option value="${escapeHtml(f.id)}">${escapeHtml(f.label + note)}</option>`;
        })
        .join("");
      deleteCadFormatSelect.disabled = false;
      btnDeleteCadFormat.disabled = false;
    }

    refreshDeleteCadFormatSelect();

    btnDeleteCadFormat?.addEventListener("click", () => {
      const formatId = deleteCadFormatSelect?.value ?? "";
      if (!formatId) return;

      const formatLabel =
        getDynamicCadFormats().find((f) => f.id === formatId)?.label ??
        deleteCadFormatSelect?.selectedOptions[0]?.textContent ??
        formatId;
      if (!confirmDelete(formatLabel)) {
        return;
      }
      if (!flushOrReport()) return;

      const keysToDelete = [
        cadBaseLengthKey(formatId),
        cadBaseWidthKey(formatId),
        cadRateKey("bw", "fmt", formatId),
        cadRateKey("bw", "mb", formatId),
        cadRateKey("color", "fmt", formatId),
        cadRateKey("color", "mb", formatId),
      ];
      for (const key of keysToDelete) {
        if (key in prices) {
          delete prices[key];
          delete customPriceLabels[key];
        }
      }
      const assignmentKey = buildCadFormatAssignmentKey(formatId);
      deleteVariantDefinition(assignmentKey);
      _draftVariantDefs = _draftVariantDefs.filter((d) => d.key !== assignmentKey);

      showStatus(`✓ Usunięto format CAD "${formatLabel}".`);
      updateDraftIndicator();
      renderTabs();
      renderTable();
      refreshDeleteCadFormatSelect();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
    });

    // ── Dodaj dopłatę globalną — generyczny silnik (core/dynamicSurcharges.ts).
    // W przeciwieństwie do materiału/formatu CAD, tutaj sama dopłata nie robi
    // nic sama z siebie w kalkulatorach, które jeszcze nie wywołują
    // renderSurchargeCheckboxesHtml()/applySurcharges() — admin dostaje
    // ostrzeżenie w hincie formularza, nie jest to ukryte.
    const surchargeNameInput = container.querySelector<HTMLInputElement>("#new-surcharge-name");
    const surchargePercentInput =
      container.querySelector<HTMLInputElement>("#new-surcharge-percent");
    const surchargeCategorySummary = container.querySelector<HTMLElement>(
      "#new-surcharge-category-summary"
    );

    // D-234: przełącznik typu dopłaty — pokazuje pola właściwe dla wybranego typu.
    const surchargeAmountInput = container.querySelector<HTMLInputElement>("#new-surcharge-amount");
    const surchargeQtyLabelInput =
      container.querySelector<HTMLInputElement>("#new-surcharge-qtylabel");
    function selectedSurchargeKind(): SurchargeKind {
      const checked = container.querySelector<HTMLInputElement>(
        'input[name="new-surcharge-kind"]:checked'
      );
      return checked?.value === "perqty"
        ? "perQty"
        : checked?.value === "amount"
          ? "amount"
          : "percent";
    }
    // D-243: podgląd karty dopłaty tak, jak zobaczy ją klient (nazwa przez textContent).
    function surchargePreviewPriceText(
      kind: SurchargeKind,
      vals: { percent: string; amount: string; min: string; max: string }
    ): string {
      if (kind === "perQty") {
        const amount = parseSurchargeAmountInput(vals.amount);
        return amount !== null ? `${formatRateFixed(amount)} zł/szt.` : "— zł/szt.";
      }
      if (kind === "amount") {
        const min = parseSurchargeAmountInput(vals.min);
        const max = parseSurchargeAmountInput(vals.max);
        return min !== null && max !== null && min <= max
          ? formatSurchargeRange({ min, max })
          : "— zł";
      }
      const pct = parseFloat(vals.percent.replace(",", "."));
      return `+${Number.isFinite(pct) && pct > 0 ? Math.round(pct) : 0}%`;
    }
    function renderSurchargePreview(host: HTMLElement | null, name: string, priceText: string) {
      if (!host) return;
      host.textContent = "";
      const card = document.createElement("div");
      card.className = "surcharge-option";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "surcharge-option-input";
      box.disabled = true;
      const text = document.createElement("span");
      text.className = "surcharge-option-text";
      text.append(name.trim() || "Nazwa dopłaty", " ");
      const price = document.createElement("strong");
      price.className = "surcharge-option-price";
      price.textContent = `(${priceText})`;
      text.append(price);
      card.append(box, text);
      host.append(card);
    }
    function refreshNewSurchargePreview(): void {
      const val = (sel: string): string =>
        container.querySelector<HTMLInputElement>(sel)?.value ?? "";
      renderSurchargePreview(
        container.querySelector<HTMLElement>("#new-surcharge-preview"),
        val("#new-surcharge-name"),
        surchargePreviewPriceText(selectedSurchargeKind(), {
          percent: val("#new-surcharge-percent"),
          amount: val("#new-surcharge-amount"),
          min: val("#new-surcharge-min"),
          max: val("#new-surcharge-max"),
        })
      );
    }
    function syncSurchargeKindFields(): void {
      const kindNow = selectedSurchargeKind();
      const perQty = kindNow === "perQty";
      const toggle = (selector: string, show: boolean): void => {
        const el = container.querySelector<HTMLElement>(selector);
        if (el) el.hidden = !show;
      };
      toggle("#new-surcharge-percent-field", kindNow === "percent");
      toggle("#new-surcharge-range-fields", kindNow === "amount");
      toggle("#new-surcharge-amount-field", perQty);
      toggle("#new-surcharge-qtylabel-field", perQty);
      refreshNewSurchargePreview();
    }
    [
      "#new-surcharge-name",
      "#new-surcharge-percent",
      "#new-surcharge-amount",
      "#new-surcharge-min",
      "#new-surcharge-max",
    ].forEach((sel) =>
      container
        .querySelector<HTMLInputElement>(sel)
        ?.addEventListener("input", refreshNewSurchargePreview)
    );
    container
      .querySelectorAll<HTMLInputElement>('input[name="new-surcharge-kind"]')
      .forEach((radio) => radio.addEventListener("change", syncSurchargeKindFields));
    syncSurchargeKindFields();

    function refreshSurchargeCategorySummary(): void {
      if (!surchargeCategorySummary) return;
      const checkedCount = container.querySelectorAll<HTMLInputElement>(
        ".new-surcharge-category:checked"
      ).length;
      surchargeCategorySummary.textContent =
        checkedCount === 0
          ? "Wybierz kategorie (0 zaznaczonych)"
          : `Wybrano kategorii: ${checkedCount}`;
    }
    container.querySelectorAll<HTMLInputElement>(".new-surcharge-category").forEach((cb) => {
      cb.addEventListener("change", refreshSurchargeCategorySummary);
    });

    const deleteSurchargeSelect = container.querySelector<HTMLSelectElement>(
      "#delete-surcharge-select"
    );
    const btnDeleteSurcharge = container.querySelector<HTMLButtonElement>("#btn-delete-surcharge");

    interface SurchargeRow {
      id: string;
      label: string;
      /** Ułamek (0.4 = +40%); dla typu zł × ilość zawsze 0 — kwota jest w `amount`. */
      percent: number;
      /** D-234: typ dopłaty (z legend); zł za 1 szt. i etykieta pola ilości dla „zł × ilość”. */
      kind: SurchargeKind;
      /** Dla „zł × ilość” stawka za szt., dla „kwota wpisywana” kwota domyślna (D-235). */
      amount: number;
      qtyLabel: string;
      /** D-235: zakres typu „kwota wpisywana”; brak = definicja niepoprawna. */
      range?: SurchargeRange;
      /** D-236: treść komunikatu typu „minimum” (surowa, z {kwota}). */
      message?: string;
      categoryIds: string[];
      /** true = jeszcze nie w arkuszu (żyje w surchargeDrafts). */
      unsynced: boolean;
    }

    // Jedno źródło dla listy i selecta „Usuń": zsynchronizowane dopłaty
    // (getSurchargeDefinitions = rejestr wariantów) + niezapisane drafty
    // (surchargeDrafts), oznaczone `unsynced`. Draft, który trafił już do
    // rejestru po nieudanym catalog.save, nadal jest w draftach → oznaczony
    // unsynced; draft nigdy nie zapisany dochodzi jako osobny wiersz.
    function collectSurchargeRows(): SurchargeRow[] {
      const drafts = getSurchargeDrafts();
      const draftIds = new Set(drafts.map((d) => d.id));
      const synced = getSurchargeDefinitions();
      const syncedIds = new Set(synced.map((s) => s.id));
      const rows: SurchargeRow[] = synced.map((s) => ({
        id: s.id,
        label: s.label,
        percent: s.percent,
        kind: s.kind,
        amount: s.amount,
        qtyLabel: s.qtyLabel,
        ...(s.range ? { range: s.range } : {}),
        ...(s.kind === "minimum" ? { message: s.message ?? "" } : {}),
        categoryIds: s.categoryIds ?? [],
        unsynced: draftIds.has(s.id),
      }));
      for (const d of drafts) {
        if (syncedIds.has(d.id)) continue;
        const meta = decodeSurchargeLegend(d.variant.legend);
        rows.push({
          id: d.id,
          label: d.variant.label || d.id,
          // Wartość draftu to ułamek (typ %) albo kwota w zł (zł × ilość) — nigdy nie mieszamy.
          percent: meta.kind === "percent" ? d.percent : 0,
          kind: meta.kind,
          amount: meta.kind === "percent" ? 0 : d.percent,
          qtyLabel: meta.qtyLabel,
          ...(meta.range ? { range: meta.range } : {}),
          ...(meta.kind === "minimum" ? { message: meta.message ?? "" } : {}),
          categoryIds: resolveSurchargeCategoryIds(d.variant),
          unsynced: true,
        });
      }
      return rows;
    }

    // D-234: jedno miejsce formatujące wartość dopłaty (lista, select, potwierdzenie ✕).
    function surchargeValueText(r: SurchargeRow): string {
      if (r.kind === "minimum") return `${formatRateFixed(r.amount)} zł (minimalna cena usługi)`;
      if (r.kind === "amount") {
        // D-235: brak zakresu = definicja niepoprawna — karta się nie renderuje, więc ostrzegamy zamiast zgadywać.
        return r.range
          ? `${formatRateFixed(r.amount)} zł (zakres ${formatSurchargeRange(r.range)}, kwota wpisywana)`
          : `${formatRateFixed(r.amount)} zł (brak zakresu — edytuj)`;
      }
      return r.kind === "perQty"
        ? `${formatRateFixed(r.amount)} zł × ${r.qtyLabel}`
        : `+${Math.round(r.percent * 100)}%`;
    }

    function refreshDeleteSurchargeSelect(): void {
      if (!deleteSurchargeSelect || !btnDeleteSurcharge) return;
      // D-236: reguła minimum nie jest dopłatą — ma własną listę.
      const surcharges = collectSurchargeRows().filter(isChargeableSurcharge);
      if (surcharges.length === 0) {
        deleteSurchargeSelect.innerHTML = `<option value="">— brak dodanych dopłat —</option>`;
        deleteSurchargeSelect.disabled = true;
        btnDeleteSurcharge.disabled = true;
        return;
      }
      deleteSurchargeSelect.innerHTML = surcharges
        .map(
          (s) =>
            `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)} (${escapeHtml(surchargeValueText(s))})</option>`
        )
        .join("");
      deleteSurchargeSelect.disabled = false;
      btnDeleteSurcharge.disabled = false;
    }

    const surchargeListEl = container.querySelector<HTMLElement>("#surcharge-list");

    // 1b: czytelna lista istniejących dopłat — nazwa, procent, nazwy kategorii.
    // Ostrzeżenie przy 0 kategorii (dopłata nigdzie nie zadziała). Badge
    // „niezapisana w arkuszu" dla draftów. „Edytuj" rozwija formularz w wierszu
    // (nazwa, procent, kategorie; id i klucze bez zmian). Z-01: escapeHtml na
    // etykiecie I nazwach kategorii (round-trip przez GAS).
    let editingSurchargeId: string | null = null;
    let editingPriceMinimumId: string | null = null;

    function surchargePickerLabel(cat: { id: string; label: string }): string {
      return cat.id === "solwent" ? "Solwent - Plakaty i Plakaty A3-A0" : cat.label;
    }

    function renderSurchargeEditForm(r: SurchargeRow): string {
      const pct = Math.round(r.percent * 10000) / 100;
      const rangeInput = (cls: string, label: string, v: number | undefined): string =>
        `<label class="settings-field"><span class="settings-action-label">${label}</span>` +
        `<input type="text" inputmode="decimal" class="settings-input ${cls}" value="${v === undefined ? "" : escapeHtml(formatRateFixed(v))}"></label>`;
      const valueFields =
        r.kind === "amount"
          ? rangeInput("surcharge-edit-default", "Kwota domyślna (zł)", r.amount) +
            rangeInput("surcharge-edit-min", "Minimum (zł)", r.range?.min) +
            rangeInput("surcharge-edit-max", "Maksimum (zł)", r.range?.max)
          : r.kind === "perQty"
            ? `<label class="settings-field"><span class="settings-action-label">Kwota za 1 szt. (zł)</span>` +
              `<input type="text" inputmode="decimal" class="settings-input surcharge-edit-amount" value="${escapeHtml(formatRateFixed(r.amount))}"></label>` +
              `<label class="settings-field"><span class="settings-action-label">Etykieta pola ilości</span>` +
              `<input type="text" maxlength="${SURCHARGE_QTY_LABEL_MAX}" class="settings-input surcharge-edit-qtylabel" value="${escapeHtml(r.qtyLabel)}"></label>`
            : `<label class="settings-field"><span class="settings-action-label">Wysokość (%)</span>` +
              `<input type="number" min="0" step="0.1" class="settings-input surcharge-edit-percent" value="${pct}"></label>`;
      const addable = getSurchargeAddableCategories();
      const known = new Set(addable.map((c) => c.id));
      // Kategorie już przypisane, a spoza listy (np. martwe) zostają jako
      // checkboxy — edycja nie może po cichu zabrać opcji.
      const options = [
        ...addable.map((c) => ({ id: c.id, label: surchargePickerLabel(c) })),
        ...r.categoryIds
          .filter((id) => !known.has(id))
          .map((id) => ({ id, label: categoryLabelById(id) })),
      ];
      const boxes = options
        .map(
          (o) =>
            `<label class="surcharge-edit-cat"><input type="checkbox" class="surcharge-edit-category" value="${escapeHtml(o.id)}"${r.categoryIds.includes(o.id) ? " checked" : ""}> ${escapeHtml(o.label)}</label>`
        )
        .join("");
      const idAttr = escapeHtml(r.id);
      return (
        `<div class="surcharge-list-row surcharge-list-row--editing" data-surcharge-edit="${idAttr}" role="group" aria-label="${escapeHtml(`Edycja dopłaty ${r.label}`)}">` +
        `<label class="settings-field"><span class="settings-action-label">Nazwa dopłaty</span>` +
        `<input type="text" class="settings-input surcharge-edit-name" value="${escapeHtml(r.label)}"></label>` +
        `<div class="hint" style="margin:0 0 8px;">Krótko, bez ceny. Cenę dopiszemy sami, np. Rozłożenie wielu projektów (5,00 zł/szt.)</div>` +
        `<div class="settings-field"><span class="settings-action-label">Podgląd karty u klienta</span><div class="surcharge-grid surcharge-edit-preview" aria-live="polite"></div></div>` +
        valueFields +
        `<div class="settings-field"><span class="settings-action-label">Dotyczy kategorii</span><div class="surcharge-edit-cats">${boxes}</div></div>` +
        `<div class="surcharge-edit-actions">` +
        `<button type="button" data-action="save-surcharge-edit" data-surcharge-id="${idAttr}" class="btn-success settings-action-btn">Zapisz zmiany</button> ` +
        `<button type="button" data-action="cancel-surcharge-edit" data-surcharge-id="${idAttr}" class="btn-secondary settings-action-btn">Anuluj</button>` +
        `</div></div>`
      );
    }

    function refreshSurchargeList(): void {
      // D-236: lista minimalnych cen odświeża się razem z listą dopłat (ten sam rejestr).
      refreshPriceMinimumList();
      if (!surchargeListEl) return;
      const rows = collectSurchargeRows().filter(isChargeableSurcharge);
      if (rows.length === 0) {
        surchargeListEl.innerHTML = `<div class="hint" style="margin:0;">Brak dodanych dopłat.</div>`;
        return;
      }
      surchargeListEl.innerHTML = rows
        .map((r) => {
          const cats = r.categoryIds.map((id) => escapeHtml(categoryLabelById(id))).join(", ");
          const badge = r.unsynced
            ? ` <span class="surcharge-badge-unsynced" title="Dodano lokalnie — nie ma jej jeszcze w arkuszu">niezapisana w arkuszu</span>`
            : "";
          const catsLine =
            r.categoryIds.length === 0
              ? `<span class="surcharge-no-cat">⚠️ brak przypisanej kategorii — dopłata nigdzie nie zadziała</span>`
              : `Kategorie: ${cats}`;
          if (editingSurchargeId === r.id) return renderSurchargeEditForm(r);
          return (
            `<div class="surcharge-list-row">` +
            `<div class="surcharge-list-head"><strong>${escapeHtml(r.label)}</strong> (${escapeHtml(surchargeValueText(r))})${badge}` +
            `<button type="button" data-action="edit-surcharge" data-surcharge-id="${escapeHtml(r.id)}" class="btn-secondary surcharge-list-edit" aria-label="${escapeHtml(`Edytuj dopłatę ${r.label}`)}" title="Edytuj dopłatę">Edytuj</button>` +
            `<button type="button" data-action="delete-surcharge" data-surcharge-id="${escapeHtml(r.id)}" class="settings-btn-del surcharge-list-del" aria-label="${escapeHtml(`Usuń dopłatę ${r.label}`)}" title="Usuń dopłatę">✕</button></div>` +
            `<div class="surcharge-list-cats">${catsLine}</div>` +
            `</div>`
          );
        })
        .join("");
      surchargeListEl
        .querySelectorAll<HTMLElement>("[data-surcharge-edit]")
        .forEach(refreshEditSurchargePreview);
    }

    // D-243: podgląd karty w wierszu edycji — odświeżany przy każdym wpisaniu.
    function refreshEditSurchargePreview(row: HTMLElement): void {
      const val = (sel: string): string => row.querySelector<HTMLInputElement>(sel)?.value ?? "";
      const kind: SurchargeKind = row.querySelector(".surcharge-edit-min")
        ? "amount"
        : row.querySelector(".surcharge-edit-qtylabel")
          ? "perQty"
          : "percent";
      renderSurchargePreview(
        row.querySelector<HTMLElement>(".surcharge-edit-preview"),
        val(".surcharge-edit-name"),
        surchargePreviewPriceText(kind, {
          percent: val(".surcharge-edit-percent"),
          amount: val(".surcharge-edit-amount"),
          min: val(".surcharge-edit-min"),
          max: val(".surcharge-edit-max"),
        })
      );
    }
    surchargeListEl?.addEventListener("input", (event) => {
      const row = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-surcharge-edit]"
      );
      if (row) refreshEditSurchargePreview(row);
    });

    // ── D-232: „Przywróć usuniętą pozycję" (w zakładce kategorii) ──

    function factoryUnitFor(key: string): FactoryUnit {
      return FACTORY_OPTIONS.find((o) => o.key === key)?.unit ?? "pln";
    }

    /**
     * Wspólny mechanizm przywracania: lista usuniętych (nagrobek) pozycji z
     * zakresu + pole wartości + „Przywróć". Pusta lista = host pusty (ukryty).
     */
    function renderRestoreBox(host: HTMLElement | null, inScope: (key: string) => boolean): void {
      if (!host) return;
      const keys = listRestorableKeys(prices, inScope);
      if (keys.length === 0) {
        host.innerHTML = "";
        return;
      }
      const options = keys
        .map(
          (k) =>
            `<option value="${escapeHtml(k)}" data-unit="${escapeHtml(factoryInputUnitLabel(factoryUnitFor(k)))}">${escapeHtml(getPriceLabel(k))}</option>`
        )
        .join("");
      host.innerHTML =
        `<div class="surcharge-list-row restore-box" role="group" aria-label="Przywróć usuniętą pozycję">` +
        `<span class="settings-action-label">Przywróć usuniętą pozycję</span>` +
        `<select class="settings-input restore-select"><option value="">— wybierz pozycję —</option>${options}</select> ` +
        `<input type="text" inputmode="decimal" class="settings-input restore-value" placeholder="wartość" aria-label="Wartość przywracanej pozycji"> ` +
        `<span class="restore-unit"></span> ` +
        `<button type="button" data-action="restore-tombstoned" class="btn-success settings-action-btn">Przywróć</button>` +
        `</div>`;
    }

    function refreshFactoryAndRestore(): void {
      const active = getActiveCategory();
      renderRestoreBox(categoryRestoreHost, (k) => keyMatchesCategory(k, active));
    }

    function handleRestoreClick(host: HTMLElement): void {
      const select = host.querySelector<HTMLSelectElement>(".restore-select");
      const input = host.querySelector<HTMLInputElement>(".restore-value");
      const key = select?.value ?? "";
      if (!key) {
        showAddErrorModal("⚠️ Wybierz pozycję do przywrócenia.", select);
        return;
      }
      const value = parseFactoryInput(factoryUnitFor(key), input?.value ?? "");
      if (value === null) {
        showAddErrorModal("⚠️ Podaj wartość większą od 0 (cena nie jest zgadywana).", input);
        return;
      }
      // Najpierw zbieramy niezapisane wartości z tabeli, żeby re-render ich nie zgubił.
      if (!flushOrReport()) return;
      restoreTombstonedKey(prices, key, value);
      showStatus(
        `✓ Przywrócono „${getPriceLabel(key)}” lokalnie. Kliknij „Zapisz cennik”, aby zapisać w arkuszu.`
      );
      renderTabs();
      renderTable();
      syncAddCategorySelection();
    }

    [categoryRestoreHost].forEach((host) => {
      if (!host) return;
      host.addEventListener("click", (event) => {
        const btn = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
        if (btn?.dataset.action === "restore-tombstoned") handleRestoreClick(host);
      });
      host.addEventListener("change", (event) => {
        const select = event.target as HTMLSelectElement;
        if (!select.classList?.contains("restore-select")) return;
        const unit = select.selectedOptions[0]?.dataset.unit ?? "";
        const unitEl = host.querySelector<HTMLElement>(".restore-unit");
        if (unitEl) unitEl.textContent = unit;
      });
    });
    refreshFactoryAndRestore();

    const surchargeMismatchWarningEl = container.querySelector<HTMLElement>(
      "#surcharge-mismatch-warning"
    );
    const categoryLabelById = (id: string): string =>
      BASE_PRICE_CATEGORIES.find((c) => c.id === id)?.label ?? id;

    // Istniejące dopłaty przypisane do kategorii, która nie nalicza dopłat
    // (H15): NIE kasujemy automatycznie — tylko ostrzegamy, owner decyduje.
    function refreshSurchargeMismatchWarning(): void {
      if (!surchargeMismatchWarningEl) return;
      const problems = getSurchargeDefinitions()
        .filter(isChargeableSurcharge)
        .map((s) => {
          const deadCategories = (s.categoryIds ?? []).filter(
            (id) => !categoryAppliesSurcharges(id)
          );
          return deadCategories.length > 0 ? { label: s.label, deadCategories } : null;
        })
        .filter((p): p is { label: string; deadCategories: string[] } => p !== null);

      if (problems.length === 0) {
        surchargeMismatchWarningEl.style.display = "none";
        surchargeMismatchWarningEl.textContent = "";
        return;
      }

      const lines = problems.map(
        (p) =>
          `„${escapeHtml(p.label)}" przypisana do: ${escapeHtml(
            p.deadCategories.map(categoryLabelById).join(", ")
          )} — tam nie jest naliczana.`
      );
      surchargeMismatchWarningEl.innerHTML =
        `<strong>⚠️ Dopłaty bez efektu w przypisanych kategoriach</strong><br>` +
        `${lines.join("<br>")}<br>` +
        `<span style="opacity:.85;">Kategoria musi mieć wpisany w kodzie odczyt dopłat. Usuń przypisanie lub dopłatę, jeśli było pomyłką.</span>`;
      surchargeMismatchWarningEl.style.display = "";
    }

    // Rehydracja niezapisanych dopłat po przeładowaniu: surchargeDrafts jest
    // trwały, więc draft dodany przed udanym zapisem (albo zachowany po
    // nieudanym catalog.save) wraca do _draftVariantDefs i do mapy cen — bez
    // tego „Dodano dopłatę" ginęło po reloadzie. Nie duplikujemy pozycji już
    // obecnych w _draftVariantDefs (ten sam mount w tej samej sesji).
    {
      const existingDraftKeys = new Set(_draftVariantDefs.map((d) => d.key));
      for (const d of getSurchargeDrafts()) {
        if (!existingDraftKeys.has(d.variant.key)) _draftVariantDefs.push(d.variant);
        if (!(surchargeRateKey(d.id) in prices)) prices[surchargeRateKey(d.id)] = d.percent;
      }
    }

    refreshDeleteSurchargeSelect();
    refreshSurchargeMismatchWarning();
    refreshSurchargeList();

    // Cennik pobrany z arkusza PO otwarciu ekranu (nowy komputer, synchronizacja w tle):
    // lista i select dopłat czytają rejestr, więc wystarczy je odświeżyć. Pola formularzy
    // i niezapisane zmiany tabeli zostają; otwarty formularz edycji dopłaty nie jest
    // przerysowywany (zgubiłby wpisane wartości).
    ctx?.on?.("prices-updated", () => {
      if (!container.isConnected) return;
      refreshDeleteSurchargeSelect();
      refreshSurchargeMismatchWarning();
      if (editingSurchargeId === null && editingPriceMinimumId === null) refreshSurchargeList();
    });

    container.querySelector("#btn-add-surcharge")?.addEventListener("click", () => {
      if (!flushOrReport()) return;
      const name = (surchargeNameInput?.value ?? "").trim();
      if (!name) {
        showAddErrorModal("⚠️ Wpisz nazwę dopłaty.", surchargeNameInput);
        return;
      }

      const surchargeId = slugifyKeySegment(name);
      if (!surchargeId) {
        showAddErrorModal(
          "⚠️ Nazwa dopłaty musi zawierać przynajmniej jedną literę lub cyfrę.",
          surchargeNameInput
        );
        return;
      }

      const kind = selectedSurchargeKind();
      const qtyLabel = normalizeSurchargeQtyLabel(surchargeQtyLabelInput?.value);
      let percentValue = 0;
      let amountValue = 0;
      let rangeValue: SurchargeRange | undefined;
      if (kind === "amount") {
        const checked = validateSurchargeAmountDefinition(
          container.querySelector<HTMLInputElement>("#new-surcharge-default")?.value ?? "",
          container.querySelector<HTMLInputElement>("#new-surcharge-min")?.value ?? "",
          container.querySelector<HTMLInputElement>("#new-surcharge-max")?.value ?? ""
        );
        if (!checked.ok) {
          const focusId = { amount: "default", min: "min", max: "max" }[checked.field];
          showAddErrorModal(
            checked.message,
            container.querySelector<HTMLInputElement>(`#new-surcharge-${focusId}`)
          );
          return;
        }
        amountValue = checked.amount;
        rangeValue = checked.range;
      } else if (kind === "perQty") {
        const parsed = parseSurchargeAmountInput(surchargeAmountInput?.value ?? "");
        if (parsed === null) {
          showAddErrorModal(
            "⚠️ Podaj poprawną kwotę za 1 szt. (zł) większą od 0, maksymalnie 2 miejsca po przecinku.",
            surchargeAmountInput
          );
          return;
        }
        amountValue = parsed;
      } else {
        const percentRaw = (surchargePercentInput?.value ?? "").replace(",", ".");
        percentValue = Number.parseFloat(percentRaw);
        if (!Number.isFinite(percentValue) || percentValue <= 0) {
          showAddErrorModal(
            "⚠️ Podaj poprawną wysokość dopłaty (%) większą od 0.",
            surchargePercentInput
          );
          return;
        }
      }

      const checkedCategories = Array.from(
        container.querySelectorAll<HTMLInputElement>(".new-surcharge-category:checked")
      ).map((cb) => cb.value);
      if (checkedCategories.length === 0) {
        showAddErrorModal("⚠️ Zaznacz przynajmniej jedną kategorię.");
        return;
      }

      const assignmentKey = buildSurchargeAssignmentKey(surchargeId);
      const isCollision =
        getSurchargeDefinitions().some((s) => s.id === surchargeId) ||
        _draftVariantDefs.some((d) => d.key === assignmentKey);
      if (isCollision) {
        showAddErrorModal(
          "⚠️ Dopłata o takiej nazwie już istnieje/jest w niezapisanym drafcie. Wybierz inną nazwę albo najpierw kliknij „Zapisz cennik”."
        );
        return;
      }

      // Dopłata przemianowana z listy zachowuje stare id, więc samo porównanie
      // id nie wykryje zajętej etykiety — sprawdzamy ją tak samo jak przy edycji.
      const labelClash = findSurchargeNameCollision(collectSurchargeRows(), "", name, surchargeId);
      if (labelClash) {
        showAddErrorModal(
          `⚠️ Dopłata o nazwie „${labelClash.label}” już istnieje. Wybierz inną nazwę.`,
          surchargeNameInput
        );
        return;
      }

      const variantDef = buildSurchargeVariant(
        surchargeId,
        name,
        checkedCategories,
        kind,
        qtyLabel,
        rangeValue
      );
      const surchargeValidation = variantSchema.safeParse(variantDef);
      if (!surchargeValidation.success) {
        showAddErrorModal(
          `⚠️ Nieprawidłowe dane dopłaty: ${surchargeValidation.error.issues[0]?.message ?? "nieznany błąd"}`
        );
        return;
      }

      // Wartość klucza: ułamek (typ %) albo kwota w zł za 1 szt. (typ zł × ilość).
      const percent = kind !== "percent" ? amountValue : percentValue / 100;
      _draftVariantDefs = _draftVariantDefs
        .filter((d) => d.key !== variantDef.key)
        .concat(variantDef);
      prices[surchargeRateKey(surchargeId)] = percent;
      // Trwały draft — przeżyje reload i NIE zginie przy „Pobierz ceny z arkusza"
      // (applyCatalogState re-projektuje z tego magazynu). Czyszczony dopiero po
      // udanym zapisie albo jawnym usunięciu/odrzuceniu.
      upsertSurchargeDraft({ id: surchargeId, percent, variant: variantDef });

      showStatus(
        `✓ Dodano lokalnie: „${name}” (${kind === "amount" && rangeValue ? `${formatRateFixed(amountValue)} zł, zakres ${formatSurchargeRange(rangeValue)}` : kind === "perQty" ? `${formatRateFixed(amountValue)} zł × ${qtyLabel}` : `+${Math.round(percent * 100)}%`}) w ${checkedCategories.length} ${checkedCategories.length === 1 ? "kategorii" : "kategoriach"}. ` +
          "Kliknij „Zapisz cennik”, aby zapisać w arkuszu — na razie nie ma jej w arkuszu."
      );
      updateDraftIndicator();
      renderTable();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });

      if (surchargeNameInput) surchargeNameInput.value = "";
      if (surchargePercentInput) surchargePercentInput.value = "";
      if (surchargeAmountInput) surchargeAmountInput.value = "";
      if (surchargeQtyLabelInput) surchargeQtyLabelInput.value = "";
      for (const id of ["default", "min", "max"]) {
        const el = container.querySelector<HTMLInputElement>(`#new-surcharge-${id}`);
        if (el) el.value = "";
      }
      container
        .querySelectorAll<HTMLInputElement>(".new-surcharge-category")
        .forEach((cb) => (cb.checked = false));
      refreshSurchargeCategorySummary();
      refreshNewSurchargePreview();
      refreshDeleteSurchargeSelect();
      refreshSurchargeMismatchWarning();
      refreshSurchargeList();
    });

    // Jedyna ścieżka usuwania dopłaty globalnej: select „Usuń", ✕ przy wierszu
    // listy i ✕ wiersza modifier-dyn-{id} w tabeli cen dają ten sam trwały stan
    // (stawka + wariant __surcharge__{id} + drafty), więc nie zostaje „+0%".
    function removeGlobalSurcharge(surchargeId: string): void {
      if (!surchargeId) return;

      const row = collectSurchargeRows().find((r) => r.id === surchargeId);
      const surchargeLabel = row ? `${row.label} (${surchargeValueText(row)})` : surchargeId;
      if (!confirmDelete(surchargeLabel)) {
        return;
      }

      const rateKey = surchargeRateKey(surchargeId);
      // Zgoda → flush (bez usuwanego wiersza stawki) → dopiero zmiana (D-237).
      if (!flushOrReport(rateKey)) return;
      if (editingSurchargeId === surchargeId) editingSurchargeId = null;
      if (rateKey in prices) {
        delete prices[rateKey];
        delete customPriceLabels[rateKey];
      }
      const assignmentKey = buildSurchargeAssignmentKey(surchargeId);
      deleteVariantDefinition(assignmentKey);
      _draftVariantDefs = _draftVariantDefs.filter((d) => d.key !== assignmentKey);
      removeSurchargeDraftById(surchargeId);

      showStatus(`✓ Usunięto dopłatę "${surchargeLabel}".`);
      updateDraftIndicator();
      renderTabs();
      renderTable();
      refreshDeleteSurchargeSelect();
      refreshSurchargeMismatchWarning();
      refreshSurchargeList();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
    }

    btnDeleteSurcharge?.addEventListener("click", () => {
      removeGlobalSurcharge(deleteSurchargeSelect?.value ?? "");
    });

    // Edycja dopłaty z listy: zmienia WYŁĄCZNIE etykietę, procent i kategorie.
    // id oraz klucze __surcharge__{id} / modifier-dyn-{id} zostają bez zmian.
    // Zwraca komunikat błędu, "" (anulowane w potwierdzeniu) albo null (sukces).
    async function updateGlobalSurcharge(
      surchargeId: string,
      next: {
        label: string;
        percent: number;
        /** D-234: tylko dla typu zł × ilość (tekst z pola; typ bierzemy z istniejącej dopłaty). */
        amountRaw?: string;
        qtyLabel?: string;
        /** D-235: min/max typu „kwota wpisywana” (tekst z pól; amountRaw = kwota domyślna). */
        minRaw?: string;
        maxRaw?: string;
        /** D-236: treść komunikatu typu „minimum” (kwota minimum idzie w amountRaw). */
        message?: string;
        categoryIds: string[];
      }
    ): Promise<string | null> {
      const rows = collectSurchargeRows();
      const row = rows.find((r) => r.id === surchargeId);
      if (!row) return "⚠️ Nie znaleziono dopłaty (mogła zostać usunięta).";

      const label = next.label.trim();
      if (!label) return "⚠️ Wpisz nazwę dopłaty.";
      const slug = slugifyKeySegment(label);
      if (!slug) return "⚠️ Nazwa dopłaty musi zawierać przynajmniej jedną literę lub cyfrę.";
      let amount = 0;
      let newRange: SurchargeRange | undefined;
      if (row.kind === "minimum") {
        const parsed = parsePriceMinimumAmount(next.amountRaw ?? "");
        if (parsed === null) {
          return "⚠️ Podaj poprawną minimalną cenę (zł) większą od 0, maksymalnie 2 miejsca po przecinku, nie więcej niż 99 999.";
        }
        amount = parsed;
      } else if (row.kind === "amount") {
        const checked = validateSurchargeAmountDefinition(
          next.amountRaw ?? "",
          next.minRaw ?? "",
          next.maxRaw ?? ""
        );
        if (!checked.ok) return checked.message;
        amount = checked.amount;
        newRange = checked.range;
      } else if (row.kind === "perQty") {
        const parsed = parseSurchargeAmountInput(next.amountRaw ?? "");
        if (parsed === null) {
          return "⚠️ Podaj poprawną kwotę za 1 szt. (zł) większą od 0, maksymalnie 2 miejsca po przecinku.";
        }
        amount = parsed;
      } else if (!Number.isFinite(next.percent) || next.percent <= 0) {
        return "⚠️ Podaj poprawną wysokość dopłaty (%) większą od 0.";
      }
      if (next.categoryIds.length === 0) return "⚠️ Zaznacz przynajmniej jedną kategorię.";
      const clash = findSurchargeNameCollision(rows, surchargeId, label, slug);
      if (clash) return `⚠️ Dopłata o nazwie „${clash.label}” już istnieje. Wybierz inną nazwę.`;

      const removed = diffRemovedSurchargeCategories(row.categoryIds, next.categoryIds);
      if (
        removed.length > 0 &&
        !window.confirm(
          `Dopłata zniknie z: ${removed.map(categoryLabelById).join(", ")}.\n\nKontynuować?`
        )
      ) {
        return "";
      }

      const assignmentKey = buildSurchargeAssignmentKey(surchargeId);
      const draft = getSurchargeDrafts().find((d) => d.id === surchargeId);
      const existing =
        _draftVariantDefs.find((d) => d.key === assignmentKey) ??
        getVariantDefinitions().find((v) => v.key === assignmentKey) ??
        draft?.variant;
      if (!existing) return "⚠️ Nie znaleziono definicji dopłaty.";

      const updated = buildUpdatedSurchargeVariant(
        existing,
        label,
        next.categoryIds,
        row.kind === "perQty" ? next.qtyLabel : undefined,
        newRange,
        row.kind === "minimum" ? normalizePriceMinimumMessage(next.message) : undefined
      );
      const validation = variantSchema.safeParse(updated);
      if (!validation.success) {
        return `⚠️ Nieprawidłowe dane dopłaty: ${validation.error.issues[0]?.message ?? "nieznany błąd"}`;
      }

      // Wartość klucza: ułamek (typ %) albo kwota w zł (typ zł × ilość) — typ niezmienny.
      const percent = row.kind !== "percent" ? amount : next.percent / 100;
      const rateKey = surchargeRateKey(surchargeId);
      // Flush cudzych wierszy; wiersz tej stawki pomijamy, żeby wartość z formularza
      // edycji wygrała z tekstem w tabeli (D-237). "" = akcja przerwana.
      if (!flushOrReport(rateKey)) return "";
      prices[rateKey] = percent;

      if (draft) {
        // Dopłata nigdy niezapisana w arkuszu: ten sam kanał co dodawanie.
        upsertSurchargeDraft({ id: surchargeId, percent, variant: updated });
        _draftVariantDefs = _draftVariantDefs
          .filter((d) => d.key !== assignmentKey)
          .concat(updated);
      }
      if (getVariantDefinitions().some((v) => v.key === assignmentKey)) {
        // Zsynchronizowana (lub po nieudanym zapisie): zwykły writer rejestru
        // wariantów — trwały lokalnie i zapala znacznik „niezapisane".
        upsertVariantDefinition(updated);
      }
      if (rateKey in getDefaultPricesMap()) {
        // Cache IDB wygrywa z localStorage w resolveStoredPrice, więc po
        // zapisie stawki uzgadniamy z IDB TEN JEDEN klucz (bez dezaktywacji reszty).
        setPrice(`defaultPrices.${rateKey}`, percent);
        await reconcileSinglePrice(rateKey, percent);
      }
      // Etykieta wiersza stawki w tabeli cen pochodzi z nazwy dopłaty — stara
      // zapisana etykieta nie może jej przesłaniać po zmianie nazwy.
      if (label !== row.label) {
        delete customPriceLabels[rateKey];
        deletePriceLabel(rateKey);
      }
      return null;
    }

    function closeSurchargeEdit(focusId: string | null): void {
      editingSurchargeId = null;
      refreshSurchargeList();
      if (focusId) {
        surchargeListEl
          ?.querySelector<HTMLButtonElement>(
            `[data-action='edit-surcharge'][data-surcharge-id="${focusId.replace(/["\\]/g, "\\$&")}"]`
          )
          ?.focus();
      }
    }

    let surchargeEditBusy = false;

    // Trwający „Zapisz cennik" zdejmuje znacznik dirty i czyści drafty po
    // sukcesie — edycja w tym oknie zostałaby po cichu uznana za zapisaną.
    function isCatalogSaveRunning(): boolean {
      return container.querySelector<HTMLButtonElement>("#btn-save")?.disabled === true;
    }

    async function submitSurchargeEdit(surchargeId: string): Promise<void> {
      const form = surchargeListEl?.querySelector<HTMLElement>("[data-surcharge-edit]");
      if (!form || surchargeEditBusy) return;
      if (isCatalogSaveRunning()) {
        showAddErrorModal(
          "⚠️ Trwa zapis cennika — poczekaj na jego zakończenie i spróbuj ponownie."
        );
        return;
      }
      surchargeEditBusy = true;
      try {
        await runSurchargeEditSubmit(surchargeId, form);
      } finally {
        surchargeEditBusy = false;
      }
    }

    async function runSurchargeEditSubmit(surchargeId: string, form: HTMLElement): Promise<void> {
      const nameEl = form.querySelector<HTMLInputElement>(".surcharge-edit-name");
      const percentEl = form.querySelector<HTMLInputElement>(".surcharge-edit-percent");
      const amountEl = form.querySelector<HTMLInputElement>(".surcharge-edit-amount");
      const qtyLabelEl = form.querySelector<HTMLInputElement>(".surcharge-edit-qtylabel");
      const categoryIds = Array.from(
        form.querySelectorAll<HTMLInputElement>(".surcharge-edit-category:checked")
      ).map((cb) => cb.value);
      const error = await updateGlobalSurcharge(surchargeId, {
        label: nameEl?.value ?? "",
        percent: Number.parseFloat((percentEl?.value ?? "").replace(",", ".")),
        amountRaw:
          amountEl?.value ?? form.querySelector<HTMLInputElement>(".surcharge-edit-default")?.value,
        minRaw: form.querySelector<HTMLInputElement>(".surcharge-edit-min")?.value,
        maxRaw: form.querySelector<HTMLInputElement>(".surcharge-edit-max")?.value,
        qtyLabel: qtyLabelEl?.value,
        categoryIds,
      });
      if (error === "") return;
      if (error) {
        showAddErrorModal(error, nameEl);
        return;
      }
      showStatus("✓ Zmieniono dopłatę lokalnie. Kliknij „Zapisz cennik”, aby zapisać w arkuszu.");
      closeSurchargeEdit(surchargeId);
      updateDraftIndicator();
      renderTable();
      refreshDeleteSurchargeSelect();
      refreshSurchargeMismatchWarning();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
    }

    surchargeListEl?.addEventListener("click", (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
      if (!btn) return;
      const id = btn.dataset.surchargeId ?? "";
      switch (btn.dataset.action) {
        case "delete-surcharge":
          removeGlobalSurcharge(id);
          break;
        case "edit-surcharge":
          if (isCatalogSaveRunning()) {
            showAddErrorModal(
              "⚠️ Trwa zapis cennika — poczekaj na jego zakończenie i spróbuj ponownie."
            );
            break;
          }
          editingSurchargeId = id;
          refreshSurchargeList();
          surchargeListEl?.querySelector<HTMLInputElement>(".surcharge-edit-name")?.focus();
          break;
        case "cancel-surcharge-edit":
          closeSurchargeEdit(id);
          break;
        case "save-surcharge-edit":
          void submitSurchargeEdit(id);
          break;
      }
    });

    surchargeListEl?.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || editingSurchargeId === null) return;
      event.preventDefault();
      closeSurchargeEdit(editingSurchargeId);
    });

    // ── D-236: Minimalna cena usługi (blokada koszyka) ──
    // Reguła żyje w rejestrze dopłat (typ „minimum”), więc drafty, „Pobierz ceny
    // z arkusza”, 16 kolumn, ✕ (removeGlobalSurcharge) i edycja
    // (updateGlobalSurcharge) są te same co dla dopłat — tu tylko osobny UI.
    function priceMinimumRows(): SurchargeRow[] {
      return collectSurchargeRows().filter((r) => r.kind === "minimum");
    }

    function renderPriceMinimumEditForm(r: SurchargeRow): string {
      const idAttr = escapeHtml(r.id);
      return (
        `<div class="surcharge-list-row surcharge-list-row--editing" data-pm-edit="${idAttr}" role="group" aria-label="${escapeHtml(`Edycja minimalnej ceny: ${categoryLabelById(r.categoryIds[0] ?? "")}`)}">` +
        `<label class="settings-field"><span class="settings-action-label">Minimalna cena (zł)</span>` +
        `<input type="text" inputmode="decimal" class="settings-input pm-edit-amount" value="${escapeHtml(formatRateFixed(r.amount))}"></label>` +
        `<label class="settings-field"><span class="settings-action-label">Podpowiedź dla sprzedawcy (opcjonalnie)</span>` +
        `<textarea class="settings-input pm-edit-message" rows="2" maxlength="${priceMinimumHintMax()}">${escapeHtml(splitPriceMinimumMessage(r.message ?? "", r.amount))}</textarea>` +
        `<span class="hint pm-edit-brace-hint" role="status"></span></label>` +
        `<div class="hint" style="margin:4px 0 8px;">Tak zobaczy to klient: <strong class="pm-edit-preview">${escapeHtml(previewPriceMinimumSentence(splitPriceMinimumMessage(r.message ?? "", r.amount), r.amount))}</strong></div>` +
        `<div class="surcharge-edit-actions">` +
        `<button type="button" data-action="save-pm-edit" data-surcharge-id="${idAttr}" class="btn-success settings-action-btn">Zapisz zmiany</button> ` +
        `<button type="button" data-action="cancel-pm-edit" data-surcharge-id="${idAttr}" class="btn-secondary settings-action-btn">Anuluj</button>` +
        `</div></div>`
      );
    }

    function refreshPriceMinimumList(): void {
      const listEl = container.querySelector<HTMLElement>("#price-minimum-list");
      const warnEl = container.querySelector<HTMLElement>("#price-minimum-warning");
      const rows = priceMinimumRows();
      if (editingPriceMinimumId !== null && !rows.some((r) => r.id === editingPriceMinimumId))
        editingPriceMinimumId = null;
      if (listEl) {
        listEl.innerHTML =
          rows.length === 0
            ? `<div class="hint" style="margin:0;">Brak ustawionych minimalnych cen.</div>`
            : rows
                .map((r) => {
                  if (editingPriceMinimumId === r.id) return renderPriceMinimumEditForm(r);
                  const catName = categoryLabelById(r.categoryIds[0] ?? "");
                  const badge = r.unsynced
                    ? ` <span class="surcharge-badge-unsynced" title="Dodano lokalnie — nie ma jej jeszcze w arkuszu">niezapisana w arkuszu</span>`
                    : "";
                  const idAttr = escapeHtml(r.id);
                  return (
                    `<div class="surcharge-list-row">` +
                    `<div class="surcharge-list-head"><strong>${escapeHtml(catName)}</strong> (${escapeHtml(formatRateFixed(r.amount))} zł)${badge}` +
                    `<button type="button" data-action="edit-pm" data-surcharge-id="${idAttr}" class="btn-secondary surcharge-list-edit" aria-label="${escapeHtml(`Edytuj minimalną cenę: ${catName}`)}">Edytuj</button>` +
                    `<button type="button" data-action="delete-pm" data-surcharge-id="${idAttr}" class="settings-btn-del surcharge-list-del" aria-label="${escapeHtml(`Usuń minimalną cenę: ${catName}`)}" title="Usuń minimalną cenę">✕</button></div>` +
                    `<div class="surcharge-list-cats">Komunikat: ${escapeHtml(formatPriceMinimumMessage(r.message ?? "", r.amount))}</div>` +
                    `</div>`
                  );
                })
                .join("");
      }
      if (warnEl) {
        const dead = rows.filter((r) =>
          r.categoryIds.some((id) => !PRICE_MINIMUM_ENFORCING_CATEGORY_IDS.has(id))
        );
        if (dead.length === 0) {
          warnEl.style.display = "none";
          warnEl.textContent = "";
        } else {
          warnEl.innerHTML =
            `<strong>⚠️ Minimalna cena bez efektu</strong><br>` +
            dead
              .map((r) => {
                const names = escapeHtml(r.categoryIds.map(categoryLabelById).join(", "));
                return `Minimalna cena nie działa w: ${names} — kalkulator tej kategorii nie czyta reguły.`;
              })
              .join("<br>");
          warnEl.style.display = "";
        }
      }
      refreshPriceMinimumLegacyHint();
    }

    // Opcjonalna podpowiedź tylko-do-odczytu: martwy wiersz „…minimaln…” w kategorii,
    // która czyta regułę (np. „Kwota MINIMALNA Wycinania”). Zero migracji danych.
    function refreshPriceMinimumLegacyHint(): void {
      const hintEl = container.querySelector<HTMLElement>("#price-minimum-legacy-hint");
      if (!hintEl) return;
      hintEl.textContent = "";
      hintEl.hidden = true;
      // Podpowiedź dotyczy tylko starego wiersza Wycinania (tekst w komunikacie niżej).
      for (const catId of PRICE_MINIMUM_ENFORCING_CATEGORY_IDS) {
        if (catId !== "wycinanie-folii") continue;
        if (priceMinimumRows().some((r) => r.categoryIds.includes(catId))) continue;
        const legacyKey =
          getVariantDefinitions().find(
            (v) => v.categoryId === catId && v.key.toLowerCase().includes("minimaln")
          )?.key ??
          Object.keys(prices).find(
            (k) => k.startsWith(`${catId}-`) && k.toLowerCase().includes("minimaln")
          );
        if (!legacyKey) continue;
        const stored = prices[legacyKey];
        const amountText =
          typeof stored === "number" && stored > 0 ? ` (${formatRateFixed(stored)} zł)` : "";
        hintEl.textContent = `Wiersz „Kwota MINIMALNA Wycinania”${amountText} nie działa w kalkulatorze. Ustaw minimalną cenę tutaj, potem usuń ten wiersz ✕ w zakładce ${categoryLabelById(catId)}. `;
        const fill = document.createElement("button");
        fill.type = "button";
        fill.className = "btn-secondary settings-action-btn";
        fill.textContent = "Wypełnij formularz";
        fill.addEventListener("click", () => {
          // Tylko wypełnia formularz — bez zapisu i bez usuwania wiersza.
          const catEl = container.querySelector<HTMLSelectElement>("#new-pm-category");
          const amountEl = container.querySelector<HTMLInputElement>("#new-pm-amount");
          if (catEl) catEl.value = catId;
          if (amountEl && typeof stored === "number" && stored > 0)
            amountEl.value = formatRateFixed(stored);
          amountEl?.focus();
        });
        hintEl.appendChild(fill);
        hintEl.hidden = false;
        break;
      }
    }

    // D-242: podgląd na żywo = zdanie, które zobaczy klient w kalkulatorze; klamry w
    // podpowiedzi nie są zapisywane (program sam wstawia kwotę).
    const BRACES_HINT = "Wpisz sam tekst. Kwotę dodamy za Ciebie.";
    function renderPriceMinimumPreview(
      amountRaw: string,
      hint: string,
      previewEl: HTMLElement | null,
      hintEl: HTMLElement | null
    ): void {
      const amount = parsePriceMinimumAmount(amountRaw);
      const braces = priceMinimumHintHasBraces(hint);
      if (hintEl) hintEl.textContent = braces ? BRACES_HINT : "";
      if (!previewEl) return;
      previewEl.textContent = braces
        ? ""
        : amount === null
          ? previewPriceMinimumSentence(hint, 0).replace(/0,00\s*zł/, "… zł")
          : previewPriceMinimumSentence(hint, amount);
    }
    function refreshPriceMinimumPreview(): void {
      renderPriceMinimumPreview(
        container.querySelector<HTMLInputElement>("#new-pm-amount")?.value ?? "",
        container.querySelector<HTMLTextAreaElement>("#new-pm-message")?.value ?? "",
        container.querySelector<HTMLElement>("#new-pm-preview"),
        container.querySelector<HTMLElement>("#new-pm-message-hint")
      );
    }
    for (const sel of ["#new-pm-amount", "#new-pm-message"]) {
      container.querySelector(sel)?.addEventListener("input", refreshPriceMinimumPreview);
    }
    refreshPriceMinimumPreview();

    container.querySelector("#btn-add-price-minimum")?.addEventListener("click", () => {
      if (!flushOrReport()) return;
      const catEl = container.querySelector<HTMLSelectElement>("#new-pm-category");
      const amountEl = container.querySelector<HTMLInputElement>("#new-pm-amount");
      const messageEl = container.querySelector<HTMLTextAreaElement>("#new-pm-message");
      const categoryId = catEl?.value ?? "";
      if (!categoryId || !PRICE_MINIMUM_ENFORCING_CATEGORY_IDS.has(categoryId)) {
        showAddErrorModal("⚠️ Wybierz kategorię.", catEl);
        return;
      }
      const amount = parsePriceMinimumAmount(amountEl?.value ?? "");
      if (amount === null) {
        showAddErrorModal(
          "⚠️ Podaj poprawną minimalną cenę (zł) większą od 0, maksymalnie 2 miejsca po przecinku, nie więcej niż 99 999.",
          amountEl
        );
        return;
      }
      const ruleId = priceMinimumRuleId(categoryId);
      const assignmentKey = buildSurchargeAssignmentKey(ruleId);
      if (
        getSurchargeDefinitions().some((s) => s.id === ruleId) ||
        _draftVariantDefs.some((d) => d.key === assignmentKey)
      ) {
        showAddErrorModal("⚠️ Ta kategoria ma już minimalną cenę — edytuj ją na liście.", catEl);
        return;
      }
      const hint = messageEl?.value ?? "";
      if (priceMinimumHintHasBraces(hint)) {
        refreshPriceMinimumPreview();
        messageEl?.focus();
        return;
      }
      const message = composePriceMinimumMessage(hint);
      const variantDef = buildPriceMinimumVariant(
        categoryId,
        message,
        `Minimalna cena usługi — ${categoryLabelById(categoryId)}`
      );
      const validation = variantSchema.safeParse(variantDef);
      if (!validation.success) {
        showAddErrorModal(
          `⚠️ Nieprawidłowe dane: ${validation.error.issues[0]?.message ?? "nieznany błąd"}`
        );
        return;
      }
      _draftVariantDefs = _draftVariantDefs
        .filter((d) => d.key !== variantDef.key)
        .concat(variantDef);
      prices[surchargeRateKey(ruleId)] = amount;
      upsertSurchargeDraft({ id: ruleId, percent: amount, variant: variantDef });
      showStatus(
        `✓ Dodano lokalnie minimalną cenę ${formatRateFixed(amount)} zł (${categoryLabelById(categoryId)}). Kliknij „Zapisz cennik”, aby zapisać w arkuszu.`
      );
      updateDraftIndicator();
      renderTable();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
      if (amountEl) amountEl.value = "";
      if (messageEl) messageEl.value = PRICE_MINIMUM_DEFAULT_HINT;
      refreshPriceMinimumPreview();
      refreshDeleteSurchargeSelect();
      refreshSurchargeMismatchWarning();
      refreshSurchargeList();
    });

    function closePriceMinimumEdit(focusId: string | null): void {
      editingPriceMinimumId = null;
      refreshPriceMinimumList();
      if (focusId) {
        container
          .querySelector<HTMLButtonElement>(
            `#price-minimum-list [data-action='edit-pm'][data-surcharge-id="${focusId.replace(/["\\]/g, "\\$&")}"]`
          )
          ?.focus();
      }
    }

    function renderPriceMinimumEditPreview(form: HTMLElement): void {
      renderPriceMinimumPreview(
        form.querySelector<HTMLInputElement>(".pm-edit-amount")?.value ?? "",
        form.querySelector<HTMLTextAreaElement>(".pm-edit-message")?.value ?? "",
        form.querySelector<HTMLElement>(".pm-edit-preview"),
        form.querySelector<HTMLElement>(".pm-edit-brace-hint")
      );
    }

    async function submitPriceMinimumEdit(ruleId: string): Promise<void> {
      const form = container.querySelector<HTMLElement>("#price-minimum-list [data-pm-edit]");
      if (!form || surchargeEditBusy) return;
      if (isCatalogSaveRunning()) {
        showAddErrorModal(
          "⚠️ Trwa zapis cennika — poczekaj na jego zakończenie i spróbuj ponownie."
        );
        return;
      }
      const amountEl = form.querySelector<HTMLInputElement>(".pm-edit-amount");
      const hintRaw = form.querySelector<HTMLTextAreaElement>(".pm-edit-message")?.value ?? "";
      if (priceMinimumHintHasBraces(hintRaw)) {
        renderPriceMinimumEditPreview(form);
        return;
      }
      const row = priceMinimumRows().find((r) => r.id === ruleId);
      surchargeEditBusy = true;
      try {
        const error = await updateGlobalSurcharge(ruleId, {
          label: row?.label ?? "",
          percent: 0,
          amountRaw: amountEl?.value,
          message: composePriceMinimumMessage(hintRaw),
          categoryIds: row?.categoryIds ?? [],
        });
        if (error === "") return;
        if (error) {
          showAddErrorModal(error, amountEl);
          return;
        }
        showStatus(
          "✓ Zmieniono minimalną cenę lokalnie. Kliknij „Zapisz cennik”, aby zapisać w arkuszu."
        );
        closePriceMinimumEdit(ruleId);
        updateDraftIndicator();
        renderTable();
        ctx?.emit?.("prices-updated", { timestamp: Date.now() });
      } finally {
        surchargeEditBusy = false;
      }
    }

    const priceMinimumListHost = container.querySelector<HTMLElement>("#price-minimum-list");
    priceMinimumListHost?.addEventListener("click", (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
      if (!btn) return;
      const id = btn.dataset.surchargeId ?? "";
      switch (btn.dataset.action) {
        case "delete-pm":
          removeGlobalSurcharge(id);
          break;
        case "edit-pm":
          if (isCatalogSaveRunning()) {
            showAddErrorModal(
              "⚠️ Trwa zapis cennika — poczekaj na jego zakończenie i spróbuj ponownie."
            );
            break;
          }
          editingPriceMinimumId = id;
          refreshPriceMinimumList();
          priceMinimumListHost.querySelector<HTMLInputElement>(".pm-edit-amount")?.focus();
          break;
        case "cancel-pm-edit":
          closePriceMinimumEdit(id);
          break;
        case "save-pm-edit":
          void submitPriceMinimumEdit(id);
          break;
      }
    });
    priceMinimumListHost?.addEventListener("input", (event) => {
      const form = (event.target as HTMLElement).closest<HTMLElement>("[data-pm-edit]");
      if (form) renderPriceMinimumEditPreview(form);
    });
    priceMinimumListHost?.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || editingPriceMinimumId === null) return;
      event.preventDefault();
      closePriceMinimumEdit(editingPriceMinimumId);
    });

    // ── "Dodaj papier do kilku kategorii naraz" — bulk-dodawacz (wersja
    // wyłącznie ręczna: relatywność nie przenosi się między kategoriami, bo
    // papier bazowy zawsze należy do jednej konkretnej kategorii — patrz
    // komentarz przy BULK_PAPER_CATEGORY_OPTIONS). Tworzy N niezależnych,
    // NOWYCH podkategorii (po jednej na zaznaczoną kategorię) o tej samej
    // nazwie — każda z własnym, osobno wpisanym zestawem progów ilość/cena,
    // bo progi nie są współdzielone między kategoriami.
    const bulkPaperNameInput = container.querySelector<HTMLInputElement>("#bulk-paper-name");
    const bulkPaperCategorySummary = container.querySelector<HTMLElement>(
      "#bulk-paper-category-summary"
    );
    const bulkPaperBlocksContainer = container.querySelector<HTMLElement>(
      "#bulk-paper-category-blocks"
    );

    function refreshBulkPaperCategorySummary(): void {
      if (!bulkPaperCategorySummary) return;
      const checkedCount = container.querySelectorAll<HTMLInputElement>(
        ".bulk-paper-category:checked"
      ).length;
      bulkPaperCategorySummary.textContent =
        checkedCount === 0
          ? "Wybierz kategorie (0 zaznaczonych)"
          : `Wybrano kategorii: ${checkedCount}`;
    }

    function addBulkPaperTierRow(rowsContainer: HTMLElement): void {
      const row = document.createElement("div");
      row.className = "bulk-paper-tier-row";
      row.style.cssText =
        "display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px; align-items:center;";
      row.innerHTML = `
        <input type="number" min="1" step="1" class="settings-input tier-qty" placeholder="ilość szt." style="flex:1 1 90px; min-width:90px;">
        <input type="text" inputmode="decimal" autocomplete="off" class="settings-input tier-price" placeholder="cena zł" style="flex:1 1 80px; min-width:80px;">
        <button type="button" class="btn-secondary settings-icon-btn btn-remove-bulk-paper-tier" title="Usuń próg">✕</button>
      `;
      row.querySelector(".btn-remove-bulk-paper-tier")?.addEventListener("click", () => {
        if (rowsContainer.children.length > 1) row.remove();
      });
      rowsContainer.appendChild(row);
    }

    // Jeden blok progów PER kategoria, wyrenderowany raz przy montowaniu i
    // tylko pokazywany/ukrywany checkboxem — dane wpisane w danej kategorii
    // przeżywają odznaczenie/zaznaczenie innej, zamiast znikać przy re-renderze.
    const bulkPaperBlocksByCategory = new Map<string, HTMLElement>();
    if (bulkPaperBlocksContainer) {
      for (const opt of BULK_PAPER_CATEGORY_OPTIONS) {
        const block = document.createElement("div");
        block.className = "bulk-paper-block";
        block.dataset.category = opt.value;
        block.style.cssText =
          "display:none; border:1px solid #d0d5dd; border-radius:6px; padding:8px; margin-bottom:8px;";
        block.innerHTML = `
          <div class="settings-action-label" style="margin-bottom:6px;">${escapeHtml(opt.label)} — progi (ilość szt. / cena zł)</div>
          <div class="bulk-paper-tier-rows"></div>
          <button type="button" class="btn-secondary settings-action-btn btn-add-bulk-paper-tier">+ Dodaj próg</button>
        `;
        const rowsContainer = block.querySelector<HTMLElement>(".bulk-paper-tier-rows");
        if (rowsContainer) {
          block
            .querySelector(".btn-add-bulk-paper-tier")
            ?.addEventListener("click", () => addBulkPaperTierRow(rowsContainer));
          addBulkPaperTierRow(rowsContainer);
        }
        bulkPaperBlocksContainer.appendChild(block);
        bulkPaperBlocksByCategory.set(opt.value, block);
      }
    }

    container.querySelectorAll<HTMLInputElement>(".bulk-paper-category").forEach((cb) =>
      cb.addEventListener("change", () => {
        refreshBulkPaperCategorySummary();
        const block = bulkPaperBlocksByCategory.get(cb.value);
        if (block) block.style.display = cb.checked ? "" : "none";
      })
    );

    function resetBulkPaperForm(): void {
      if (bulkPaperNameInput) bulkPaperNameInput.value = "";
      container
        .querySelectorAll<HTMLInputElement>(".bulk-paper-category")
        .forEach((cb) => (cb.checked = false));
      refreshBulkPaperCategorySummary();
      const picker = container.querySelector<HTMLDetailsElement>("#bulk-paper-category-picker");
      if (picker) picker.open = false;
      for (const block of bulkPaperBlocksByCategory.values()) {
        block.style.display = "none";
        const rowsContainer = block.querySelector<HTMLElement>(".bulk-paper-tier-rows");
        if (rowsContainer) {
          rowsContainer.innerHTML = "";
          addBulkPaperTierRow(rowsContainer);
        }
      }
    }

    container.querySelector("#btn-add-bulk-paper")?.addEventListener("click", () => {
      if (!flushOrReport()) return;
      const paperName = (bulkPaperNameInput?.value ?? "").trim();
      if (!paperName) {
        showStatus("⚠️ Wpisz nazwę papieru.", "error");
        bulkPaperNameInput?.focus();
        return;
      }

      const checkedCategories = Array.from(
        container.querySelectorAll<HTMLInputElement>(".bulk-paper-category:checked")
      ).map((cb) => cb.value);
      if (checkedCategories.length === 0) {
        showStatus("⚠️ Zaznacz przynajmniej jedną kategorię.", "error");
        return;
      }
      if (isEmptySubgroupSegment(paperName)) {
        showStatus("⚠️ Nazwa papieru musi zawierać przynajmniej jedną literę lub cyfrę.", "error");
        bulkPaperNameInput?.focus();
        return;
      }
      // Ten sam paperName staje się prefiksem nowej podgrupy w KAŻDEJ zaznaczonej
      // kategorii (resolveNewSubgroupBasePrefix = kategoria+"-") — nazwa
      // zaczynająca się od nazwy kategorii podwoiłaby ten segment w kluczu,
      // dokładnie jak w kreatorze "Dodaj wariant" (zob.
      // hasDuplicatedCategoryPrefixSegment w core/variantKeys.ts).
      const duplicatedPrefixCategories = checkedCategories.filter((categoryId) =>
        hasDuplicatedCategoryPrefixSegment(categoryId, paperName)
      );
      if (duplicatedPrefixCategories.length > 0) {
        const labels = duplicatedPrefixCategories.map(
          (categoryId) =>
            BULK_PAPER_CATEGORY_OPTIONS.find((o) => o.value === categoryId)?.label ?? categoryId
        );
        showStatus(
          `⚠️ Nazwa papieru nie może zaczynać się od nazwy kategorii — podwoiłoby to prefiks klucza w: ${labels.join(", ")}. Wpisz samą nazwę papieru, bez nazwy kategorii.`,
          "error"
        );
        bulkPaperNameInput?.focus();
        return;
      }
      // Ten sam paperName jako prefiks może też wpaść w prefiks INNEJ,
      // niezaznaczonej kategorii (np. "Eko A4" → "dyplomy-eko-a4-", prefiks
      // kategorii "dyplomy-eko") — zob. hasCrossCategoryPrefixCollision.
      const crossCollisionCategories = checkedCategories.filter((categoryId) =>
        hasCrossCategoryPrefixCollision(categoryId, paperName, BASE_PRICE_CATEGORIES)
      );
      if (crossCollisionCategories.length > 0) {
        const labels = crossCollisionCategories.map(
          (categoryId) =>
            BULK_PAPER_CATEGORY_OPTIONS.find((o) => o.value === categoryId)?.label ?? categoryId
        );
        showStatus(
          `⚠️ Nazwa papieru nie może zaczynać się od nazwy innej kategorii — podwoiłoby to prefiks klucza w: ${labels.join(", ")}. Wpisz nazwę, która nie zaczyna się od nazwy żadnej istniejącej kategorii.`,
          "error"
        );
        bulkPaperNameInput?.focus();
        return;
      }
      // Blokada "canon/satyn" w Plakatach A4-A3 (D-208, D-210) — ten sam
      // wzorzec/komunikat co w kreatorze "Dodaj wariant", zob.
      // isDuzyCanonOrSatynaLookalikeName w core/variantKeys.ts.
      if (
        checkedCategories.includes("plakaty-a4-a3") &&
        isDuzyCanonOrSatynaLookalikeName(paperName)
      ) {
        showStatus(`⚠️ ${DUZY_CANON_LOOKALIKE_MESSAGE}`, "error");
        bulkPaperNameInput?.focus();
        return;
      }

      // Zbierz i zwaliduj progi PRZED zapisem czegokolwiek — inaczej kategoria
      // bez poprawnych progów zostawiłaby zarejestrowaną, ale pustą podgrupę.
      const perCategoryTiers = new Map<string, Array<{ qty: string; price: number }>>();
      const missing: string[] = [];
      for (const categoryId of checkedCategories) {
        const block = bulkPaperBlocksByCategory.get(categoryId);
        const rows = block?.querySelectorAll<HTMLElement>(".bulk-paper-tier-row") ?? [];
        const tiers: Array<{ qty: string; price: number }> = [];
        let tierNumber = 0;
        for (const row of rows) {
          tierNumber += 1;
          const qtyRaw = row.querySelector<HTMLInputElement>(".tier-qty")?.value ?? "";
          const priceEl = row.querySelector<HTMLInputElement>(".tier-price");
          const priceRaw = (priceEl?.value ?? "").trim();
          // Błędna cena nie jest już cicho pomijana (D-237); puste wiersze tak.
          const priceParsed = parsePriceInput(priceRaw);
          if (priceParsed.state === "blad") {
            const categoryLabel =
              BULK_PAPER_CATEGORY_OPTIONS.find((o) => o.value === categoryId)?.label ?? categoryId;
            showAddErrorModal(
              `⚠️ ${categoryLabel}, próg ${tierNumber}: popraw cenę. Wpisz liczbę, np. 12,50.`,
              priceEl
            );
            return;
          }
          if (qtyRaw === "" || priceRaw === "") continue;
          const qtyNum = Number.parseInt(qtyRaw, 10);
          const price = priceParsed.value;
          if (!Number.isFinite(qtyNum) || qtyNum <= 0) continue;
          if (price === null) continue;
          tiers.push({ qty: String(qtyNum), price });
        }
        if (tiers.length === 0) {
          missing.push(
            BULK_PAPER_CATEGORY_OPTIONS.find((o) => o.value === categoryId)?.label ?? categoryId
          );
          continue;
        }
        perCategoryTiers.set(categoryId, tiers);
      }

      if (missing.length > 0) {
        showStatus(
          `⚠️ Dodaj przynajmniej jeden poprawny próg (ilość / cena) dla: ${missing.join(", ")}.`,
          "error"
        );
        return;
      }

      const now = new Date().toISOString();
      for (const [categoryId, tiers] of perCategoryTiers) {
        const chosenPrefix = buildUniqueSubgroupPrefix(
          resolveNewSubgroupBasePrefix(categoryId),
          paperName,
          prices,
          customPriceSubgroups[categoryId] ?? {}
        );
        customPriceSubgroups = createSubgroupRegistryEntry(
          categoryId,
          chosenPrefix,
          paperName,
          customPriceSubgroups
        );
        const subgroupSortOrder = customPriceSubgroups[categoryId]?.[chosenPrefix]?.sortOrder;

        for (const tier of tiers) {
          const key = buildUniqueQuantityKey(categoryId, chosenPrefix, tier.qty, prices);
          const variantDef: VariantDefinition = {
            key,
            categoryId,
            subcategoryPrefix: chosenPrefix,
            subgroupLabel: paperName,
            label: resolveVariantLabel("", "", true, tier.qty, getPriceLabel(key)),
            legend: "",
            visibleInSettings: true,
            visibleInCalculator: true,
            sortOrder: nextVariantSortOrderInSubgroup(categoryId, chosenPrefix, [
              ...getVariantDefinitions(),
              ..._draftVariantDefs,
            ]),
            createdAt: now,
            updatedAt: now,
            calcScheme: "interpolated",
            subgroupSortOrder,
          };

          const bulkPaperValidation = variantSchema.safeParse(variantDef);
          if (!bulkPaperValidation.success) {
            showStatus(
              `⚠️ Nieprawidłowe dane papieru: ${bulkPaperValidation.error.issues[0]?.message ?? "nieznany błąd"}`,
              "error"
            );
            return;
          }

          // Dopiero po udanej walidacji — patrz komentarz przy #btn-add-row.
          prices[key] = tier.price;
          // LIFT: jawne dodanie ceny zdejmuje ewentualny znacznik usunięcia.
          delete prices[buildTombstoneKey(key)];
          _draftVariantDefs = _draftVariantDefs.filter((d) => d.key !== key).concat(variantDef);
        }
      }

      logVariantOperation({
        action: "add",
        key: paperName,
        categoryId: [...perCategoryTiers.keys()].join(","),
        prefix: "",
        label: paperName,
        qty: "",
        price: null,
        timestamp: now,
      });

      showStatus(
        `✓ Dodano "${paperName}" (niezapisany) w ${perCategoryTiers.size} ${perCategoryTiers.size === 1 ? "kategorii" : "kategoriach"}`
      );
      updateDraftIndicator();
      renderTable();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
      resetBulkPaperForm();
    });

    // Zwraca wyłącznie warianty z rejestru (upsertVariantDefinition).
    // Nie migruje automatycznie statycznych kluczy z customPriceLabels –
    // te trafiłyby tam masowo po btn-save i zapychały API_VARIANTS.
    function collectAllVariants(): VariantDefinition[] {
      return getVariantDefinitions();
    }

    renderPricesSync(readPricesSyncedAt() ? "synced" : null);

    // Jedyna droga zapisu cennika (D-248): wołają ją przycisk „Zapisz cennik” i okno
    // „Dodaj nową rzecz”. Wynik jest dla okna; przycisk go pomija.
    async function saveCatalog(): Promise<SaveCatalogOutcome> {
      const saveBtn = container.querySelector<HTMLButtonElement>("#btn-save");
      const originalSaveLabel = saveBtn?.textContent ?? "💾 Zapisz cennik";

      // Błędna cena przerywa zapis zanim przycisk zmieni stan i zanim pojawi się
      // „Zapisywanie lokalnie…” (D-237); wpisany tekst zostaje w polu.
      if (!flushOrReport()) {
        return {
          status: "zablokowane",
          message: container.querySelector("#save-msg")?.textContent ?? "",
        };
      }

      // saveGuard.run() cicho pomija drugie wywołanie, dopóki poprzednie
      // trwa — to samo zabezpieczenie co przy PIN (router.ts), tu chroni
      // przed dwoma równoległymi catalog.save z dwóch szybkich kliknięć.
      const run = await saveGuard.run<SaveCatalogOutcome>(async () => {
        if (saveBtn) {
          saveBtn.disabled = true;
          saveBtn.textContent = "⏳ Zapisuję…";
        }
        // Pierwszy sygnał dla użytkowniczki MUSI pojawić się przed jakąkolwiek
        // operacją asynchroniczną (IndexedDB, sieć) — inaczej klik przez cały
        // czas ich trwania sprawia wrażenie braku jakiejkolwiek reakcji.
        showStatus("⏳ Zapisywanie lokalnie…", "pending", true);

        // Wynik niesie dokładnie ten tekst, który właśnie pokazał showStatus.
        const outcome = (
          status: SaveCatalogOutcome["status"],
          warning = false
        ): SaveCatalogOutcome => {
          const message = container.querySelector("#save-msg")?.textContent ?? "";
          return warning ? { status, message, warning: message } : { status, message };
        };

        try {
          // Reset na starcie tej konkretnej operacji zapisu — inaczej nieskonsumowany
          // błąd z zupełnie innego, wcześniejszego zapisu fałszywie obniżyłby komunikat
          // sukcesu tutaj, mimo że TEN zapis się w pełni powiódł.
          resetLocalStorageWriteFailureFlag();

          // Commit draft variant definitions do localStorage przed zapisem cennika.
          // _draftVariantDefs NIE jest czyszczone tutaj — dopiero po potwierdzeniu GAS.
          for (const dv of _draftVariantDefs) {
            upsertVariantDefinition(dv);
          }

          // Snapshot świeżo wyliczonej ceny dla wariantów z priceFormula (żywa cena
          // relatywna). Kalkulator klienta ZAWSZE liczy na żywo przez
          // classifyVariantsIntoProducts i nigdy nie czyta tego zapisanego numeru —
          // ale tabela cen w tym panelu i eksport do arkusza czytają prices[key]
          // wprost, więc muszą mieć aktualną liczbę, nie pustkę ani nieaktualną
          // wartość sprzed ewentualnej zmiany ceny papieru bazowego.
          const allVariantsForSnapshot = getVariantDefinitions();
          const formulaVariants = allVariantsForSnapshot.filter((v) => v.priceFormula);
          if (formulaVariants.length > 0) {
            const snapshotReport = classifyVariantsIntoProducts(allVariantsForSnapshot, prices);
            const resolvedByKey = new Map<string, number | null>();
            for (const product of snapshotReport.migrated) {
              for (const entry of product.entries) {
                resolvedByKey.set(entry.key, entry.price);
              }
            }
            for (const v of formulaVariants) {
              if (resolvedByKey.has(v.key)) {
                prices[v.key] = resolvedByKey.get(v.key) ?? null;
              }
            }
          }

          // Iterujemy pełne prices (wszystkie kategorie), nie tylko widoczne wiersze DOM.
          // flushInputs() już zsynchronizował edytowalne pola aktywnej kategorii → prices.
          const persisted: Record<string, number | null> = {};
          const persistedLabels: PriceLabelMap = { ...customPriceLabels };

          Object.entries(prices).forEach(([key, value]) => {
            persisted[key] = typeof value === "number" && Number.isFinite(value) ? value : null;
            persistedLabels[key] = customPriceLabels[key] || getPriceLabel(key);
          });

          // Zapis lokalny. Od tego miejsca w dół (rewizja, GAS, sieć) nic już go nie
          // cofa — localStorage/IndexedDB mają nowe ceny, zanim padnie choć jedno
          // zapytanie sieciowe. Reszta handlera dotyczy WYŁĄCZNIE synchronizacji.
          // D-249 pkt 9: klucze zmienione w TYM zapisie (do ostrzeżenia o progach).
          const thresholdChangedKeys = changedPriceKeys(
            (getPrice("defaultPrices") as Record<string, number | null | undefined>) ?? {},
            persisted
          );
          setPrice("defaultPrices", persisted);
          setPriceLabels(persistedLabels);
          setPriceSubgroups(customPriceSubgroups);
          customPriceLabels = persistedLabels;
          prices = loadPrices();

          // Kalkulator i legendy czytają przez resolveStoredPrice(), które pyta
          // NAJPIERW cache IndexedDB. Bez tego kroku nowa cena zostaje wyłącznie
          // w localStorage i nigdzie poza panelem nie obowiązuje. openDB() ma
          // teraz własny timeout/onblocked (priceStore.ts), więc to wywołanie
          // nie może już wisieć w nieskończoność — ale nadal może potrwać, stąd
          // osobny status tuż przed nim.
          showStatus("⏳ Synchronizuję pamięć podręczną cen (IndexedDB)…", "pending", true);
          await reconcilePriceStore(persisted);

          // Admin mógł zacząć pisać w trakcie zapisu: przerysowanie skasowałoby
          // wpis (D-237). Wtedy tabela zostaje, wpis czeka na kolejny „Zapisz".
          if (!hasUnflushedPrice()) {
            renderTabs();
            renderTable();
          }
          syncAddCategorySelection();
          ctx?.emit?.("prices-updated", { timestamp: Date.now() });

          showStatus("⏳ Wysyłanie do arkusza…", "pending", true);
          renderPricesSync("saving");
          showFetchRemoteAction(false);
          showRetryRevisionAction(false);

          let pricesOk = false;
          let variantsOk = false;
          let errorDetail: string | undefined;

          const allVariants = collectAllVariants();
          const flatPrices = buildFlatPrices(persisted);

          // Przed zapisem sprawdzamy rewizję arkusza. Gdy ktoś zapisał w
          // międzyczasie, NIE wysyłamy nic — inaczej nadpisalibyśmy cudzą pracę
          // pełnym starym cennikiem. Zmiany zostają lokalnie ze znacznikiem dirty.
          const revisionStatus = await checkCatalogRevision();

          // Bez znanej rewizji nie wolno wysłać nic: baseRevision byłby zgadywany,
          // a zgadnięty baseRevision to nadpisanie cudzej pracy. ensureAppliedRevision
          // ustala rewizję (pobierając katalog, gdy nie ma lokalnych zmian) i zawsze
          // blokuje TEN zapis — wysłać można dopiero ze znanej wersji.
          if (revisionStatus.appliedRevision === null) {
            const ensured = await ensureAppliedRevision();
            renderPricesSync("unsynced", "Nieznana wersja cennika w arkuszu.");
            updateDraftIndicator();

            if (ensured.applied) {
              prices = loadPrices();
              customPriceLabels = {
                ...loadPriceLabels(),
                ...variantsToPriceLabels(getVariantDefinitions()),
              };
              customPriceSubgroups = mergeVariantSubgroupsIntoRegistry(
                getPriceSubgroups(),
                getVariantDefinitions()
              );
              renderTabs();
              renderTable();
              syncAddCategorySelection();
            }

            // Rewizja dalej nieznana (np. arkusz nieosiągalny) → pokaż dedykowany,
            // lekki przycisk zamiast każdorazowego ponawiania całego "Zapisz
            // cennik". Rewizja już ustalona (nawet bez apply, np. dirty-path
            // ensureAppliedRevision) → przycisk zbędny, kolejne "Zapisz cennik"
            // pójdzie normalną ścieżką.
            showRetryRevisionAction(ensured.revision === null);

            showStatus(
              `${UNSYNCED_MESSAGE} ${ensured.message ?? "Nie udało się ustalić wersji cennika w arkuszu."}`,
              "error",
              true
            );
            return outcome("niezsynchronizowane");
          }

          showRetryRevisionAction(false);

          if (revisionStatus.state === "behind") {
            renderPricesSync("conflict", "Arkusz ma nowszą wersję cennika.");
            updateDraftIndicator();
            showFetchRemoteAction(true);
            showStatus(
              `${CONFLICT_MESSAGE} (arkusz ma wersję ${revisionStatus.remoteRevision ?? "?"}). ` +
                "Sprawdź swoje zmiany i użyj „Pobierz ceny z arkusza” albo zapisz ponownie po pobraniu.",
              "error",
              true
            );
            return outcome("konflikt");
          }

          // Rewizja nieznana po stronie arkusza, choć stanowisko już ją znało → GAS
          // chwilowo nieosiągalny albo odpowiedział błędem. Nie wysyłamy nic:
          // ślepy zapis pełnego cennika mógłby nadpisać cudzy nowszy katalog.
          if (revisionStatus.state === "unknown") {
            renderPricesSync("unsynced", "Nie potwierdzono wersji cennika w arkuszu.");
            updateDraftIndicator();
            showStatus(
              `${UNSYNCED_MESSAGE} Nie udało się potwierdzić wersji cennika w arkuszu — sprawdź połączenie.`,
              "error",
              true
            );
            return outcome("niezsynchronizowane");
          }

          if (revisionStatus.remoteRevision === null) {
            renderPricesSync("unsynced", "Arkusz nie zwraca wersji cennika.");
            updateDraftIndicator();
            showStatus(
              `${UNSYNCED_MESSAGE} Arkusz nie zwraca wersji cennika — wymagana aktualizacja Apps Script (sekcja 8 instrukcji GAS).`,
              "error",
              true
            );
            return outcome("niezsynchronizowane");
          }

          // Jedyna ścieżka zapisu: catalog.save z baseRevision. Stare prices_update /
          // variants_update zapisywały katalog bez kontroli wersji i są wyłączone.
          try {
            const result = await saveCatalogToAppsScript({
              prices: flatPrices,
              variants: allVariants,
              baseRevision: revisionStatus.remoteRevision,
            });

            if (result.noToken) {
              // Wcześniej: cichy wyrzut na stronę główną bez żadnego komunikatu —
              // klientka widziała identyczny "brak reakcji" jak przy zawieszeniu
              // IndexedDB. Toast żyje poza #viewContainer (main.ts), więc
              // przetrwa zmianę hasha poniżej.
              ctx?.showToast?.(
                result.message ?? "Sesja wygasła. Zaloguj się ponownie do panelu ustawień.",
                "error"
              );
              clearAdminSession();
              window.location.hash = "#/";
              return { status: "brak-sesji", message: result.message ?? "" };
            }

            if (result.ok) {
              pricesOk = true;
              variantsOk = true;
              if (result.catalogRevision !== null) writeAppliedRevision(result.catalogRevision);
              writeAppliedUpdatedAt(result.catalogUpdatedAt);
            } else if (result.conflict) {
              renderPricesSync("conflict", "Arkusz ma nowszą wersję cennika.");
              updateDraftIndicator();
              showFetchRemoteAction(true);
              showStatus(
                `${CONFLICT_MESSAGE} (ktoś zapisał w tej samej chwili — wersja ${result.catalogRevision ?? "?"}). ` +
                  "Użyj „Pobierz ceny z arkusza” albo zapisz ponownie po pobraniu.",
                "error",
                true
              );
              return outcome("konflikt");
            } else {
              errorDetail = result.message;
            }
          } catch (err) {
            console.error("Błąd zapisu katalogu do Apps Script:", err);
            errorDetail = (err as Error)?.message;
          }

          // Znacznik dirty wolno zdjąć WYŁĄCZNIE po pełnym sukcesie obu zapisów.
          // Częściowy sukces zostawia stan lokalny i znacznik nietknięte — inaczej UI
          // twierdziłoby, że arkusz zna dane, których nie dostał.
          if (pricesOk && variantsOk) {
            try {
              localStorage.setItem(PRICES_SYNCED_AT_KEY, new Date().toISOString());
              localStorage.setItem("razdwa_prices_ts", "0");
            } catch {
              /* localStorage niedostępny — pomijamy */
            }
            clearConfigDirty();
            renderPricesSync("synced");
            showFetchRemoteAction(false);
            showRetryRevisionAction(false);
            _draftVariantDefs = [];
            // Pełny sukces = dopłaty są już w arkuszu; trwały draft zbędny.
            clearSurchargeDrafts();
            refreshSurchargeList();
            const backfillNote = _subgroupOrderBackfillPending
              ? " Kolejność podgrup została zapisana w arkuszu."
              : "";
            _subgroupOrderBackfillPending = false;
            updateDraftIndicator();
            ctx?.emit?.("prices-updated", { timestamp: Date.now() });
            if (hadLocalStorageWriteFailure()) {
              showStatus(
                `⚠️ Zapisano na serwerze, ale lokalny zapis w tej przeglądarce mógł się nie udać (np. brak miejsca). Odśwież stronę i zweryfikuj cennik.${backfillNote}`,
                "error",
                true
              );
              return outcome("ok", true);
            } else {
              // D-249 pkt 9: bez blokady zapisu i bez okna; tylko dla właśnie zmienionych progów.
              const thresholdWarning = describeThresholdWarning(
                persisted,
                thresholdChangedKeys,
                getWholeQuantityPrefixes()
              );
              showStatus(
                thresholdWarning
                  ? `Zapisano. ${thresholdWarning}${backfillNote}`
                  : `✓ Cennik zapisany lokalnie i zsynchronizowany z arkuszem.${backfillNote}`,
                "success",
                true
              );
              return outcome("ok", thresholdWarning !== null);
            }
          } else {
            renderPricesSync("unsynced", errorDetail);
            updateDraftIndicator();
            showStatus(
              `${UNSYNCED_MESSAGE}${errorDetail ? ` Szczegóły: ${errorDetail}` : ""}`,
              "error",
              true
            );
            return outcome("niezsynchronizowane");
          }
        } finally {
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = originalSaveLabel;
          }
        }
      });
      return run.skipped
        ? { status: "zablokowane", message: "Trwa już zapis cennika. Poczekaj, aż się skończy." }
        : run.value;
    }

    container.querySelector("#btn-save")?.addEventListener("click", () => void saveCatalog());

    // Bezpieczny odpowiednik "#btn-fetch-remote" dla stanu "nieznana rewizja"
    // (patrz showRetryRevisionAction powyżej): wykonuje WYŁĄCZNIE GET
    // getRevision. Bez confirm(), bez getState, bez importu/odświeżenia cen,
    // bez POST — sukces tylko zapisuje numer rewizji (writeAppliedRevision),
    // nigdy nie dotyka cen/wariantów/etykiet klientki.
    container.querySelector("#btn-retry-revision")?.addEventListener("click", async () => {
      const btn = container.querySelector<HTMLButtonElement>("#btn-retry-revision");
      if (!btn || btn.disabled) return; // blokada podwójnego kliknięcia

      btn.disabled = true;
      btn.textContent = "⏳ Sprawdzam wersję…";
      showStatus("⏳ Sprawdzam wersję cennika w arkuszu (GET getRevision)…", "pending", true);

      let revision: number | null = null;
      try {
        revision = await fetchCatalogRevision();
      } finally {
        btn.disabled = false;
        btn.textContent = "🔄 Spróbuj ponownie pobrać wersję cennika";
      }

      if (revision === null) {
        showStatus(
          `${UNSYNCED_MESSAGE} Nie udało się pobrać wersji cennika (GET getRevision) — sprawdź połączenie.`,
          "error",
          true
        );
        return;
      }

      writeAppliedRevision(revision);
      showRetryRevisionAction(false);
      renderPricesSync("unsynced", `Wersja cennika ustalona (${revision}).`);
      updateDraftIndicator();
      showStatus(
        `✓ Ustalono wersję cennika w arkuszu (${revision}). Twoje lokalne zmiany są nienaruszone — ` +
          "kliknij „Zapisz cennik” ponownie, aby je zapisać.",
        "success",
        true
      );
    });

    // Bezpieczna akcja przy konflikcie rewizji (pkt. 5): pobiera aktualny katalog
    // z arkusza i nadpisuje nim lokalny stan — ale WYŁĄCZNIE po jawnym potwierdzeniu,
    // że to świadome odrzucenie własnych, niezsynchronizowanych zmian.
    container.querySelector("#btn-fetch-remote")?.addEventListener("click", async () => {
      // Audyt K4: pokaż CO konkretnie zostanie nadpisane/usunięte przed
      // potwierdzeniem — poprzednio admin dowiadywał się po fakcie. Draft
      // (_draftVariantDefs) jest niezapisany, więc diffAgainstLocal (liczy
      // ZAPISANY rejestr) go nie widzi — dorzucamy osobno.
      let diffLine = "Nie udało się sprawdzić różnic przed pobraniem (brak połączenia).";
      const preview = await fetchStateFromAppsScript();
      if (preview.ok) {
        const draftLost =
          preview.state.variants.length > 0
            ? _draftVariantDefs.filter((d) => !preview.state.variants.some((v) => v.key === d.key))
                .length
            : 0;
        diffLine = describeCatalogDiff(diffAgainstLocal(preview.state), draftLost);
      }

      const proceed = confirm(
        "Pobranie cennika z arkusza NADPISZE Twoje niezsynchronizowane zmiany lokalne.\n\n" +
          diffLine +
          "\n\nTej operacji nie można cofnąć.\n\nKontynuować?"
      );
      if (!proceed) return;

      const btn = container.querySelector<HTMLButtonElement>("#btn-fetch-remote");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Pobieram…";
      }

      const result = await applyRemoteCatalog(true);

      if (!result.ok && result.locked) {
        let secondsLeft = 60;
        const tick = () => {
          if (btn) btn.textContent = `Ktoś właśnie zapisuje — odczekaj (${secondsLeft}s)`;
          secondsLeft--;
        };
        tick();
        fetchRemoteCooldownTimer = setInterval(() => {
          if (secondsLeft < 0) {
            if (fetchRemoteCooldownTimer !== null) clearInterval(fetchRemoteCooldownTimer);
            fetchRemoteCooldownTimer = null;
            if (btn) {
              btn.disabled = false;
              btn.textContent = "📥 Pobierz ceny z arkusza";
            }
            return;
          }
          tick();
        }, 1000);
        return;
      }

      // Próg bezpieczeństwa: ścieżka ręczna nie blokuje twardo — pokaż skalę
      // ubytku i pozwól zastosować świadomie. Stan lokalny dotąd nietknięty.
      let effective = result;
      if (!result.ok && result.belowSafetyThreshold && result.safety) {
        const { remoteCount, prevCount, dropPercent } = result.safety;
        const proceedLoss = confirm(
          `Arkusz ma ${remoteCount} pozycji cennika, a ostatnio zastosowano ${prevCount} ` +
            `(ubytek ~${dropPercent}%).\n\n` +
            "To może oznaczać niepełną odpowiedź arkusza. Zastosować mimo to? " +
            "Pozycje spoza arkusza zostaną usunięte."
        );
        if (!proceedLoss) {
          if (btn) {
            btn.disabled = false;
            btn.textContent = "📥 Pobierz ceny z arkusza";
          }
          return;
        }
        effective = await applyRemoteCatalog(true, { acceptSafetyLoss: true });
      }

      if (effective.ok) {
        prices = loadPrices();
        customPriceLabels = {
          ...loadPriceLabels(),
          ...variantsToPriceLabels(getVariantDefinitions()),
        };
        customPriceSubgroups = mergeVariantSubgroupsIntoRegistry(
          getPriceSubgroups(),
          getVariantDefinitions()
        );
        renderTabs();
        renderTable();
        syncAddCategorySelection();
        // Niezapisane dopłaty NIE giną po „Pobierz": applyCatalogState zachował
        // je (re-projekcja z surchargeDrafts), więc rehydratujemy draft zamiast
        // ślepego zerowania. Jeśli zostały niezapisane dopłaty, znacznik dirty
        // ZOSTAJE — klientka ma je dopiero wysłać przez „Zapisz cennik".
        const remainingDrafts = getSurchargeDrafts();
        _draftVariantDefs = remainingDrafts.map((d) => d.variant);
        if (remainingDrafts.length === 0) clearConfigDirty();
        showFetchRemoteAction(false);
        renderPricesSync(remainingDrafts.length === 0 ? "synced" : "unsynced");
        refreshDeleteSurchargeSelect();
        refreshSurchargeMismatchWarning();
        refreshSurchargeList();
        updateDraftIndicator();
        ctx?.emit?.("prices-updated", { timestamp: Date.now() });
        showStatus(
          remainingDrafts.length === 0
            ? `✓ Pobrano aktualny cennik z arkusza (wersja ${effective.revision ?? "?"}). ` +
                "Twoje poprzednie niezsynchronizowane zmiany zostały zastąpione."
            : `✓ Pobrano cennik z arkusza (wersja ${effective.revision ?? "?"}). ` +
                `Zachowano ${remainingDrafts.length} niezapisaną/-e dopłatę/-y — kliknij „Zapisz cennik", aby wysłać je do arkusza.`,
          "success",
          true
        );
      } else {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "📥 Pobierz ceny z arkusza";
        }
        showStatus(
          `Nie udało się pobrać cennika z arkusza. ${effective.message ?? ""}`.trim(),
          "error",
          true
        );
      }
    });

    function collectConfigExportData() {
      return {
        prices: Object.entries(prices).reduce<Record<string, number | null>>((acc, [k, v]) => {
          acc[k] = typeof v === "number" && Number.isFinite(v) ? v : null;
          return acc;
        }, {}),
        priceLabels: { ...customPriceLabels },
        subgroups: getPriceSubgroups(),
        variants: getVariantDefinitions(),
      };
    }

    function downloadConfigFile(json: string, filename: string): void {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }

    function exportConfiguration(suffix = ""): boolean {
      // Bez tego świeże wartości wpisane w widocznej tabeli, ale jeszcze nie
      // przepisane do `prices` (dzieje się to dopiero przy zmianie zakładki
      // albo "Zapisz cennik" — patrz flushInputs()), byłyby cicho pomijane w
      // kopii bezpieczeństwa.
      if (!flushOrReport()) return false;
      const file = buildConfigExport(collectConfigExportData());
      downloadConfigFile(
        serializeConfigExport(file),
        buildConfigExportFilename(new Date(), suffix)
      );
      return true;
    }

    container.querySelector("#btn-config-export")?.addEventListener("click", () => {
      try {
        if (exportConfiguration()) showStatus("✓ Pobrano kopię konfiguracji.");
      } catch (err) {
        showStatus(`✗ Nie udało się pobrać kopii: ${(err as Error)?.message ?? "błąd"}.`, "error");
      }
    });

    const configImportInput = container.querySelector<HTMLInputElement>("#config-import-file");

    container.querySelector("#btn-config-import")?.addEventListener("click", () => {
      configImportInput?.click();
    });

    configImportInput?.addEventListener("change", async () => {
      const file = configImportInput.files?.[0];
      configImportInput.value = "";
      if (!file) return;

      let raw: string;
      try {
        raw = await file.text();
      } catch {
        showStatus("✗ Nie udało się odczytać pliku.", "error");
        return;
      }

      // Walidacja PRZED jakąkolwiek zmianą stanu — uszkodzony plik nie może
      // zostawić konfiguracji w połowie nadpisanej.
      const parsed = parseConfigImport(raw);
      if (!parsed.ok) {
        showStatus(`✗ ${parsed.error}`, "error", true);
        return;
      }

      // Błędna cena w tabeli: najpierw popraw, inaczej auto-kopia i import
      // zgubiłyby wpisany tekst (D-237).
      if (!flushOrReport()) return;

      const confirmed = confirm(
        "Wczytać kopię konfiguracji?\n\n" +
          `${describeConfigImport(parsed.file)}\n\n` +
          "Bieżąca konfiguracja lokalna (ceny, warianty, podgrupy, etykiety) zostanie zastąpiona.\n" +
          "Import NIE dotyczy zamówień ani PIN-u.\n" +
          "Przed nadpisaniem pobrana zostanie automatyczna kopia obecnego stanu.\n\n" +
          "Dane trafią do arkusza dopiero po kliknięciu „Zapisz cennik”."
      );
      if (!confirmed) return;

      try {
        exportConfiguration("-przed-importem");
      } catch {
        if (
          !confirm(
            "Nie udało się pobrać automatycznej kopii bezpieczeństwa.\n" +
              "Kontynuować import mimo to?"
          )
        ) {
          return;
        }
      }

      const imported = parsed.file.data;
      try {
        setPrice("defaultPrices", imported.prices);
        setPriceLabels(imported.priceLabels);
        setPriceSubgroups(mergeVariantSubgroupsIntoRegistry(imported.subgroups, imported.variants));
        setVariantDefinitions(imported.variants);
        markConfigDirty();

        prices = loadPrices();
        customPriceLabels = { ...loadPriceLabels(), ...variantsToPriceLabels(imported.variants) };
        customPriceSubgroups = mergeVariantSubgroupsIntoRegistry(
          getPriceSubgroups(),
          imported.variants
        );
        markAllVariantsAsDraft(imported.variants);

        // Zaimportowane ceny muszą natychmiast obowiązywać w kalkulatorze,
        // nie dopiero po „Zapisz cennik”.
        await reconcilePriceStore(loadPrices());

        renderTabs();
        renderTable();
        syncAddCategorySelection();
        updateDraftIndicator();
        ctx?.emit?.("prices-updated", { timestamp: Date.now() });
        showStatus(
          "✓ Konfiguracja wczytana lokalnie — utworzono także kopię bezpieczeństwa stanu sprzed importu z dopiskiem „-przed-importem”. Import nie porównuje automatycznie danych z arkuszem. Aby trwale zapisać zaimportowaną konfigurację w arkuszu, użyj „Zapisz cennik”.",
          "success",
          true
        );
      } catch (err) {
        showStatus(
          `✗ Import nie powiódł się: ${(err as Error)?.message ?? "błąd"}.`,
          "error",
          true
        );
      }
    });

    container.querySelector("#btn-subgroup-backfill")?.addEventListener("click", () => {
      const currentVariants = getVariantDefinitions();
      const plan = planSubgroupSortOrderBackfill(getPriceSubgroups(), currentVariants);

      if (plan.subgroupsAffected === 0) {
        showStatus(`✓ ${describeSubgroupBackfillPlan(plan)}`, "success", true);
        return;
      }

      const confirmed = confirm(
        "Uzupełnić kolejność podgrup w definicjach wariantów?\n\n" +
          `${describeSubgroupBackfillPlan(plan)}\n\n` +
          "Kolejność progów wewnątrz podgrup NIE zostanie zmieniona.\n" +
          "Zmiana jest lokalna — do arkusza trafi po kliknięciu „Zapisz cennik”."
      );
      if (!confirmed) return;

      const updated = applySubgroupSortOrderBackfill(plan, currentVariants);
      setVariantDefinitions(updated);
      _subgroupOrderBackfillPending = true;
      markAllVariantsAsDraft(
        updated.filter((v) =>
          plan.targets.some(
            (t) => t.categoryId === v.categoryId && t.subcategoryPrefix === v.subcategoryPrefix
          )
        )
      );
      updateDraftIndicator();
      showStatus(
        `✓ Uzupełniono kolejność ${plan.subgroupsAffected} podgrup (${plan.variantsToUpdate} wariantów). ` +
          "Kliknij „Zapisz cennik”, aby zapisać kolejność w arkuszu.",
        "success",
        true
      );
    });

    container.querySelector("#btn-reset")?.addEventListener("click", () => {
      if (
        !confirm(
          "Przywrócić ostatnio zapisany stan cennika? Niezapisane zmiany zostaną odrzucone, w tym niezapisane warianty i kategorie."
        )
      ) {
        return;
      }

      _draftVariantDefs = [];
      // „Przywróć" odrzuca WSZYSTKIE niezapisane zmiany — w tym niezapisane dopłaty.
      clearSurchargeDrafts();
      resetPrices();
      prices = loadPrices();
      // Odrzucenie niezapisanych zmian też musi dojść do cache’u odczytu.
      void reconcilePriceStore(prices);
      const _resetVariants = getVariantDefinitions();
      const _resetLegacyLabels = loadPriceLabels();
      const _resetLegacySubgroups = getPriceSubgroups();
      customPriceLabels = { ..._resetLegacyLabels, ...variantsToPriceLabels(_resetVariants) };
      customPriceSubgroups = mergeVariantSubgroupsIntoRegistry(
        _resetLegacySubgroups,
        _resetVariants
      );
      renderTabs();
      renderTable();
      syncAddCategorySelection();
      refreshDeleteSurchargeSelect();
      refreshSurchargeMismatchWarning();
      refreshSurchargeList();
      updateDraftIndicator();
      showStatus("✓ Przywrócono ostatnio zapisany stan cennika.");
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
    });

    // Okno „Dodaj nową rzecz” (D-248). Tu tylko łączymy okno ze stanem panelu:
    // reguły kluczy, próba ceny i zapis są te same, co w kreatorze i kalkulatorze.
    let addItemDialog: AddItemDialogHandle | null = null;

    function buildAddItemCatalog(categoryId: string): AddItemCatalog {
      return {
        prices,
        definitions: getEffectiveVariantDefinitions().filter((v) => v.categoryId === categoryId),
        subgroups: customPriceSubgroups[categoryId] ?? {},
      };
    }

    /** Ta sama droga, którą kalkulator buduje kartę i liczy pozycję koszyka. */
    function previewAddItem(categoryId: string, plan: AddItemPlan, qty: number): AddItemPreview {
      const overlay = overlayPlan(buildAddItemCatalog(categoryId), plan);
      const product = getRenderableProducts(categoryId, {
        prices: overlay.prices,
        variants: overlay.definitions,
        subgroups: { ...customPriceSubgroups, [categoryId]: overlay.subgroups },
      }).find((p) => p.subcategoryPrefix === plan.prefix);
      const minimumNote = (total: number): string | null => {
        const violation = evaluatePriceMinimum(categoryId, total);
        return violation ? `${violation.message} Klient nie doda tej ilości do koszyka.` : null;
      };
      if (!product) {
        // Papier × format Dyplomów i Voucherów liczy formularz, nie karta (D-253).
        const target = resolvePaperFormTarget({
          categoryId,
          scheme: plan.scheme,
          name: plan.productName,
          materials:
            overlay.definitions.find((d) => d.subcategoryPrefix === plan.prefix)
              ?.materialSizeOptions ?? [],
        });
        if (!target) return { total: null, note: "Kalkulator nie pokaże tego produktu." };
        const total = previewPaperFormPrice(target, qty, {
          prices: overlay.prices,
          variants: overlay.definitions,
        });
        return total === null
          ? {
              total,
              note: target.selectable
                ? "Brak ceny dla tej ilości."
                : "Tego papieru nie ma w formularzu, więc klient go nie wybierze.",
            }
          : { total, note: minimumNote(total) };
      }
      if (!hasDefinedPriceForQty(product.calcType, qty, product.tiers)) {
        return {
          total: null,
          note: `Jest tylko jeden nakład, więc cena działa tylko dla ${product.tiers[0].qty} szt.`,
        };
      }
      const result = computeCartResult(product, qty, false);
      // Karta pokazuje „—” także wtedy, gdy kwota zaokrągla się do zera (D-102).
      if (!result || result.totalPrice <= 0) {
        return { total: null, note: "Brak ceny dla tej ilości." };
      }
      return { total: result.totalPrice, note: minimumNote(result.totalPrice) };
    }

    /** Niezapisane zmiany spoza okna, które ten sam zapis też wyśle do arkusza. */
    function listUnsavedChanges(): string[] {
      const savedPrices = loadPrices();
      const savedDefs = new Map(getVariantDefinitions().map((v) => [v.key, v]));
      const drafts = new Map(_draftVariantDefs.map((v) => [v.key, v]));
      const savedLabels: PriceLabelMap = {
        ...loadPriceLabels(),
        ...variantsToPriceLabels([...savedDefs.values()]),
      };
      const describeKey = (key: string): string => {
        const def = drafts.get(key) ?? savedDefs.get(key);
        const label = def?.label || getPriceLabel(key);
        return def?.subgroupLabel ? `${def.subgroupLabel}, ${label}` : label;
      };
      const priceText = (value: number | null | undefined): string =>
        typeof value === "number" && value > 0 ? formatExactPrice(value) : "brak ceny";
      const items: string[] = [];
      const listed = new Set<string>();
      for (const key of new Set([...Object.keys(savedPrices), ...Object.keys(prices)])) {
        if (isTombstoneKey(key)) continue;
        const before = savedPrices[key];
        const after = prices[key];
        if (key in savedPrices === key in prices && before === after) continue;
        listed.add(key);
        items.push(
          !(key in prices)
            ? `${describeKey(key)}: usunięte`
            : key in savedPrices
              ? `${describeKey(key)}: ${priceText(before)} → ${priceText(after)}`
              : `${describeKey(key)}: nowa pozycja, ${priceText(after)}`
        );
      }
      for (const key of drafts.keys()) {
        // Nowa pozycja jest już na liście razem z ceną.
        if (listed.has(key) && !savedDefs.has(key)) continue;
        listed.add(key);
        items.push(
          `${describeKey(key)}: zmienione dane (nazwa, opis, materiał lub sposób liczenia)`
        );
      }
      for (const key of new Set([...Object.keys(savedLabels), ...Object.keys(customPriceLabels)])) {
        // Zapis utrwala też nazwy automatyczne, a przejście przez zakładkę je zdejmuje: liczy
        // się nazwa, którą widać, nie sam wpis.
        const shownBefore = resolvePriceLabelFor(key, savedLabels[key]);
        if (listed.has(key) || shownBefore === getPriceLabel(key)) continue;
        items.push(`${describeKey(key)}: zmieniona nazwa`);
      }
      return items;
    }

    /** Cała lista z okna albo nic: najpierw walidacja wszystkich wpisów, potem zmiany. */
    function applyAddItemPlan(plan: AddItemPlan): ReturnType<AddItemPort["apply"]> {
      const definitions = [...plan.changes.map((c) => c.definition), ...plan.siblings];
      for (const definition of definitions) {
        const validation = variantSchema.safeParse(definition);
        if (!validation.success) {
          return {
            ok: false,
            message: `Nic nie zapisano. Nieprawidłowe dane: ${validation.error.issues[0]?.message ?? "nieznany błąd"}`,
          };
        }
      }
      const categoryId = plan.changes[0].definition.categoryId;
      if (plan.newSubgroup) {
        customPriceSubgroups = createSubgroupRegistryEntry(
          categoryId,
          plan.prefix,
          plan.newSubgroup.label,
          customPriceSubgroups
        );
      }
      for (const change of plan.changes) {
        prices[change.key] = change.price;
        delete prices[buildTombstoneKey(change.key)];
        if (change.priceLabel) customPriceLabels[change.key] = change.priceLabel;
        logVariantOperation({
          action: change.kind === "change" ? "update" : "add",
          key: change.key,
          categoryId,
          prefix: plan.prefix,
          label: change.definition.label,
          qty: change.qty === null ? "" : String(change.qty),
          price: change.price,
          timestamp: change.definition.updatedAt,
        });
      }
      const keys = new Set(definitions.map((d) => d.key));
      _draftVariantDefs = _draftVariantDefs.filter((d) => !keys.has(d.key)).concat(definitions);
      updateDraftIndicator();
      renderTabs();
      renderTable();
      return { ok: true };
    }

    // Podgląd cennika (D-254): tylko odczyt. Nie woła flushOrReport/flushInputs, więc nie
    // zatwierdza ani nie odrzuca wpisanych pól; „niezapisane” liczymy bez skutków ubocznych.
    container
      .querySelector<HTMLButtonElement>("#btn-price-overview")
      ?.addEventListener("click", (event) => {
        // listUnsavedChanges porównuje z cennikiem razem z cenami fabrycznymi, więc widzi też
        // zmianę ceny fabrycznej, której klucza nie ma jeszcze w zapisie.
        const hasUnsavedChanges = (): boolean =>
          _draftVariantDefs.length > 0 ||
          readConfigDirtyAt() !== null ||
          hasUnflushedPrice() ||
          listUnsavedChanges().length > 0;
        void import("../priceOverview").then(({ openPriceOverview }) => {
          openPriceOverview({
            initialCategoryId: activeCategory,
            opener: event.currentTarget as HTMLElement,
            hasUnsavedChanges,
          });
        });
      });

    container.querySelector("#btn-add-item")?.addEventListener("click", (event) => {
      openAddItem(activeCategory, event.currentTarget as HTMLElement, false);
    });

    /** Zwykły formularz nowej podgrupy: to, czego okno nie ma (np. cena liczona od innej podgrupy). */
    function usePlainForm(categoryId: string, draft: AddItemDraft): void {
      if (!addPrefixSelect) return;
      plainFormCategory = categoryId;
      addPrefixSelect.value = CUSTOM_PREFIX_VALUE;
      resetExtraFields();
      syncAddCategorySelection();
      if (addSubgroupInput && draft.name) addSubgroupInput.value = draft.name;
      if (addSchemeSelect && draft.scheme !== "named-items") addSchemeSelect.value = draft.scheme;
      if (addSubgroupMaterialInput) addSubgroupMaterialInput.value = draft.material;
      if (addSubgroupSizeInput) addSubgroupSizeInput.value = draft.size;
      syncAddCategorySelection();
      refreshWizardState();
      clearOptionalLabelAfterChange();
      addSubgroupInput?.focus();
    }

    function openAddItem(categoryId: string, opener: HTMLElement, fromKreator: boolean): void {
      const description = getAddItemCategory(categoryId);
      if (!description || !flushOrReport()) return;
      const category = renderedCategories.find((c) => c.id === categoryId) ?? getActiveCategory();
      const lists = getSubgroupMaterialSizeLists(categoryId);
      const catalog = (): AddItemCatalog => buildAddItemCatalog(categoryId);
      const registryWith = (prefix: string, name: string): PriceSubgroupMap =>
        createSubgroupRegistryEntry(categoryId, prefix, name, customPriceSubgroups);
      addItemDialog?.destroy();
      addItemDialog = openAddItemDialog(
        {
          description,
          categoryLabel: category.label,
          rules: {
            categoryId,
            keyPrefix: resolveNewSubgroupBasePrefix(categoryId),
            defaultScheme: hasNativeSubgroupRenderer(categoryId)
              ? "named-items"
              : defaultCalcSchemeForCategory(categoryId),
            keyForQty: (prefix, qty) => buildQuantityKey(categoryId, prefix, qty),
            createSubgroup: (prefix, name) => registryWith(prefix, name)[categoryId][prefix],
            nextSortOrder: (prefix, defs) =>
              nextVariantSortOrderInSubgroup(categoryId, prefix, defs),
            tierLabel: (qty) =>
              resolveVariantLabel("", "", true, qty, "", getCategoryUnitForms(categoryId).unit),
            fallbackLabel: getPriceLabel,
            materialSizeOptions: buildMaterialSizeOptionsFromInputs,
          },
          getCatalog: catalog,
          nameProblem: (name) =>
            isEmptySubgroupSegment(name)
              ? "Nazwa musi zawierać przynajmniej jedną literę lub cyfrę."
              : categoryId === "plakaty-a4-a3" && isDuzyCanonOrSatynaLookalikeName(name)
                ? "Duży Canon i satyna 200g mają własne ceny w tabeli cen. Wpisz inną nazwę."
                : computeAddDisabledReason({
                    guardReason: null,
                    isCustomSubgroup: true,
                    subgroupNameRaw: name,
                    categoryId,
                    duplicateSubgroup: false,
                    mode: "qty",
                    qtyRaw: "1",
                    labelRaw: name,
                    priceState: "ok",
                  }),
          draftProblem: (draft) =>
            findPaperFormProblem(
              {
                categoryId,
                scheme: draft.scheme,
                name: draft.name,
                materials: buildMaterialSizeOptionsFromInputs(draft.material, draft.size) ?? [],
              },
              listExistingProducts(catalog(), {
                keyForQty: (prefix, qty) => buildQuantityKey(categoryId, prefix, qty),
                defaultScheme: defaultCalcSchemeForCategory(categoryId),
              })
            ),
          suggestions: lists ? { material: lists.materials, size: lists.sizes } : undefined,
          usePlainForm: fromKreator ? (draft) => usePlainForm(categoryId, draft) : undefined,
          describePlacement: (draft) => {
            const prefix = draft.existingPrefix ?? CUSTOM_PREFIX_VALUE;
            const placement = resolveAddPlacement({
              categoryId,
              categoryLabel: category.label,
              prefix,
              isCustomSubgroup: true,
              scheme: draft.scheme === "named-items" ? undefined : draft.scheme,
              useQtyMode: draft.scheme === "interpolated",
              qty: null,
              probeKey: "",
              rangeEvaluation: { ok: true },
              subgroupName: draft.name,
              material: draft.material,
              size: draft.size,
            });
            const { text } = describePlacement(placement ?? { kind: "unknown" });
            return placement?.kind === "card" && description.placementNote
              ? `${text} ${description.placementNote}`
              : text;
          },
          preview: (plan, qty) => previewAddItem(categoryId, plan, qty),
          otherChanges: () => ({
            items: listUnsavedChanges(),
            earlierUnsent: readConfigDirtyAt() !== null,
          }),
          isSaving: () => saveGuard.isRunning(),
          isSheetNewer: async () => {
            try {
              const newer = (await checkCatalogRevision()).state === "behind";
              // Komunikat okna odsyła do tego przycisku, a domyślnie jest ukryty.
              if (newer) showFetchRemoteAction(true);
              return newer;
            } catch (error) {
              console.error("Nie udało się sprawdzić wersji cennika:", error);
              return false;
            }
          },
          apply: (plan) => {
            const result = applyAddItemPlan(plan);
            if (result.ok && fromKreator) {
              // Jak po dodaniu z kreatora (D-246 A): kolejne ceny idą do nowej podgrupy.
              syncAddCategorySelection({ categoryId, prefix: plan.prefix });
              refreshWizardState();
            }
            return result;
          },
          save: async () => {
            const outcome = await saveCatalog();
            // Ogólne zdanie z panelu mówi o przycisku spoza okna — tu zostaje sam powód.
            return { ...outcome, message: outcome.message.replace(UNSYNCED_MESSAGE, "").trim() };
          },
          openCalculator: () => {
            const route = CATEGORY_REGISTRY.find((c) => c.baseId === categoryId)?.routeIds[0];
            window.location.hash = `#/${description.calculatorRoute ?? route ?? categoryId}`;
          },
        },
        opener,
        () => {
          addItemDialog = null;
        }
      );
    }

    const onStorage = (event: StorageEvent) => {
      if (
        event.key !== STORAGE_KEY &&
        event.key !== PRICE_LABELS_STORAGE_KEY &&
        event.key !== PRICE_SUBGROUPS_STORAGE_KEY &&
        event.key !== VARIANTS_STORAGE_KEY
      ) {
        return;
      }

      prices = loadPrices();
      const _freshVariants = getVariantDefinitions();
      const _freshLegacyLabels = loadPriceLabels();
      const _freshLegacySubgroups = getPriceSubgroups();
      customPriceLabels = { ..._freshLegacyLabels, ...variantsToPriceLabels(_freshVariants) };
      customPriceSubgroups = mergeVariantSubgroupsIntoRegistry(
        _freshLegacySubgroups,
        _freshVariants
      );
      renderTabs();
      renderTable();
      syncAddCategorySelection();
      ctx?.emit?.("prices-updated", { timestamp: Date.now() });
    };

    window.addEventListener("storage", onStorage);
    _cleanup = () => {
      left = true;
      window.removeEventListener("storage", onStorage);
      addItemDialog?.destroy();
      scrollTopButton.remove();
      if (fetchRemoteCooldownTimer !== null) {
        clearInterval(fetchRemoteCooldownTimer);
        fetchRemoteCooldownTimer = null;
      }
    };
  },

  unmount() {
    if (_cleanup) {
      _cleanup();
      _cleanup = null;
    }
  },
};
