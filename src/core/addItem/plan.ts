/**
 * Lista zmian w cenniku dla okna „Dodaj nową rzecz” (D-248): dane wejściowe +
 * stan cennika → co dokładnie zostanie dopisane. Nic nie zapisuje i nie zna żadnej
 * kategorii; wiedzę drukarni dostaje w `AddItemRules`.
 */
import type { VariantDefinition } from "../../services/priceService";
import { buildTombstoneKey } from "../tombstones";
import { buildUniqueSubgroupPrefix, normalizePricePrefix, slugifyKeySegment } from "../variantKeys";
import { inheritedVisibility, pickProductLegend } from "../productFields";
import { findForeignKeyOwner } from "./keyOwner";
import { usesNamedItems, usesQuantityTable, type AddItemScheme } from "./description";
import type { PriceTier } from "./neighbourWarning";
import { collectTiersByKeyShape } from "./tiersFromKeys";
import type { AddItemDraft, DraftValues } from "./validateDraft";

export interface AddItemSubgroup {
  label: string;
  sortOrder: number;
}

export interface AddItemCatalog {
  prices: Readonly<Record<string, number | null | undefined>>;
  /** Definicje TEJ kategorii: zapisane i szkice (szkic wygrywa). */
  definitions: readonly VariantDefinition[];
  /** Produkty (podgrupy) tej kategorii: początek klucza → nazwa i kolejność. */
  subgroups: Readonly<Record<string, AddItemSubgroup>>;
}

/** Reguły zapisu, te same co w kreatorze — podaje je wywołujący. */
export interface AddItemRules {
  categoryId: string;
  /** Początek klucza kategorii. */
  keyPrefix: string;
  defaultScheme: AddItemScheme;
  keyForQty(prefix: string, qty: string): string;
  /** Rejestr z dopisaną podgrupą; zwraca wpis nowej podgrupy. */
  createSubgroup(prefix: string, name: string): AddItemSubgroup;
  nextSortOrder(prefix: string, definitions: VariantDefinition[]): number;
  tierLabel(qty: string): string;
  /** Nazwa pokazywana dziś dla klucza bez definicji. */
  fallbackLabel(key: string): string;
  materialSizeOptions(material: string, size: string): VariantDefinition["materialSizeOptions"];
}

export interface ExistingProduct {
  prefix: string;
  name: string;
  scheme: AddItemScheme;
  material: string;
  size: string;
  /** Pełna lista materiałów produktu (D-252 E); „material”/„size” to jej pierwszy wpis. */
  materials: { material: string; size: string }[];
  /** false = cena liczona z innego produktu, nakładów nie dopisuje się ręcznie. */
  extendable: boolean;
  /** Nakłady z ceną > 0. */
  tiers: PriceTier[];
}

export interface AddItemChange {
  kind: "add" | "change";
  key: string;
  /** null = pozycja bez nakładu (za sztukę, stała kwota). */
  qty: number | null;
  price: number;
  /** Dzisiejsza cena; przy „add” zawsze null (cena 0 to brak ceny, D-102). */
  oldPrice: number | null;
  definition: VariantDefinition;
  /** Nazwa do słownika nazw cen (jak w kreatorze: tylko gdy nazwę wpisano). */
  priceLabel?: string;
}

/** Ilość, której klucz zajmuje już inny produkt (stare dane z początkiem „…-2”). */
export interface AddItemTakenKey {
  key: string;
  qty: number | null;
  ownerName: string;
}

export interface AddItemPlan {
  prefix: string;
  productName: string;
  scheme: AddItemScheme;
  /** Wpis nowego produktu; null przy dopisywaniu do istniejącego. */
  newSubgroup: AddItemSubgroup | null;
  changes: AddItemChange[];
  /** Pozostałe nakłady produktu, które trzeba ujednolicić (sposób liczenia, materiał). */
  siblings: VariantDefinition[];
  /** Ilości z tą samą ceną co dziś — nie są zapisywane. */
  unchanged: PriceTier[];
  /** Ilości, których klucz należy do innego produktu — nie są zapisywane (D-252). */
  taken: AddItemTakenKey[];
}

