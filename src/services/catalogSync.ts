/**
 * Synchronizacja katalogu cen między stanowiskami.
 *
 * Zasady (kontrakt: devdocs/API_CATALOG_REVISION.md):
 *  - autorytetem jest GAS i jego catalogRevision; klient nie rozstrzyga
 *    konfliktu własnym zegarem,
 *  - zdalny katalog NIE jest stosowany automatycznie — dopiero na wyraźne
 *    kliknięcie "Odśwież ceny",
 *  - zastosowanie NIE przeładowuje strony i nie renderuje od nowa otwartego
 *    formularza: aktualizuje warstwę cen (localStorage + IndexedDB + cache
 *    odczytu), więc wpisane wartości i koszyk zostają nietknięte, a nowe ceny
 *    obowiązują od następnej wyceny,
 *  - lokalne niezapisane zmiany nigdy nie giną w tle.
 */
import {
  fetchCatalogRevision,
  fetchStateFromAppsScript,
  type RemoteCatalogState,
} from "./orderExportService";
import {
  compareRevision,
  readAppliedRevision,
  writeAppliedRevision,
  writeAppliedUpdatedAt,
  readAppliedPriceCount,
  writeAppliedPriceCount,
  type CatalogRevisionState,
} from "./catalogRevision";
import {
  getPrice,
  setPrice,
  setPriceLabels,
  setPriceSubgroups,
  getPriceLabels,
  getPriceSubgroups,
  getVariantDefinitions,
  setVariantDefinitions,
  mergeRemoteSubgroupsIntoRegistry,
  variantsToPriceLabels,
} from "./priceService";
import { ADD_ITEM_CATEGORIES } from "../config/addItemCategories";
import { reconcilePriceStore } from "./priceStoreSync";
import { getDefaultPricesMap } from "../core/compat";
import { getFactoryDefaultPricesMap } from "../core/orphanedPriceKeys";
import { stripTombstonedOriginals, isTombstoneKey } from "../core/tombstones";
import { getSurchargeDrafts } from "../core/surchargeDrafts";
import { surchargeRateKey } from "../core/dynamicSurcharges";
import { isConfigDirty, withConfigDirtySuppressed } from "./configSyncState";

export const CATALOG_CHANNEL_NAME = "razdwa-catalog";
export const CATALOG_SNOOZE_STORAGE_KEY = "razdwa_catalog_snooze";
/** Moment pierwszego wykrycia stanu "behind" na TYM urządzeniu (epoch ms). */
export const CATALOG_BEHIND_SINCE_STORAGE_KEY = "razdwa_catalog_behind_since";

/** Odpytywanie przy widocznej karcie. */
export const CATALOG_POLL_INTERVAL_MS = 90_000;
/** Dolny limit między dwoma odpytaniami niezależnie od wyzwalacza. */
export const CATALOG_MIN_POLL_GAP_MS = 20_000;
/** "Za chwilę" — po tym czasie przypomnienie wraca. */
export const CATALOG_SNOOZE_MS = 5 * 60_000;
/**
 * Po tylu godzinach stanu "behind" bez reakcji użytkownika urządzenie samo
 * pobiera i stosuje katalog (o ile jest to bezpieczne — patrz shouldAutoApply).
 * Eksportowane, aby testy mogły podmienić próg czasu.
 */
export const AUTO_APPLY_AFTER_MS = 72 * 60 * 60 * 1000;
/**
 * Ścieżka 72 h: gdy próba auto-zastosowania nie przeszła (np. variantsRemoved > 0),
 * nie ponawiamy pobierania getState częściej niż raz na godzinę dla TEJ SAMEJ
 * rewizji arkusza. Nowsza rewizja kasuje blokadę. firstRun limitu nie podlega.
 */
export const AUTO_APPLY_RETRY_GAP_MS = 60 * 60 * 1000;
/** Ostatnia nieudana próba auto-zastosowania (ścieżka 72 h): rewizja + czas. */
export const CATALOG_AUTOAPPLY_ATTEMPT_STORAGE_KEY = "razdwa_catalog_autoapply_attempt";

export interface CatalogStatus {
  state: CatalogRevisionState;
  appliedRevision: number | null;
  remoteRevision: number | null;
  /** true = są lokalne niezapisane zmiany; nie wolno nic nadpisać w tle. */
  dirty: boolean;
}

export interface RemoteCatalogDiff {
  /** Klucz istnieje w obu, wartość się różni — zostanie nadpisany (merge, nie usunięty). */
  pricesChanged: number;
  /** Wariant istnieje lokalnie, arkusz go nie zna — setVariantDefinitions ZASTĘPUJE całość, więc zniknie. */
  variantsRemoved: number;
  /** Wariant istnieje w obu, treść się różni. */
  variantsChanged: number;
}

