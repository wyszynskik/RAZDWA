/**
 * Pure functions for building price key strings.
 * No DOM, no localStorage, no side effects — safe to import in tests.
 */

export function slugifyKeySegment(value: string): string {
  return (
    String(value ?? "")
      .normalize("NFD")
      // eslint-disable-next-line no-misleading-character-class
      .replace(/[̀-ͯ]/g, "")
      .replace(/[łŁ]/g, "l") // ł Ł
      .replace(/[śŚ]/g, "s") // ś Ś
      .replace(/[żŻźŹ]/g, "z") // ż Ż ź Ź
      .replace(/[ćĆ]/g, "c") // ć Ć
      .replace(/[ńŃ]/g, "n") // ń Ń
      .replace(/[ąĄ]/g, "a") // ą Ą
      .replace(/[ęĘ]/g, "e") // ę Ę
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .replace(/-{2,}/g, "-")
  );
}

export function normalizePricePrefix(prefix: string): string {
  const trimmed = String(prefix ?? "").trim();
  if (!trimmed) return "nowa-";
  return trimmed.endsWith("-") ? trimmed : `${trimmed}-`;
}

export function buildUniquePriceKey(
  prefix: string,
  label: string,
  existingKeys: Record<string, unknown>
): string {
  const baseKey = `${normalizePricePrefix(prefix)}${slugifyKeySegment(label) || "nowy-produkt"}`;
  if (!(baseKey in existingKeys)) return baseKey;

  let counter = 2;
  let candidate = `${baseKey}-${counter}`;
  while (candidate in existingKeys) {
    counter += 1;
    candidate = `${baseKey}-${counter}`;
  }
  return candidate;
}

export const QUANTITY_BASED_CATEGORIES: ReadonlySet<string> = new Set([
  "dyplomy",
  "dyplomy-eko",
  "vouchery",
  "ulotki",
  "zaproszenia",
  "wizytowki",
  "broszury-katalogi",
  // Custom subgroups only (Plakaty A4-A3 / Plakaty A3-A0 mają zerowe
  // natywne, ilościowe prefiksy VariantDefinition — każdy próg admin
  // dodaje przez "Nowa podkategoria", więc to bezpiecznie odblokowuje
  // resolveFormPriceFormula/showModeToggle bez wpływu na istniejące dane.
  "plakaty-a4-a3",
  "plakaty-wf",
  "solwent",
]);

export function isQuantityBasedCategory(categoryId: string): boolean {
  return QUANTITY_BASED_CATEGORIES.has(categoryId);
}

/**
 * Categories whose ADMIN-CREATED CUSTOM SUBGROUPS ("Nowa podkategoria…" in
 * Ustawienia) are quantity-tiered — i.e. the price key's numeric suffix is a
 * real quantity threshold, not an incidental artifact of the form. Today
 * that is plakaty-a4-a3 only: it is the sole category where a custom
 * subgroup's rendering (dynamicSubgroups.ts) actually interpolates between
 * quantity tiers.
 *
 * This is deliberately NOT the same thing as isCustomSubgroupSelection()
 * being true — that only means "the selected prefix is an admin-created
 * subgroup for this category," true for artykuly/uslugi too. Before this
 * set existed, the "Dodaj wariant" form asked for a quantity on every new
 * custom subgroup regardless of category, so a new artykuly/uslugi
 * subgroup entry got a numeric-suffixed key that looked like a quantity
 * tier but was never treated as one anywhere in their (flat, price*qty)
 * rendering — a real customer-facing bug (see ustawienia.test.ts).
 */
export const QTY_TIERED_SUBGROUP_CATEGORIES: ReadonlySet<string> = new Set(["plakaty-a4-a3"]);

export function isQtyTieredSubgroupCategory(categoryId: string): boolean {
  return QTY_TIERED_SUBGROUP_CATEGORIES.has(categoryId);
}

