import { CategoryModule, CategoryContext } from "../ui/router";
import { calculatePrice } from "../core/pricing";
import { formatPLN } from "../core/money";
import { getPrice } from "../services/priceService";
import { PriceTable } from "../core/types";
import {
  resolveStoredPrice,
  resolveStoredPriceOrNull,
  getInterpolatedPrice,
  tombstonedQuantities,
  mergeStoredQuantityTable,
} from "../core/compat";
import { applySurcharges } from "../core/dynamicSurcharges";
import { resolveExpressRate } from "../core/modifiers";

const fullData: any = getPrice("plakaty") as any;

// ---------------------------------------------------------------------------
// Legacy CategoryModule export kept for backward compatibility
// ---------------------------------------------------------------------------
export const plakatyCategory: CategoryModule = {
  id: "solwent-plakaty",
  name: "Solwent - Plakaty",
  mount: (container: HTMLElement, ctx: CategoryContext) => {
    const table = getPrice("solwent-plakaty-200g") as PriceTable;
    // Render dynamic legend/notes
    const notesHtml =
      table.notes && table.notes.length
        ? `<ul class="legend" style="margin: 10px 0 20px 0; padding-left: 20px; color: #444; font-size: 0.95em;">
          ${table.notes.map((n: string) => `<li>${n}</li>`).join("")}
        </ul>`
        : "";

    container.innerHTML = `
      <div class="category-view">
        <h2>${table.title}</h2>
        ${notesHtml}
        <div class="form" style="display: grid; gap: 15px;">
          <div class="row" style="display: flex; justify-content: space-between; align-items: center;">
            <label>Powierzchnia (m2)</label>
            <input type="number" id="plakatyQty" value="1" min="0.1" step="0.1" style="width: 100px;">
          </div>
          <div class="row" style="display: flex; align-items: center; gap: 10px;">
            <input type="checkbox" id="plakatyExpress" style="width: auto;">
            <label for="plakatyExpress">Tryb EXPRESS (+<span data-rate-key="modifier-express" data-rate-default="0.2">20</span>%)</label>
          </div>

          <div class="divider"></div>

          <div class="summary-box" style="background: rgba(0,0,0,0.2); padding: 15px; border-radius: 10px;">
            <div style="display: flex; justify-content: space-between;">
              <span>Cena:</span>
              <strong id="plakatyResult">0,00 zł</strong>
            </div>
          </div>

          <div class="actions">
            <button id="addPlakatyBtn" class="primary" style="width: 100%;">DODAJ DO KOSZYKA</button>
          </div>
        </div>
      </div>
    `;

    const qtyInput = container.querySelector("#plakatyQty") as HTMLInputElement;
    const expressCheck = container.querySelector("#plakatyExpress") as HTMLInputElement;
    const resultEl = container.querySelector("#plakatyResult") as HTMLElement;
    const addBtn = container.querySelector("#addPlakatyBtn") as HTMLButtonElement;

    function update() {
      const qty = parseFloat(qtyInput.value) || 0;
      const mods = expressCheck.checked ? ["EXPRESS"] : [];
      try {
        const res = calculatePrice(qty, table, mods);
        resultEl.textContent = formatPLN(res.totalPrice);
      } catch {
        resultEl.textContent = "Błąd";
      }
    }

    qtyInput.addEventListener("input", update);
    expressCheck.addEventListener("change", update);

    addBtn.addEventListener("click", () => {
      const qty = parseFloat(qtyInput.value) || 0;
      const mods = expressCheck.checked ? ["EXPRESS"] : [];
      const res = calculatePrice(qty, table, mods);

      // D-242: martwy kod (plik nie jest w routerze) — kontekst ceny tylko dla typecheck.
      ctx.cart.addItem(
        {
          categoryId: table.id,
          categoryName: table.title,
          details: { qty: `${qty} m2`, express: expressCheck.checked },
          price: res.totalPrice,
        },
        { categoryId: "plakaty-a4-a3", servicePrice: res.totalPrice }
      );
    });

    update();
  },
};

// ---------------------------------------------------------------------------
// Full Plakaty calculator – m² solwent materials
// ---------------------------------------------------------------------------

