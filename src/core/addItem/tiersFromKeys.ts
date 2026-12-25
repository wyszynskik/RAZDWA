import type { PriceTier } from "./neighbourWarning";

const QTY_MARK = "\u0001";

/**
 * Progi (ilość, cena > 0) jednej podgrupy odczytane z mapy cen. Kształt klucza
 * podaje wywołujący funkcją `keyForQty` (ta sama, która buduje klucz przy
 * zapisie), więc obsługuje dowolny układ klucza bez wiedzy o kategoriach.
 */
export function collectTiersByKeyShape(
  prices: Readonly<Record<string, unknown>>,
  keyForQty: (qty: string) => string,
  isDeleted: (key: string) => boolean = () => false
): PriceTier[] {
  const probe = keyForQty(QTY_MARK);
  const at = probe.indexOf(QTY_MARK);
  if (at < 0) return [];
  const before = probe.slice(0, at);
  const after = probe.slice(at + QTY_MARK.length);
  const tiers: PriceTier[] = [];
  for (const [key, value] of Object.entries(prices)) {
    if (!key.startsWith(before) || !key.endsWith(after)) continue;
    const middle = key.slice(before.length, key.length - after.length);
    if (!/^\d+$/.test(middle)) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    if (isDeleted(key)) continue;
    const qty = Number(middle);
    if (qty > 0) tiers.push({ qty, price: value });
  }
  return tiers.sort((a, b) => a.qty - b.qty);
}
