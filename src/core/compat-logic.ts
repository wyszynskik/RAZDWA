import {
  getPRICE,
  getFormatToleranceMm,
  getFoldPrice,
  resolveCadScanRate,
  getBIZ,
  pickTier,
  appendStoredAdjacentRanges,
  isStoredPriceTombstoned,
  resolveStoredPrice,
  resolveStoredPriceOrNull,
  resolveOptionalRate,
  resolveZadruk25Rate,
  money,
  mergeStoredQuantityTable,
} from "./compat";
import { getPrice } from "../services/priceService";
import { getCombinedCadBase, getCombinedCadPrice } from "./dynamicCadFormats";

/** Returns a storage-range suffix: "1-5" or "5000+" (sentinel to > 50000). */
function tierRange(from: number, to: number): string {
  return to > 50000 ? `${from}+` : `${from}-${to}`;
}

/**
 * Resolves price: stored value wins over hard-coded default.
 * Delegates to resolveStoredPrice so IDB-cached overrides (the primary
 * storage since the price-cache migration) are honored, not just the
 * legacy localStorage fallback.
 */
function storedPrice(key: string, defaultUnit: number): number {
  return resolveStoredPrice(key, defaultUnit);
}

/**
 * Wynik druku A4/A3. Pola `null` = brak ceny (D-102: „—" i blokada koszyka);
 * zdarza się tylko, gdy ✕ usunęło WSZYSTKIE zakresy danego trybu×formatu.
 */
export interface SimplePrintResult {
  unitPrice: number | null;
  printTotal: number | null;
  emailTotal: number;
  inkTotal: number;
  grandTotal: number | null;
}

/** A4/A3 Print calculation logic */
export function calculateSimplePrint(options: {
  mode: "bw" | "color";
  format: "A4" | "A3";
  pages: number;
  email: boolean;
  ink25: boolean;
  ink25Qty: number;
}): SimplePrintResult {
  const PRICE = getPRICE();
  if (options.pages <= 0) {
    return {
      unitPrice: 0,
      printTotal: 0,
      emailTotal: options.email ? PRICE.email_price : 0,
      inkTotal: 0,
      grandTotal: options.email ? PRICE.email_price : 0,
    };
  }
  const factoryTiers = (PRICE.print as any)[options.mode][options.format];

  // Map to storage key: druk-{bw|kolor}-{a4|a3}-{range}
  const modeKey = options.mode === "bw" ? "bw" : "kolor";
  const fmtKey = options.format.toLowerCase();

  // Część B (prompt 17): nowy zakres dopisany w Ustawieniach (klucz
  // druk-{tryb}-{format}-{od}-{do} | -{od}+) wchodzi do tablicy zakresów, o ile
  // nie nachodzi na żywy zakres. Bez dopisanych kluczy `allTiers` to dokładnie
  // tablica fabryczna.
  const rangePrefix = `druk-${modeKey}-${fmtKey}`;
  const toRange = (t: { from: number; to: number; unit: number }) => ({
    min: t.from,
    max: t.to > 50000 ? null : t.to,
    price: t.unit,
  });
  const liveRanges = factoryTiers
    .filter((t: any) => !isStoredPriceTombstoned(`${rangePrefix}-${tierRange(t.from, t.to)}`))
    .map(toRange);
  const addedRanges = appendStoredAdjacentRanges(
    rangePrefix,
    factoryTiers.map(toRange),
    liveRanges
  ).filter((r) => !liveRanges.some((l: any) => l.min === r.min && l.max === r.max));
  const allTiers = [
    ...factoryTiers,
    ...addedRanges.map((r) => ({ from: r.min, to: r.max ?? 999999, unit: r.price })),
  ];

  // D-224: zakres z trwałym usunięciem (znacznik __deleted__) wypada z tabeli.
  // Gdy cokolwiek usunięto, ilość spoza pozostałych zakresów liczy się z
  // sąsiedniego zakresu — następny wyższy, a gdy go brak ostatni niższy (ta
  // sama reguła co findSimpleTier w pozostałych kategoriach zakresowych).
  // Bez nagrobka ścieżka jest identyczna jak dotąd (pickTier).
  const tiers = allTiers.filter(
    (t: any) =>
      !isStoredPriceTombstoned(
        `druk-${modeKey}-${options.format.toLowerCase()}-${tierRange(t.from, t.to)}`
      )
  );
  let tier = pickTier(tiers, options.pages);
  if (!tier && (tiers.length !== allTiers.length || addedRanges.length > 0) && tiers.length > 0) {
    const sorted = [...tiers].sort((a: any, b: any) => a.from - b.from);
    tier = sorted.find((t: any) => t.from >= options.pages) ?? sorted[sorted.length - 1];
  }
  // Wszystkie zakresy trybu×formatu usunięte (✕): brak ceny zamiast wyjątku,
  // żeby widok pokazał „—" i zablokował koszyk, a reszta formularza liczyła dalej.
  if (!tier) {
    return { unitPrice: null, printTotal: null, emailTotal: 0, inkTotal: 0, grandTotal: null };
  }

  const printStorageKey = `druk-${modeKey}-${fmtKey}-${tierRange(tier.from, tier.to)}`;
  const unitPrice = storedPrice(printStorageKey, tier.unit);
  // D-232: ✕ zadruku = opcja niedostępna, nic nie dolicza (jedno źródło dla 3 widoków).
  const surchargeFactor = resolveZadruk25Rate();

  const requestedSurchargeQty = Number.isFinite(options.ink25Qty)
    ? Math.max(0, options.ink25Qty)
    : 0;
  const surchargeQty = options.ink25 ? Math.min(options.pages, requestedSurchargeQty) : 0;
  const normalQty = Math.max(0, options.pages - surchargeQty);

  const surchargeUnitPrice = unitPrice * (1 + surchargeFactor);
  const normalTotal = normalQty * unitPrice;
  const surchargePagesTotal = surchargeQty * surchargeUnitPrice;
  const total = normalTotal + surchargePagesTotal;

  let emailItemTotal = 0;
  if (options.email) {
    // D-231: e-mail z ✕ = opcja niedostępna, nic nie dolicza.
    emailItemTotal = resolveOptionalRate("druk-email", PRICE.email_price);
  }

  let inkItemTotal = 0;
  if (options.ink25) {
    inkItemTotal = surchargeQty * (surchargeUnitPrice - unitPrice);
  }

  return {
    unitPrice,
    printTotal: total,
    emailTotal: emailItemTotal,
    inkTotal: inkItemTotal,
    grandTotal: total + emailItemTotal,
  };
}