export function describeTakenKey(taken: AddItemTakenKey, productName: string): string {
  if (taken.qty === null) {
    return `Nic nie zapisano: ta nazwa daje ten sam wpis co „${taken.ownerName}”. Zmień nazwę.`;
  }
  return `Tej ilości nie da się dodać do „${productName}”, bo zajmuje ją produkt „${taken.ownerName}”. Dodaj ten produkt od nowa.`;
}

export function listExistingProducts(
  catalog: AddItemCatalog,
  rules: Pick<AddItemRules, "keyForQty" | "defaultScheme">
): ExistingProduct[] {
  return Object.entries(catalog.subgroups)
    .sort(([, a], [, b]) => a.sortOrder - b.sortOrder)
    .map(([prefix, info]) => {
      const cluster = catalog.definitions.filter((d) => d.subcategoryPrefix === prefix);
      const scheme = cluster[0]?.calcScheme ?? rules.defaultScheme;
      const option = cluster[0]?.materialSizeOptions?.[0];
      return {
        prefix,
        name: info.label,
        scheme,
        material: option?.material ?? "",
        size: option?.size ?? "",
        materials: (cluster[0]?.materialSizeOptions ?? []).map((o) => ({ ...o })),
        extendable: usesQuantityTable(scheme) && !cluster.some((d) => d.priceFormula),
        tiers: usesQuantityTable(scheme)
          ? collectTiersByKeyShape(
              catalog.prices,
              (qty) => rules.keyForQty(prefix, qty),
              (key) => buildTombstoneKey(key) in catalog.prices
            )
          : [],
      };
    });
}

/** Produkt o tej samej nazwie (wielkość liter, spacje i polskie znaki bez znaczenia). */
export function findProductByName(
  products: readonly ExistingProduct[],
  name: string
): ExistingProduct | null {
  const target = slugifyKeySegment(name);
  return target ? (products.find((p) => slugifyKeySegment(p.name) === target) ?? null) : null;
}

