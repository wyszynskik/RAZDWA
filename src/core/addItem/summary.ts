import type { AddItemChange, AddItemPlan } from "./plan";

/** Kwota bez ukrywania ułamków grosza: 0,085 zł zostaje 0,085 zł, a nie 0,09 zł. */
export function formatExactPrice(price: number): string {
  const [whole, digits] = price.toFixed(6).split(".");
  const fraction = digits.replace(/0+$/, "").padEnd(2, "0");
  return `${whole.replace(/\B(?=(\d{3})+$)/g, " ")},${fraction} zł`;
}

/** Odmiana po liczbie: 1 cena, 2 ceny, 5 cen, 12 cen, 22 ceny. */
export function countText(n: number, one: string, few: string, many: string): string {
  const tens = n % 100;
  const units = n % 10;
  if (n === 1) return `${n} ${one}`;
  if (units >= 2 && units <= 4 && !(tens >= 12 && tens <= 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function describePlanCounts(plan: AddItemPlan): string {
  const changed = plan.changes.filter((c) => c.kind === "change").length;
  const added = plan.changes.length - changed;
  const parts: string[] = [];
  if (added > 0 || changed === 0)
    parts.push(`Dodajesz ${countText(added, "cenę", "ceny", "cen")}.`);
  if (changed > 0) {
    parts.push(`Zmieniasz ${countText(changed, "istniejącą", "istniejące", "istniejących")}.`);
  }
  return parts.join(" ");
}

export function describeChange(change: AddItemChange): string {
  const price = formatExactPrice(change.price);
  return change.kind === "change"
    ? `teraz ${formatExactPrice(change.oldPrice!)} → będzie ${price}`
    : price;
}
