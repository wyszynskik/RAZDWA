/**
 * Panel „Karty w kalkulatorze” (D-252): lista kart kategorii, kolejność, ukrywanie, opis
 * i lista materiałów. Czyste funkcje, bez DOM i bez nazw kategorii — dane i wynik to
 * definicje wariantów oraz rejestr podgrup. Zapis i odświeżenie widoku robi wywołujący.
 *
 * Zakres strzałek (założenie D-252): produkt sam w swojej grupie (cały produkt z tabelą
 * nakładów albo jedyna pozycja za sztukę/stałą kwotę) przesuwa GRUPĘ względem innych grup;
 * pozycja za sztukę lub stałą kwotę w grupie z kilkoma produktami przesuwa się wśród
 * produktów tej grupy. „Pozycja n z m” liczy w tym samym zakresie co przesunięcie.
 */
import type {
  MaterialSizeOption,
  PriceSubgroupsMap,
  VariantDefinition,
} from "../services/priceService";
import { applySubgroupToVariants } from "../services/priceService";
import { isValidSortOrder } from "./subgroupOrder";
import { MATERIAL_ASSIGNMENT_PREFIX } from "./variantKeys";
import { orderTiersByQuantity, pickProductLegend } from "./productFields";

export type CardKind = "tiers" | "single";
export type CardScope = "group" | "product";

export interface CardLine {
  /** Stabilny identyfikator linii: prefiks grupy albo prefiks + klucz pozycji. */
  id: string;
  groupPrefix: string;
  groupName: string;
  /** Nazwa karty; przy kilku produktach w grupie pokazujemy też nazwę grupy. */
  name: string;
  showGroupName: boolean;
  kind: CardKind;
  keys: string[];
  /** Wszystkie progi ukryte. */
  hidden: boolean;
  /** Progi mają różną widoczność — kalkulator takiej karty nie pokazuje. */
  mixedVisibility: boolean;
  scope: CardScope;
  /** Numer w zakresie strzałek, od 1. */
  position: number;
  scopeSize: number;
  legend: string;
  materialSizeOptions: MaterialSizeOption[];
}

export type MoveDirection = "up" | "down";

/**
 * Czy grupa jest kartą w kalkulatorze. false = zasila formularz kategorii (np. tabela
 * papieru Dyplomów, progi wbudowanego produktu): nie ma jej na liście, a przesuwanie kart
 * nie zmienia jej numeru, bo w Voucherach numer rozstrzyga, która cena wygrywa (D-253).
 */
export type IsCardGroup = (prefix: string, variants: readonly VariantDefinition[]) => boolean;

const EVERY_GROUP: IsCardGroup = () => true;

interface CardGroup {
  prefix: string;
  label: string;
  order: number;
  variants: VariantDefinition[];
}

const LAST = Number.MAX_SAFE_INTEGER;

function isCardVariant(v: VariantDefinition, categoryId: string): boolean {
  return (
    v.categoryId === categoryId &&
    !!v.subcategoryPrefix &&
    v.subcategoryPrefix !== MATERIAL_ASSIGNMENT_PREFIX &&
    !v.subcategoryPrefix.startsWith("__")
  );
}

function variantOrder(v: VariantDefinition): number {
  return isValidSortOrder(v.sortOrder) ? v.sortOrder : LAST;
}

/** Grupy kategorii w kolejności kalkulatora; grupy z samego rejestru (puste) też są na liście. */
function listGroups(
  categoryId: string,
  variants: readonly VariantDefinition[],
  registry: PriceSubgroupsMap[string] | undefined
): CardGroup[] {
  const byPrefix = new Map<string, VariantDefinition[]>();
  for (const v of variants) {
    if (!isCardVariant(v, categoryId)) continue;
    const list = byPrefix.get(v.subcategoryPrefix) ?? [];
    list.push(v);
    byPrefix.set(v.subcategoryPrefix, list);
  }
  const prefixes = new Set([...byPrefix.keys(), ...Object.keys(registry ?? {})]);
  const groups: CardGroup[] = [];
  for (const prefix of prefixes) {
    if (prefix === MATERIAL_ASSIGNMENT_PREFIX || prefix.startsWith("__")) continue;
    const own = byPrefix.get(prefix) ?? [];
    const info = registry?.[prefix];
    groups.push({
      prefix,
      label: info?.label || own.find((v) => v.subgroupLabel)?.subgroupLabel || prefix,
      order: isValidSortOrder(info?.sortOrder) ? (info?.sortOrder as number) : LAST,
      variants: own,
    });
  }
  return groups.sort((a, b) => a.order - b.order || a.prefix.localeCompare(b.prefix));
}