export function planAddItem(
  draft: AddItemDraft,
  values: DraftValues,
  catalog: AddItemCatalog,
  rules: AddItemRules,
  now: string
): AddItemPlan {
  const { categoryId } = rules;
  const isNew = draft.existingPrefix === null;
  const name = draft.name.trim();
  const prefix =
    draft.existingPrefix ??
    buildUniqueSubgroupPrefix(rules.keyPrefix, name, catalog.prices, catalog.subgroups);
  const newSubgroup = isNew ? rules.createSubgroup(prefix, name) : null;
  const subgroup = newSubgroup ?? catalog.subgroups[prefix];
  const cluster = catalog.definitions.filter((d) => d.subcategoryPrefix === prefix);
  const scheme = isNew ? draft.scheme : (cluster[0]?.calcScheme ?? rules.defaultScheme);
  // Kategorie z własną listą zapisują pozycje bez sposobu liczenia, jak kreator.
  const storedScheme = scheme === "named-items" ? undefined : scheme;
  const materialSizeOptions = isNew
    ? rules.materialSizeOptions(draft.material, draft.size)
    : cluster[0]?.materialSizeOptions;
  const priceFormula = isNew ? undefined : cluster[0]?.priceFormula;
  // D-252: jeden opis i jedna widoczność na produkt — nowy nakład dziedziczy oba.
  const typedLegend = (draft.legend ?? "").trim();
  const productLegend = typedLegend || pickProductLegend(cluster, prefix);
  const visibleInCalculator = inheritedVisibility(cluster);

  const named = (itemName: string, price: number) => ({
    key: `${normalizePricePrefix(prefix)}${slugifyKeySegment(itemName)}`,
    qty: null,
    price,
    itemName,
  });
  const entries: Array<{ key: string; qty: number | null; price: number; itemName?: string }> =
    usesQuantityTable(scheme)
      ? values.tiers.map((t) => ({ key: rules.keyForQty(prefix, String(t.qty)), ...t }))
      : usesNamedItems(scheme)
        ? values.items.map((item) => named(item.name, item.price))
        : values.price === null
          ? []
          : [named(name, values.price)];

  const changes: AddItemChange[] = [];
  const unchanged: PriceTier[] = [];
  const taken: AddItemTakenKey[] = [];
  const working = [...catalog.definitions];
  for (const { key, qty, price, itemName } of entries) {
    const owner = findForeignKeyOwner(key, prefix, catalog.definitions, catalog.subgroups);
    if (owner) {
      taken.push({ key, qty, ownerName: owner.name });
      continue;
    }
    const live = key in catalog.prices && !(buildTombstoneKey(key) in catalog.prices);
    const stored = live ? catalog.prices[key] : null;
    const oldPrice = typeof stored === "number" && stored > 0 ? stored : null;
    // Nowy produkt nie ma jeszcze żadnej ceny: żywy klucz należy do innej pozycji cennika.
    if (isNew && live) {
      taken.push({ key, qty, ownerName: rules.fallbackLabel(key) });
      continue;
    }
    if (oldPrice === price) {
      if (qty !== null) unchanged.push({ qty, price });
      continue;
    }
    const saved = catalog.definitions.find((d) => d.key === key);
    const typedLabel = itemName ?? "";
    const label =
      typedLabel ||
      (live ? (saved?.label ?? rules.fallbackLabel(key)) : rules.tierLabel(String(qty)));
    const definition: VariantDefinition = {
      key,
      categoryId,
      subcategoryPrefix: prefix,
      subgroupLabel: subgroup?.label ?? saved?.subgroupLabel ?? "",
      label,
      legend: usesQuantityTable(scheme)
        ? productLegend
        : typedLegend || (live ? (saved?.legend ?? "") : ""),
      visibleInSettings: true,
      visibleInCalculator,
      sortOrder: saved?.sortOrder ?? rules.nextSortOrder(prefix, working),
      createdAt: saved?.createdAt ?? now,
      updatedAt: now,
      calcScheme: storedScheme,
      subgroupSortOrder: subgroup?.sortOrder ?? saved?.subgroupSortOrder,
      materialSizeOptions,
      priceFormula,
    };
    working.push(definition);
    changes.push({
      kind: oldPrice === null ? "add" : "change",
      key,
      qty,
      price,
      oldPrice,
      definition,
      ...(typedLabel ? { priceLabel: typedLabel } : {}),
    });
  }

  const changedKeys = new Set(changes.map((c) => c.key));
  // Sposób liczenia i materiał są powtórzone na każdym nakładzie — sprzeczne
  // wartości ukryłyby produkt w kalkulatorze.
  const siblings =
    changes.length === 0
      ? []
      : cluster
          .filter((d) => !changedKeys.has(d.key))
          .filter(
            (d) =>
              d.calcScheme !== storedScheme ||
              JSON.stringify(d.materialSizeOptions) !== JSON.stringify(materialSizeOptions) ||
              (typedLegend !== "" && d.legend !== typedLegend)
          )
          .map((d) => ({
            ...d,
            calcScheme: storedScheme,
            materialSizeOptions,
            ...(typedLegend !== "" ? { legend: typedLegend } : {}),
            updatedAt: now,
          }));

  return {
    prefix,
    productName: subgroup?.label ?? name,
    scheme,
    newSubgroup,
    changes,
    siblings,
    unchanged,
    taken,
  };
}

/** Odcisk listy zmian: zgoda i zapis dotyczą dokładnie tego, co pokazało okno. */
export function planFingerprint(plan: AddItemPlan): string {
  return JSON.stringify([
    plan.prefix,
    plan.newSubgroup?.label ?? null,
    plan.scheme,
    plan.changes.map((c) => [c.key, c.oldPrice, c.price]),
    plan.siblings.map((d) => [d.key, d.calcScheme, d.materialSizeOptions]),
  ]);
}

export interface CatalogOverlay {
  prices: Record<string, number | null | undefined>;
  definitions: VariantDefinition[];
  subgroups: Record<string, AddItemSubgroup>;
}

/** Cennik z nałożoną listą zmian — nowe obiekty, wejście zostaje nietknięte. */
export function overlayPlan(catalog: AddItemCatalog, plan: AddItemPlan): CatalogOverlay {
  const prices = { ...catalog.prices };
  for (const change of plan.changes) {
    prices[change.key] = change.price;
    delete prices[buildTombstoneKey(change.key)];
  }
  const updated = [...plan.changes.map((c) => c.definition), ...plan.siblings];
  const keys = new Set(updated.map((d) => d.key));
  return {
    prices,
    definitions: [...catalog.definitions.filter((d) => !keys.has(d.key)), ...updated],
    subgroups: plan.newSubgroup
      ? { ...catalog.subgroups, [plan.prefix]: plan.newSubgroup }
      : { ...catalog.subgroups },
  };
}