/** A4/A3 Scan calculation logic */
export function calculateSimpleScan(options: { type: "auto" | "manual"; pages: number }) {
  if (options.pages <= 0) return { unitPrice: 0, total: 0 };
  const allTiers = (getPRICE().scan as any)[options.type];
  // Map to storage key: skan-{auto|reczne}-{range}
  const scanTypeKey = options.type === "auto" ? "auto" : "reczne";
  const scanKey = (t: { from: number; to: number }) =>
    `skan-${scanTypeKey}-${tierRange(t.from, t.to)}`;
  // D-231 (model D-224): zakres z ✕ wypada z tabeli; ilość spoza pozostałych
  // zakresów liczy się z sąsiedniego — następny wyższy, a gdy go brak ostatni
  // niższy. Wszystkie zakresy usunięte → brak ceny skanowania (0; widok „—").
  // Bez nagrobka ścieżka identyczna jak dotąd (pickTier).
  const tiers = allTiers.filter((t: any) => !isStoredPriceTombstoned(scanKey(t)));
  if (tiers.length === 0 && allTiers.length > 0) return { unitPrice: 0, total: 0 };
  let tier = pickTier(tiers, options.pages);
  if (!tier && tiers.length !== allTiers.length) {
    const sorted = [...tiers].sort((a: any, b: any) => a.from - b.from);
    tier = sorted.find((t: any) => t.from >= options.pages) ?? sorted[sorted.length - 1];
  }
  if (!tier) throw new Error("Brak progu cenowego dla skanowania.");

  const scanStorageKey = scanKey(tier);
  const unitPrice = storedPrice(scanStorageKey, tier.unit);
  return {
    unitPrice,
    total: options.pages * unitPrice,
  };
}