export interface PlakatyM2Input {
  materialId: string;
  areaM2: number;
  qty?: number;
  express?: boolean;
}

export interface PlakatyM2Result {
  materialName: string;
  qty: number;
  areaPerPieceM2: number;
  totalAreaM2: number;
  effectiveM2: number;
  tierPrice: number;
  basePrice: number;
  modifiersTotal: number;
  totalPrice: number;
  appliedModifiers: string[];
}

function resolveSolwentTierPrice(
  materialId: string,
  tier: { min: number; max: number | null; price: number }
): number {
  const suffix = tier.max === null ? `${tier.min}+` : `${tier.min}-${tier.max}`;
  const knownPrefix: Record<string, string> = {
    "200g-polysk": "solwent-200g",
    "150g-polmat": "solwent-150g",
    "115g-mat": "solwent-115g",
    blockout200g: "plakaty-blockout200g",
  };
  const key = `${knownPrefix[materialId] ?? `plakaty-${materialId}`}-${suffix}`;
  return resolveStoredPrice(key, tier.price);
}

export function calculatePlakatyM2(input: PlakatyM2Input): PlakatyM2Result {
  const data = fullData as any;
  const mat = data.solwent.materials.find((m: any) => m.id === input.materialId);
  if (!mat) throw new Error(`Unknown solwent material: ${input.materialId}`);

  const minM2: number = data.solwent.minimumM2 ?? 1;
  const qty = Math.max(1, Math.floor(input.qty ?? 1));
  const areaPerPieceM2 = Math.max(0, input.areaM2);
  const totalAreaM2 = parseFloat((areaPerPieceM2 * qty).toFixed(4));
  const effectiveM2 = Math.max(totalAreaM2, minM2);

  // Find tier
  const tier = mat.tiers.find(
    (t: any) => effectiveM2 >= t.min && (t.max === null || effectiveM2 <= t.max)
  );
  if (!tier) throw new Error(`No tier for ${effectiveM2} m2`);

  const tierPrice = resolveSolwentTierPrice(input.materialId, tier);

  const basePrice = parseFloat((effectiveM2 * tierPrice).toFixed(2));

  let modifiersTotal = 0;
  const appliedModifiers: string[] = [];
  if (input.express) {
    const mod = data.modifiers.find((m: any) => m.id === "express");
    if (mod) {
      modifiersTotal = parseFloat((basePrice * resolveExpressRate(mod.value)).toFixed(2));
      appliedModifiers.push(mod.name);
    }
  }

  return {
    materialName: mat.name,
    qty,
    areaPerPieceM2,
    totalAreaM2,
    effectiveM2,
    tierPrice,
    basePrice,
    modifiersTotal,
    totalPrice: parseFloat((basePrice + modifiersTotal).toFixed(2)),
    appliedModifiers,
  };
}

// ---------------------------------------------------------------------------
// Full Plakaty calculator – per-format szt materials
// ---------------------------------------------------------------------------

export interface PlakatyFormatMaterial {
  id: string;
  name: string;
  discountGroup: string;
  prices: Record<string, number>;
}

export interface PlakatyDiscountTier {
  min: number;
  max: number | null;
  factor: number;
}

export interface PlakatyFormatowe {
  unit: string;
  formats: string[];
  materials: PlakatyFormatMaterial[];
  discounts: Record<string, PlakatyDiscountTier[]>;
}

export interface PlakatyFormatInput {
  materialId: string;
  formatKey: string;
  qty: number;
  customLengthMm?: number;
  express?: boolean;
  checkedSurchargeIds?: string[];
}

export interface PlakatyFormatResult {
  materialName: string;
  formatKey: string;
  qty: number;
  unitPrice: number;
  baseLengthMm: number | null;
  customLengthMm: number | null;
  lengthFactor: number;
  effectiveUnitPrice: number;
  discountFactor: number;
  pricePerPiece: number;
  basePrice: number;
  modifiersTotal: number;
  totalPrice: number;
  appliedModifiers: string[];
}