/**
 * Categories that render their custom subgroups through their OWN bespoke
 * calculator (src/categories/artykuly-biurowe.ts, uslugi.ts), NOT through
 * the generic Product/dynamicSubgroups pipeline. They are deliberately
 * excluded from the generic "choose a calcScheme → form + tiered legend"
 * system: they already have a working subgroup UX, and mounting the generic
 * renderer on top would double-render the same subgroups. Both the admin
 * form (scheme dropdown) and the client-side router mount skip them.
 */
export const NATIVE_SUBGROUP_RENDERER_CATEGORIES: ReadonlySet<string> = new Set([
  "artykuly",
  "uslugi",
]);

export function hasNativeSubgroupRenderer(categoryId: string): boolean {
  return NATIVE_SUBGROUP_RENDERER_CATEGORIES.has(categoryId);
}

/**
 * Kategorie, których WŁASNY widok sam montuje podgrupy custom (we własnej
 * zakładce, z własnym hostId) — router NIE może montować ich generycznie,
 * inaczej powstałby duplikat w DOM. Różni się od
 * NATIVE_SUBGROUP_RENDERER_CATEGORIES: te kategorie WCIĄŻ używają generycznego
 * pipeline'u podgrup (ten sam calcScheme/edycja w Ustawieniach) — przejęte jest
 * tylko MIEJSCE montażu na kalkulatorze. Dlatego sprawdzane wyłącznie w routerze
 * (mountDynamicSubgroupsFor), nigdy w gatingu formularza Ustawień.
 * Dziś: plakaty-a4-a3 (podgrupy w zakładce „Ekonomiczne", wzorzec dyplomy-eko).
 */
export const VIEW_SELF_MOUNTS_SUBGROUPS: ReadonlySet<string> = new Set(["plakaty-a4-a3"]);

export function viewSelfMountsSubgroups(categoryId: string): boolean {
  return VIEW_SELF_MOUNTS_SUBGROUPS.has(categoryId);
}

/**
 * Builds a deterministic base key for quantity-based categories.
 * qty – raw quantity value, e.g. "100". broszury-katalogi's built-in a4/a5/dl
 * tiers still use legacy "51-1000" range suffixes in prices.json, but the
 * "Dodaj wariant" form (ustawienia.ts) only ever produces plain-integer qty
 * for this category too — a range suffix can't be interpolated as a numeric
 * quantity by classifyVariantsIntoProducts, so it was never renderable.
 */
export function buildQuantityKey(categoryId: string, prefix: string, qty: string): string {
  const q = qty.trim();
  switch (categoryId) {
    case "vouchery": {
      // key schema: vouchery-{qty}-{side}  (reversed vs prefix order)
      const m = prefix.match(/^vouchery-(jed|dwu)-?$/);
      if (m) return `vouchery-${q}-${m[1]}`;
      return `${prefix}${q}`;
    }
    case "wizytowki":
      // key schema: {prefix}{qty}szt  (no dash before szt)
      return `${prefix}${q}szt`;
    default:
      // dyplomy, ulotki, zaproszenia, broszury-katalogi
      return `${prefix}${q}`;
  }
}

export function buildUniqueQuantityKey(
  categoryId: string,
  prefix: string,
  qty: string,
  existingKeys: Record<string, unknown>
): string {
  const baseKey = buildQuantityKey(categoryId, prefix, qty);
  if (!(baseKey in existingKeys)) return baseKey;

  let counter = 2;
  let candidate = `${baseKey}-${counter}`;
  while (candidate in existingKeys) {
    counter += 1;
    candidate = `${baseKey}-${counter}`;
  }
  return candidate;
}

/**
 * Returns the base key for a variant if it already exists in existingKeys,
 * or null if it does not. Used to detect semantic duplicates before creating
 * a new key via buildUnique*.
 *
 * For qty-based categories the base key is built via buildQuantityKey so
 * category-specific schemas (e.g. vouchery reversal) are respected.
 * For non-qty categories the base key is prefix + slugified label.
 *
 * Returns null when qty is empty for a qty-based category — caller must
 * validate qty before calling this function.
 */
