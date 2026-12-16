import { getPrice } from "../services/priceService";
import {
  buildMaterialAssignmentKey,
  materialTierKeyPrefix,
  type DynamicMaterialCategoryId,
} from "./dynamicMaterials";
import { isTombstoned } from "./tombstones";
import {
  buildTierSuffix,
  normalizePricePrefix,
  parseTierSuffix,
  slugifyKeySegment,
} from "./variantKeys";

export const WLEPKI_NEW_SZT_VALUE = "__wlepki_nowa_tabela_szt__";
export const WLEPKI_NEW_M2_VALUE = "__wlepki_nowa_grupa_m2__";

export type WlepkiTierKind = "szt" | "m2";

export interface WlepkiWizardOption {
  value: string;
  label: string;
}

export interface WlepkiWizardTarget {
  kind: WlepkiTierKind;
  source: "native" | "dynamic" | "new";
  prefix: string;
  materialId?: string;
}

export interface WlepkiExtraMaterial {
  kind: WlepkiTierKind;
  id: string;
  name: string;
}

const SZT_TABLE_NAMES: Record<string, string> = {
  "papier-sra3": "papier SRA3",
  "folia-sra3": "folia SRA3",
  "plotowane-papier": "plotowane papier",
  "plotowane-folia": "plotowane folia",
};

function pieceTables(): Array<{ id: string; tiers?: Array<{ qty: number }> }> {
  const data = getPrice("wlepkiNaklejki") as { pieceTables?: unknown } | undefined;
  return (Array.isArray(data?.pieceTables) ? data.pieceTables : []) as Array<{
    id: string;
    tiers?: Array<{ qty: number }>;
  }>;
}

export function getWlepkiNativeSztPrefixOptions(): WlepkiWizardOption[] {
  return pieceTables().map((table) => ({
    value: `wlepki-szt-${table.id}-`,
    label: `Naklejki ${SZT_TABLE_NAMES[table.id] ?? table.id.replace(/-/g, " ")} – nowy próg (szt.)`,
  }));
}

const M2_GROUP_NAMES: Record<string, string> = {
  wlepki_obrys_folia: "wycinane po obrysie",
  wlepki_polipropylen: "polipropylenowe",
  wlepki_standard_folia: "standardowe folia",
};

function staticM2Groups(): Array<{
  id: string;
  tiers?: Array<{ min: number; max: number | null }>;
}> {
  const data = getPrice("wlepkiNaklejki") as { groups?: unknown } | undefined;
  return (Array.isArray(data?.groups) ? data.groups : []) as Array<{
    id: string;
    tiers?: Array<{ min: number; max: number | null }>;
  }>;
}

export function getWlepkiGroupKeyBase(groupId: string): string {
  return groupId.replace(/_/g, "-");
}

export function getWlepkiNativeM2PrefixOptions(): WlepkiWizardOption[] {
  return staticM2Groups().map((group) => ({
    value: `${getWlepkiGroupKeyBase(group.id)}-`,
    label: `Naklejki ${M2_GROUP_NAMES[group.id] ?? humanizeWlepkiId(group.id.replace(/^wlepki_/, ""))} – nowy zakres (m²)`,
  }));
}

function dynamicCategory(kind: WlepkiTierKind): DynamicMaterialCategoryId {
  return kind === "szt" ? "wlepkiSzt" : "wlepkiM2";
}

export function getWlepkiDynamicTierOptions(
  materials: ReadonlyArray<WlepkiExtraMaterial>
): WlepkiWizardOption[] {
  const seen = new Set<string>();
  const options: WlepkiWizardOption[] = [];
  for (const material of materials) {
    const value = materialTierKeyPrefix(dynamicCategory(material.kind), material.id);
    if (seen.has(value)) continue;
    seen.add(value);
    options.push({
      value,
      label: `Naklejki ${material.name} – nowy próg (${material.kind === "szt" ? "szt." : "m²"})`,
    });
  }
  return options;
}