function calculateByLengthCadStyle(
  unitPriceForBaseFormat: number,
  baseLengthMm: number,
  lengthMm: number
): number {
  if (!Number.isFinite(unitPriceForBaseFormat) || unitPriceForBaseFormat < 0) return 0;
  if (!Number.isFinite(baseLengthMm) || baseLengthMm <= 0) return unitPriceForBaseFormat;
  const ratePerMeter = unitPriceForBaseFormat / (baseLengthMm / 1000);
  const lengthMeters = lengthMm / 1000;
  return parseFloat((ratePerMeter * lengthMeters).toFixed(2));
}

export function calculatePlakatyFormat(input: PlakatyFormatInput): PlakatyFormatResult {
  const data = fullData as any;
  const selectedMaterial = data.formatowe.materials.find((m: any) => m.id === input.materialId);
  if (!selectedMaterial) throw new Error(`Unknown format material: ${input.materialId}`);

  const baseUnitPrice: number = selectedMaterial.prices[input.formatKey];
  if (baseUnitPrice === undefined) throw new Error(`Unknown format: ${input.formatKey}`);
  // D-231: rozmiar po ✕ (nagrobek) = pozycja główna → cena 0 (widok pokazuje „—"
  // i blokuje koszyk, D-102); nigdy literał z kodu ani inny rozmiar.
  const unitPrice =
    resolveStoredPriceOrNull(
      `plakaty-format-${input.materialId}-${input.formatKey}`,
      baseUnitPrice
    ) ?? 0;

  const dimsMatch = input.formatKey.match(/^(\d+)x(\d+)$/);
  const baseLengthMm = dimsMatch ? parseInt(dimsMatch[2], 10) : null;
  const customLengthMm =
    baseLengthMm !== null && input.customLengthMm && input.customLengthMm > 0
      ? input.customLengthMm
      : baseLengthMm;
  const isNieformatowe = input.materialId.includes("nieformatowe");
  const lengthFactor =
    baseLengthMm !== null && customLengthMm !== null
      ? parseFloat((customLengthMm / baseLengthMm).toFixed(6))
      : 1;
  const effectiveUnitPrice =
    isNieformatowe && baseLengthMm !== null && customLengthMm !== null
      ? calculateByLengthCadStyle(unitPrice, baseLengthMm, customLengthMm)
      : parseFloat((unitPrice * lengthFactor).toFixed(2));

  // Find discount factor
  const discountGroup: string = selectedMaterial.discountGroup;
  const discountTiers: any[] = data.formatowe.discounts[discountGroup] ?? [];
  // D-249 pkt 5: powyżej najwyższego progu obowiązuje rabat tego progu (bez górnego limitu).
  const lastDiscountTier = discountTiers.reduce(
    (best: any, d: any) => (best === null || d.min > best.min ? d : best),
    null
  );
  const discountTier =
    discountTiers.find((d: any) => input.qty >= d.min && (d.max === null || input.qty <= d.max)) ??
    (lastDiscountTier && input.qty > lastDiscountTier.min ? lastDiscountTier : undefined);
  const discountFactor: number = discountTier ? discountTier.factor : 1.0;
  const pricePerPiece = parseFloat((effectiveUnitPrice * discountFactor).toFixed(2));
  const basePrice = parseFloat((pricePerPiece * input.qty).toFixed(2));

  let modifiersTotal = 0;
  const appliedModifiers: string[] = [];
  if (input.express) {
    const mod = data.modifiers.find((m: any) => m.id === "express");
    if (mod) {
      modifiersTotal = parseFloat((basePrice * resolveExpressRate(mod.value)).toFixed(2));
      appliedModifiers.push(mod.name);
    }
  }

  const totalPriceBeforeSurcharges = parseFloat((basePrice + modifiersTotal).toFixed(2));
  const totalPriceWithSurcharges = parseFloat(
    applySurcharges(
      "solwent",
      totalPriceBeforeSurcharges,
      input.checkedSurchargeIds ?? [],
      !!input.express
    ).toFixed(2)
  );

  return {
    materialName: selectedMaterial.name,
    formatKey: input.formatKey,
    qty: input.qty,
    unitPrice,
    baseLengthMm,
    customLengthMm,
    lengthFactor,
    effectiveUnitPrice,
    discountFactor,
    pricePerPiece,
    basePrice,
    modifiersTotal,
    totalPrice: totalPriceWithSurcharges,
    appliedModifiers,
  };
}

