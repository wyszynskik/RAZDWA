/**
 * Pola wspólne dla całego produktu progowego (D-252): jeden opis pod nazwą i jedna
 * widoczność w kalkulatorze. W danych są powtórzone na każdym progu, więc czytamy je
 * jedną regułą, a przy dopisywaniu nakładu dziedziczymy. Czyste, bez DOM.
 */
import type { VariantDefinition } from "../services/priceService";

type TierLike = Pick<VariantDefinition, "key" | "sortOrder">;

function quantityOf(key: string, prefix: string): number {
  const rest = key.startsWith(prefix) ? key.slice(prefix.length) : key;
  const match = /^(\d+)/.exec(rest);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

/** Progi od najmniejszego nakładu; remis i brak liczby rozstrzyga sortOrder. */
export function orderTiersByQuantity<T extends TierLike>(
  cluster: readonly T[],
  prefix: string
): T[] {
  return [...cluster].sort(
    (a, b) =>
      quantityOf(a.key, prefix) - quantityOf(b.key, prefix) ||
      a.sortOrder - b.sortOrder ||
      a.key.localeCompare(b.key)
  );
}

/** Opis produktu: pierwszy niepusty od najmniejszego nakładu (stare dane mogą mieć różne). */
export function pickProductLegend(
  cluster: readonly (TierLike & { legend?: string })[],
  prefix: string
): string {
  for (const tier of orderTiersByQuantity(cluster, prefix)) {
    const legend = (tier.legend ?? "").trim();
    if (legend) return tier.legend as string;
  }
  return "";
}

/** Nowy nakład jest ukryty tylko wtedy, gdy ukryte są wszystkie dotychczasowe. */
export function inheritedVisibility(
  cluster: readonly Pick<VariantDefinition, "visibleInCalculator">[]
): boolean {
  return !(cluster.length > 0 && cluster.every((d) => d.visibleInCalculator === false));
}
