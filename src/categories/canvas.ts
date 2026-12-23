import { calculatePrice } from "../core/pricing";
import { CalculationResult, PriceTable } from "../core/types";
import { getPrice } from "../services/priceService";
import {
  isStoredPriceTombstoned,
  resolveStoredPrice,
  resolveStoredPriceOrNull,
} from "../core/compat";
import { getCombinedMaterials, type MaterialDefinition } from "../core/dynamicMaterials";
import { applySurcharges } from "../core/dynamicSurcharges";
import { withResolvedExpress } from "../core/modifiers";

export interface CanvasOptions {
  modeId: "framed" | "unframed" | "m2-unframed";
  formatId?: string;
  quantity: number;
  widthMm?: number;
  heightMm?: number;
  express: boolean;
  checkedSurchargeIds?: string[];
}

export type CanvasFormatModeId = "framed" | "unframed";

/** D-230: czy stały rozmiar tego trybu ma nagrobek (✕ w Ustawieniach). */
export function isCanvasSizeTombstoned(modeId: CanvasFormatModeId, formatId: string): boolean {
  return isStoredPriceTombstoned(`canvas-${modeId}-${formatId}`);
}

/**
 * D-230: „Własny rozmiar" jest dostępny w trybie tylko, gdy jego składniki
 * (stawka za m², a dla „z oprawą" także ramka) nie mają nagrobka i mają cenę.
 * Ta sama reguła co w calculateCanvas — widok nie pokazuje opcji, której nie wyceni.
 */
export function isCanvasCustomSizeAvailable(modeId: CanvasFormatModeId, mode: any): boolean {
  const hasCustomEntry = ((mode?.formats ?? []) as any[]).some(
    (f) => f.customSize || f.customQuote
  );
  if (!hasCustomEntry) return false;
  const rates = resolveCanvasCustomRates(modeId, mode);
  return rates.m2rate !== null && rates.m2rate > 0 && rates.borderRate !== null;
}

function resolveCanvasCustomRates(
  modeId: CanvasFormatModeId,
  mode: any
): { m2rate: number | null; borderRate: number | null; needsBorder: boolean } {
  const m2rate =
    modeId === "unframed"
      ? isStoredPriceTombstoned("canvas-unframed-custom-m2")
        ? null
        : resolveStoredPriceOrNull(
            "canvas-m2-unframed",
            resolveStoredPriceOrNull("canvas-unframed-custom-m2", mode?.customPricePerM2 ?? 180) ??
              0
          )
      : resolveStoredPriceOrNull("canvas-framed-custom-m2", mode?.customPricePerM2 ?? 180);
  const needsBorder = modeId === "framed" && !!mode?.customPricePerCmBorder;
  const borderRate = needsBorder
    ? resolveStoredPriceOrNull("canvas-framed-custom-border", mode.customPricePerCmBorder)
    : 0;
  return { m2rate, borderRate, needsBorder };
}

/**
 * Statyczne formaty (`mode.formats[]`, z wyłączeniem "custom") jako pula
 * bazowa dla getCombinedMaterials() — canvas nie ma top-level węzła
 * "materials" w prices.json, więc pula bazowa jest budowana z istniejącego
 * kształtu na żywo, a nie czytana automatycznie przez getPrice(categoryId).
 */
export function getCanvasMaterials(modeId: CanvasFormatModeId, mode: any): MaterialDefinition[] {
  const staticFormats: MaterialDefinition[] = ((mode?.formats ?? []) as any[])
    .filter((f) => !f.customSize && !f.customQuote)
    // D-230: rozmiar stały po ✕ (nagrobek) znika z wyboru i legendy — nie liczymy go.
    .filter((f) => !isCanvasSizeTombstoned(modeId, f.id))
    .map((f) => ({
      id: f.id,
      name: String(f.label ?? f.id),
      tiers: [{ min: 1, max: null, price: Number(f.price) || 0 }],
    }));

  const dynamicCategoryId = modeId === "framed" ? "canvasFramed" : "canvasUnframed";
  return getCombinedMaterials(dynamicCategoryId, staticFormats, (m) => [
    { min: 1, max: null, price: resolveCanvasUnitPrice(modeId, mode, m) },
  ]);
}