/**
 * Cienka delegacja do getInterpolatedPrice (core/compat) — jedyna implementacja
 * reguły D-110: poniżej pierwszego punktu cena pierwszego punktu (bez NaN,
 * naprawia Z-10 — stary warunek brzegowy dzielił przez 0 dla qty < pierwszy
 * punkt), między punktami interpolacja liniowa (bez zmian), powyżej najwyższego
 * punktu total = qty × (cena_najwyższego / ilość_najwyższego) — tryb "per-unit",
 * ciągły na granicy, zaczepiony o zawsze najwyższy istniejący punkt.
 */
export function interpolatePrice(qty: number, tiers: any[]): number {
  if (!tiers || tiers.length === 0) return 0;
  // Duży Canon woła tę funkcję tylko z progami już zagwarantowanymi dodatnimi
  // (resolveDuzyCanonTierPrice flooruje do domyślnej ceny; satyna 200g
  // dodatkowo wymaga kompletu progów >0 przez isDuzyCanonSatynaPriceable) —
  // `?? 0` jest tu nieosiągalną gałęzią, tylko dla zgodności typu z D-102.
  return (
    getInterpolatedPrice(
      tiers.map((t: any) => ({ qty: t.qty, price: t.price })),
      qty,
      "per-unit"
    ) ?? 0
  );
}

/** Najmniejsza ilość, którą czyta kreda Dużego Canona (dopisane niżej są pomijane, D-245). */
export const DUZY_CANON_MIN_QTY = 10;

const DUZY_CANON_TABLE = {
  unit: "szt",
  minQty: DUZY_CANON_MIN_QTY,
  maxQty: 200,
  variants: [
    {
      id: "a4-170-kreda-130-170",
      name: "A4 170g kreda",
      tiers: [
        { qty: 10, price: 47 },
        { qty: 20, price: 55 },
        { qty: 30, price: 69 },
        { qty: 40, price: 83 },
        { qty: 50, price: 95 },
        { qty: 60, price: 108 },
        { qty: 70, price: 120 },
        { qty: 80, price: 130 },
        { qty: 90, price: 141 },
        { qty: 100, price: 150 },
        { qty: 125, price: 180 },
        { qty: 150, price: 205 },
        { qty: 175, price: 233 },
        { qty: 200, price: 250 },
      ],
    },
    {
      id: "a3-170-kreda-130-170",
      name: "A3 170g kreda",
      tiers: [
        { qty: 10, price: 60 },
        { qty: 20, price: 81 },
        { qty: 30, price: 102 },
        { qty: 40, price: 124 },
        { qty: 50, price: 145 },
        { qty: 60, price: 166 },
        { qty: 70, price: 188 },
        { qty: 80, price: 206 },
        { qty: 90, price: 226 },
        { qty: 100, price: 245 },
        { qty: 125, price: 295 },
        { qty: 150, price: 340 },
        { qty: 175, price: 380 },
        { qty: 200, price: 420 },
      ],
    },
    {
      id: "a4-200-kreda-200",
      name: "A4 200g kreda 200",
      tiers: [
        { qty: 10, price: 52 },
        { qty: 20, price: 65 },
        { qty: 30, price: 73 },
        { qty: 40, price: 90 },
        { qty: 50, price: 105 },
        { qty: 60, price: 116 },
        { qty: 70, price: 129 },
        { qty: 80, price: 139 },
        { qty: 90, price: 155 },
        { qty: 100, price: 163 },
        { qty: 125, price: 193 },
        { qty: 150, price: 219 },
        { qty: 175, price: 249 },
        { qty: 200, price: 268 },
      ],
    },
    {
      id: "a3-200-kreda-200",
      name: "A3 200g kreda 200",
      tiers: [
        { qty: 10, price: 64 },
        { qty: 20, price: 86 },
        { qty: 30, price: 111 },
        { qty: 40, price: 135 },
        { qty: 50, price: 155 },
        { qty: 60, price: 177 },
        { qty: 70, price: 199 },
        { qty: 80, price: 219 },
        { qty: 90, price: 240 },
        { qty: 100, price: 259 },
        { qty: 125, price: 315 },
        { qty: 150, price: 355 },
        { qty: 175, price: 410 },
        { qty: 200, price: 456 },
      ],
    },
  ],
};

