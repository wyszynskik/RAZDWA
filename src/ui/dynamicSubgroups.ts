/**
 * Renders one auto-generated calculator card PER PRODUCT (not per prefix —
 * a single admin-created subgroup can hold several independent products)
 * for a given category, driven entirely by the Product/PriceEntry model in
 * core/productModel.ts. This module never parses a price key itself to
 * decide quantity or grouping — classifyVariantsIntoProducts() already did
 * that deterministically; a needs-review record from that classification is
 * never rendered here (see getRenderableProducts()).
 *
 * Mounted from the customer-facing calculator without touching any
 * hardcoded product logic (e.g. Mały/Duży Canon on Plakaty A4-A3) — those
 * are never represented by a VariantDefinition (only ever created via the
 * "Dodaj wariant" form in Ustawienia), so classifyVariantsIntoProducts()
 * structurally cannot pick them up.
 */
import {
  getVariantDefinitions,
  getPriceSubgroups,
  type MaterialSizeOption,
  type SubgroupInfo,
  type VariantDefinition,
} from "../services/priceService";
import { classifyPlakatySolwentKey } from "../core/productCat";
import { cardUnitTexts, DEFAULT_UNIT_FORMS, type UnitForms } from "../core/addItem/unit";
import { getCategoryUnitForms } from "../config/addItemCategories";
import { ZAPROSZENIA_SZT_KEY_PREFIX } from "../core/zaproszeniaSzt";
import { parseBroszuryPagesPrefix, parseBroszuryPrefix } from "../core/broszuryCennik";
import { surchargeCategoryIdFor } from "../core/surchargeCategories";
import { getDefaultPricesMap, getInterpolatedPrice } from "../core/compat";
import { getExpressRate } from "../core/modifiers";
import { formatRatePercent } from "../core/rateLabels";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  applySurcharges,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../core/dynamicSurcharges";
import {
  renderPriceResult,
  updateSurchargeSummary,
  applyPriceMinimumGuard,
  updatePriceMinimumNotice,
  isButtonGuardDisabled,
  flashFieldHints,
} from "./viewHelpers";
import { formatPLN } from "../core/money";
import { escapeHtml } from "../core/validation";
import {
  classifyVariantsIntoProducts,
  type Product,
  type ProductCalcType,
} from "../core/productModel";
import { buildProductLabel } from "../core/productLabel";
import { isDyplomyPaperTableProduct } from "../core/dyplomyPaperTables";
import { isVoucheryPaperTableProduct } from "../core/voucheryPaperTables";
import { isWizytowkiNativeKey } from "../core/wizytowkiLabels";
import { isValidSortOrder } from "../core/subgroupOrder";
import type { CartItem } from "../core/types";
import type { ViewContext } from "./types";

export type SubgroupCalcType = ProductCalcType;

export interface DynamicSubgroupTier {
  key: string;
  qty: number;
  price: number;
}

export interface RenderableProduct {
  productId: string;
  subgroupId: string;
  subcategoryPrefix: string;
  subgroupLabel: string;
  label: string;
  /** D-108: tekst legendy renderowany jako podtytuł karty, osobno od nazwy. */
  legend: string;
  calcType: ProductCalcType;
  tiers: DynamicSubgroupTier[];
  materialSizeOptions?: MaterialSizeOption[];
}

/**
 * Drops entries with no numeric price (nothing to sell), narrows qty to a
 * real number (flat-* entries carry qty: null since a single flat entry has
 * no tier ladder), and sorts by qty so "interpolated" tiers are ready for
 * safeInterpolate() without further work.
 */
function toRenderableTiers(
  entries: { key: string; qty: number | null; price: number | null }[]
): DynamicSubgroupTier[] {
  return entries
    .filter((e) => typeof e.price === "number")
    .filter((e) => e.qty === null || e.qty > 0)
    .map((e) => ({ key: e.key, qty: e.qty ?? 1, price: e.price as number }))
    .sort((a, b) => a.qty - b.qty);
}

function variantIdentity(categoryId: string, subcategoryPrefix: string, key: string): string {
  return `${categoryId}::${subcategoryPrefix}::${key}`;
}

/**
 * Lowest variant.sortOrder among a product's own priced entries — looked up
 * by (categoryId, subcategoryPrefix, key), NOT by bare key.
 * VariantDefinition.key is expected to be unique only within its own
 * subgroup by construction (buildUniquePriceKey/buildUniqueQuantityKey check
 * collisions against the full price map at write time — see
 * variantKeys.ts), but setVariantDefinitions(remote.variants) (GAS sync,
 * main.ts) writes unvalidated, so a bare-key Map could silently let one
 * category's variant shadow another's. Falls back to Number.MAX_SAFE_INTEGER
 * (sorts last) when no entry resolves to a valid sortOrder at all — the
 * same "missing = last" rule a missing subgroup registry entry gets, never
 * 0, which would wrongly claim first position.
 */
