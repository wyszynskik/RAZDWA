/**
 * Czy klucz ceny należy już do innego produktu (D-252). Stare dane z początkiem „…-2”
 * (bez kreski) dzielą z produktem „…-” przestrzeń kluczy: nakład 100 pierwszego i nakład
 * 2100 drugiego to ten sam klucz. Czyste, bez DOM.
 */
import type { VariantDefinition } from "../../services/priceService";

export interface KeyOwner {
  prefix: string;
  name: string;
}

export function findForeignKeyOwner(
  key: string,
  prefix: string,
  definitions: readonly Pick<
    VariantDefinition,
    "key" | "subcategoryPrefix" | "subgroupLabel" | "label"
  >[],
  subgroups: Readonly<Record<string, { label: string }>>
): KeyOwner | null {
  const owner = definitions.find(
    (d) => d.key === key && !!d.subcategoryPrefix && d.subcategoryPrefix !== prefix
  );
  if (!owner?.subcategoryPrefix) return null;
  return {
    prefix: owner.subcategoryPrefix,
    name: subgroups[owner.subcategoryPrefix]?.label || owner.subgroupLabel || owner.label,
  };
}