/**
 * Jedno źródło ceny progu Dużego Canona (D-105): szablon klucza
 * `plakaty-duzy-canon-{variantId}-{qty}` żyje wyłącznie tutaj, więc kalkulator
 * i legenda czytają dokładnie tę samą wartość z Ustawień. Wartość 0, brak klucza
 * lub nieliczbowa w magazynie = fallback do ceny domyślnej z DUZY_CANON_TABLE
 * (D-102: nigdy 0,00 zł).
 */
export function resolveDuzyCanonTierPrice(
  variantId: string,
  qty: number,
  defaultPrice: number
): number {
  const stored = resolveStoredPrice(`plakaty-duzy-canon-${variantId}-${qty}`, defaultPrice);
  return Number.isFinite(stored) && stored > 0 ? stored : defaultPrice;
}

/** Parsuje ilość z klucza o znanym prefiksie `{prefix}{qty}` — bez tego nie da się użyć tombstonedQuantities z compat.ts. */
function parseQtyAfterPrefix(prefix: string): (key: string) => number | null {
  return (key: string) => {
    if (!key.startsWith(prefix)) return null;
    const rest = key.slice(prefix.length);
    if (!/^\d+$/.test(rest)) return null;
    const qty = Number.parseInt(rest, 10);
    return qty > 0 ? qty : null;
  };
}

/**
 * Progi danego wariantu z cenami rozwiązanymi z magazynu (fallback do wartości
 * domyślnych). Wspólne źródło dla kalkulatora i legendy — zwraca nową tablicę,
 * nie mutuje DUZY_CANON_TABLE.
 *
 * Trwałe usunięcie: próg znacznikowany __deleted__ jest wycięty PRZED
 * rozwiązaniem ceny — resolveDuzyCanonTierPrice/resolveStoredPrice sam z siebie
 * wraca do ceny domyślnej dla tombstonowanego klucza (D-102 dla zwykłego
 * nadpisania), więc filtr musi być tutaj, inaczej usunięty próg wróciłby z
 * fabryczną ceną zamiast zniknąć.
 */
export function getDuzyCanonEffectiveTiers(
  variantId: string
): Array<{ qty: number; price: number }> {
  const variant = DUZY_CANON_TABLE.variants.find((v: any) => v.id === variantId);
  if (!variant) return [];
  const prefix = `plakaty-duzy-canon-${variantId}-`;
  const parse = parseQtyAfterPrefix(prefix);
  const removedQuantities = tombstonedQuantities(prefix, parse);
  const factoryPrices: Record<number, number> = {};
  for (const t of variant.tiers) factoryPrices[t.qty] = t.price;
  // D-245: lista ilości = progi fabryczne + ilości dopisane w cenniku (cena > 0),
  // minus usunięte trwale; mergeStoredQuantityTable pomija puste/0/błędne ceny.
  const merged = mergeStoredQuantityTable(prefix, factoryPrices, parse);
  return Object.keys(merged)
    .map(Number)
    .filter((qty) => qty in factoryPrices || qty >= DUZY_CANON_TABLE.minQty)
    .sort((a, b) => a - b)
    .map((qty) => ({
      qty,
      // Cenę nadal rozwiązuje jedno źródło (D-105); dla progu fabrycznego
      // fallbackiem jest cena fabryczna, dla dopisanego — wartość z cennika.
      price: resolveDuzyCanonTierPrice(variantId, qty, factoryPrices[qty] ?? merged[qty]),
    }));
}

export interface PlakatyDuzyCanonInput {
  variantId: string;
  qty: number;
  express?: boolean;
  checkedSurchargeIds?: string[];
}

export interface PlakatyDuzyCanonResult {
  variantName: string;
  qty: number;
  tierQty: number;
  tierPrice: number;
  singleTierPrice: number;
  basePrice: number;
  modifiersTotal: number;
  totalPrice: number;
  appliedModifiers: string[];
  isExact: boolean;
  lowerTierQty: number;
  lowerTierPrice: number;
  upperTierQty: number | null;
  upperTierPrice: number | null;
}