/** CAD calculation logic */
export function calculateCad(options: {
  mode: "bw" | "color";
  format: string;
  lengthMm: number;
  qty: number;
}) {
  const base = getCombinedCadBase()[options.format];
  if (!base) throw new Error("Nieznany format CAD.");

  const isFormatowe = Math.abs(options.lengthMm - base.l) <= getFormatToleranceMm();
  let detectedType: "formatowe" | "mb" = isFormatowe ? "formatowe" : "mb";

  const priceMap = getCombinedCadPrice();
  let rate = priceMap[options.mode][detectedType][options.format];
  // Formaty mogą mieć zdefiniowaną tylko jedną ze stawek (np. format typu
  // rolka dodany przez admina ma wyłącznie stawkę mb) — jeśli długość
  // wskazuje na tryb bez stawki, przełącz na ten, który faktycznie ją ma,
  // zamiast wywalać klienta z pustym wynikiem bez wyjaśnienia.
  if (rate == null) {
    const fallbackType: "formatowe" | "mb" = detectedType === "formatowe" ? "mb" : "formatowe";
    const fallbackRate = priceMap[options.mode][fallbackType][options.format];
    if (fallbackRate != null) {
      detectedType = fallbackType;
      rate = fallbackRate;
    }
  }
  if (rate == null) throw new Error("Brak stawki w cenniku dla CAD.");

  // Formaty statyczne mają swoją stawkę pod starym kluczem
  // "druk-cad-{bw|kolor}-{fmt|mb}-{format}" (z historyczną normalizacją
  // "0p"/"1p"/"r1067") — admin mógł już wcześniej nadpisać te stawki przez
  // panel ustawień. Formaty dynamiczne (dodane przez panel) nie mają takiej
  // historii: getCombinedCadPrice() już zwróciło ich aktualną, zapisaną
  // stawkę wprost z defaultPrices.
  const isStaticFormat = Boolean((getPrice("drukCAD.base") as any)?.[options.format]);
  let resolvedRate = rate;
  if (isStaticFormat) {
    const cadModeKey = options.mode === "bw" ? "bw" : "kolor";
    const cadTypeKey = detectedType === "formatowe" ? "fmt" : "mb";
    const cadFmtKey = options.format
      .toLowerCase()
      .replace("0p", "0plus")
      .replace("1p", "1plus")
      .replace("r1067", "mb1067");
    const cadStorageKey = `druk-cad-${cadModeKey}-${cadTypeKey}-${cadFmtKey}`;
    // D-231: stawka z ✕ (rozmiar/mb = pozycja główna) → brak ceny (0; widok „—"),
    // nigdy literał z kodu ani druga stawka tego formatu.
    resolvedRate = resolveStoredPriceOrNull(cadStorageKey, rate) ?? 0;
  }

  let total = 0;
  if (detectedType === "formatowe") {
    total = options.qty * resolvedRate;
  } else {
    const meters = options.lengthMm / 1000;
    total = options.qty * meters * resolvedRate;
  }

  return {
    detectedType,
    rate: resolvedRate,
    total: parseFloat(money(total)),
  };
}

/** Mapping from format key to defaultPrices storage key for folding. */
const FOLD_STORAGE_KEY: Record<string, string> = {
  A0p: "cad-fold-a0plus",
  A0: "cad-fold-a0",
  A1p: "cad-fold-a1plus",
  A1: "cad-fold-a1",
  A2: "cad-fold-a2",
  A3: "cad-fold-a3",
  A3L: "cad-fold-a3l",
};

/** D-231: stawka składania formatu z trwałym ✕ — pozycja niedostępna. */
export function isCadFoldUnavailable(format: string): boolean {
  const key = FOLD_STORAGE_KEY[format];
  return Boolean(key) && isStoredPriceTombstoned(key);
}

/** CAD Folding logic */
export function calculateCadFold(options: { format: string; qty: number }) {
  const defaultUnit = getFoldPrice()[options.format];
  if (defaultUnit == null) throw new Error("Brak stawki składania.");
  const storageKey = FOLD_STORAGE_KEY[options.format];
  // D-231: stawka składania z ✕ → 0 (widok „—"), nie literał z kodu.
  const unit = storageKey ? (resolveStoredPriceOrNull(storageKey, defaultUnit) ?? 0) : defaultUnit;
  return {
    unit,
    total: Math.round(options.qty * unit * 100) / 100,
  };
}

/** WF Scan logic */
export function calculateWfScan(options: { lengthMm: number; qty: number }) {
  const cmRounded = Math.round(options.lengthMm / 10);
  // D-231: skanowanie CAD z ✕ (klucz cad-skanowanie) = opcja niedostępna (stawka 0).
  // D-233: ta sama stawka co w CAD Upload (resolveCadScanRate).
  const unitPrice = cmRounded * resolveCadScanRate();
  return {
    cmRounded,
    unitPrice,
    total: Math.round(options.qty * unitPrice * 100) / 100,
  };
}

export type DeluxeOpt = "uv3d_softtouch" | "uv3d_gold_softtouch";

/**
 * Kanoniczny prefiks klucza cennika dla wizytówek DELUXE — JEDNO źródło dla
 * wyceny (calculateBusinessCards), legendy widoku i pickera w Ustawieniach
 * (getAddablePrefixOptions). DELUXE nie ma wymiaru rozmiaru w cenie: jedna
 * grupa progów ilościowych na opcję. Segment „deluxe_" trzyma konwencję
 * jednotokenową jak „none"/„matt_gloss"/„softtouch"; startsWith nie koliduje z
 * „wizytowki-85x55-…"/„wizytowki-90x50-…" (rozchodzą się zaraz po „wizytowki-").
 */
export function deluxeStoragePrefix(deluxeOpt: DeluxeOpt): string {
  return `wizytowki-deluxe_${deluxeOpt}-`;
}

const DELUXE_NO_PRICE_LABELS: Record<DeluxeOpt, string> = {
  uv3d_softtouch: "DELUXE – UV 3D + SOFTTOUCH",
  uv3d_gold_softtouch: "DELUXE – UV 3D + ZŁOCENIE + SOFTTOUCH",
};

