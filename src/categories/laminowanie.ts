import { getPrice } from "../services/priceService";
import { calculatePrice } from "../core/pricing";
import { PriceTable, CalculationResult } from "../core/types";
import {
  overrideTiersWithStoredPrices,
  resolveStoredPrice,
  resolveStoredPriceOrNull,
  isStoredPriceTombstoned,
  readStoredPrices,
} from "../core/compat";
import {
  getCombinedMaterials,
  type MaterialDefinition,
  type MaterialTier,
} from "../core/dynamicMaterials";
import { applySurcharges } from "../core/dynamicSurcharges";
import { resolveExpressRate } from "../core/modifiers";

export interface LaminowanieOptions {
  qty: number;
  format: string;
  express: boolean;
  checkedSurchargeIds?: string[];
}

export interface IntroligatorniaOptions {
  serviceId: string;
  qty: number;
  express: boolean;
  checkedSurchargeIds?: string[];
}

export interface IntroligatorniaResult {
  serviceId: string;
  serviceName: string;
  qty: number;
  unitPrice: number;
  totalPrice: number;
}

/** Statyczne formaty (A3/A4/A5/A6) + dynamicznie dodane z panelu admina. */
export function getLaminowanieFormats(): MaterialDefinition[] {
  const prices = getPrice("laminowanie") as any;
  const staticFormats: MaterialDefinition[] = Object.entries(prices?.formats ?? {}).map(
    ([key, tiers]) => ({
      id: key.toLowerCase(),
      name: key,
      tiers: tiers as MaterialTier[],
    })
  );
  return getCombinedMaterials("laminowanieFormat", staticFormats, getLaminowanieFormatTiers);
}

/**
 * Statyczne formaty mają swoje progi pod starym kluczem
 * "laminowanie-{format}-{min}-{max}"/"...{min}+" — dokładnie tą samą
 * konwencją, jaką buduje generyczny mechanizm materiałów, więc nie trzeba tu
 * żadnego mostka wstecznej kompatybilności (w przeciwieństwie do
 * wycinania-folii/canvas, gdzie stare klucze miały inny kształt).
 */
export function getLaminowanieFormatTiers(material: MaterialDefinition): MaterialTier[] {
  return overrideTiersWithStoredPrices(`laminowanie-${material.id}`, material.tiers);
}

export function getLaminowanieTable(formatKey: string): PriceTable {
  const materials = getLaminowanieFormats();
  const materialId = formatKey.toLowerCase();
  const material = materials.find((m) => m.id === materialId);
  if (!material) {
    throw new Error(`Invalid format: ${formatKey}`);
  }

  return {
    id: `laminowanie-${materialId}`,
    title: `Laminowanie ${material.name}`,
    unit: "szt",
    pricing: "per_unit",
    tiers: getLaminowanieFormatTiers(material),
    modifiers: [
      {
        id: "express",
        name: "TRYB EXPRESS",
        type: "percent",
        value: resolveExpressRate(0.2),
      },
    ],
  };
}

export function quoteLaminowanie(options: LaminowanieOptions): CalculationResult {
  const table = getLaminowanieTable(options.format);
  const activeModifiers = [];
  if (options.express) activeModifiers.push("express");

  const result = calculatePrice(table, options.qty, activeModifiers);
  result.totalPrice = parseFloat(
    applySurcharges(
      "laminowanie",
      result.totalPrice,
      options.checkedSurchargeIds ?? [],
      !!options.express
    ).toFixed(2)
  );
  return result;
}

/**
 * Nazwy usług w cenniku fabrycznym mają zepsute polskie znaki (UTF-8 czytane jako cp1250).
 * Naprawa tu, u źródła serviceName: koszyk, PDF, zamówienie i podgląd cennika dostają
 * poprawną nazwę. Id usług i klucze cen bez zmian.
 */
export function fixIntroServiceName(text: string): string {
  return text
    .replace(/CiÄ™cie/g, "Cięcie")
    .replace(/ciÄ™cie/g, "cięcie")
    .replace(/rÄ™czne/g, "ręczne")
    .replace(/powyĹĽej/g, "powyżej");
}

/** Statyczne usługi (z prices.json) + dynamicznie dodane z panelu admina. */
export function getIntroligatorniaServices(): MaterialDefinition[] {
  const prices = getPrice("laminowanie") as any;
  const staticItems: MaterialDefinition[] = ((prices?.introligatornia?.items ?? []) as any[]).map(
    (item) => ({
      id: item.id,
      name: fixIntroServiceName(String(item.name ?? "")),
      tiers: [{ min: 1, max: null, price: Number(item.price) || 0 }],
    })
  );
  return getCombinedMaterials("laminowanieIntro", staticItems, (m) => [
    { min: 1, max: null, price: resolveIntroligatorniaUnitPrice(m) },
  ]);
}

/**
 * Statyczne usługi mają swoją cenę pod starym, płaskim kluczem
 * "laminowanie-intro-{id}" (bez konwencji progowej) — admin mógł już
 * wcześniej nadpisać te ceny przez panel ustawień, więc trzeba je czytać
 * osobno od nowych (dynamicznie dodanych) usług, których tiers[] to już
 * aktualna, zapisana cena.
 */