interface AssembleDuzyCanonInput {
  variantName: string;
  effectiveTiers: Array<{ qty: number; price: number }>;
  qty: number;
  /**
   * Mnożnik bazy aplikowany PO interpolacji (domyślnie 1). Satyna liczona od
   * kredy = cena kredy × (1 + modifier-satyna); mnożnik niesie się do jednego
   * zaokrąglenia na końcu (D-113), bez osobnego round. Dla kredy mnożnik 1 =
   * zachowanie co do grosza jak przed wprowadzeniem satyny.
   */
  baseMultiplier?: number;
  express?: boolean;
  checkedSurchargeIds?: string[];
}

/**
 * Wspólny montaż wyniku Dużego Canona (D-105/D-113) dla kredy i satyny:
 * interpolacja po progach, EXPRESS addytywny, dopłaty globalne, jedno
 * zaokrąglenie na końcu. Progi w breakdown skalowane tym samym
 * `baseMultiplier`, więc dla satyny pokazują ceny satyny, nie kredy.
 */
function assembleDuzyCanonResult(input: AssembleDuzyCanonInput): PlakatyDuzyCanonResult {
  const mult = input.baseMultiplier ?? 1;
  const effectiveTiers = input.effectiveTiers;

  // D-245: brak górnego limitu — ilość powyżej najwyższego progu liczy D-110.
  const qty = Math.max(DUZY_CANON_TABLE.minQty, Math.floor(input.qty));

  const sortedTiers = [...effectiveTiers].sort((a, b) => a.qty - b.qty);

  // Determine interpolation bounds for breakdown display
  const exactMatch = sortedTiers.find((t) => t.qty === qty);
  let isExact: boolean;
  let lowerTierQty: number;
  let lowerTierPrice: number;
  let upperTierQty: number | null;
  let upperTierPrice: number | null;

  if (exactMatch) {
    isExact = true;
    lowerTierQty = exactMatch.qty;
    lowerTierPrice = exactMatch.price * mult;
    upperTierQty = null;
    upperTierPrice = null;
  } else {
    isExact = false;
    const lowerTier = sortedTiers.reduce((prev, curr) =>
      curr.qty <= qty && curr.qty > (prev?.qty || 0) ? curr : prev
    );
    const upperTier = sortedTiers.find((t) => t.qty > qty);
    lowerTierQty = lowerTier?.qty ?? sortedTiers[0].qty;
    lowerTierPrice = (lowerTier?.price ?? sortedTiers[0].price) * mult;
    upperTierQty = upperTier?.qty ?? null;
    upperTierPrice = upperTier ? upperTier.price * mult : null;
  }

  // Use linear interpolation to find the price (progi z Ustawień, D-105);
  // baseMultiplier aplikowany PO interpolacji (satyna liczona od kredy).
  const basePrice = interpolatePrice(qty, effectiveTiers) * mult;

  // Calculate unit price from interpolated basePrice
  const unitPrice = parseFloat((basePrice / qty).toFixed(2));

  // Find tier info for reference (closest matching tier) - for display purposes only
  const tier =
    effectiveTiers.find((t) => t.qty === qty) ??
    effectiveTiers.reduce((closest, t) =>
      Math.abs(t.qty - qty) < Math.abs(closest.qty - qty) ? t : closest
    );
  const tierQty = tier?.qty || qty;
  const tierPrice = unitPrice;

  // For single-tier price reference (cena rozwiązana z magazynu, D-105)
  const singleTier = effectiveTiers.find((t) => t.qty === 1) ?? effectiveTiers[0];
  const singleTierPrice = (singleTier?.price ?? 0) * mult;

  let modifiersTotal = 0;
  const appliedModifiers: string[] = [];
  if (input.express) {
    const mod = fullData?.modifiers?.find((m: any) => m.id === "express");
    if (mod) {
      modifiersTotal = parseFloat((basePrice * resolveExpressRate(mod.value)).toFixed(2));
      appliedModifiers.push(mod.name);
    }
  }

  const totalPriceBeforeSurcharges = parseFloat((basePrice + modifiersTotal).toFixed(2));
  const totalPrice = parseFloat(
    applySurcharges(
      "plakaty-a4-a3",
      totalPriceBeforeSurcharges,
      input.checkedSurchargeIds ?? [],
      !!input.express
    ).toFixed(2)
  );

  return {
    variantName: input.variantName,
    qty,
    tierQty,
    tierPrice,
    singleTierPrice,
    basePrice,
    modifiersTotal,
    totalPrice,
    appliedModifiers,
    isExact,
    lowerTierQty,
    lowerTierPrice,
    upperTierQty,
    upperTierPrice,
  };
}