function groupProducts(group: CardGroup): { kind: CardKind; variants: VariantDefinition[] }[] {
  const tiers = group.variants.filter((v) => v.calcScheme === "interpolated");
  const singles = group.variants
    .filter((v) => v.calcScheme !== "interpolated")
    .sort((a, b) => variantOrder(a) - variantOrder(b) || a.key.localeCompare(b.key));
  return [
    ...(tiers.length > 0 ? [{ kind: "tiers" as const, variants: tiers }] : []),
    ...singles.map((v) => ({ kind: "single" as const, variants: [v] })),
  ];
}

export function buildCardLines(
  categoryId: string,
  variants: readonly VariantDefinition[],
  registry: PriceSubgroupsMap,
  isCard: IsCardGroup = EVERY_GROUP
): CardLine[] {
  const groups = listGroups(categoryId, variants, registry[categoryId]);
  const withCards = groups.filter((g) => g.variants.length > 0 && isCard(g.prefix, g.variants));
  const lines: CardLine[] = [];
  withCards.forEach((group) => {
    const products = groupProducts(group);
    const alone = products.length === 1;
    const singles = products.filter((p) => p.kind === "single");
    products.forEach((product) => {
      const first = orderTiersByQuantity(product.variants, group.prefix)[0];
      const visibility = new Set(product.variants.map((v) => v.visibleInCalculator !== false));
      const materials =
        orderTiersByQuantity(product.variants, group.prefix).find(
          (v) => (v.materialSizeOptions?.length ?? 0) > 0
        )?.materialSizeOptions ?? [];
      lines.push({
        id: product.kind === "tiers" ? group.prefix : `${group.prefix}::${first.key}`,
        groupPrefix: group.prefix,
        groupName: group.label,
        name: product.kind === "tiers" ? group.label : first.label || group.label,
        showGroupName: !alone,
        kind: product.kind,
        keys: product.variants.map((v) => v.key),
        hidden: visibility.size === 1 && !visibility.has(true),
        mixedVisibility: visibility.size > 1,
        scope: alone ? "group" : "product",
        // Produkt z tabelą nakładów w grupie mieszanej (nietypowe) nie ma strzałek.
        position: alone
          ? withCards.indexOf(group) + 1
          : product.kind === "single"
            ? singles.indexOf(product) + 1
            : 1,
        scopeSize: alone ? withCards.length : product.kind === "single" ? singles.length : 1,
        legend: pickProductLegend(product.variants, group.prefix),
        materialSizeOptions: materials.map((o) => ({ ...o })),
      });
    });
  });
  return lines;
}

/** Zdanie dla czytnika ekranu po przesunięciu: „Teczki A4: pozycja 2 z 5”. */
export function describeCardPosition(
  line: Pick<CardLine, "name" | "position" | "scopeSize">
): string {
  return `${line.name}: pozycja ${line.position} z ${line.scopeSize}`;
}

export function canMove(line: CardLine, direction: MoveDirection): boolean {
  return direction === "up" ? line.position > 1 : line.position < line.scopeSize;
}

export interface CardsState {
  variants: VariantDefinition[];
  registry: PriceSubgroupsMap;
}

/**
 * Przesuwa kartę o jedno miejsce. Przenumerowuje wyłącznie tę kategorię (0…n−1, bez
 * duplikatów i luk). Numer grupy trafia do rejestru i na KAŻDY próg grupy; numer
 * produktu za sztukę do jego wariantu. Kolejność progów się nie zmienia.
 */
export function moveCard(
  categoryId: string,
  state: CardsState,
  lineId: string,
  direction: MoveDirection,
  now: string,
  isCard: IsCardGroup = EVERY_GROUP
): CardsState {
  const lines = buildCardLines(categoryId, state.variants, state.registry, isCard);
  const line = lines.find((l) => l.id === lineId);
  if (!line || !canMove(line, direction)) return state;
  const step = direction === "up" ? -1 : 1;

  if (line.scope === "product") {
    const group = listGroups(categoryId, state.variants, state.registry[categoryId]).find(
      (g) => g.prefix === line.groupPrefix
    );
    if (!group) return state;
    const singles = groupProducts(group).filter((p) => p.kind === "single");
    const from = singles.findIndex((p) => p.variants[0].key === line.keys[0]);
    const to = from + step;
    if (from < 0 || to < 0 || to >= singles.length) return state;
    const reordered = [...singles];
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    const renumber = new Map<string, number>();
    reordered.forEach((p, i) => renumber.set(p.variants[0].key, i));
    return {
      registry: state.registry,
      variants: state.variants.map((v) =>
        renumber.has(v.key) &&
        v.categoryId === categoryId &&
        v.subcategoryPrefix === line.groupPrefix &&
        v.sortOrder !== renumber.get(v.key)
          ? { ...v, sortOrder: renumber.get(v.key) as number, updatedAt: now }
          : v
      ),
    };
  }

  const groups = listGroups(categoryId, state.variants, state.registry[categoryId]);
  const from = groups.findIndex((g) => g.prefix === line.groupPrefix);
  // Sąsiad = najbliższa grupa, która ma kartę (puste grupy lokalne zostają na swoich miejscach).
  let to = from + step;
  const hasNoCard = (g: CardGroup): boolean =>
    g.variants.length === 0 || !isCard(g.prefix, g.variants);
  while (to >= 0 && to < groups.length && hasNoCard(groups[to])) to += step;
  if (from < 0 || to < 0 || to >= groups.length) return state;
  const reordered = [...groups];
  [reordered[from], reordered[to]] = [reordered[to], reordered[from]];

  let variants = state.variants;
  const registry: PriceSubgroupsMap = { ...state.registry };
  registry[categoryId] = { ...(state.registry[categoryId] ?? {}) };
  reordered.forEach((group, index) => {
    if (group.variants.length > 0 && !isCard(group.prefix, group.variants)) return;
    const current = registry[categoryId][group.prefix];
    if (current && current.sortOrder !== index) {
      registry[categoryId][group.prefix] = { ...current, sortOrder: index };
    }
    const needsVariants = group.variants.some((v) => v.subgroupSortOrder !== index);
    if (needsVariants) {
      variants = applySubgroupToVariants(
        categoryId,
        group.prefix,
        { subgroupSortOrder: index },
        variants,
        now
      );
    }
  });
  return { variants, registry };
}

