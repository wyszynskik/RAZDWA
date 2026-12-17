import { calculatePrice } from "../core/pricing";
import { PriceTable } from "../core/types";
import { getPrice } from "../services/priceService";
import {
  getInterpolatedPrice,
  isStoredPriceTombstoned,
  mergeStoredNumericTiers,
  overrideTiersWithStoredPrices,
  readStoredPrices,
  resolveStoredPrice,
} from "../core/compat";
import { getWlepkiGroupKeyBase } from "../core/wlepkiWizard";
import { buildTierSuffix, parseTierSuffix } from "../core/variantKeys";
import { getCombinedMaterials, type MaterialDefinition } from "../core/dynamicMaterials";
import { applySurcharges } from "../core/dynamicSurcharges";

/**
 * Wynik wyceny m² — jak CalculationResult, ale basePrice/tierPrice/totalPrice
 * mogą być `null` (brak ceny, D-102 — NIGDY 0 zł) dla DYNAMICZNYCH grup, gdy
 * żądana powierzchnia wypada przed pierwszym progiem albo za ostatnim
 * (patrz resolveDynamicWlepkiM2UnitPrice). Fabryczne grupy zawsze zwracają
 * zwykły CalculationResult (podtyp tego typu — liczby mieszczą się w
 * `number | null`), więc to rozszerzenie niczego im nie zmienia.
 *
 * Jawny, zamknięty kształt (bez indeksu `[key: string]: unknown` po
 * CalculationResult) celowo — żeby `isSztResult()` w widoku mógł bezpiecznie
 * odróżnić ten typ od WlepkiSztResult po obecności pola `tableTitle`.
 */
export interface WlepkiM2Result {
  basePrice: number | null;
  effectiveQuantity: number;
  tierPrice: number | null;
  modifiersTotal: number;
  totalPrice: number | null;
  appliedModifiers: string[];
}

export interface WlepkiCalculation {
  groupId: string;
  area: number;
  modifiers: string[];
  express?: boolean;
  checkedSurchargeIds?: string[];
}

export interface WlepkiSztCalculation {
  tableId: string;
  qty: number;
  express?: boolean;
  checkedSurchargeIds?: string[];
}

export interface WlepkiSztResult {
  tableTitle: string;
  requestedQty: number;
  chargedQty: number;
  /** null (D-102) tylko teoretycznie: tabela dynamiczna bez ani jednego
   *  dodatniego progu dla tej ilości — statyczne tabele mają zawsze cenę
   *  (resolveStoredPrice flooruje do domyślnej). */
  unitPrice: number | null;
  basePrice: number | null;
  modifiersTotal: number;
  totalPrice: number | null;
  appliedModifiers: string[];
}

/** Statyczne grupy m² (3) + dynamicznie dodane z panelu admina. */
export function getWlepkiM2Groups(): MaterialDefinition[] {
  const data = getPrice("wlepkiNaklejki") as any;
  const staticGroups: MaterialDefinition[] = ((data?.groups ?? []) as any[]).map((g) => ({
    id: g.id,
    name: String(g.title ?? g.id),
    tiers: g.tiers ?? [],
  }));
  return getCombinedMaterials("wlepkiM2", staticGroups, resolveWlepkiGroupTiers);
}

/**
 * Statyczne grupy mają swoje progi pod starym kluczem
 * "wlepki-{grupa-z-myślnikami}-{min}-{max}"/"...{min}+" (id z JSON używa
 * podkreśleń, klucz cenowy — myślników). Nowe (dynamicznie dodane) grupy nie
 * mają takiej historii, ich tiers[] to już aktualna, zapisana cena.
 */
export function resolveWlepkiGroupTiers(material: MaterialDefinition): any[] {
  const data = getPrice("wlepkiNaklejki") as any;
  const isStaticGroup = ((data?.groups ?? []) as any[]).some((g) => g.id === material.id);
  if (!isStaticGroup) return material.tiers;
  const storagePrefix = getWlepkiGroupKeyBase(material.id);
  const overridden = overrideTiersWithStoredPrices(storagePrefix, material.tiers);
  return appendStoredAdjacentRanges(storagePrefix, material.tiers, overridden);
}

/**
 * Nowe zakresy m² dopisane w Ustawieniach do grupy fabrycznej (model „sąsiedni
 * zakres", D-224). Dopisujemy tylko poprawne, kanoniczne klucze
 * `{prefiks}-{od}-{do}` / `{prefiks}-{od}+` z dodatnią ceną, bez nagrobka i bez
 * nakładania się na żywy zakres — dzięki temu kwoty istniejących zakresów
 * nigdy się nie zmieniają.
 */