export function calculatePlakatyDuzyCanon(input: PlakatyDuzyCanonInput): PlakatyDuzyCanonResult {
  const variant = DUZY_CANON_TABLE.variants.find((v: any) => v.id === input.variantId);
  if (!variant) throw new Error(`Unknown duży canon variant: ${input.variantId}`);

  const effectiveTiers = getDuzyCanonEffectiveTiers(input.variantId);
  // D-102: wszystkie progi wariantu trwale usunięte → brak cennika, zamiast
  // crashu w interpolacji/breakdownie. Łapane przez istniejący try/catch w
  // widoku (plakaty-a4-a3.ts recalculate) → „—" + blokada koszyka.
  if (effectiveTiers.length === 0) {
    throw new Error(`Brak progu cenowego dla wariantu: ${variant.name}`);
  }

  return assembleDuzyCanonResult({
    variantName: variant.name,
    effectiveTiers,
    qty: input.qty,
    express: input.express,
    checkedSurchargeIds: input.checkedSurchargeIds,
  });
}

export type PlakatySatynaFormat = "a4" | "a3";

export interface PlakatySatyna200Input {
  format: PlakatySatynaFormat;
  qty: number;
  express?: boolean;
  checkedSurchargeIds?: string[];
}

export interface PlakatySatyna200Result extends PlakatyDuzyCanonResult {
  /**
   * Czy format ma KOMPLETNY cennik satyny (wszystkie progi > 0). Gdy false —
   * widok blokuje koszyk i pokazuje „—" (D-102 all-or-nothing per format).
   */
  priceable: boolean;
}

/**
 * Siatka ilości satyny 200 g — WŁASNA, niezależna od kredy: 11 progów, górny
 * próg 500 (kreda ma 14 progów do 200). Osobny grid, bo satyna ma własny cennik
 * (m.in. progi 250/300/500, których kreda nie ma).
 */
export const DUZY_CANON_SATYNA_200 = {
  minQty: 10,
  maxQty: 500,
  qtys: [10, 20, 30, 40, 50, 100, 150, 200, 250, 300, 500],
  // Ceny domyślne satyny A4 200 g (zatwierdzone przez właścicielkę). Niosą się
  // też jako seed w prices.json (panel edytowalny). A3 bez domyślnych → „—",
  // dopóki właścicielka nie wpisze CAŁEGO formatu (all-or-nothing, D-102).
  defaultsA4: {
    10: 85,
    20: 105,
    30: 130,
    40: 160,
    50: 185,
    100: 225,
    150: 299,
    200: 360,
    250: 420,
    300: 490,
    500: 720,
  } as Record<number, number>,
};

/**
 * Identyfikator wariantu satyny 200 g per format. Klucze własnych cen satyny:
 * `plakaty-duzy-canon-{id}-{qty}` — ten sam schemat co kreda, więc Ustawienia i
 * kalkulator czytają to samo (D-105).
 */
export function duzyCanonSatynaVariantId(format: PlakatySatynaFormat): string {
  return `${format === "a3" ? "a3" : "a4"}-200-satyna-200`;
}

/**
 * Wszystkie progi satyny 200 g danego formatu rozwiązane z magazynu (D-105):
 * wartość z Ustawień albo domyślna (tylko A4). A3 bez domyślnych → punkty
 * niewypełnione mają NaN. Trwale usunięty próg jest wycięty z listy (inaczej
 * resolveStoredPrice wróciłby do ceny domyślnej dla tombstonowanego klucza —
 * próg "wróciłby" zamiast zniknąć); kompletność POZOSTAŁYCH progów sprawdza
 * `isDuzyCanonSatynaPriceable`.
 */