function getWlepkiStaticMaterialIds(kind: WlepkiTierKind): string[] {
  if (kind === "szt") return pieceTables().map((t) => t.id);
  const data = getPrice("wlepkiNaklejki") as { groups?: Array<{ id: string }> } | undefined;
  return (data?.groups ?? []).map((g) => slugifyKeySegment(g.id));
}

export function getWlepkiNewMaterialOptions(): WlepkiWizardOption[] {
  return [
    { value: WLEPKI_NEW_SZT_VALUE, label: "Nowy rodzaj naklejki – tabela szt." },
    { value: WLEPKI_NEW_M2_VALUE, label: "Nowy rodzaj naklejki – grupa m²" },
  ];
}

export function getWlepkiReservedPrefixes(
  materials: ReadonlyArray<WlepkiExtraMaterial> = []
): string[] {
  return [
    ...getWlepkiNativeSztPrefixOptions().map((o) => o.value),
    ...getWlepkiNativeM2PrefixOptions().map((o) => o.value),
    ...materials.map((m) => materialTierKeyPrefix(dynamicCategory(m.kind), m.id)),
  ];
}

/**
 * Prefiks, który zbudowałaby nowa podgrupa custom, nie może zaczynać się jak
 * prefiks czytany przez natywny kalkulator Wlepek — jej klucze `…-{ilość}`
 * zostałyby wciągnięte do tabeli fabrycznej (mergeStoredNumericTiers skanuje
 * klucze po prefiksie). Dotyczy tylko Wlepek; sprawdzane przy tworzeniu.
 */
export function hasWithinCategoryReservedPrefixCollision(
  categoryId: string,
  subgroupLabel: string,
  materials: ReadonlyArray<WlepkiExtraMaterial> = []
): boolean {
  if (categoryId !== "wlepki") return false;
  const slug = slugifyKeySegment(subgroupLabel);
  if (!slug) return false;
  const candidate = `${normalizePricePrefix(categoryId)}${slug}-`;
  return getWlepkiReservedPrefixes(materials).some((prefix) => candidate.startsWith(prefix));
}

export const WLEPKI_RESERVED_PREFIX_MESSAGE =
  "Nazwa zaczyna się jak istniejąca tabela cen Naklejek — wybierz ją z listy albo wpisz inną nazwę.";

export function resolveWlepkiWizardTarget(
  value: string,
  dynamicOptions: ReadonlyArray<WlepkiWizardOption>,
  dynamicMaterials: ReadonlyArray<WlepkiExtraMaterial>
): WlepkiWizardTarget | null {
  if (value === WLEPKI_NEW_SZT_VALUE) return { kind: "szt", source: "new", prefix: value };
  if (value === WLEPKI_NEW_M2_VALUE) return { kind: "m2", source: "new", prefix: value };
  if (getWlepkiNativeSztPrefixOptions().some((o) => o.value === value)) {
    return { kind: "szt", source: "native", prefix: value };
  }
  if (getWlepkiNativeM2PrefixOptions().some((o) => o.value === value)) {
    return { kind: "m2", source: "native", prefix: value };
  }
  if (dynamicOptions.some((o) => o.value === value)) {
    const material = dynamicMaterials.find(
      (m) => materialTierKeyPrefix(dynamicCategory(m.kind), m.id) === value
    );
    if (material) {
      return { kind: material.kind, source: "dynamic", prefix: value, materialId: material.id };
    }
  }
  return null;
}

export function isWlepkiNativeTierPrefix(prefix: string): boolean {
  return [...getWlepkiNativeSztPrefixOptions(), ...getWlepkiNativeM2PrefixOptions()].some(
    (o) => o.value === prefix
  );
}

