import { getPrice } from "../services/priceService";
import { calculatePrice } from "../core/pricing";

import { PriceTable, CalculationResult } from "../core/types";
import { mergeStoredNumericTiers, resolveStoredPrice } from "../core/compat";
import { finalizeSatynaPrice } from "../core/satynaPricing";
import { interpolateUlotkiBase } from "../core/ulotkiPricing";
import { resolveExpressRate } from "../core/modifiers";

export interface UlotkiJednostronneOptions {
  qty: number;
  format: string;
  express: boolean;
  isSatin?: boolean;
  checkedSurchargeIds?: string[];
}

export function getUlotkiJednostronneTable(formatKey: string): PriceTable {
  const prices = getPrice("ulotkiJednostronne") as any;
  const formatData = (prices?.formats as any)?.[formatKey];
  if (!formatData) {
    throw new Error(`Invalid format: ${formatKey}`);
  }

  const fk = formatKey.toLowerCase();
  const escFk = fk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tiersWithOverrides = mergeStoredNumericTiers(
    `ulotki-jed-${fk}-`,
    (formatData.tiers as Array<{ min: number; max: number | null; price: number }>).map((tier) => ({
      ...tier,
      price: resolveStoredPrice(`ulotki-jed-${fk}-${tier.min}`, tier.price),
    })),
    (key) => {
      // Tylko klucz DOKŁADNIE "ulotki-jed-{fmt}-{ilość}" należy do tabeli
      // formatu. Klucz podgrupy z papierem (np. "ulotki-jed-a6-kreda-250g-100")
      // ma dodatkowy segment, więc nie nadpisuje bazowego progu formatu — ta
      // sama lambda zasila też tombstone w compat.ts, więc i usunięcie takiego
      // klucza nie przecieka do bazy.
      const match = key.match(new RegExp(`^ulotki-jed-${escFk}-(\\d+)$`));
      return match ? Number.parseInt(match[1], 10) : null;
    },
    (tier) => tier.min,
    (quantity, price) => ({ min: quantity, max: quantity, price })
  );

  return {
    id: `ulotki-cyfrowe-jednostronne-${formatKey.toLowerCase()}`,
    title: `Ulotki Cyfrowe Jednostronne ${formatData.name}`,
    unit: "szt",
    pricing: "flat",
    tiers: tiersWithOverrides,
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

export function quoteJednostronne(options: UlotkiJednostronneOptions): CalculationResult {
  const table = getUlotkiJednostronneTable(options.format);
  const result = calculatePrice(table, options.qty, []);
  // D-249 pkt 4: ilość bez własnego progu = interpolacja liniowa między progami.
  const interpolated = interpolateUlotkiBase(table.tiers as any, options.qty);
  if (interpolated !== null) {
    result.basePrice = interpolated;
    result.tierPrice = interpolated;
  }

  const { total } = finalizeSatynaPrice({
    base: result.basePrice,
    isSatin: options.isSatin ?? false,
    categoryId: "ulotki",
    checkedSurchargeIds: options.checkedSurchargeIds ?? [],
    express: options.express,
  });
  result.totalPrice = total;
  result.appliedModifiers = options.express ? ["TRYB EXPRESS"] : [];
  return result;
}