function appendStoredAdjacentRanges(
  storagePrefix: string,
  factoryTiers: Array<{ min: number; max: number | null; price: number }>,
  live: Array<{ min: number; max: number | null; price: number }>
): Array<{ min: number; max: number | null; price: number }> {
  const factoryKeys = new Set(
    factoryTiers.map((t) => `${storagePrefix}-${buildTierSuffix(t.min, t.max)}`)
  );
  const candidates: Array<{ min: number; max: number | null; price: number }> = [];
  for (const [key, value] of Object.entries(readStoredPrices())) {
    if (!key.startsWith(`${storagePrefix}-`) || factoryKeys.has(key)) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    const suffix = key.slice(storagePrefix.length + 1);
    const range = parseTierSuffix(suffix);
    if (!range || range.min < 1 || buildTierSuffix(range.min, range.max) !== suffix) continue;
    if (range.max !== null && range.max <= range.min) continue;
    if (isStoredPriceTombstoned(key)) continue;
    candidates.push({ ...range, price: value });
  }
  if (candidates.length === 0) return live;

  const accepted = [...live];
  const overlaps = (a: { min: number; max: number | null }, b: typeof a) =>
    a.min <= (b.max ?? Number.POSITIVE_INFINITY) && b.min <= (a.max ?? Number.POSITIVE_INFINITY);
  for (const candidate of candidates.sort((a, b) => a.min - b.min)) {
    if (accepted.some((t) => overlaps(t, candidate))) continue;
    accepted.push(candidate);
  }
  return accepted.sort((a, b) => a.min - b.min);
}

/**
 * Cena za m² dla DYNAMICZNEJ grupy (dodanej przez „Nowy materiał" albo nowy
 * próg dopisany do niej w Ustawieniach) przy danej powierzchni — jedyne
 * miejsce z interpolacją luk między progami w tej kategorii. Fabryczne 3
 * grupy m² NIGDY nie przechodzą tą ścieżką (patrz calculateWlepki) i liczą
 * się jak dotychczas przez calculatePrice/findSimpleTier (dopasowanie zakresu
 * + zaokrąglenie do najbliższego, bez „braku ceny").
 *
 * Luka między dwoma sąsiednimi progami A (min,max,cena) i B (min,cena):
 *   cena = cena_A + (cena_B - cena_A) × (pole - max_A) / (min_B - max_A)
 *
 * Przed pierwszym progiem i za ostatnim (gdy nie jest otwarty, `max: null`)
 * zwraca `null` — brak ceny (D-102), nigdy 0 zł.
 */
export function resolveDynamicWlepkiM2UnitPrice(
  tiers: Array<{ min: number; max: number | null; price: number }>,
  area: number
): number | null {
  const sorted = [...tiers].sort((a, b) => a.min - b.min);
  if (sorted.length === 0) return null;

  const withinTier = sorted.find((t) => area >= t.min && (t.max === null || area <= t.max));
  if (withinTier) return withinTier.price;

  if (area < sorted[0].min) return null;

  const last = sorted[sorted.length - 1];
  if (last.max !== null && area > last.max) return null;

  for (let i = 0; i < sorted.length - 1; i++) {
    const lower = sorted[i];
    const upper = sorted[i + 1];
    if (lower.max !== null && area > lower.max && area < upper.min) {
      return (
        lower.price + ((upper.price - lower.price) * (area - lower.max)) / (upper.min - lower.max)
      );
    }
  }

  return null;
}