/**
 * Statyczne formaty mają swoją cenę pod starym, płaskim kluczem (bez
 * konwencji progowej dynamicMaterials.ts) — sprzed tego mechanizmu, admin
 * mógł już nadpisać ich ceny przez panel ustawień. Nowe (dynamicznie dodane)
 * formaty nie mają takiej historii, więc ich tiers[] z getCanvasMaterials()
 * to już aktualna, zapisana cena.
 */
export function resolveCanvasUnitPrice(
  modeId: CanvasFormatModeId,
  mode: any,
  material: MaterialDefinition
): number {
  const flatPrice = material.tiers[0]?.price ?? 0;
  // D-230: rozmiar stały z nagrobkiem, dodany ponownie przez kreator jako materiał
  // dynamiczny o tym samym id, niesie już zapisaną cenę — nie czytamy płaskiego klucza.
  const isStaticFormat =
    !isCanvasSizeTombstoned(modeId, material.id) &&
    ((mode?.formats ?? []) as any[]).some(
      (f) => f.id === material.id && !f.customSize && !f.customQuote
    );
  return isStaticFormat
    ? (resolveStoredPriceOrNull(`canvas-${modeId}-${material.id}`, flatPrice) ?? 0)
    : flatPrice;
}

/**
 * „80x50” → „80×50” wyłącznie do wyświetlenia w selectach. id i
 * MaterialDefinition.name zostają z „x”, bo name trafia do formatLabel —
 * nazwy pozycji w koszyku/PDF, której ta zmiana nie może ruszyć.
 */
export function formatCanvasSizeLabel(name: string): string {
  return name.replace(/^(\d+)x(\d+)$/, "$1×$2");
}

export interface CanvasFormatOption {
  id: string;
  name: string;
  /** false = rozmiar istnieje tylko w DRUGIEJ grupie (brak ceny w tym trybie). */
  available: boolean;
}

/**
 * Unia rozmiarów z OBU grup (framed + unframed) dla jednego trybu — rozmiar
 * dodany tylko do jednej grupy (przez formularz „Dodaj materiał", checkbox
 * „Canvas – z oprawą"/„Canvas – bez oprawy") ma się pojawić w drugim trybie
 * też, ale jako wyszarzona, niewybieralna pozycja „— (brak ceny)" (D-102),
 * zamiast po cichu zniknąć z listy.
 */
export function getCanvasFormatOptions(
  currentModeId: CanvasFormatModeId,
  data: any
): CanvasFormatOption[] {
  const otherModeId: CanvasFormatModeId = currentModeId === "framed" ? "unframed" : "framed";
  const currentMode = data?.modes?.find((m: any) => m.id === currentModeId);
  const otherMode = data?.modes?.find((m: any) => m.id === otherModeId);

  const currentMaterials = currentMode ? getCanvasMaterials(currentModeId, currentMode) : [];
  const otherMaterials = otherMode ? getCanvasMaterials(otherModeId, otherMode) : [];

  const currentIds = new Set(currentMaterials.map((m) => m.id));
  const options: CanvasFormatOption[] = currentMaterials.map((m) => ({
    id: m.id,
    name: m.name,
    available: true,
  }));

  for (const m of otherMaterials) {
    // D-230: ✕ w tym trybie usuwa rozmiar z wyboru także jako wyszarzoną pozycję.
    if (!currentIds.has(m.id) && !isCanvasSizeTombstoned(currentModeId, m.id)) {
      options.push({ id: m.id, name: m.name, available: false });
    }
  }

  return options;
}

export type CanvasResult = CalculationResult & {
  isCustom: boolean;
  modeLabel: string;
  formatLabel: string;
  areaM2?: number;
  printCost?: number;
  frameCost?: number;
};