export function buildWlepkiNewMaterialWrite(
  kind: WlepkiTierKind,
  name: string,
  tier: { min: number; max: number | null },
  price: number
): {
  categoryId: DynamicMaterialCategoryId;
  materialId: string;
  variantKey: string;
  tierKey: string;
  price: number;
} | null {
  const materialId = slugifyKeySegment(name);
  if (!materialId) return null;
  if (!Number.isInteger(tier.min) || tier.min < (kind === "szt" ? 1 : 0)) return null;
  if (kind === "szt" && tier.max !== null) return null;
  if (tier.max !== null && (!Number.isInteger(tier.max) || tier.max <= tier.min)) return null;
  if (!(price > 0)) return null;
  const categoryId = dynamicCategory(kind);
  return {
    categoryId,
    materialId,
    variantKey: buildMaterialAssignmentKey(categoryId, materialId),
    tierKey: `${materialTierKeyPrefix(categoryId, materialId)}${buildTierSuffix(tier.min, tier.max)}`,
    price,
  };
}

export function buildWlepkiSztTierKey(
  source: "native" | "dynamic",
  prefix: string,
  qty: number
): string {
  return source === "native" ? `${prefix}${qty}` : `${prefix}${buildTierSuffix(qty, null)}`;
}

/** Istniejące, nieusunięte ilości tabeli szt. (fabryczne + zapisane pod prefiksem). */
export function getWlepkiExistingSztQtys(
  prefix: string,
  prices: Record<string, unknown>
): number[] {
  const qtys = new Set<number>();
  const table = pieceTables().find((t) => `wlepki-szt-${t.id}-` === prefix);
  for (const tier of table?.tiers ?? []) {
    if (!isTombstoned(prices, `${prefix}${tier.qty}`)) qtys.add(tier.qty);
  }
  for (const [key, value] of Object.entries(prices)) {
    if (!key.startsWith(prefix) || typeof value !== "number") continue;
    const match = key.slice(prefix.length).match(/^(\d+)(?:-(\d+)|\+)?$/);
    if (match && !isTombstoned(prices, key)) qtys.add(Number(match[2] ?? match[1]));
  }
  return [...qtys];
}

/** Istniejące, nieusunięte zakresy m² grupy fabrycznej (fabryczne + dopisane w szkicu). */
export function getWlepkiExistingNativeM2Tiers(
  prefix: string,
  prices: Record<string, unknown>
): Array<{ min: number; max: number | null }> {
  const tiers = new Map<string, { min: number; max: number | null }>();
  const group = staticM2Groups().find((g) => `${getWlepkiGroupKeyBase(g.id)}-` === prefix);
  for (const tier of group?.tiers ?? []) {
    const key = `${prefix}${buildTierSuffix(tier.min, tier.max)}`;
    if (!isTombstoned(prices, key)) tiers.set(key, { min: tier.min, max: tier.max });
  }
  for (const [key, value] of Object.entries(prices)) {
    if (!key.startsWith(prefix) || typeof value !== "number" || !(value > 0)) continue;
    const suffix = key.slice(prefix.length);
    const parsed = parseTierSuffix(suffix);
    if (!parsed || buildTierSuffix(parsed.min, parsed.max) !== suffix) continue;
    if (!isTombstoned(prices, key)) tiers.set(key, { min: parsed.min, max: parsed.max });
  }
  return [...tiers.values()];
}

export interface WlepkiTierEvaluationInput {
  target: WlepkiWizardTarget;
  nameRaw: string;
  fromRaw: string;
  toRaw: string;
  price: { state: "ok" | "do-uzupelnienia" | "blad"; value: number | null };
  existingSztQtys: ReadonlyArray<number>;
  existingM2Tiers: ReadonlyArray<{ min: number; max: number | null }>;
  takenMaterialIds: ReadonlyArray<string>;
}

export interface WlepkiTierEvaluation {
  error: string | null;
  tierKey: string | null;
  tier: { min: number; max: number | null } | null;
  price: number | null;
  newMaterial: ReturnType<typeof buildWlepkiNewMaterialWrite>;
}

const WHOLE_NUMBER = /^\d+$/;