function resolveProductSortOrder(
  product: Product,
  variantsByIdentity: Map<string, VariantDefinition>
): number {
  let min = Number.POSITIVE_INFINITY;
  for (const entry of product.entries) {
    const identity = variantIdentity(product.categoryId, product.subcategoryPrefix, entry.key);
    const sortOrder = variantsByIdentity.get(identity)?.sortOrder;
    if (isValidSortOrder(sortOrder) && sortOrder < min) {
      min = sortOrder;
    }
  }
  return Number.isFinite(min) ? min : Number.MAX_SAFE_INTEGER;
}

/**
 * A missing or invalid subgroup.sortOrder sorts the subgroup last, same
 * rule as resolveProductSortOrder().
 */
function resolveSubgroupSortOrder(
  subcategoryPrefix: string,
  freshSubgroups: Record<string, { sortOrder: number }>
): number {
  const sortOrder = freshSubgroups[subcategoryPrefix]?.sortOrder;
  return isValidSortOrder(sortOrder) ? sortOrder : Number.MAX_SAFE_INTEGER;
}

/**
 * category -> subgroup.sortOrder -> resolveProductSortOrder() within the
 * subgroup. Both values come from priceService.SubgroupInfo /
 * VariantDefinition.sortOrder — assigned at creation/migration, never
 * derived from label text, key, productId, or array position.
 */
function sortProductsByOrder(
  products: Product[],
  freshSubgroups: Record<string, { sortOrder: number }>,
  variantsByIdentity: Map<string, VariantDefinition>
): Product[] {
  return [...products].sort((a, b) => {
    const subgroupOrderA = resolveSubgroupSortOrder(a.subcategoryPrefix, freshSubgroups);
    const subgroupOrderB = resolveSubgroupSortOrder(b.subcategoryPrefix, freshSubgroups);
    if (subgroupOrderA !== subgroupOrderB) return subgroupOrderA - subgroupOrderB;
    return (
      resolveProductSortOrder(a, variantsByIdentity) -
      resolveProductSortOrder(b, variantsByIdentity)
    );
  });
}

/**
 * Produkt złożony wyłącznie z natywnych kluczy wizytówek (format × laminat ×
 * ilość). Takie pozycje obsługuje bespoke WizytowkiView, więc nie wolno ich
 * renderować ponownie jako kart dynamicznych. Sprawdzamy wszystkie progi —
 * produkt mieszający natywny klucz z freeform kluczem i tak nie powstaje
 * (klasyfikator grupuje po prefiksie), ale `every` jest tu najbezpieczniejsze.
 */
function isWizytowkiNativeProduct(product: Product): boolean {
  if (product.categoryId !== "wizytowki") return false;
  return (
    product.entries.length > 0 && product.entries.every((entry) => isWizytowkiNativeKey(entry.key))
  );
}

/**
 * One entry per PRODUCT (never per prefix) for the given category, built on
 * top of classifyVariantsIntoProducts(). Excludes needs-review records,
 * products hidden via visibleInCalculator, and products left with no
 * priced entries (e.g. every tier's price was deleted from the price
 * table). subgroupLabel prefers the live getPriceSubgroups() value over the
 * VariantDefinition's own (possibly stale) subgroupLabel — same freshness
 * rule the old prefix-based renderer used, since a subgroup can be renamed
 * independently of any single variant's stored label. Display order comes
 * exclusively from sortProductsByOrder() — never from label/productId text
 * or array position (see its doc).
 */
/**
 * Zakładka kalkulatora, do której należy produkt. Dla pary plakaty-wf/solwent
 * decyduje prefiks klucza (classifyPlakatySolwentKey po subcategoryPrefix), nie
 * zapisany categoryId — stare warianty zapisane pod „solwent" z kluczem
 * plakaty-* renderują się w zakładce „Plakaty A3-A0". Dla pozostałych kategorii
 * oraz kluczy spoza pary (null) zwraca zapisany categoryId bez zmian. NIE mutuje
 * product.categoryId — reklasyfikacja jest wyłącznie na poziomie filtra, żeby
 * resolveProductSortOrder/variantsByIdentity nadal trafiały po zapisanym id.
 */
function productCalculatorCategory(product: Product): string {
  if (product.categoryId !== "plakaty-wf" && product.categoryId !== "solwent") {
    return product.categoryId;
  }
  return classifyPlakatySolwentKey(product.subcategoryPrefix) ?? product.categoryId;
}