const CANVAS_MODE_LABELS: Record<CanvasOptions["modeId"], string> = {
  framed: "Płótno Canvas z oprawą 240g",
  unframed: "Płótno Canvas bez oprawy (ramki) 240g",
  "m2-unframed": "Sam wydruk (cena za m2)",
};

function repairMojibake(value: string): string {
  try {
    return decodeURIComponent(escape(value));
  } catch {
    return value;
  }
}

function normalizeCanvasText(value: string): string {
  return repairMojibake(String(value ?? ""))
    .replace(/PĹ‚/g, "Pł")
    .replace(/pĹ‚/g, "pł")
    .replace(/Ăł/g, "ó")
    .replace(/Ä…/g, "ą")
    .replace(/Å›/g, "ś")
    .replace(/Ä‡/g, "ć")
    .replace(/Å‚/g, "ł")
    .replace(/Å¼/g, "ż")
    .replace(/Åº/g, "ź")
    .replace(/Ä™/g, "ę")
    .replace(/Å„/g, "ń");
}

function getCanvasModeLabel(modeId: CanvasOptions["modeId"], rawName: string): string {
  return CANVAS_MODE_LABELS[modeId] ?? normalizeCanvasText(rawName);
}

export function calculateCanvas(options: CanvasOptions): CanvasResult {
  const data = getPrice("canvas") as any;
  const mode = data?.modes?.find((m: any) => m.id === options.modeId);

  if (!mode) {
    throw new Error(`Unknown canvas mode: ${options.modeId}`);
  }

  let table: PriceTable;
  let formatLabel = "";
  let qtyForCalc = Math.max(1, options.quantity || 1);
  const isCustom = false;
  let areaM2: number | undefined;

  if (options.modeId === "m2-unframed") {
    const width = Number(options.widthMm) || 0;
    const height = Number(options.heightMm) || 0;
    areaM2 = (width * height) / 1_000_000;
    if (!isFinite(areaM2) || areaM2 <= 0) {
      throw new Error("Podaj poprawne wymiary dla trybu m2");
    }

    const rate = resolveStoredPriceOrNull("canvas-m2-unframed", mode.pricePerM2) ?? 0;
    table = {
      id: "canvas-m2-unframed",
      title: data?.title ?? "Canvas",
      unit: "m2",
      pricing: "per_unit",
      tiers: [{ min: 0, max: null, price: rate }],
      modifiers: data?.modifiers,
    };
    qtyForCalc = areaM2 * qtyForCalc;
    formatLabel = "Sam wydruk (m2)";
  } else {
    const customFormatEntry = (mode?.formats ?? []).find(
      (f: any) => f.id === options.formatId && (f.customSize || f.customQuote)
    );

    if (customFormatEntry && (!options.widthMm || !options.heightMm)) {
      formatLabel = customFormatEntry.label;
      return {
        basePrice: 0,
        tierPrice: 0,
        totalPrice: 0,
        modifiersTotal: 0,
        effectiveQuantity: Math.max(1, options.quantity),
        appliedModifiers: [],
        isCustom: true,
        modeLabel: getCanvasModeLabel(options.modeId, mode.name),
        formatLabel: normalizeCanvasText(formatLabel),
      };
    }

    if (customFormatEntry) {
      const width = Number(options.widthMm) || 0;
      const height = Number(options.heightMm) || 0;
      areaM2 = (width * height) / 1_000_000;
      if (!isFinite(areaM2) || areaM2 <= 0) {
        throw new Error("Podaj poprawne wymiary dla formatu niestandardowego");
      }
      const perimeterCm = (2 * (width + height)) / 10;
      const { m2rate, borderRate, needsBorder } = resolveCanvasCustomRates(
        options.modeId as CanvasFormatModeId,
        mode
      );
      // Brak ceny (tombstone) na którymkolwiek WYMAGANYM składniku (m², albo
      // ramka gdy tryb ją ma) blokuje całą pozycję "Własny rozmiar" (D-102) —
      // inaczej usunięcie tylko stawki ramki dałoby ją po cichu za darmo.
      if (!(m2rate !== null && m2rate > 0) || borderRate === null) {
        formatLabel = "Własny rozmiar (" + width + "x" + height + " mm)";
        return {
          basePrice: 0,
          tierPrice: 0,
          totalPrice: 0,
          modifiersTotal: 0,
          effectiveQuantity: Math.max(1, options.quantity),
          appliedModifiers: [],
          isCustom: true,
          modeLabel: getCanvasModeLabel(options.modeId, mode.name),
          formatLabel: normalizeCanvasText(formatLabel),
        };
      }

      const printCostUnit = parseFloat((areaM2 * m2rate).toFixed(2));
      const frameCostUnit = needsBorder ? parseFloat((perimeterCm * borderRate).toFixed(2)) : 0;
      const unitPrice = parseFloat((printCostUnit + frameCostUnit).toFixed(2));
      const qty = Math.max(1, options.quantity);
      const expressMultiplier = options.express
        ? 1 + resolveStoredPrice("modifier-express", 0.2)
        : 1;
      const totalPriceBeforeSurcharges = parseFloat(
        (unitPrice * qty * expressMultiplier).toFixed(2)
      );
      const totalPrice = parseFloat(
        applySurcharges(
          "canvas",
          totalPriceBeforeSurcharges,
          options.checkedSurchargeIds ?? [],
          !!options.express
        ).toFixed(2)
      );
      formatLabel = "Własny rozmiar (" + width + "x" + height + " mm)";
      return {
        basePrice: unitPrice * qty,
        tierPrice: unitPrice,
        modifiersTotal: 0,
        effectiveQuantity: qty,
        totalPrice,
        discountFactor: 1,
        appliedModifiers: options.express ? ["express"] : [],
        isCustom: true,
        modeLabel: getCanvasModeLabel(options.modeId, mode.name),
        formatLabel: normalizeCanvasText(formatLabel),
        areaM2,
        printCost: printCostUnit,
        frameCost: frameCostUnit > 0 ? frameCostUnit : undefined,
      };
    } else {
      const modeId = options.modeId as CanvasFormatModeId;
      const materials = getCanvasMaterials(modeId, mode);
      const material = materials.find((m) => m.id === options.formatId);
      // D-230: wybrany (np. zapamiętany) rozmiar po ✕ — brak ceny, nie wyjątek;
      // widok i tak zdejmuje go z listy i wybiera pierwszy dostępny. Rozmiar
      // dodany ponownie przez kreator (materiał dynamiczny o tym samym id) jest
      // w `materials`, więc stary nagrobek go nie blokuje.
      if (!material && options.formatId && isCanvasSizeTombstoned(modeId, options.formatId)) {
        return {
          basePrice: 0,
          tierPrice: 0,
          totalPrice: 0,
          modifiersTotal: 0,
          effectiveQuantity: qtyForCalc,
          appliedModifiers: [],
          isCustom: false,
          modeLabel: getCanvasModeLabel(options.modeId, mode.name),
          formatLabel: normalizeCanvasText(options.formatId),
        };
      }
      if (!material) {
        throw new Error("Wybierz format canvas");
      }
      const unitPrice = resolveCanvasUnitPrice(modeId, mode, material);
      const key = "canvas-" + options.modeId + "-" + material.id;
      table = {
        id: key,
        title: data?.title ?? "Canvas",
        unit: "szt",
        pricing: "per_unit",
        tiers: [{ min: 1, max: null, price: unitPrice }],
        modifiers: withResolvedExpress(data?.modifiers),
      };
      formatLabel = material.name;
    }
  }

  const activeModifiers: string[] = [];
  if (options.express && !isCustom) activeModifiers.push("express");

  const result = calculatePrice(table, qtyForCalc, activeModifiers);
  result.totalPrice = parseFloat(
    applySurcharges(
      "canvas",
      result.totalPrice,
      options.checkedSurchargeIds ?? [],
      !!options.express && !isCustom
    ).toFixed(2)
  );

  return {
    ...result,
    isCustom,
    modeLabel: getCanvasModeLabel(options.modeId, mode.name),
    formatLabel: normalizeCanvasText(formatLabel),
    areaM2,
  };
}