function mapKeys(
  variants: VariantDefinition[],
  keys: readonly string[],
  change: (v: VariantDefinition) => VariantDefinition
): VariantDefinition[] {
  const set = new Set(keys);
  return variants.map((v) => (set.has(v.key) ? change(v) : v));
}

/** „Ukryj”/„Pokaż”: widoczność na wszystkich progach produktu naraz; ceny nietknięte. */
export function setCardHidden(
  variants: VariantDefinition[],
  line: Pick<CardLine, "keys">,
  hidden: boolean,
  now: string
): VariantDefinition[] {
  return mapKeys(variants, line.keys, (v) =>
    (v.visibleInCalculator !== false) === !hidden
      ? v
      : { ...v, visibleInCalculator: !hidden, updatedAt: now }
  );
}

/** Opis pod nazwą: ten sam tekst na wszystkich progach produktu (pusty tekst czyści). */
export function setCardLegend(
  variants: VariantDefinition[],
  line: Pick<CardLine, "keys">,
  legend: string,
  now: string
): VariantDefinition[] {
  const text = legend.trim();
  return mapKeys(variants, line.keys, (v) =>
    v.legend === text ? v : { ...v, legend: text, updatedAt: now }
  );
}

export const MAX_MATERIAL_ROWS = 20;

export interface MaterialRowInput {
  material: string;
  size: string;
}

export interface MaterialRowError {
  index: number;
  field: "material" | "size" | "list";
  message: string;
}

export type MaterialValidation =
  | { ok: true; options: MaterialSizeOption[] }
  | { ok: false; errors: MaterialRowError[] };

function sameText(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase("pl") === b.trim().toLocaleLowerCase("pl");
}

/** Pusty wiersz jest pomijany; powtórzony (materiał + rozmiar) to błąd przy polu. */
export function validateMaterialRows(rows: readonly MaterialRowInput[]): MaterialValidation {
  const errors: MaterialRowError[] = [];
  const options: MaterialSizeOption[] = [];
  const seenAt: number[] = [];
  if (rows.length > MAX_MATERIAL_ROWS) {
    errors.push({
      index: MAX_MATERIAL_ROWS,
      field: "list",
      message: `Najwyżej ${MAX_MATERIAL_ROWS} materiałów.`,
    });
  }
  rows.forEach((row, index) => {
    const material = row.material.trim();
    const size = row.size.trim();
    if (!material && !size) return;
    const dup = seenAt.find((i) => {
      const other = rows[i];
      return sameText(other.material, material) && sameText(other.size, size);
    });
    if (dup !== undefined) {
      errors.push({
        index,
        field: "material",
        message: `Ten materiał jest już w wierszu ${dup + 1}.`,
      });
      return;
    }
    seenAt.push(index);
    options.push({ material, size });
  });
  return errors.length > 0 ? { ok: false, errors } : { ok: true, options };
}

/** Lista materiałów dotyczy całej grupy (jak dotąd): ta sama na każdym progu i pozycji grupy. */
export function setGroupMaterialOptions(
  variants: VariantDefinition[],
  categoryId: string,
  groupPrefix: string,
  options: readonly MaterialSizeOption[],
  now: string
): VariantDefinition[] {
  const next = options.length > 0 ? options.map((o) => ({ ...o })) : undefined;
  return variants.map((v) =>
    v.categoryId === categoryId &&
    v.subcategoryPrefix === groupPrefix &&
    JSON.stringify(v.materialSizeOptions) !== JSON.stringify(next)
      ? { ...v, materialSizeOptions: next, updatedAt: now }
      : v
  );
}