export function resolveIntroligatorniaUnitPrice(material: MaterialDefinition): number {
  const flatPrice = material.tiers[0]?.price ?? 0;
  const prices = getPrice("laminowanie") as any;
  const isStaticService = ((prices?.introligatornia?.items ?? []) as any[]).some(
    (item) => item.id === material.id
  );
  if (!isStaticService) return flatPrice;

  // D-231: usługa z ✕ (nagrobek) = niedostępna → cena 0 (widok „—", opcja
  // wyszarzona), nigdy literał z kodu.
  return material.id === "dziurkowanie-powyzej-20"
    ? (resolveStoredPriceOrNull(
        "laminowanie-intro-dziurkowanie-powyzej-20",
        resolveStoredPrice("laminowanie-intro-druk-powyzej-20", flatPrice)
      ) ?? 0)
    : (resolveStoredPriceOrNull(`laminowanie-intro-${material.id}`, flatPrice) ?? 0);
}

/**
 * D-231: usługa statyczna Introligatorni z trwałym ✕. Opcja zostaje w liście
 * wyboru, ale jest niedostępna (disabled + „niedostępne"), nic nie dolicza.
 */
export function isIntroServiceUnavailable(serviceId: string): boolean {
  const id = serviceId === "druk-powyzej-20" ? "dziurkowanie-powyzej-20" : serviceId;
  const prices = getPrice("laminowanie") as { introligatornia?: { items?: Array<{ id: string }> } };
  const isStatic = (prices?.introligatornia?.items ?? []).some((item) => item.id === id);
  return isStatic && isStoredPriceTombstoned(`laminowanie-intro-${id}`);
}

export function quoteIntroligatornia(options: IntroligatorniaOptions): IntroligatorniaResult {
  const requestedId =
    options.serviceId === "druk-powyzej-20" ? "dziurkowanie-powyzej-20" : options.serviceId;
  const services = getIntroligatorniaServices();
  const item = services.find((s) => s.id === requestedId);

  if (!item) {
    throw new Error(`Invalid introligatornia service: ${options.serviceId}`);
  }

  const qty = Math.max(1, Math.floor(options.qty));
  const unitPrice = resolveIntroligatorniaUnitPrice(item);
  const basePrice = unitPrice * qty;
  const totalPriceBeforeSurcharges = parseFloat(basePrice.toFixed(2));
  const totalPrice = parseFloat(
    applySurcharges(
      "laminowanie",
      totalPriceBeforeSurcharges,
      options.checkedSurchargeIds ?? []
    ).toFixed(2)
  );

  return {
    serviceId: item.id,
    serviceName: item.name,
    qty,
    unitPrice,
    totalPrice,
  };
}

export const FOLIOWANIE_KEY_PREFIX = "laminowanie-foliowanie-";

export interface FoliowanieTier {
  qty: number;
  unitPrice: number;
}

export interface FoliowanieOptions {
  qty: number;
  checkedSurchargeIds?: string[];
}

export interface FoliowanieResult {
  qty: number;
  tierQty: number;
  unitPrice: number;
  basePrice: number;
  totalPrice: number;
}

/**
 * Progi Foliowania to przedziały SKOKOWE (nie interpolacja): klucz
 * "laminowanie-foliowanie-{qty}" trzyma GÓRNĄ granicę przedziału, a jego cena
 * jest ceną za sztukę w tym przedziale. Progi nie mają seedów w prices.json —
 * żyją wyłącznie w kluczach zapisanych w Ustawieniach, więc odkrywamy je z
 * readStoredPrices() (localStorage, ta sama konwencja co
 * overrideTiersWithStoredPrices / mergeStoredQuantityTable). Cena każdego progu
 * przechodzi przez resolveStoredPrice(), żeby wartość z IndexedDB (jeśli różna)
 * wygrała. Cena ≤ 0 / nieliczbowa jest pomijana (D-102: nigdy 0,00 zł).
 */
export function getFoliowanieTiers(): FoliowanieTier[] {
  const stored = readStoredPrices();
  const tiers: FoliowanieTier[] = [];

  for (const key of Object.keys(stored)) {
    const match = key.match(/^laminowanie-foliowanie-(\d+)$/);
    if (!match) continue;

    const qty = Number.parseInt(match[1], 10);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const lsValue = typeof stored[key] === "number" ? (stored[key] as number) : 0;
    const price = resolveStoredPrice(key, lsValue);
    if (!Number.isFinite(price) || price <= 0) continue;

    tiers.push({ qty, unitPrice: price });
  }

  return tiers.sort((left, right) => left.qty - right.qty);
}

/**
 * Wybór skokowy: najmniejszy próg o górnej granicy >= ilość. Ilość poza
 * wszystkimi przedziałami (powyżej największego progu), brak progów albo ilość
 * <= 0 → null, który widok tłumaczy na „—" i blokadę koszyka (D-102/DoD #3).
 * Bez trybu EXPRESS — spójnie z quoteIntroligatornia (siostrzana usługa
 * liczona za sztukę).
 */
export function quoteFoliowanie(options: FoliowanieOptions): FoliowanieResult | null {
  const qty = Math.floor(options.qty);
  if (!Number.isFinite(qty) || qty <= 0) return null;

  const tiers = getFoliowanieTiers();
  if (tiers.length === 0) return null;

  const tier = tiers.find((t) => qty <= t.qty);
  if (!tier) return null;

  const unitPrice = tier.unitPrice;
  const basePrice = parseFloat((unitPrice * qty).toFixed(2));
  const totalPrice = parseFloat(
    applySurcharges("laminowanie", basePrice, options.checkedSurchargeIds ?? []).toFixed(2)
  );

  return { qty, tierQty: tier.qty, unitPrice, basePrice, totalPrice };
}