function rangesOverlap(
  a: { min: number; max: number | null },
  b: { min: number; max: number | null }
): boolean {
  const aMax = a.max ?? Number.POSITIVE_INFINITY;
  const bMax = b.max ?? Number.POSITIVE_INFINITY;
  return a.min <= bMax && b.min <= aMax;
}

export function evaluateWlepkiTierInput(input: WlepkiTierEvaluationInput): WlepkiTierEvaluation {
  const fail = (error: string): WlepkiTierEvaluation => ({
    error,
    tierKey: null,
    tier: null,
    price: null,
    newMaterial: null,
  });
  const { target } = input;
  const fromRaw = input.fromRaw.trim();
  const toRaw = input.toRaw.trim();

  const name = input.nameRaw.trim();
  if (target.source === "new") {
    if (!name) return fail("Uzupełnij: Nazwa nowego rodzaju naklejki.");
    const materialId = slugifyKeySegment(name);
    if (!materialId) return fail("Nazwa musi zawierać przynajmniej jedną literę lub cyfrę.");
    if (
      input.takenMaterialIds.includes(materialId) ||
      getWlepkiStaticMaterialIds(target.kind).includes(materialId)
    ) {
      return fail("Rodzaj naklejki o tej nazwie już istnieje — wybierz go z listy.");
    }
  }

  let min: number;
  let max: number | null = null;
  if (target.kind === "szt") {
    if (!fromRaw) return fail("Uzupełnij: Ilość (szt.).");
    if (!WHOLE_NUMBER.test(fromRaw) || Number(fromRaw) < 1) {
      return fail("Ilość musi być liczbą całkowitą większą od 0.");
    }
    min = Number(fromRaw);
    if (target.source !== "new" && input.existingSztQtys.includes(min)) {
      return fail(
        "Ten próg już istnieje — zmień jego cenę w tabeli poniżej albo wpisz inną ilość."
      );
    }
  } else {
    if (!fromRaw) return fail("Uzupełnij: Od (m²).");
    if (!WHOLE_NUMBER.test(fromRaw)) return fail("„Od” (m²) musi być liczbą całkowitą ≥ 0.");
    min = Number(fromRaw);
    if (toRaw) {
      if (!WHOLE_NUMBER.test(toRaw)) return fail("„Do” (m²) musi być liczbą całkowitą.");
      max = Number(toRaw);
      if (max <= min) return fail("„Do” (m²) musi być większe niż „od” — albo zostaw puste.");
    }
    if (target.source === "native" && min < 1) return fail("„Od” (m²) musi być co najmniej 1.");
    if (
      target.source === "native" &&
      input.existingM2Tiers.some((t) => t.min === min && t.max === max)
    ) {
      return fail("Ten zakres już istnieje — zmień jego cenę w tabeli poniżej albo wpisz inny.");
    }
    if (
      target.source !== "new" &&
      input.existingM2Tiers.some((t) => rangesOverlap(t, { min, max }))
    ) {
      return fail("Ten zakres nakłada się z istniejącym progiem — wybierz wolny zakres.");
    }
  }

  if (input.price.state === "blad") return fail("Cena musi być liczbą ≥ 0.");
  if (input.price.state !== "ok" || !((input.price.value ?? 0) > 0)) {
    return fail("Wpisz cenę większą od 0 — próg bez ceny nie może istnieć.");
  }
  const price = input.price.value as number;

  if (target.source === "new") {
    const write = buildWlepkiNewMaterialWrite(target.kind, name, { min, max }, price);
    return write
      ? { error: null, tierKey: write.tierKey, tier: { min, max }, price, newMaterial: write }
      : fail("Nie można utworzyć rodzaju naklejki z tych danych.");
  }

  const tierKey =
    target.kind === "szt"
      ? buildWlepkiSztTierKey(target.source, target.prefix, min)
      : `${target.prefix}${buildTierSuffix(min, max)}`;
  return { error: null, tierKey, tier: { min, max }, price, newMaterial: null };
}