export function calculateWlepki(input: WlepkiCalculation): WlepkiM2Result {
  const tableData = getPrice("wlepkiNaklejki") as any;
  const groups = getWlepkiM2Groups();
  const material = groups.find((g) => g.id === input.groupId);

  if (!material) {
    throw new Error(`Unknown group: ${input.groupId}`);
  }

  const staticGroupData = (tableData?.groups ?? []).find((g: any) => g.id === input.groupId);
  const isStaticGroup = ((tableData?.groups ?? []) as any[]).some(
    (g: any) => g.id === input.groupId
  );
  const rules = staticGroupData?.rules || [{ type: "minimum", unit: "m2", value: 1 }];
  const resolvedTiers = resolveWlepkiGroupTiers(material);

  // D-224: wszystkie progi grupy usunięte (✕) → brak ceny (null = "—", D-102).
  if (resolvedTiers.length === 0) {
    return {
      basePrice: null,
      effectiveQuantity: input.area,
      tierPrice: null,
      modifiersTotal: 0,
      totalPrice: null,
      appliedModifiers: [],
    };
  }

  let tiersForCalc = resolvedTiers;

  if (!isStaticGroup) {
    // Ten sam próg minimalny co calculateBasePrice zastosuje za chwilę samo —
    // liczony tu wprost, żeby zinterpolować cenę dla TEJ SAMEJ, efektywnej
    // powierzchni, a nie surowego input.area (inaczej syntetyczny próg
    // poniżej nigdy by się nie dopasował po podniesieniu przez próg minimum).
    const minAreaRule = (rules as any[]).find((r) => r.type === "minimum" && r.unit === "m2") as
      | { value: number }
      | undefined;
    const effectiveArea =
      minAreaRule && input.area < minAreaRule.value ? minAreaRule.value : input.area;

    const unitPrice = resolveDynamicWlepkiM2UnitPrice(resolvedTiers, effectiveArea);
    if (unitPrice === null) {
      return {
        basePrice: null,
        effectiveQuantity: effectiveArea,
        tierPrice: null,
        modifiersTotal: 0,
        totalPrice: null,
        appliedModifiers: [],
      };
    }
    tiersForCalc = [{ min: effectiveArea, max: effectiveArea, price: unitPrice }];
  }

  const priceTable: PriceTable = {
    id: "wlepki",
    title: staticGroupData?.title ?? material.name,
    unit: staticGroupData?.unit ?? "m2",
    pricing: staticGroupData?.pricing || "per_unit",
    tiers: tiersForCalc,
    modifiers: tableData.modifiers.map((m: any) => {
      if (m.id === "express") {
        return { ...m, value: resolveStoredPrice("modifier-express", m.value) };
      }
      const modKey = `wlepki-modifier-${m.id.replace(/_/g, "-")}`;
      return { ...m, value: resolveStoredPrice(modKey, m.value) };
    }),
    rules,
  };

  const activeModifiers = [...input.modifiers];
  if (input.express) {
    activeModifiers.push("express");
  }

  const result = calculatePrice(priceTable, input.area, activeModifiers);
  result.totalPrice = parseFloat(
    applySurcharges("wlepki", result.totalPrice, input.checkedSurchargeIds ?? []).toFixed(2)
  );
  return result;
}

/**
 * Statyczne tabele sztukowe (4) + dynamicznie dodane z panelu admina. Progi
 * sztukowe reprezentujemy jako zdegenerowane przedziały {min:qty,max:qty} —
 * każdy to pojedynczy punkt-kotwica, zgodnie z logiką "zaokrąglij w górę do
 * najbliższego zdefiniowanego progu" (patrz resolveWlepkiSztTiers), a NIE
 * generyczne dopasowanie zakresu jak w progach m².
 */
export function getWlepkiSztTables(): MaterialDefinition[] {
  const data = getPrice("wlepkiNaklejki") as any;
  const staticTables: MaterialDefinition[] = ((data?.pieceTables ?? []) as any[]).map((t) => ({
    id: t.id,
    name: String(t.title ?? t.id),
    tiers: ((t.tiers ?? []) as Array<{ qty: number; price: number }>).map((tier) => ({
      min: tier.qty,
      max: tier.qty,
      price: tier.price,
    })),
  }));
  return getCombinedMaterials("wlepkiSzt", staticTables, (m) =>
    resolveWlepkiSztTiers(m).map((t) => ({ min: t.qty, max: t.qty, price: t.price }))
  );
}

/**
 * Statyczne tabele mają swoje progi pod starym kluczem
 * "wlepki-szt-{tableId}-{qty}" (bez konwencji {min}-{max}, bo to zawsze był
 * pojedynczy punkt) — ten sam mergeStoredNumericTiers, który już wcześniej
 * potrafił doczytać nowo dopisane progi. Nowe (dynamicznie dodane) tabele nie
 * mają takiej historii, ich tiers[] to już aktualna, zapisana cena.
 */