/**
 * Różnica między lokalnym (ZAPISANYM — localStorage/rejestr) stanem a stanem
 * z arkusza, licząc TAK jak faktycznie zadziała applyCatalogState:
 *  - prices: scalenie klucz-po-kluczu, klucz nieznany arkuszowi PRZETRWA —
 *    liczymy tylko klucze obecne w obu z różną wartością,
 *  - variants: setVariantDefinitions ZASTĘPUJE całą tablicę, jeśli arkusz ma
 *    jakiekolwiek warianty — lokalny wariant nieobecny w odpowiedzi arkusza
 *    zostaje bezpowrotnie usunięty, nie "nietknięty" jak przy prices.
 * Audyt K4: poprzednio ten fakt nie był w żaden sposób widoczny przed klikiem
 * "Pobierz ceny z arkusza" — admin dowiadywał się po fakcie.
 */
export function diffAgainstLocal(remote: RemoteCatalogState): RemoteCatalogDiff {
  const localPrices = (getPrice("defaultPrices") as Record<string, number | null>) ?? {};
  let pricesChanged = 0;
  for (const [key, remoteValue] of Object.entries(remote.prices)) {
    if (
      Object.prototype.hasOwnProperty.call(localPrices, key) &&
      localPrices[key] !== remoteValue
    ) {
      pricesChanged++;
    }
  }

  let variantsRemoved = 0;
  let variantsChanged = 0;
  if (remote.variants.length > 0) {
    const remoteByKey = new Map(remote.variants.map((v) => [v.key, v]));
    for (const local of getVariantDefinitions()) {
      const match = remoteByKey.get(local.key);
      if (!match) {
        variantsRemoved++;
      } else if (JSON.stringify(match) !== JSON.stringify(local)) {
        variantsChanged++;
      }
    }
  }

  return { pricesChanged, variantsRemoved, variantsChanged };
}

/**
 * Tekst do pokazania PRZED confirm() nadpisującym lokalny stan. `extraVariantsLost`
 * to warianty poza rejestrem (np. niezapisany draft w panelu Ustawień), które
 * diffAgainstLocal nie widzi, bo liczy tylko ZAPISANY rejestr.
 */
export function describeCatalogDiff(diff: RemoteCatalogDiff, extraVariantsLost = 0): string {
  const parts: string[] = [];
  if (diff.pricesChanged > 0) parts.push(`${diff.pricesChanged} cen zmieni wartość`);
  if (diff.variantsChanged > 0) parts.push(`${diff.variantsChanged} wariantów zmieni treść`);
  const removed = diff.variantsRemoved + extraVariantsLost;
  if (removed > 0) parts.push(`${removed} wariantów zostanie USUNIĘTYCH (nie istnieją w arkuszu)`);
  if (parts.length === 0) {
    return "Brak wykrytych różnic — lokalny stan wygląda zgodny z arkuszem.";
  }
  return parts.join(", ") + ".";
}

export interface CatalogSafetyInfo {
  /** Liczba non-tombstone kluczy w odpowiedzi arkusza. */
  remoteCount: number;
  /** Liczba non-tombstone kluczy z ostatniego udanego apply (podstawa progu). */
  prevCount: number;
  /** Zaokrąglony procentowy ubytek względem prevCount (0–100). */
  dropPercent: number;
}

export interface ApplyResult {
  ok: boolean;
  revision?: number;
  message?: string;
  /** true = GAS odpowiedział "locked" (ktoś inny właśnie zapisuje) — stan przejściowy. */
  locked?: boolean;
  /**
   * true = odrzucono progiem bezpieczeństwa (arkusz drastycznie uboższy niż
   * ostatnio zastosowany stan). Ścieżki automatyczne traktują to jak twardą
   * odmowę; ścieżka ręczna może pokazać `safety` i zastosować świadomie
   * (acceptSafetyLoss) — stan lokalny pozostaje nietknięty aż do decyzji.
   */
  belowSafetyThreshold?: boolean;
  safety?: CatalogSafetyInfo;
}

export interface ApplyCatalogOptions {
  /** Ręczne, świadome zastosowanie mimo progu bezpieczeństwa (po potwierdzeniu). */
  acceptSafetyLoss?: boolean;
}

/** Liczy klucze cen pomijając znaczniki trwałego usunięcia (__deleted__). */
function countNonTombstoneKeys(prices: Record<string, unknown>): number {
  let n = 0;
  for (const key of Object.keys(prices)) {
    if (!isTombstoneKey(key)) n++;
  }
  return n;
}

const LOCKED_MESSAGE =
  "Ktoś właśnie zapisuje cennik na innym stanowisku. Odczekaj chwilę i spróbuj ponownie.";

type SnoozeRecord = { revision: number | null; until: number };

function readSnooze(): SnoozeRecord | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(CATALOG_SNOOZE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SnoozeRecord;
    if (!parsed || typeof parsed.until !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function snoozeCatalogReminder(
  remoteRevision: number | null,
  now: number = Date.now()
): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      CATALOG_SNOOZE_STORAGE_KEY,
      JSON.stringify({ revision: remoteRevision, until: now + CATALOG_SNOOZE_MS })
    );
  } catch {
    // ignore
  }
}