/**
 * Brak jakiejkolwiek ceny dla rodzaju wizytówek (pusta tabela po scaleniu z
 * Ustawieniami) — osobny typ, żeby widok mógł pokazać „—” i zablokować koszyk
 * (D-102) zamiast traktować to jak błąd ilości. Nigdy nie podstawia ceny z
 * innego rodzaju ani rozmiaru.
 */
export class WizytowkiNoPriceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WizytowkiNoPriceError";
  }
}

export function isWizytowkiNoPriceError(err: unknown): err is WizytowkiNoPriceError {
  return err instanceof WizytowkiNoPriceError;
}

/** Business Cards logic */
export function calculateBusinessCards(options: {
  family: "standard" | "deluxe";
  finish?: "mat" | "blysk" | "softtouch";
  size?: "85x55" | "90x50";
  lam?: "noLam" | "lam";
  deluxeOpt?: DeluxeOpt;
  qty: number;
}) {
  if (!Number.isInteger(options.qty) || options.qty < 1) {
    throw new Error("Ilość musi być liczbą całkowitą co najmniej 1.");
  }
  const BIZ = getBIZ();
  let table: any;
  let storagePrefix: string | null = null;
  // Nazwa rodzaju do komunikatu „brak ceny” (po polsku, z rozmiarem dla standard).
  let noPriceLabel = "";
  if (options.family === "deluxe") {
    if (!options.deluxeOpt) {
      throw new Error("Wybierz opcję dla wizytówek DELUXE");
    }
    // DELUXE nie ma seedów w prices.json — ceny żyją wyłącznie w kluczach
    // zapisanych w Ustawieniach (jak puste tabele lam/softtouch). Baza to
    // ewentualny seed (dziś brak), reszta dochodzi z mergeStoredQuantityTable.
    table = BIZ?.cyfrowe?.deluxe?.options?.[options.deluxeOpt]?.prices ?? {};
    storagePrefix = deluxeStoragePrefix(options.deluxeOpt);
    noPriceLabel = DELUXE_NO_PRICE_LABELS[options.deluxeOpt];
  } else {
    const tablesByFinish =
      options.finish === "softtouch" ? BIZ?.cyfrowe?.softtouchPrices : BIZ?.cyfrowe?.standardPrices;
    if (!tablesByFinish || !options.size || !options.lam) {
      throw new Error("Błąd: brak danych cenowych dla wybranej konfiguracji");
    }
    table = tablesByFinish[options.size]?.[options.lam];
    if (options.size) {
      // SoftTouch wymusza lam="lam" (patrz mapowanie w quoteWizytowki), ale to
      // osobny produkt z osobną ceną niż zwykłe Foliowane (matt_gloss) —
      // bez tego rozróżnienia oba dzieliłyby jeden klucz administracyjny i
      // zmiana ceny jednego nadpisywałaby drugi.
      const foliaKey =
        options.finish === "softtouch"
          ? "softtouch"
          : options.lam === "noLam"
            ? "none"
            : "matt_gloss";
      storagePrefix = `wizytowki-${options.size}-${foliaKey}-`;
      const kind =
        foliaKey === "softtouch" ? "SoftTouch" : foliaKey === "none" ? "Standard" : "Foliowane";
      noPriceLabel = `${kind} (${options.size.replace("x", "×")})`;
    }
  }

  if (!table) {
    throw new Error("Błąd: brak tabeli cenowej");
  }

  if (storagePrefix) {
    table = mergeStoredQuantityTable(storagePrefix, table, (key) => {
      const match = key.match(/^(?:.*-)?(\d+)szt$/i);
      return match ? Number.parseInt(match[1], 10) : null;
    });
  }

  const keys = Object.keys(table)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (!keys.length)
    throw new WizytowkiNoPriceError(`Brak ceny dla rodzaju ${noPriceLabel} w cenniku.`);

  const qty = options.qty;

  if (qty <= keys[0]) {
    return { qtyBilled: keys[0], total: Number(table[keys[0]]) };
  }

  const lastKey = keys[keys.length - 1];

  if (qty >= lastKey) {
    const lastPrice = Number(table[lastKey]);
    return { qtyBilled: qty, total: Math.round(qty * (lastPrice / lastKey) * 100) / 100 };
  }

  for (let i = 0; i < keys.length - 1; i++) {
    const lo = keys[i],
      hi = keys[i + 1];
    if (qty <= hi) {
      const loPrice = Number(table[lo]);
      const hiPrice = Number(table[hi]);
      const t = (qty - lo) / (hi - lo);
      return { qtyBilled: qty, total: Math.round((loPrice + t * (hiPrice - loPrice)) * 100) / 100 };
    }
  }

  return { qtyBilled: lastKey, total: Number(table[lastKey]) };
}