export function resolveWlepkiSztTiers(
  material: MaterialDefinition
): Array<{ qty: number; price: number }> {
  const data = getPrice("wlepkiNaklejki") as any;
  const staticTable = ((data?.pieceTables ?? []) as any[]).find((t) => t.id === material.id);

  if (staticTable) {
    return mergeStoredNumericTiers(
      `wlepki-szt-${material.id}-`,
      (staticTable.tiers ?? []) as Array<{ qty: number; price: number }>,
      (key) => {
        const match = key.match(/^(?:.*-)?(\d+)$/i);
        return match ? Number.parseInt(match[1], 10) : null;
      },
      (tier) => tier.qty,
      (quantity, price) => ({ qty: quantity, price })
    );
  }

  // Każdy próg to punkt-kotwica ("do X sztuk płacisz Y", zaokrąglenie w górę do
  // najbliższego zdefiniowanego progu — patrz calculateWlepkiSzt) — pole "do"
  // niesie właściwą liczbę sztuk tej kotwicy; "od" liczy się tylko dla progu
  // otwartego (puste "do"), gdzie i tak trafia na koniec listy jako domyślny
  // dla ilości przekraczających wszystkie zdefiniowane progi.
  return material.tiers.map((tier) => ({ qty: tier.max ?? tier.min, price: tier.price }));
}

export function calculateWlepkiSzt(input: WlepkiSztCalculation): WlepkiSztResult {
  const tableData = getPrice("wlepkiNaklejki") as any;
  const tables = getWlepkiSztTables();
  const table = tables.find((t) => t.id === input.tableId);

  if (!table) {
    throw new Error(`Unknown piece table: ${input.tableId}`);
  }

  const isStaticTable = ((tableData?.pieceTables ?? []) as any[]).some(
    (t) => t.id === input.tableId
  );
  const mergedTiers = resolveWlepkiSztTiers(table);
  const requestedQty = Math.max(1, Math.floor(input.qty || 1));

  let basePrice: number | null;
  let chargedQty: number;

  if (isStaticTable) {
    const sortedTiers = [...mergedTiers].sort((a, b) => a.qty - b.qty);
    const chargedTier =
      sortedTiers.find((t) => requestedQty <= t.qty) ?? sortedTiers[sortedTiers.length - 1];

    // D-224: wszystkie progi tabeli usunięte (✕) → brak ceny (null = "—", D-102).
    if (chargedTier) {
      chargedQty = chargedTier.qty;
      basePrice = resolveStoredPrice(
        `wlepki-szt-${input.tableId}-${chargedTier.qty}`,
        chargedTier.price
      );
    } else {
      chargedQty = requestedQty;
      basePrice = null;
    }
  } else {
    // D-110: dynamiczne tabele — interpolacja liniowa w luce między dwoma
    // punktami, ekstrapolacja per sztukę powyżej ostatniego punktu (ten sam
    // mechanizm co dyplomy.ts, patrz getInterpolatedPrice) — NIGDY
    // zaokrąglenie w górę jak w statycznych tabelach powyżej. Pusta tablica
    // tu nieosiągalna: materiał bez progów nigdy nie trafia do
    // getWlepkiSztTables() (reconstructDynamicMaterial odrzuca go wcześniej).
    if (mergedTiers.length === 0) {
      throw new Error(`No tiers configured for table: ${input.tableId}`);
    }
    chargedQty = requestedQty;
    basePrice = getInterpolatedPrice(mergedTiers, requestedQty, "per-unit");
  }

  const unitPrice = basePrice;

  // D-102: brak dodatniego progu dla tej ilości (teoretyczne dla tabel
  // dynamicznych — zob. komentarz wyżej) — nigdy 0 zł, dopłaty/EXPRESS nie
  // liczą się na null.
  if (basePrice === null) {
    return {
      tableTitle: table.name,
      requestedQty,
      chargedQty,
      unitPrice: null,
      basePrice: null,
      modifiersTotal: 0,
      totalPrice: null,
      appliedModifiers: [],
    };
  }

  let modifiersTotal = 0;
  const appliedModifiers: string[] = [];
  if (input.express) {
    const expressMod = (tableData.modifiers ?? []).find((m: any) => m.id === "express");
    if (expressMod) {
      const expressValue = resolveStoredPrice("modifier-express", expressMod.value);
      modifiersTotal = parseFloat((basePrice * expressValue).toFixed(2));
      appliedModifiers.push("EXPRESS");
    }
  }

  const totalPriceBeforeSurcharges = parseFloat((basePrice + modifiersTotal).toFixed(2));
  const totalPrice = parseFloat(
    applySurcharges("wlepki", totalPriceBeforeSurcharges, input.checkedSurchargeIds ?? []).toFixed(
      2
    )
  );

  return {
    tableTitle: table.name,
    requestedQty,
    chargedQty,
    unitPrice,
    basePrice,
    modifiersTotal,
    totalPrice,
    appliedModifiers,
  };
}