/**
 * freshSubgroups (prefiks → SubgroupInfo) dla danej zakładki. Dla pary
 * plakaty-wf/solwent scala węzły obu kategorii i filtruje po prefiksie przez
 * classifyPlakatySolwentKey — podgrupy zapisane pod „solwent" z prefiksem
 * plakaty-* (sprzed rozdziału) muszą zasilać etykietę/sortowanie zakładki
 * „Plakaty A3-A0". Dla pozostałych kategorii zwraca zwykły węzeł.
 */
function getEffectiveFreshSubgroups(
  categoryId: string,
  all: Record<string, Record<string, SubgroupInfo>>
): Record<string, SubgroupInfo> {
  if (categoryId !== "plakaty-wf" && categoryId !== "solwent") {
    return all[categoryId] ?? {};
  }
  const merged: Record<string, SubgroupInfo> = Object.create(null);
  for (const nodeId of ["plakaty-wf", "solwent"]) {
    const node = all[nodeId];
    if (!node) continue;
    for (const [prefix, info] of Object.entries(node)) {
      if (classifyPlakatySolwentKey(prefix) === categoryId) merged[prefix] = info;
    }
  }
  return merged;
}

/**
 * Produkt zapisany jako podgrupa, który liczy formularz kategorii — osobna karta byłaby
 * duplikatem. Wspólne dla kart kalkulatora i panelu „Karty w kalkulatorze” (D-253).
 */
function feedsCategoryForm(p: Product): boolean {
  return (
    // Tabele papieru Dyplomów są scalone z głównym formularzem (wybór
    // papieru + jedna ilość).
    isDyplomyPaperTableProduct(p) ||
    // Grupy cen Voucherów (format × papier) są scalone z głównym formularzem
    // Voucherów (wybór formatu + papieru) (D-221).
    isVoucheryPaperTableProduct(p) ||
    // Natywne wizytówki (standard / foliowane / Soft touch) mają własny
    // kalkulator i legendy w WizytowkiView, sterowane polem „Rodzaj". Gdy
    // klientka doda im ceny przez „Dodaj wariant" (jedyna droga dla Soft
    // touch — brak domyślnych cen w prices.json), powstaje VariantDefinition,
    // który bez tego filtra wyciekał tu jako osobna karta renderowana pod
    // KAŻDYM rodzajem (np. „Soft touch - 1000 szt" widoczna też pod
    // Foliowane). Wykluczamy je, żeby Soft touch pojawiał się wyłącznie po
    // wybraniu rodzaju SoftTouch. Freeform klucze custom-podgrup nie pasują
    // do natywnego kształtu i renderują się tu normalnie.
    isWizytowkiNativeProduct(p) ||
    // Cennik Zaproszeń „za sztukę" (zaproszenia-szt-…-1) liczy natywny
    // kalkulator Zaproszeń (materiał × format × strony). Gdyby prefiks trafił
    // do rejestru podgrup (np. przez nadanie etykiety), nie może wyciec tu
    // jako osobna karta ilościowa.
    (p.categoryId === "zaproszenia" &&
      p.subcategoryPrefix.startsWith(ZAPROSZENIA_SZT_KEY_PREFIX)) ||
    // Cennik Broszur papier × format × strony (D-218) liczy natywny
    // kalkulator Broszur — punkty nakładu nie mogą wyciec jako osobna karta.
    (p.categoryId === "broszury-katalogi" &&
      (parseBroszuryPagesPrefix(p.subcategoryPrefix) !== null ||
        parseBroszuryPrefix(p.subcategoryPrefix) !== null))
  );
}

/**
 * Czy grupa wariantów jest kartą w kalkulatorze tej kategorii (panel kart, D-253). Bierze
 * też grupy ukryte i z progami o różnej widoczności — panel ma umieć je pokazać.
 */
export function isCalculatorCardGroup(
  categoryId: string,
  variants: readonly VariantDefinition[]
): boolean {
  // Klasyfikacja bez widoczności: różna widoczność progów nie zmienia tego, czym jest grupa.
  const { migrated } = classifyVariantsIntoProducts(
    variants.map((v) => ({ ...v, visibleInCalculator: true })),
    {}
  );
  return migrated.some((p) => productCalculatorCategory(p) === categoryId && !feedsCategoryForm(p));
}

/** Cennik podany z zewnątrz zamiast zapisanego (próba ceny przed zapisem, D-248). */
export interface RenderableProductsSource {
  prices: Record<string, number | null | undefined>;
  variants: VariantDefinition[];
  subgroups: Record<string, Record<string, SubgroupInfo>>;
}