export function findVariantBySignature(
  categoryId: string,
  prefix: string,
  label: string,
  qty: string,
  existingKeys: Record<string, unknown>
): string | null {
  let baseKey: string;
  if (isQuantityBasedCategory(categoryId)) {
    const trimmedQty = qty.trim();
    if (!trimmedQty) return null;
    baseKey = buildQuantityKey(categoryId, prefix, trimmedQty);
  } else {
    const segment = slugifyKeySegment(label) || "nowy-produkt";
    baseKey = `${normalizePricePrefix(prefix)}${segment}`;
  }
  return baseKey in existingKeys ? baseKey : null;
}

/**
 * Builds a unique prefix for a custom subgroup.
 *
 * @param existingKeys        - full prices map (for key collision detection)
 * @param existingPrefixes    - current category's custom prefix map (optional)
 */
/**
 * Reserved subcategoryPrefix marking a VariantDefinition row as a
 * material-assignment record (see src/core/dynamicMaterials.ts), not a real
 * customer-facing product/subgroup. Never emitted by slugifyKeySegment or
 * buildUniqueSubgroupPrefix (they only ever produce hyphen-separated
 * segments), so it can never collide with an admin-created subgroup prefix.
 */
export const MATERIAL_ASSIGNMENT_PREFIX = "__material__";

/**
 * Builds the tier-price key suffix, matching the convention read by
 * overrideTiersWithStoredPrices() in src/core/compat.ts: `{min}+` for
 * open-ended tiers (max === null or max > 50000), otherwise `{min}-{max}`.
 */
export function buildTierSuffix(min: number, max: number | null): string {
  return max === null || max > 50000 ? `${min}+` : `${min}-${max}`;
}

/**
 * Inverse of buildTierSuffix(). Returns null for anything that isn't exactly
 * `{min}+` or `{min}-{max}` with finite non-negative integers — callers must
 * drop unparseable keys rather than guess.
 */
export function parseTierSuffix(suffix: string): { min: number; max: number | null } | null {
  const openEnded = suffix.match(/^(\d+)\+$/);
  if (openEnded) {
    return { min: Number(openEnded[1]), max: null };
  }

  const ranged = suffix.match(/^(\d+)-(\d+)$/);
  if (ranged) {
    const min = Number(ranged[1]);
    const max = Number(ranged[2]);
    if (max < min) return null;
    return { min, max };
  }

  return null;
}

export function buildUniqueSubgroupPrefix(
  basePrefix: string,
  subgroupLabel: string,
  existingKeys: Record<string, unknown>,
  existingPrefixes: Record<string, unknown> = {}
): string {
  const base = normalizePricePrefix(basePrefix);
  const subgroupSegment = slugifyKeySegment(subgroupLabel) || "podkategoria";
  const existing = new Set([...Object.keys(existingKeys), ...Object.keys(existingPrefixes)]);

  // D-252: wynik zawsze kończy się „-”. Bez niej nakład 100 produktu „…-2” miałby klucz
  // „…-2100”, czyli nakład 2100 produktu „…-”. Zajęta jest też stara postać bez kreski.
  const isTaken = (candidate: string): boolean =>
    existing.has(candidate) || existing.has(candidate.replace(/-$/, ""));

  let candidate = `${base}${subgroupSegment}-`;
  if (existing.has(candidate)) {
    let counter = 2;
    candidate = `${base}${subgroupSegment}-${counter}-`;
    while (isTaken(candidate)) {
      counter += 1;
      candidate = `${base}${subgroupSegment}-${counter}-`;
    }
  }
  return candidate;
}

/**
 * True when the slugified subgroup label carries no usable segment at all
 * (e.g. "!!!", only diacritics-as-combining-marks) — buildUniqueSubgroupPrefix
 * would silently fall back to the generic "podkategoria" segment instead of
 * surfacing this to the admin, so callers must check this BEFORE building the
 * prefix and block with an explicit message.
 */
export function isEmptySubgroupSegment(subgroupLabel: string): boolean {
  return slugifyKeySegment(subgroupLabel) === "";
}