function humanizeWlepkiId(id: string): string {
  return id.replace(/[-_]/g, " ");
}

export type WlepkiNameResolver = (kind: WlepkiTierKind, id: string) => string | undefined;

function formatM2Tier(min: number, max: number | null): string {
  return max === null ? `${min}+ m²` : `${min}–${max} m²`;
}

/**
 * Polska etykieta progu Wlepek dla kluczy spoza stałej tabeli PRICE_LABELS:
 * nowe ilości w tabelach fabrycznych oraz progi materiałów dynamicznych.
 * null, gdy klucz nie jest progiem Wlepek tego kształtu.
 */
export function getWlepkiAutoLabel(key: string, resolveName: WlepkiNameResolver): string | null {
  const m2 = key.match(/^wlepki-grupa-(.+)-(\d+-\d+|\d+\+)$/);
  if (m2) {
    const tier = parseTierSuffix(m2[2]);
    if (tier) {
      const name = resolveName("m2", m2[1]) ?? humanizeWlepkiId(m2[1]);
      return `Naklejki ${name} – ${formatM2Tier(tier.min, tier.max)}`;
    }
  }

  const szt = key.match(/^wlepki-szt-tabela-(.+)-(\d+-\d+|\d+\+|\d+)$/);
  if (szt) {
    const tier = parseTierSuffix(szt[2]);
    const qty = tier ? (tier.max ?? tier.min) : Number(szt[2]);
    if (Number.isFinite(qty)) {
      const name = resolveName("szt", szt[1]) ?? humanizeWlepkiId(szt[1]);
      return `Naklejki ${name} – ${qty} szt.`;
    }
  }

  for (const table of pieceTables()) {
    const prefix = `wlepki-szt-${table.id}-`;
    if (!key.startsWith(prefix)) continue;
    const qty = key.slice(prefix.length);
    if (/^\d+$/.test(qty)) {
      const name = SZT_TABLE_NAMES[table.id] ?? humanizeWlepkiId(table.id);
      return `Naklejki ${name} – ${Number(qty)} szt.`;
    }
  }

  for (const group of staticM2Groups()) {
    const prefix = `${getWlepkiGroupKeyBase(group.id)}-`;
    if (!key.startsWith(prefix)) continue;
    const tier = parseTierSuffix(key.slice(prefix.length));
    if (tier && buildTierSuffix(tier.min, tier.max) === key.slice(prefix.length)) {
      const name = M2_GROUP_NAMES[group.id] ?? humanizeWlepkiId(prefix.slice("wlepki-".length, -1));
      return `Naklejki ${name} – ${formatM2Tier(tier.min, tier.max)}`;
    }
  }

  const custom = key.match(/^wlepki-(.+?)-(\d+)$/);
  if (custom && !key.startsWith("wlepki-modifier-")) {
    return `Naklejki ${humanizeWlepkiId(custom[1])} – ${Number(custom[2])} szt.`;
  }
  if (key.startsWith("wlepki-") && !key.startsWith("wlepki-modifier-")) {
    return `Naklejki ${humanizeWlepkiId(key.slice("wlepki-".length))}`;
  }
  return null;
}

export function getWlepkiDynamicSectionTitle(
  key: string,
  resolveName: WlepkiNameResolver
): string | null {
  const m2 = key.match(/^wlepki-grupa-(.+)-(?:\d+-\d+|\d+\+)$/);
  if (m2) return `NAKLEJKI ${(resolveName("m2", m2[1]) ?? humanizeWlepkiId(m2[1])).toUpperCase()}`;
  const szt = key.match(/^wlepki-szt-tabela-(.+)-(?:\d+-\d+|\d+\+|\d+)$/);
  if (szt) {
    return `NAKLEJKI ${(resolveName("szt", szt[1]) ?? humanizeWlepkiId(szt[1])).toUpperCase()}`;
  }
  return null;
}