export function getRenderableProducts(
  categoryId: string,
  source?: RenderableProductsSource
): RenderableProduct[] {
  const prices = source?.prices ?? getDefaultPricesMap();
  const variants = source?.variants ?? getVariantDefinitions();
  const variantsByIdentity = new Map(
    variants.map((v) => [variantIdentity(v.categoryId, v.subcategoryPrefix, v.key), v])
  );
  const report = classifyVariantsIntoProducts(variants, prices);
  const freshSubgroups = getEffectiveFreshSubgroups(
    categoryId,
    source?.subgroups ?? getPriceSubgroups()
  );

  const eligible = report.migrated
    .filter((p) => productCalculatorCategory(p) === categoryId)
    .filter((p) => p.status === "published")
    .filter((p) => p.visibleInCalculator)
    .filter((p) => !feedsCategoryForm(p));

  return sortProductsByOrder(eligible, freshSubgroups, variantsByIdentity)
    .map((p) => {
      const subgroupLabel = freshSubgroups[p.subcategoryPrefix]?.label || p.subgroupLabel;
      const label = p.calcType === "interpolated" ? subgroupLabel : p.label || subgroupLabel;
      return {
        productId: p.productId,
        subgroupId: p.subgroupId,
        subcategoryPrefix: p.subcategoryPrefix,
        subgroupLabel,
        label,
        legend: p.legend,
        calcType: p.calcType,
        tiers: toRenderableTiers(p.entries),
        materialSizeOptions: p.materialSizeOptions,
      };
    })
    .filter((p) => p.label !== "")
    .filter((p) => p.tiers.length > 0);
}

/**
 * Cienka delegacja do getInterpolatedPrice (core/compat) — jedyna implementacja
 * reguły D-110 dla podgrup punktowych: poniżej pierwszego punktu cena pierwszego
 * punktu (bez NaN), między punktami interpolacja liniowa (bez zmian), powyżej
 * najwyższego punktu tryb "per-unit" (qty × cena_najwyższego / ilość_najwyższego),
 * ciągły na granicy i zaczepiony o zawsze najwyższy istniejący punkt (dodanie
 * wyższego punktu samo przesuwa ekstrapolację).
 *
 * Exported for unit tests only — not part of this module's public API for
 * other views, which should go through mountDynamicSubgroupContainers().
 */
export function safeInterpolate(qty: number, tiers: DynamicSubgroupTier[]): number | null {
  return getInterpolatedPrice(
    tiers.map((t) => ({ qty: t.qty, price: t.price })),
    qty,
    "per-unit"
  );
}

/**
 * True when `calcType`/`tiers` can define an ACTUAL price for `qty` without
 * guessing. Only "interpolated" with EXACTLY ONE tier is restrictive: a
 * single price point describes one confirmed quantity, not a ladder —
 * clamping it to every other quantity (safeInterpolate's normal behavior
 * for ≥2 tiers) would silently invent a price nobody confirmed for that
 * quantity. Multi-tier interpolated clusters, flat-per-unit and flat-rate
 * are unaffected — their existing clamp/compute behavior is unchanged.
 *
 * Exported for unit tests only — not part of this module's public API for
 * other views, which should go through mountDynamicSubgroupContainers().
 */
export function hasDefinedPriceForQty(
  calcType: SubgroupCalcType,
  qty: number,
  tiers: DynamicSubgroupTier[]
): boolean {
  if (calcType !== "interpolated") return true;
  if (tiers.length !== 1) return true;
  return tiers[0].qty === qty;
}

/**
 * flat-per-unit and flat-rate both assume a single-tier group — "flat"
 * strategies have no per-quantity price ladder to pick a tier from, unlike
 * "interpolated". Reading tiers[0] is only safe under that assumption;
 * multi-tier flat groups aren't produced by any caller today.
 */
const CALC_STRATEGIES: Record<
  SubgroupCalcType,
  (qty: number, tiers: DynamicSubgroupTier[]) => number | null
> = {
  interpolated: safeInterpolate,
  "flat-per-unit": (qty, tiers) => tiers[0].price * qty,
  "flat-rate": (_qty, tiers) => tiers[0].price,
};

/**
 * Exported for unit tests only — not part of this module's public API for
 * other views, which should go through mountDynamicSubgroupContainers().
 */
export function computeSubgroupPrice(
  calcType: SubgroupCalcType,
  qty: number,
  tiers: DynamicSubgroupTier[]
): number | null {
  return CALC_STRATEGIES[calcType](qty, tiers);
}