/**
 * True when creating a new custom subgroup named `subgroupLabel` under
 * `categoryId` would make buildUniqueSubgroupPrefix() produce a prefix with
 * the category segment duplicated — basePrefix is always
 * normalizePricePrefix(categoryId) (see resolveNewSubgroupBasePrefix in
 * ustawienia.ts), so an admin typing a subgroup name that itself starts with
 * the category's own name (e.g. category "zaproszenia" + subgroup name
 * "Zaproszenia Kreda 350g") produces `zaproszenia-` + `zaproszenia-kreda-350g`
 * = `zaproszenia-zaproszenia-kreda-350g-` instead of the intended
 * `zaproszenia-kreda-350g-`. Exact-segment comparison (categorySlug itself,
 * or categorySlug followed by a hyphen) — never a bare substring check, so a
 * name that merely shares a prefix of letters (e.g. "Zaproszeniowe koperty"
 * for category "zaprosz") is not wrongly flagged.
 */
export function hasDuplicatedCategoryPrefixSegment(
  categoryId: string,
  subgroupLabel: string
): boolean {
  const categorySlug = slugifyKeySegment(categoryId);
  const subgroupSlug = slugifyKeySegment(subgroupLabel);
  if (!categorySlug || !subgroupSlug) return false;
  return subgroupSlug === categorySlug || subgroupSlug.startsWith(`${categorySlug}-`);
}

/**
 * True when creating a new custom subgroup named `subgroupLabel` under
 * `categoryId` would build a prefix (buildUniqueSubgroupPrefix: always
 * `${normalizePricePrefix(categoryId)}${slug}-`) that is ALSO claimed by a
 * DIFFERENT category's own `prefixes` — e.g. subgroup "Eko A4" under
 * "dyplomy" builds "dyplomy-eko-a4-", which starts with "dyplomy-eko-", the
 * dedicated "dyplomy-eko" category's own prefix. Without this guard the new
 * key matches BOTH categories in keyMatchesCategory (ustawienia.ts) while
 * being registered under the wrong one's `customPriceSubgroups` bucket —
 * the calculator (which reads prices scoped to one categoryId) never
 * renders it, and it round-trips between "Dyplomy" and "Pozycje bez
 * zakładki" instead of living in "Dyplomy Ekonomiczny".
 *
 * `categories` is the full BASE_PRICE_CATEGORIES list — injected rather
 * than imported, so this module stays free of a dependency on
 * core/productCat.ts.
 */
export function hasCrossCategoryPrefixCollision(
  categoryId: string,
  subgroupLabel: string,
  categories: ReadonlyArray<{ id: string; prefixes: readonly string[] }>
): boolean {
  const subgroupSlug = slugifyKeySegment(subgroupLabel);
  if (!subgroupSlug) return false;
  const candidate = `${normalizePricePrefix(categoryId)}${subgroupSlug}-`;
  return categories.some(
    (cat) => cat.id !== categoryId && cat.prefixes.some((prefix) => candidate.startsWith(prefix))
  );
}

/**
 * True when a NEW custom subgroup name in "plakaty-a4-a3" looks like it is
 * meant to be the native Duży Canon / satyna 200g position (D-208, D-210) —
 * case/diacritics-insensitive substring match on "canon"/"satyn" via
 * slugifyKeySegment, same normalization hasCrossCategoryPrefixCollision
 * already relies on. Catches "Duży Canon A4 200g -> satyna 200g", "canon",
 * "Satyna" in any casing. A custom subgroup with this name would land in the
 * independent "Plakaty ekonomiczne" tab (D-208) instead of the native Duży
 * Canon satyna ladder the admin is actually after — only checked at CREATION
 * time (the admin picking "Nowa, niezależna podkategoria…"), never against
 * an already-existing subgroup being edited/renamed.
 */
export function isDuzyCanonOrSatynaLookalikeName(subgroupLabel: string): boolean {
  const slug = slugifyKeySegment(subgroupLabel);
  if (!slug) return false;
  return slug.includes("canon") || slug.includes("satyn");
}