export function clearCatalogSnooze(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(CATALOG_SNOOZE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Epoch ms pierwszego wykrycia "behind" albo null, gdy znacznika nie ma. */
export function readBehindSince(): number | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(CATALOG_BEHIND_SINCE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Zapisuje znacznik TYLKO gdy go jeszcze nie ma — nowsza rewizja nie resetuje
 * zegara, bo liczymy czas od MOMENTU, od którego urządzenie wie, że jest w tyle,
 * a nie od ostatniej zmiany w arkuszu.
 */
export function writeBehindSinceIfAbsent(now: number = Date.now()): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (localStorage.getItem(CATALOG_BEHIND_SINCE_STORAGE_KEY)) return;
    localStorage.setItem(CATALOG_BEHIND_SINCE_STORAGE_KEY, String(now));
  } catch {
    // ignore
  }
}

export function clearBehindSince(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(CATALOG_BEHIND_SINCE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

type AutoApplyAttempt = { revision: number | null; at: number };

function readAutoApplyAttempt(): AutoApplyAttempt | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(CATALOG_AUTOAPPLY_ATTEMPT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AutoApplyAttempt;
    if (!parsed || typeof parsed.at !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeAutoApplyAttempt(revision: number | null, at: number): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(CATALOG_AUTOAPPLY_ATTEMPT_STORAGE_KEY, JSON.stringify({ revision, at }));
  } catch {
    // ignore
  }
}

export function clearAutoApplyAttempt(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(CATALOG_AUTOAPPLY_ATTEMPT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Blokuje ponowne pobranie getState dla tej samej rewizji częściej niż raz na
 * AUTO_APPLY_RETRY_GAP_MS. Inna (nowsza) rewizja arkusza zawsze odblokowuje.
 */
function isAutoApplyAttemptThrottled(remoteRevision: number | null, now: number): boolean {
  const rec = readAutoApplyAttempt();
  if (!rec) return false;
  if (rec.revision !== remoteRevision) return false;
  return now - rec.at < AUTO_APPLY_RETRY_GAP_MS;
}

/**
 * Czy aktywna trasa to panel Ustawień (#/ustawienia). Auto-zastosowanie 72 h
 * pomija ten przypadek, żeby nie podmieniać katalogu pod ręką edytującej osoby.
 * firstRun tego warunku nie ma (świeży profil nie ma czego edytować).
 */
function isSettingsRouteActive(): boolean {
  try {
    if (typeof window === "undefined" || !window.location) return false;
    const hash = window.location.hash || "";
    const path = (hash.startsWith("#/") ? hash.slice(2) : "").replace(/^\/+/, "").split(/[?#]/)[0];
    return path === "ustawienia";
  } catch {
    return false;
  }
}

/**
 * Czy pokazać przypomnienie. "Za chwilę" wycisza WYŁĄCZNIE tę rewizję i tylko
 * na CATALOG_SNOOZE_MS — nowsza rewizja albo upływ czasu przywraca banner, żeby
 * nikt nie został na starych cenach dlatego, że raz kliknął "później".
 */
export function shouldShowReminder(
  status: CatalogStatus,
  now: number = Date.now(),
  snooze: SnoozeRecord | null = readSnooze()
): boolean {
  if (status.state !== "behind") return false;
  if (!snooze) return true;
  if (snooze.revision !== status.remoteRevision) return true;
  return now >= snooze.until;
}

export async function checkCatalogRevision(): Promise<CatalogStatus> {
  const appliedRevision = readAppliedRevision();
  const remoteRevision = await fetchCatalogRevision();
  return {
    state: compareRevision(appliedRevision, remoteRevision),
    appliedRevision,
    remoteRevision,
    dirty: isConfigDirty(),
  };
}

/**
 * Zapisuje pobrany katalog do wszystkich warstw odczytu: localStorage (źródło
 * prawdy klienta), IndexedDB + cache w RAM (przez reconcilePriceStore), rejestr
 * podgrup i etykiet. Świadomie nie dotyka DOM ani koszyka.
 *
 * Wydzielone z applyRemoteCatalog(), żeby dało się testować bez sieci.
 */
export async function applyCatalogState(
  remote: RemoteCatalogState,
  options: ApplyCatalogOptions = {}
): Promise<ApplyResult> {
  if (!remote || typeof remote !== "object") {
    return { ok: false, message: "Pusta odpowiedź GAS." };
  }

  const remotePrices = remote.prices ?? {};
  if (Object.keys(remotePrices).length === 0) {
    return { ok: false, message: "Arkusz nie zwrócił cen — nic nie zmieniono." };
  }

  // Próg bezpieczeństwa: arkusz zwracający drastycznie mniej pozycji niż
  // ostatnio UDANIE zastosowano to najpewniej częściowa/uszkodzona odpowiedź.
  // Nowa ścieżka scalenia (baza fabryczna) KASUJE lokalne klucze spoza arkusza,
  // więc taka odpowiedź mogłaby wymazać dane — odrzucamy ZANIM cokolwiek
  // ruszymy. Podstawą jest trwały licznik z ostatniego apply; jego brak
  // (pierwsze uruchomienie) wyłącza próg, zostaje tylko guard „0 kluczy".
  const remoteCount = countNonTombstoneKeys(remotePrices);
  const prevCount = readAppliedPriceCount();
  if (prevCount !== null && prevCount > 0) {
    const minRequired = Math.floor(prevCount * 0.5);
    if (remoteCount < minRequired && !options.acceptSafetyLoss) {
      const dropPercent = Math.round((1 - remoteCount / prevCount) * 100);
      return {
        ok: false,
        belowSafetyThreshold: true,
        safety: { remoteCount, prevCount, dropPercent },
        message:
          `Arkusz zwrócił ${remoteCount} pozycji cennika, a ostatnio zastosowano ${prevCount} ` +
          `(ubytek ~${dropPercent}%). To wygląda na niepełną odpowiedź — nic nie zmieniono.`,
      };
    }
  }

  // Scalenie na bazie PRISTINE fabryki (nie lokalnej mapy): arkusz wygrywa
  // KLUCZ PO KLUCZU, fabryka wypełnia luki (ceny kategorii nieobecnych w
  // arkuszu się nie zerują), a klucz lokalny spoza arkusza i spoza fabryki
  // znika — tak usunięcie zrobione na innym stanowisku propaguje się tutaj.
  // Klucz FABRYCZNY nieobecny w arkuszu przetrwa (wraca z fabryki), dlatego
  // trwałe usunięcie pozycji fabrycznej wymaga znacznika __deleted__.
  // Po scaleniu wycinamy otombstonowane oryginały; same znaczniki zostają, więc
  // usunięcie przetrwa kolejny zapis do arkusza.
  const prices: Record<string, number | null> = stripTombstonedOriginals({
    ...getFactoryDefaultPricesMap(),
    ...remotePrices,
  });

  // Dopłaty globalne dodane lokalnie, a jeszcze nie zsynchronizowane z arkuszem
  // (surchargeDrafts = jedyne źródło prawdy o niezapisanych dopłatach), MUSZĄ
  // przetrwać scalenie: inaczej ręczne „Pobierz ceny z arkusza" po cichu gubiło
  // definicję i zostawiało osieroconą stawkę. Zachowujemy WYŁĄCZNIE te, których
  // arkusz jeszcze nie zna — dopłata usunięta na innym stanowisku nie trafia do
  // draftów, więc nadal poprawnie znika (propagacja usunięć, D-214).
  const remoteVariantKeys = new Set(remote.variants.map((v) => v.key));
  const unsyncedSurchargeDrafts = getSurchargeDrafts().filter(
    (d) => !remoteVariantKeys.has(d.variant.key)
  );
  // Stawka musi wrócić do mapy cen PRZED setPrice/reconcile — bez niej
  // getSurchargeDefinitions rozwiązałoby dopłatę jako +0% (resolveStoredPrice).
  for (const d of unsyncedSurchargeDrafts) {
    prices[surchargeRateKey(d.id)] = d.percent;
  }
  const preservedVariants = unsyncedSurchargeDrafts.map((d) => d.variant);
  const finalVariants =
    preservedVariants.length > 0 ? [...remote.variants, ...preservedVariants] : remote.variants;

  const finalKeys = new Set(Object.keys(prices));
  // Klucze poprzedniej lokalnej mapy — podstawa bezpiecznego przycięcia etykiet.
  const priorKeys = new Set(Object.keys(getDefaultPricesMap()));

  // D-252: stan lokalny sprzed nałożenia arkusza (podstawa „niezapisanej zmiany podgrupy”).
  const variantsBeforeApply = getVariantDefinitions();
  const hadUnsavedLocalChanges = isConfigDirty();
  const describedCategoryIds = new Set(ADD_ITEM_CATEGORIES.map((c) => c.categoryId));

  withConfigDirtySuppressed(() => {
    setPrice("defaultPrices", prices);

    // Etykiety: usuń WYŁĄCZNIE te, których klucz BYŁ w poprzedniej lokalnej mapie
    // i zniknął z finalnej (realne usunięcie zbłąkanej pozycji). Etykiety kluczy,
    // których nigdy nie było w defaultPrices (np. progi zaproszeń syntetyzowane z
    // zaproszeniaKreda.formats w loadPrices), zostają nietknięte — inaczej nazwa
    // nadana przez klientkę przepadłaby. Na końcu domerguj etykiety wariantów.
    const prunedLabels: Record<string, string> = {};
    for (const [key, label] of Object.entries(getPriceLabels())) {
      const dropped = priorKeys.has(key) && !finalKeys.has(key);
      if (!dropped) prunedLabels[key] = label;
    }

    if (finalVariants.length > 0) {
      setVariantDefinitions(finalVariants);
      setPriceSubgroups(
        mergeRemoteSubgroupsIntoRegistry(getPriceSubgroups(), finalVariants, {
          categoryIds: describedCategoryIds,
          localVariants: variantsBeforeApply,
          localDirty: hadUnsavedLocalChanges,
        })
      );
      setPriceLabels({ ...prunedLabels, ...variantsToPriceLabels(finalVariants) });
    } else {
      setPriceLabels(prunedLabels);
    }
  });

  await reconcilePriceStore(prices);

  if (remote.catalogRevision !== null) {
    writeAppliedRevision(remote.catalogRevision);
  }
  writeAppliedUpdatedAt(remote.catalogUpdatedAt);
  // Trwały licznik dla progu bezpieczeństwa następnego pull.
  writeAppliedPriceCount(countNonTombstoneKeys(prices));
  clearCatalogSnooze();
  clearBehindSince();
  clearAutoApplyAttempt();

  return { ok: true, revision: remote.catalogRevision ?? undefined };
}

export interface EnsureRevisionResult {
  /** true = rewizja znana, zapis może iść dalej. */
  ok: boolean;
  revision: number | null;
  /** true = w ramach ustalania rewizji pobrano i zastosowano katalog z arkusza. */
  applied: boolean;
  message?: string;
}

/**
 * Gwarantuje, że klient zna rewizję, na której opiera swój katalog — bez tego
 * nie wolno wysłać catalog.save, bo baseRevision byłby zgadywany, a zgadnięty
 * baseRevision to nadpisanie cudzej pracy.
 *
 * Gdy rewizji brak (pierwszy zapis po wdrożeniu, wyczyszczony localStorage,
 * świeżo zaimportowana konfiguracja):
 *  - z lokalnymi niezapisanymi zmianami → pyta WYŁĄCZNIE o tanią rewizję
 *    (getRevision), nigdy o pełny katalog (getState): apply i tak zostałby
 *    odrzucony przez dirty flag, więc ściąganie całego katalogu byłoby
 *    zbędnym ryzykiem sieciowym i dla danych. Sama liczba rewizji odblokowuje
 *    kolejne "Zapisz cennik" bez dotykania cen/wariantów klientki,
 *  - bez lokalnych niezapisanych zmian → pobiera getState i stosuje go, więc
 *    kolejny zapis wystartuje ze znanego, prawdziwego stanu arkusza.
 *
 * W obu przypadkach TEN zapis jest blokowany (ok: false). To celowe: dopiero
 * kolejne kliknięcie "Zapisz cennik" na już znanej rewizji może coś wysłać.
 */
export async function ensureAppliedRevision(): Promise<EnsureRevisionResult> {
  const applied = readAppliedRevision();
  if (applied !== null) {
    return { ok: true, revision: applied, applied: false };
  }

  if (isConfigDirty()) {
    const revision = await fetchCatalogRevision();
    if (revision === null) {
      return {
        ok: false,
        revision: null,
        applied: false,
        message: "Nie udało się połączyć z arkuszem, żeby ustalić wersję cennika.",
      };
    }

    writeAppliedRevision(revision);
    return {
      ok: false,
      revision,
      applied: false,
      message:
        `Ustalono wersję cennika w arkuszu (${revision}). Twoje lokalne zmiany są nienaruszone — ` +
        "kliknij „Zapisz cennik” ponownie, aby je zapisać.",
    };
  }

  const fetched = await fetchStateFromAppsScript();
  if (!fetched.ok) {
    return {
      ok: false,
      revision: null,
      applied: false,
      message: fetched.locked
        ? LOCKED_MESSAGE
        : "Nie udało się połączyć z arkuszem, żeby ustalić wersję cennika.",
    };
  }
  const remote = fetched.state;

  if (remote.catalogRevision === null) {
    return {
      ok: false,
      revision: null,
      applied: false,
      message: "Arkusz nie zwraca wersji cennika — wymagana aktualizacja Apps Script.",
    };
  }

  const result = await applyCatalogState(remote);
  if (!result.ok) {
    return { ok: false, revision: remote.catalogRevision, applied: false, message: result.message };
  }

  broadcastCatalog({ type: "catalog-applied", revision: result.revision ?? null });

  return {
    ok: false,
    revision: remote.catalogRevision,
    applied: true,
    message:
      `Pobrano aktualny cennik z arkusza (wersja ${remote.catalogRevision}). ` +
      "Sprawdź swoje zmiany i kliknij „Zapisz cennik” ponownie.",
  };
}

/**
 * Pełne "Odśwież ceny": pobiera katalog z GAS i stosuje go lokalnie.
 *
 * `force` jest wymagane, gdy istnieją lokalne niezapisane zmiany — bez niego
 * funkcja odmawia, żeby nie skasować cudzej pracy bez potwierdzenia.
 */
export async function applyRemoteCatalog(
  force = false,
  options: ApplyCatalogOptions = {}
): Promise<ApplyResult> {
  if (isConfigDirty() && !force) {
    return {
      ok: false,
      message: "Masz lokalne niezapisane zmiany — pobranie cennika je nadpisze.",
    };
  }

  const fetched = await fetchStateFromAppsScript();
  if (!fetched.ok) {
    return fetched.locked
      ? { ok: false, locked: true, message: LOCKED_MESSAGE }
      : { ok: false, message: "Brak połączenia z arkuszem — spróbuj ponownie." };
  }

  // Ścieżka ręczna: przy progu bezpieczeństwa NIE blokujemy twardo — zwracamy
  // belowSafetyThreshold + safety, żeby UI pokazał potwierdzenie z procentem
  // ubytku i mógł ponowić z acceptSafetyLoss. Stan lokalny do tego czasu
  // nietknięty (applyCatalogState odrzucił przed jakąkolwiek mutacją).
  const result = await applyCatalogState(fetched.state, options);
  if (result.ok) broadcastCatalog({ type: "catalog-applied", revision: result.revision ?? null });
  return result;
}

export interface AutoApplyInput {
  /** Epoch ms pierwszego "behind"; null gdy znacznika brak. */
  behindSince: number | null;
  now: number;
  /** Lokalne niezapisane zmiany — nigdy nie nadpisuj ich w tle. */
  dirty: boolean;
  /** Ile ZAPISANYCH wariantów zniknęłoby po zastosowaniu (diffAgainstLocal). */
  variantsRemoved: number;
  /** Urządzenie nigdy nie znało rewizji (appliedRevision === null). */
  firstRun?: boolean;
}

/**
 * Czysta decyzja: czy wolno zastosować katalog w tle, bez kliknięcia.
 *
 *  - dirty albo variantsRemoved > 0 → NIGDY (ryzyko utraty cudzej pracy),
 *  - firstRun (urządzenie nigdy nie znało rewizji, np. incognito) → od razu,
 *    bez czekania 72 h: to nie rozjazd z arkuszem, tylko brak znanego stanu,
 *  - w pozostałych przypadkach dopiero po AUTO_APPLY_AFTER_MS od behindSince.
 */
export function shouldAutoApply({
  behindSince,
  now,
  dirty,
  variantsRemoved,
  firstRun = false,
}: AutoApplyInput): boolean {
  if (dirty) return false;
  if (variantsRemoved > 0) return false;
  if (firstRun) return true;
  if (behindSince === null) return false;
  return now - behindSince >= AUTO_APPLY_AFTER_MS;
}

export interface AutoApplyResult {
  applied: boolean;
  revision: number | null;
  /** true = zastosowano (lub próbowano) w trybie firstRun — sterowanie UI
   *  (firstRun: brak toastu i banera; 72 h: dyskretny toast). */
  firstRun: boolean;
}

// Jedna współdzielona obietnica: watcher, bootstrap startowy i reakcja na
// komunikat z innej karty mogą trafić tu niemal równocześnie. Trzymamy ją aż do
// rozwiązania (NIE czyścimy przed resolve), żeby pobrać getState dokładnie raz.
let autoApplyInFlight: Promise<AutoApplyResult> | null = null;

/**
 * Jeśli warunki pozwalają, pobiera i stosuje katalog w tle (ta sama ścieżka co
 * ręczne "Odśwież ceny": applyCatalogState + broadcast catalog-applied).
 * Idempotentna i odporna na wyścig — równoległe wywołania dzielą jedną obietnicę.
 */
export function maybeAutoApplyCatalog(
  status: CatalogStatus,
  now: number = Date.now()
): Promise<AutoApplyResult> {
  if (autoApplyInFlight) return autoApplyInFlight;
  autoApplyInFlight = runAutoApply(status, now).finally(() => {
    autoApplyInFlight = null;
  });
  return autoApplyInFlight;
}

async function runAutoApply(status: CatalogStatus, now: number): Promise<AutoApplyResult> {
  if (status.state !== "behind") return { applied: false, revision: null, firstRun: false };

  // Czytamy rewizję na świeżo: między zbudowaniem `status` a tym wywołaniem inny
  // wyzwalacz (bootstrap, inna karta) mógł już zastosować katalog. Jeśli rewizja
  // jest znana i równa arkuszowej, nie ma czego stosować — chroni przed podwójnym
  // pobraniem przy nieaktualnym, "firstRun" wyglądającym statusie.
  const currentApplied = readAppliedRevision();
  const firstRun = currentApplied === null;
  if (!firstRun && status.remoteRevision !== null && currentApplied === status.remoteRevision) {
    return { applied: false, revision: currentApplied, firstRun: false };
  }
  const behindSince = readBehindSince();

  // Tania bramka PRZED siecią: dirty wyklucza zawsze; poza firstRun czekamy na
  // upływ 72 h i pomijamy edycję w Ustawieniach — żeby nie ściągać całego
  // katalogu co 90 s, gdy i tak nie wolno go zastosować.
  if (status.dirty) return { applied: false, revision: status.remoteRevision, firstRun };
  if (!firstRun) {
    if (behindSince === null || now - behindSince < AUTO_APPLY_AFTER_MS) {
      return { applied: false, revision: status.remoteRevision, firstRun: false };
    }
    if (isSettingsRouteActive()) {
      return { applied: false, revision: status.remoteRevision, firstRun: false };
    }
  }
  // Limit ponawiania dotyczy OBU ścieżek (72 h i firstRun): pierwsza próba zawsze
  // przechodzi (brak zapisu), nowsza rewizja odblokowuje, ponowienie dopiero po
  // AUTO_APPLY_RETRY_GAP_MS. Bez tego firstRun zablokowany przez variantsRemoved
  // pobierałby getState przy każdym pollingu.
  if (isAutoApplyAttemptThrottled(status.remoteRevision, now)) {
    return { applied: false, revision: status.remoteRevision, firstRun };
  }

  const fetched = await fetchStateFromAppsScript();
  if (!fetched.ok) return { applied: false, revision: status.remoteRevision, firstRun };

  const diff = diffAgainstLocal(fetched.state);
  if (
    !shouldAutoApply({
      behindSince,
      now,
      dirty: status.dirty,
      variantsRemoved: diff.variantsRemoved,
      firstRun,
    })
  ) {
    // Zapamiętaj nieudaną próbę (OBIE ścieżki), żeby nie pobierać getState co
    // poll — ponowienie dopiero po AUTO_APPLY_RETRY_GAP_MS / nowszej rewizji.
    writeAutoApplyAttempt(fetched.state.catalogRevision, now);
    return { applied: false, revision: fetched.state.catalogRevision, firstRun };
  }

  const result = await applyCatalogState(fetched.state);
  if (!result.ok) return { applied: false, revision: fetched.state.catalogRevision, firstRun };

  broadcastCatalog({ type: "catalog-applied", revision: result.revision ?? null });
  return { applied: true, revision: result.revision ?? null, firstRun };
}

/**
 * Flaga jednorazowego samoleczenia. Po jego udanym wykonaniu stanowisko już
 * nigdy go nie powtarza (chyba że ktoś wyczyści localStorage). Wersjonowana w
 * nazwie, żeby ewentualna kolejna fala czyszczenia mogła użyć nowej flagi.
 */
export const CATALOG_CLEANUP_FLAG_KEY = "razdwa_catalog_cleanup_v1";

function isOneShotCleanupDone(): boolean {
  try {
    if (typeof localStorage === "undefined") return true; // brak storage = nie próbuj
    return localStorage.getItem(CATALOG_CLEANUP_FLAG_KEY) === "1";
  } catch {
    return true;
  }
}

function markOneShotCleanupDone(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(CATALOG_CLEANUP_FLAG_KEY, "1");
  } catch {
    // ignore
  }
}

export interface OneShotCleanupResult {
  cleaned: boolean;
}

/**
 * Jednorazowe samoleczenie dla stanowisk, które mają JUŻ aktualną rewizję, ale
 * trzymają lokalne klucze nieobecne w arkuszu (usunięte na innym stanowisku
 * jeszcze przed tym wdrożeniem). Przy zgodnej rewizji watcher nic nie pobiera,
 * więc zbłąkane klucze zostałyby na zawsze. Tu pobieramy katalog i stosujemy go
 * nową ścieżką (baza fabryczna + arkusz), przez co znikają.
 *
 * Działa WYŁĄCZNIE, gdy:
 *  - flaga jeszcze nie ustawiona,
 *  - brak lokalnych niezapisanych zmian (dirty → nic nie rób i NIE ustawiaj
 *    flagi; spróbuj przy następnym starcie),
 *  - trasa to nie #/ustawienia (nie podmieniaj katalogu pod ręką edytującej),
 *  - stan względem arkusza to „current" (behind obsługuje watcher/auto-apply),
 *  - przechodzi próg bezpieczeństwa (inaczej applyCatalogState odmówi i nie
 *    ustawiamy flagi — ponowienie przy następnym starcie / nowszej rewizji).
 * Cicho (bez toastu), te same zabezpieczenia co auto-apply (throttle getState).
 */
export async function maybeRunOneShotCleanup(
  now: number = Date.now()
): Promise<OneShotCleanupResult> {
  if (isOneShotCleanupDone()) return { cleaned: false };
  if (isConfigDirty()) return { cleaned: false };
  if (isSettingsRouteActive()) return { cleaned: false };

  let status: CatalogStatus;
  try {
    status = await checkCatalogRevision();
  } catch {
    return { cleaned: false };
  }
  if (status.state !== "current") return { cleaned: false };
  if (status.dirty) return { cleaned: false };
  if (isAutoApplyAttemptThrottled(status.remoteRevision, now)) return { cleaned: false };

  const fetched = await fetchStateFromAppsScript();
  if (!fetched.ok) {
    writeAutoApplyAttempt(status.remoteRevision, now);
    return { cleaned: false };
  }

  const result = await applyCatalogState(fetched.state);
  if (!result.ok) {
    // Poniżej progu / pusty arkusz: nie ustawiamy flagi — ścieżka automatyczna
    // nie dotyka stanu lokalnego, a użytkownik i tak zobaczy różnicę przy
    // ręcznym „Odśwież cennik" (tam jest potwierdzenie z procentem ubytku).
    writeAutoApplyAttempt(fetched.state.catalogRevision, now);
    return { cleaned: false };
  }

  markOneShotCleanupDone();
  broadcastCatalog({ type: "catalog-applied", revision: result.revision ?? null });
  return { cleaned: true };
}

// ── BroadcastChannel: tylko karty TEGO SAMEGO originu ───────────────────────
// To oszczędność zapytań w obrębie jednej przeglądarki, NIE synchronizacja
// między urządzeniami — tę zapewnia wyłącznie odpytywanie GAS.

export type CatalogBroadcast =
  | { type: "catalog-behind"; revision: number | null }
  | { type: "catalog-applied"; revision: number | null };

let _channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!_channel) {
    try {
      _channel = new BroadcastChannel(CATALOG_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return _channel;
}

export function broadcastCatalog(message: CatalogBroadcast): void {
  try {
    getChannel()?.postMessage(message);
  } catch {
    // ignore
  }
}

export interface WatcherHandlers {
  /** Wykryto inną rewizję w arkuszu — pokaż przypomnienie. */
  onBehind: (status: CatalogStatus) => void;
  /** Katalog zgodny albo właśnie zastosowany — schowaj przypomnienie. */
  onCurrent?: (status: CatalogStatus) => void;
  /** Katalog zastosowany automatycznie w tle — schowaj baner; danych klienta nie
   *  ruszamy. result.firstRun steruje komunikatem (firstRun: cicho; 72 h: toast). */
  onAutoApplied?: (status: CatalogStatus, result: AutoApplyResult) => void;
}

/**
 * Uruchamia wykrywanie: start, visibilitychange na widoczną, online,
 * co CATALOG_POLL_INTERVAL_MS przy widocznej karcie, plus komunikaty z innych
 * kart. Zwraca funkcję zatrzymującą.
 */
export function startCatalogWatcher(handlers: WatcherHandlers): () => void {
  let stopped = false;
  let lastCheck = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  const isVisible = () => typeof document === "undefined" || document.visibilityState !== "hidden";

  const check = async (reason: string): Promise<void> => {
    if (stopped) return;
    const now = Date.now();
    if (now - lastCheck < CATALOG_MIN_POLL_GAP_MS) return;
    lastCheck = now;

    try {
      const status = await checkCatalogRevision();
      if (stopped) return;

      if (status.state === "behind") {
        writeBehindSinceIfAbsent(now);
        broadcastCatalog({ type: "catalog-behind", revision: status.remoteRevision });

        const auto = await maybeAutoApplyCatalog(status, now);
        if (stopped) return;
        if (auto.applied) {
          handlers.onAutoApplied?.(
            {
              state: "current",
              appliedRevision: readAppliedRevision(),
              remoteRevision: auto.revision,
              dirty: false,
            },
            auto
          );
          return;
        }

        if (shouldShowReminder(status)) handlers.onBehind(status);
        return;
      }
      if (status.state === "current") {
        clearBehindSince();
        handlers.onCurrent?.(status);
      }
    } catch (err) {
      console.warn(`[catalogSync] sprawdzenie rewizji (${reason}) nie powiodło się:`, err);
    }
  };

  const onVisibility = () => {
    if (isVisible()) void check("visibilitychange");
  };
  const onOnline = () => void check("online");

  const onMessage = (event: MessageEvent<CatalogBroadcast>) => {
    const data = event?.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "catalog-applied") {
      clearBehindSince();
      handlers.onCurrent?.({
        state: "current",
        appliedRevision: readAppliedRevision(),
        remoteRevision: data.revision,
        dirty: isConfigDirty(),
      });
      return;
    }
    if (data.type === "catalog-behind") {
      const status: CatalogStatus = {
        state: "behind",
        appliedRevision: readAppliedRevision(),
        remoteRevision: data.revision,
        dirty: isConfigDirty(),
      };
      if (compareRevision(status.appliedRevision, data.revision) === "behind") {
        writeBehindSinceIfAbsent();
        if (shouldShowReminder(status)) handlers.onBehind(status);
      }
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibility);
  }
  if (typeof window !== "undefined") {
    window.addEventListener("online", onOnline);
  }
  getChannel()?.addEventListener("message", onMessage as EventListener);

  timer = setInterval(() => {
    if (isVisible()) void check("interval");
  }, CATALOG_POLL_INTERVAL_MS);

  void check("startup");

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibility);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("online", onOnline);
    }
    getChannel()?.removeEventListener("message", onMessage as EventListener);
  };
}