export function getDuzyCanonSatynaResolvedTiers(
  format: PlakatySatynaFormat
): Array<{ qty: number; price: number }> {
  const variantId = duzyCanonSatynaVariantId(format);
  const prefix = `plakaty-duzy-canon-${variantId}-`;
  const removedQuantities = tombstonedQuantities(prefix, parseQtyAfterPrefix(prefix));
  const defaults = format === "a4" ? DUZY_CANON_SATYNA_200.defaultsA4 : {};
  return DUZY_CANON_SATYNA_200.qtys
    .filter((qty) => !removedQuantities.has(qty))
    .map((qty) => ({
      qty,
      price: resolveStoredPrice(`${prefix}${qty}`, defaults[qty] ?? NaN),
    }));
}

/**
 * D-102 all-or-nothing per format: satyna wyceniana tylko gdy WSZYSTKIE
 * (pozostałe, nie trwale usunięte) progi formatu są dodatnie. Jeden pusty/0
 * próg → cały format niewycenialny (blokada, „—"), nigdy interpolacja z
 * pustym progiem (dałaby dodatnią śmieciową cenę). Trwałe usunięcie
 * WSZYSTKICH progów też blokuje (requiredCount<=0 → false), zamiast fałszywie
 * zaliczyć pustą listę jako "komplet".
 */
export function isDuzyCanonSatynaPriceable(format: PlakatySatynaFormat): boolean {
  const variantId = duzyCanonSatynaVariantId(format);
  const prefix = `plakaty-duzy-canon-${variantId}-`;
  const removedQuantities = tombstonedQuantities(prefix, parseQtyAfterPrefix(prefix));
  const requiredCount = DUZY_CANON_SATYNA_200.qtys.length - removedQuantities.size;
  if (requiredCount <= 0) return false;

  const tiers = getDuzyCanonSatynaResolvedTiers(format);
  return (
    tiers.length === requiredCount && tiers.every((t) => Number.isFinite(t.price) && t.price > 0)
  );
}

/** Wiersze legendy satyny: cena, albo null renderowane jako „—" (D-102). */
export function getDuzyCanonSatynaLegendRows(
  format: PlakatySatynaFormat
): Array<{ qty: number; price: number | null }> {
  return getDuzyCanonSatynaResolvedTiers(format).map((t) => ({
    qty: t.qty,
    price: Number.isFinite(t.price) && t.price > 0 ? t.price : null,
  }));
}

function unpriceableSatynaResult(variantName: string, qty: number): PlakatySatyna200Result {
  const clamped = Math.max(DUZY_CANON_SATYNA_200.minQty, Math.floor(qty));
  return {
    variantName,
    qty: clamped,
    tierQty: clamped,
    tierPrice: 0,
    singleTierPrice: 0,
    basePrice: 0,
    modifiersTotal: 0,
    totalPrice: 0,
    appliedModifiers: [],
    isExact: false,
    lowerTierQty: clamped,
    lowerTierPrice: 0,
    upperTierQty: null,
    upperTierPrice: null,
    priceable: false,
  };
}

/**
 * Plakaty A4–A3, papier satyna 200 g — WŁASNY cennik (nie liczony od kredy).
 * Format kompletny (wszystkie progi > 0) → interpolacja po jego 11 progach,
 * montaż i kolejność D-113 jak Duży Canon, górny próg 500. Format niekompletny
 * (np. A3 puste) → `priceable:false` i widok blokuje koszyk, pokazuje „—"
 * (D-102). Nie miesza źródeł: brak fallbacku od kredy.
 */
export function calculatePlakatySatyna200(input: PlakatySatyna200Input): PlakatySatyna200Result {
  const format: PlakatySatynaFormat = input.format === "a3" ? "a3" : "a4";
  const variantName = format === "a3" ? "A3 200g satyna" : "A4 200g satyna";

  if (!isDuzyCanonSatynaPriceable(format)) {
    return unpriceableSatynaResult(variantName, input.qty);
  }

  const base = assembleDuzyCanonResult({
    variantName,
    effectiveTiers: getDuzyCanonSatynaResolvedTiers(format),
    qty: input.qty,
    express: input.express,
    checkedSurchargeIds: input.checkedSurchargeIds,
  });
  return { ...base, priceable: true };
}