export interface CartComputation {
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

/**
 * Pure price/quantity computation for one add-to-cart action, kept separate
 * from any DOM code so it can be unit tested without jsdom (this repo has
 * no DOM testing setup — see tests/dynamicSubgroups.test.ts for the
 * established pattern of testing calculation logic directly).
 *
 * flat-rate ignores the requested qty by definition (a flat-rate product's
 * price does not depend on quantity) and always resolves to quantity 1 —
 * there is no meaningful "buy 3 of a flat fee" in this model; adding it
 * again is a second, independent cart line.
 *
 * Returns null for a non-positive/non-finite qty (nothing to add).
 */
export function computeCartResult(
  product: RenderableProduct,
  requestedQty: number,
  isExpressMode: boolean
): CartComputation | null {
  const qty = product.calcType === "flat-rate" ? 1 : requestedQty;
  if (!Number.isFinite(qty) || qty <= 0) return null;

  const basePrice = computeSubgroupPrice(product.calcType, qty, product.tiers);
  // D-102: brak ani jednego dodatniego progu dla tej ilości — brak ceny,
  // nigdy 0 zł (ten sam early-return jak przy nieskończonej/≤0 ilości wyżej).
  if (basePrice === null) return null;
  const expressRate = isExpressMode ? getExpressRate() : 0;
  const totalPrice = parseFloat((basePrice * (1 + expressRate)).toFixed(2));
  const unitPrice = parseFloat((totalPrice / qty).toFixed(2));

  return { quantity: qty, unitPrice, totalPrice };
}

/**
 * Formats one material/size combination as customer-facing text. Never
 * guesses a value that isn't present: an empty material or size is simply
 * omitted from the sentence, and both empty yields "" (caller decides
 * whether to render anything for that).
 */
export function formatMaterialSizeOption(option: MaterialSizeOption): string {
  const material = (option.material || "").trim();
  const size = (option.size || "").trim();
  if (material && size) return `Materiał: ${material}, Rozmiar: ${size}`;
  if (size) return `Rozmiar: ${size}`;
  if (material) return `Materiał: ${material}`;
  return "";
}

/**
 * Builds the exact CartItem mountDynamicSubgroupContainers() passes to
 * ctx.cart.addItem() — pure and unit-testable, same rationale as
 * computeCartResult(). selectedMaterialSize is purely informational (goes
 * into optionsHint/payload) — never affects price, exactly like the DoD
 * requires.
 */
export function buildCartItem(
  product: RenderableProduct,
  categoryLabel: string,
  requestedQty: number,
  isExpressMode: boolean,
  selectedMaterialSize?: MaterialSizeOption,
  forms: UnitForms = DEFAULT_UNIT_FORMS
): CartItem | null {
  const computed = computeCartResult(product, requestedQty, isExpressMode);
  if (!computed) return null;

  const materialSizeText = selectedMaterialSize
    ? formatMaterialSizeOption(selectedMaterialSize)
    : "";
  const unitTexts = cardUnitTexts(forms);
  const optionsHint = materialSizeText
    ? `${unitTexts.cartHint(computed.quantity)}, ${materialSizeText}`
    : unitTexts.cartHint(computed.quantity);

  return {
    id: `${product.productId}-${Date.now()}`,
    category: categoryLabel,
    name: product.label,
    quantity: computed.quantity,
    unit: forms.bare,
    unitPrice: computed.unitPrice,
    isExpress: isExpressMode,
    totalPrice: computed.totalPrice,
    optionsHint,
    payload: {
      product: product.productId,
      subgroup: product.subgroupId,
      qty: computed.quantity,
      ...(selectedMaterialSize ? { materialSize: selectedMaterialSize } : {}),
    },
  };
}

/**
 * Human-readable pricing block built from the product's own tier data — no
 * new data model, just a richer presentation of what the admin already
 * defined. interpolated → full quantity→price ladder; flat-per-unit → a
 * single per-piece price; flat-rate → one fixed price.
 */
export function renderPriceInfoHtml(
  product: RenderableProduct,
  forms: UnitForms = DEFAULT_UNIT_FORMS
): string {
  const unitTexts = cardUnitTexts(forms);
  if (product.calcType === "flat-rate") {
    const price = product.tiers[0]?.price ?? 0;
    return `
      <div class="dyn-price-info" style="margin:12px 0 0 0; padding-top:10px; border-top:1px solid #e2e8f0; font-size:14px; color:#334155;">
        Cena: <strong>${formatPLN(price)}</strong> (ryczałt)
      </div>
    `;
  }

  if (product.calcType === "flat-per-unit") {
    const price = product.tiers[0]?.price ?? 0;
    return `
      <div class="dyn-price-info" style="margin:12px 0 0 0; padding-top:10px; border-top:1px solid #e2e8f0; font-size:14px; color:#334155;">
        Cena: <strong>${formatPLN(price)}</strong> ${unitTexts.perUnitSuffix}
      </div>
    `;
  }

  const rows = product.tiers
    .map(
      (tier) => `
        <tr>
          <td style="padding:3px 10px 3px 0; color:#475569;">${unitTexts.tierQty(tier.qty)}</td>
          <td style="padding:3px 0; text-align:right; font-weight:700; color:#1e3a8a;">${formatPLN(tier.price)}</td>
        </tr>
      `
    )
    .join("");

  return `
    <div class="dyn-price-info" style="margin:12px 0 0 0; padding-top:10px; border-top:1px solid #e2e8f0;">
      <div style="font-size:13px; color:#64748b; margin-bottom:4px;">Cennik progowy (cena między progami liczona proporcjonalnie):</div>
      <table style="border-collapse:collapse; font-size:14px;"><tbody>${rows}</tbody></table>
    </div>
  `;
}

/**
 * Zero, one, or many material/size combinations for this product — 0 renders
 * nothing (no data to show, e.g. subgroups created before this field
 * existed or left blank); 1 renders a static, non-editable line; >1 renders
 * a dropdown (informational only, see buildCartItem doc — never affects
 * price).
 */
function renderMaterialSizeInfoHtml(options: MaterialSizeOption[] | undefined): string {
  if (!options || options.length === 0) return "";

  if (options.length === 1) {
    const text = formatMaterialSizeOption(options[0]);
    if (!text) return "";
    return `<div class="dyn-material-size" style="margin:0 0 10px 0; font-size:14px; color:#334155;">${escapeHtml(text)}</div>`;
  }

  const optionTags = options
    .map((option, index) => {
      const text = formatMaterialSizeOption(option) || `Opcja ${index + 1}`;
      return `<option value="${index}">${escapeHtml(text)}</option>`;
    })
    .join("");

  return `
    <div class="form-group dyn-material-size-group">
      <label>Materiał / rozmiar:</label>
      <select class="form-control dyn-material-size-select">${optionTags}</select>
    </div>
  `;
}

/**
 * Whether this product needs its own visible title inside a subgroup that
 * already has an <h2> heading, and what it says. Never includes material,
 * size, qty range, category, or subgroup — those stay in their existing
 * separate lines/heading. The only criterion is whether the (trimmed)
 * product label carries information beyond the (trimmed) subgroup label
 * already shown in the h2 — returns null whenever it would just repeat it.
 *
 * Exported for unit tests only — this repo has no DOM testing setup, so the
 * h3 decision is kept pure and tested without mounting anything.
 */
export function resolveProductCardTitle(
  productLabel: string,
  subgroupLabel: string
): string | null {
  const trimmedLabel = productLabel.trim();
  if (!trimmedLabel) return null;
  if (trimmedLabel === subgroupLabel.trim()) return null;
  return buildProductLabel({ variantLabel: trimmedLabel }, "customer");
}

function renderProductCard(
  product: RenderableProduct,
  cardTitle: string | null,
  surchargeCategoryId: string,
  forms: UnitForms = DEFAULT_UNIT_FORMS
): HTMLElement {
  const card = document.createElement("div");
  card.className = "card";
  card.style.marginTop = "16px";
  card.style.padding = "12px";

  const unitTexts = cardUnitTexts(forms);
  const isFlatRate = product.calcType === "flat-rate";
  const qtyFieldHtml = isFlatRate
    ? ""
    : `
      <div class="form-group">
        <label>${unitTexts.qtyLabel}</label>
        <input type="number" class="form-control dyn-qty" min="1" step="1" inputmode="numeric" autocomplete="off" placeholder="np. ${product.tiers[0]?.qty ?? 1}">
      </div>
    `;
  const cardTitleHtml = cardTitle
    ? `<h3 class="dyn-product-title" style="margin:0 0 10px; font-size:16px;">${escapeHtml(cardTitle)}</h3>`
    : "";

  // D-108: legenda jako podtytuł pod nazwą, nie zamiast niej. Nie renderuj,
  // gdy legenda pokrywa się z nazwą (warianty zapisane starym mechanizmem mają
  // label === legend — podtytuł byłby duplikatem tytułu).
  const legendText = (product.legend ?? "").trim();
  const legendHtml =
    legendText && legendText !== (product.label ?? "").trim()
      ? `<div class="dyn-product-legend" style="margin:-4px 0 10px; font-size:13px; color:#64748b;">${escapeHtml(legendText)}</div>`
      : "";

  card.innerHTML = `
    ${cardTitleHtml}
    ${legendHtml}
    ${renderMaterialSizeInfoHtml(product.materialSizeOptions)}
    ${qtyFieldHtml}
    <div class="dyn-result" data-region="summary" style="${isFlatRate ? "" : "display:none;"} margin-top:10px;">
      <div class="price-line">${unitTexts.unitPriceLabel} <span class="dyn-unit">-</span></div>
      <div class="price-line highlight">SUMA: <span class="dyn-total">-</span></div>
      <div class="express-hint" style="display:none;">W tym dopłata EXPRESS +${formatRatePercent(getExpressRate())}%</div>
    </div>
    <div class="dyn-no-price-message" style="display:none; margin-top:10px; color:#b45309; font-size:13px;">
      Brak zdefiniowanej ceny dla tej ilości. Dodaj kolejny próg w Ustawieniach lub zastosuj wycenę indywidualną.
    </div>
    <div class="dyn-surcharges">${renderSurchargeCheckboxesHtml(surchargeCategoryId, `dyn-${product.productId}-`)}</div>
    <div class="form-actions" style="margin-top:10px;">
      <button type="button" class="btn-success dyn-add" ${isFlatRate ? "" : "disabled"}>DODAJ DO KOSZYKA</button>
    </div>
    ${renderPriceInfoHtml(product, forms)}
  `;

  return card;
}

export function mountDynamicSubgroupContainers(
  container: HTMLElement,
  anchor: HTMLElement,
  categoryId: string,
  categoryLabel: string,
  ctx: ViewContext,
  placement: InsertPosition = "afterend",
  hostId: string = "dyn-subgroups-host"
): void {
  let host = container.querySelector<HTMLElement>(`#${hostId}`);
  if (!host) {
    host = document.createElement("div");
    host.id = hostId;
    anchor.insertAdjacentElement(placement, host);
  }
  host.replaceChildren();

  const products = getRenderableProducts(categoryId);
  if (!products.length) return;
  const unitFormsForCategory = getCategoryUnitForms(categoryId);

  // Grupa dopłat może być współdzielona (plakaty-wf dzieli ją z solwent) —
  // klasyfikacja produktów idzie po categoryId z routera, ale dopłaty czyta
  // się pod id aliasu.
  const surchargeCategoryId = surchargeCategoryIdFor(categoryId);

  const bySubgroup = new Map<string, RenderableProduct[]>();
  for (const product of products) {
    const list = bySubgroup.get(product.subgroupId) ?? [];
    list.push(product);
    bySubgroup.set(product.subgroupId, list);
  }

  for (const [, subgroupProducts] of bySubgroup) {
    const subgroupLabel = subgroupProducts[0].subgroupLabel;
    const heading = document.createElement("h2");
    heading.style.marginTop = "20px";
    heading.style.fontSize = "20px";
    heading.textContent = subgroupLabel;
    host.appendChild(heading);

    for (const product of subgroupProducts) {
      const cardTitle = resolveProductCardTitle(product.label, subgroupLabel);
      const card = renderProductCard(product, cardTitle, surchargeCategoryId, unitFormsForCategory);
      host!.appendChild(card);

      const qtyInput = card.querySelector<HTMLInputElement>(".dyn-qty");
      const resultBox = card.querySelector<HTMLElement>(".dyn-result")!;
      const totalEl = card.querySelector<HTMLElement>(".dyn-total")!;
      const unitEl = card.querySelector<HTMLElement>(".dyn-unit")!;
      const expressHintEl = card.querySelector<HTMLElement>(".express-hint")!;
      const noPriceEl = card.querySelector<HTMLElement>(".dyn-no-price-message")!;
      const addBtn = card.querySelector<HTMLButtonElement>(".dyn-add")!;
      const materialSizeSelect = card.querySelector<HTMLSelectElement>(".dyn-material-size-select");
      const surchargesBox = card.querySelector<HTMLElement>(".dyn-surcharges")!;

      const resolveSelectedMaterialSize = (): MaterialSizeOption | undefined => {
        if (materialSizeSelect) {
          const index = Number.parseInt(materialSizeSelect.value, 10);
          return product.materialSizeOptions?.[index];
        }
        return product.materialSizeOptions?.[0];
      };

      let currentComputation: CartComputation | null = null;
      let currentMinimumNotice: HTMLElement | null = null;

      const recalc = () => {
        const requestedQty = qtyInput ? Number.parseInt(qtyInput.value, 10) : 1;

        // Zasada jednego progu: dla "interpolated" z DOKŁADNIE jednym progiem
        // nie wolno zgadywać/interpolować/ekstrapolować ceny dla innej
        // ilości niż ta jedna potwierdzona — patrz hasDefinedPriceForQty().
        if (
          Number.isFinite(requestedQty) &&
          requestedQty > 0 &&
          !hasDefinedPriceForQty(product.calcType, requestedQty, product.tiers)
        ) {
          currentComputation = null;
          resultBox.style.display = "none";
          updatePriceMinimumNotice(resultBox, resultBox, null);
          noPriceEl.style.display = "block";
          addBtn.disabled = true;
          return;
        }
        noPriceEl.style.display = "none";

        currentComputation = computeCartResult(product, requestedQty, ctx.expressMode);

        if (!currentComputation) {
          resultBox.style.display = "none";
          updatePriceMinimumNotice(resultBox, resultBox, null);
          addBtn.disabled = true;
          return;
        }

        const checkedSurchargeIds = collectCheckedSurchargeIds(surchargesBox);
        if (checkedSurchargeIds.length > 0) {
          const surchargedTotal = applySurcharges(
            surchargeCategoryId,
            currentComputation.totalPrice,
            checkedSurchargeIds,
            ctx.expressMode
          );
          currentComputation = {
            ...currentComputation,
            totalPrice: surchargedTotal,
            unitPrice: parseFloat((surchargedTotal / currentComputation.quantity).toFixed(2)),
          };
        }

        // D-102: cena ≤ 0 lub niefinitna to brak ceny do uzupełnienia —
        // pokaż placeholder i zablokuj dodanie (renderPriceResult ustawia
        // aria-disabled, native disabled odcina sam klik).
        const valid = renderPriceResult({
          totalPrice: currentComputation.totalPrice,
          totalEl,
          unitPrice: currentComputation.unitPrice,
          unitEl,
          button: addBtn,
        });
        // D-242: minimum porównujemy z ceną SAMEJ usługi — progi bez EXPRESS i bez dopłat
        // globalnych (te liczą się wyżej, na totalPrice). Blokada przez aria-disabled, nie
        // natywne disabled, żeby klik mógł błysnąć komunikatem.
        const minimum = applyPriceMinimumGuard({
          categoryId,
          servicePrice: computeSubgroupPrice(
            product.calcType,
            currentComputation.quantity,
            product.tiers
          ),
          valid,
          scope: resultBox,
          host: resultBox,
          button: addBtn,
        });
        currentMinimumNotice = minimum.notice;
        expressHintEl.style.display = ctx.expressMode ? "block" : "none";
        updateSurchargeSummary(
          resultBox,
          resultBox,
          formatCheckedSurchargeSummary(surchargeCategoryId, checkedSurchargeIds)
        );
        resultBox.style.display = "block";
        addBtn.disabled = !valid;
      };

      if (qtyInput) {
        qtyInput.addEventListener("input", recalc);
      } else {
        // flat-rate: nothing to type, price is known immediately.
        recalc();
      }
      surchargesBox
        .querySelectorAll<HTMLInputElement>(".dyn-surcharge-check")
        .forEach((box) => box.addEventListener("change", recalc));
      // D-234/D-235: ilość („zł × ilość”) i kwota („kwota wpisywana”) — ta karta nie używa autoCalc.
      surchargesBox
        .querySelectorAll<HTMLInputElement>(".dyn-surcharge-qty, .dyn-surcharge-amount")
        .forEach((field) => field.addEventListener("input", recalc));

      addBtn.addEventListener("click", () => {
        if (isButtonGuardDisabled(addBtn)) {
          flashFieldHints([currentMinimumNotice]);
          return;
        }
        const requestedQty = qtyInput ? Number.parseInt(qtyInput.value, 10) : 1;
        const cartItem = buildCartItem(
          product,
          categoryLabel,
          requestedQty,
          ctx.expressMode,
          resolveSelectedMaterialSize(),
          unitFormsForCategory
        );
        if (!cartItem) return;

        const checkedSurchargeIds = collectCheckedSurchargeIds(surchargesBox);
        if (checkedSurchargeIds.length > 0) {
          cartItem.totalPrice = applySurcharges(
            surchargeCategoryId,
            cartItem.totalPrice,
            checkedSurchargeIds,
            ctx.expressMode
          );
          cartItem.unitPrice = parseFloat((cartItem.totalPrice / cartItem.quantity).toFixed(2));
          const surchargeNames = formatCheckedSurchargeNames(
            surchargeCategoryId,
            checkedSurchargeIds
          );
          if (surchargeNames) {
            cartItem.optionsHint = cartItem.optionsHint
              ? `${cartItem.optionsHint}, ${surchargeNames}`
              : surchargeNames;
          }
        }

        const servicePrice = computeSubgroupPrice(
          product.calcType,
          cartItem.quantity,
          product.tiers
        );
        // D-102: bez ceny usługi nie ma pozycji (bramka i tak odrzuciłaby null).
        if (servicePrice === null) return;
        ctx.cart.addItem(cartItem, { categoryId, servicePrice });

        if (qtyInput) {
          // interpolated / flat-per-unit: qty was consumed, force a fresh
          // entry before the next add.
          qtyInput.value = "";
          resultBox.style.display = "none";
          updatePriceMinimumNotice(resultBox, resultBox, null);
          addBtn.disabled = true;
        }
        // flat-rate: no input to clear and the price never changes, so the
        // card stays ready — clicking again adds another independent line.
        currentComputation = null;
      });
    }
  }
}
