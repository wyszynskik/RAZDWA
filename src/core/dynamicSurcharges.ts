/**
 * Generic, admin-defined percentage surcharges ("Dopłaty globalne"),
 * analogous to core/dynamicMaterials.ts and core/dynamicCadFormats.ts but for
 * a cross-cutting concern instead of a per-category data shape: ONE surcharge
 * definition (name + percent + target categories) can light up a checkbox in
 * N different categories' views and get applied in N different categories'
 * calculators, without any of them needing bespoke code for a NEW surcharge
 * added later.
 *
 * Before this, every surcharge (express/satyna/modigliani) was a prices.json
 * key shared by convention only — each category's view hand-rendered its own
 * checkbox and each category's calc file hand-called
 * resolveStoredPrice("modifier-express", 0.2) independently. Adding a new
 * shared surcharge meant editing every target category's view AND calc file.
 * This module is the one-time fix: a category wires in
 * renderSurchargeCheckboxesHtml()/collectCheckedSurchargeIds()/
 * applySurcharges() ONCE, and every surcharge an admin creates afterwards
 * (through the Ustawienia UI, zero code) just works for that category.
 *
 * Each surcharge definition rides as an ordinary VariantDefinition row
 * (round-tripped verbatim through catalog.save/getState, see
 * priceService.ts), tagged with a reserved subcategoryPrefix
 * (SURCHARGE_ASSIGNMENT_PREFIX) under categoryId "modifiers" — the existing
 * "Dopłaty globalne" bucket (core/productCat.ts). The percent itself lives as
 * an ordinary flat defaultPrices key (same convention as every other
 * admin-editable price), so an admin can also fine-tune it later directly
 * from the normal price table, exactly like express/satyna/modigliani today.
 *
 * Pure, no DOM. Must be read fresh on every render/calculate AND on every
 * "prices-updated" event — never cached at module scope (see
 * dynamicMaterials.ts's doc comment for the bug class this avoids).
 */
import { getVariantDefinitions, type VariantDefinition } from "../services/priceService";
import { resolveStoredPrice } from "./compat";
import { formatRateFixed, formatRatePercent } from "./rateLabels";
import { escapeHtml } from "./validation";

export const SURCHARGE_ASSIGNMENT_PREFIX = "__surcharge__";

export function buildSurchargeAssignmentKey(surchargeId: string): string {
  return `${SURCHARGE_ASSIGNMENT_PREFIX}${surchargeId}`;
}

function parseSurchargeAssignmentKey(key: string): string | null {
  if (!key.startsWith(SURCHARGE_ASSIGNMENT_PREFIX)) return null;
  const id = key.slice(SURCHARGE_ASSIGNMENT_PREFIX.length);
  return id || null;
}

/** Flat price key holding the surcharge's current percent (0.20 = +20%). */
export function surchargeRateKey(surchargeId: string): string {
  return `modifier-dyn-${surchargeId}`;
}

/**
 * Pole zapasowe na kategorie dopłaty. Wdrożony GAS ma 16 kolumn wariantów i nie
 * zapisuje appliesToCategoryIds, więc po round-tripie przez arkusz dopłata
 * wracałaby bez kategorii. `legend` wiersza __surcharge__ round-tripuje w 16
 * kolumnach i nigdy się nie wyświetla (kategoria "modifiers" nie ma widoku).
 * Format: `surcharge-cats:wlepki,ulotki`.
 */
export const SURCHARGE_CATS_LEGEND_PREFIX = "surcharge-cats:";

const SURCHARGE_CATEGORY_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/i;

/** Koduje kategorie do pola zapasowego; odrzuca id o niebezpiecznym/nieznanym kształcie. */
export function encodeSurchargeCategoriesLegend(categoryIds: readonly string[]): string {
  const clean = Array.from(
    new Set(categoryIds.filter((id) => typeof id === "string" && SURCHARGE_CATEGORY_ID_RE.test(id)))
  );
  return clean.length > 0 ? `${SURCHARGE_CATS_LEGEND_PREFIX}${clean.join(",")}` : "";
}

/**
 * D-234: typ dopłaty. "percent" = „+% do ceny” (wartość klucza modifier-dyn-{id}
 * to ułamek, 0.2), "perQty" = „+zł × ilość” (ta sama wartość to kwota w zł za 1
 * szt.). Typ i etykieta pola ilości jadą w tym samym polu `legend` (jedynym,
 * które przeżywa 16-kolumnowy GAS): `surcharge-cats:a,b|perqty:<etykieta>`.
 * Brak znacznika = typ % — stary zapis % zostaje bajt w bajt taki sam.
 */
export type SurchargeKind = "percent" | "perQty" | "amount" | "minimum";

/**
 * D-236: typ „minimum” = minimalna cena usługi (blokada koszyka), NIGDY dopłata.
 * Jedzie w tym samym rejestrze co dopłaty (drafty, catalogSync, 16 kolumn, ✕),
 * ale nic jej nie renderuje ani nie dolicza: jedyne miejsce odfiltrowania to
 * isChargeableSurcharge w getSurchargesForCategory. Kodowanie w legend:
 * `surcharge-cats:{kategoria}|minimum:{treść komunikatu przez encodeURIComponent}`;
 * wartość klucza modifier-dyn-{id} to kwota minimum w zł.
 */
const MINIMUM_LEGEND_MARKER = "|minimum:";
export const PRICE_MINIMUM_MESSAGE_MAX = 200;
const PRICE_MINIMUM_RULE_ID_PREFIX = "minimum-";

/** Stałe id reguły wyprowadzone z kategorii — jedna reguła na kategorię. */
export function priceMinimumRuleId(categoryId: string): string {
  return `${PRICE_MINIMUM_RULE_ID_PREFIX}${categoryId}`;
}

/** Treść komunikatu: zwinięte białe znaki, trim, max 200 znaków (puste zostaje puste → treść domyślna). */
export function normalizePriceMinimumMessage(message: unknown): string {
  return typeof message === "string"
    ? Array.from(message.replace(/\s+/g, " ").trim())
        .slice(0, PRICE_MINIMUM_MESSAGE_MAX)
        .join("")
        .trim()
    : "";
}

/** Czy typ jest realną dopłatą (renderowaną i doliczaną) — reguła minimum nią nie jest. */
export function isChargeableSurcharge(def: Pick<SurchargeDefinition, "kind">): boolean {
  return def.kind !== "minimum";
}

/**
 * D-235: typ „amount” = „+zł kwota wpisywana (min–max)”. Zakres jedzie w tym
 * samym polu legend jako `|amount:20-50` (liczby z kropką, max 2 miejsca);
 * wartość klucza modifier-dyn-{id} to kwota DOMYŚLNA w zł. Zapis % i zł × ilość
 * zostaje bajt w bajt taki sam.
 */
export interface SurchargeRange {
  min: number;
  max: number;
}
const AMOUNT_LEGEND_MARKER = "|amount:";
export const SURCHARGE_AMOUNT_LIMIT = 99999;

const PERQTY_LEGEND_MARKER = "|perqty:";
export const SURCHARGE_QTY_LABEL_DEFAULT = "Ilość (szt.)";
export const SURCHARGE_QTY_LABEL_MAX = 40;
export const SURCHARGE_QTY_MAX = 9999;
/** Separator tokenu „{id}*{ilość}”: spoza alfabetu slugów (a-z0-9-), więc nie koliduje z id. */
export const SURCHARGE_QTY_TOKEN_SEPARATOR = "*";

/** Etykieta pola ilości: zwinięte spacje, trim, max 40 znaków, pusta → domyślna. */
export function normalizeSurchargeQtyLabel(label: unknown): string {
  const clean =
    typeof label === "string"
      ? Array.from(label.replace(/\s+/g, " ").trim())
          .slice(0, SURCHARGE_QTY_LABEL_MAX)
          .join("")
          .trim()
      : "";
  return clean || SURCHARGE_QTY_LABEL_DEFAULT;
}

export interface SurchargeLegendInfo {
  categoryIds: string[];
  kind: SurchargeKind;
  qtyLabel: string;
  /** D-235: tylko typ „amount”; brak = definicja niepoprawna (znacznik bez poprawnego zakresu). */
  range?: SurchargeRange;
  /** D-236: tylko typ „minimum” — treść komunikatu (może być pusta = treść domyślna). */
  message?: string;
}

/**
 * Koduje kategorie, typ i etykietę ilości. Dla "percent" wynik jest IDENTYCZNY
 * z encodeSurchargeCategoriesLegend (zgodność wsteczna). Etykieta idzie przez
 * encodeURIComponent, żeby przecinek, średnik, dwukropek, `|` i polskie znaki
 * nie psuły parsowania.
 */
export function encodeSurchargeLegend(
  categoryIds: readonly string[],
  kind: SurchargeKind = "percent",
  qtyLabel?: string,
  range?: SurchargeRange,
  message?: string
): string {
  const cats = encodeSurchargeCategoriesLegend(categoryIds);
  if (kind === "minimum") {
    const head = cats || SURCHARGE_CATS_LEGEND_PREFIX;
    return `${head}${MINIMUM_LEGEND_MARKER}${encodeURIComponent(normalizePriceMinimumMessage(message))}`;
  }
  if (kind === "amount") {
    const head = cats || SURCHARGE_CATS_LEGEND_PREFIX;
    // Bez poprawnego zakresu zostaje sam znacznik — dekoduje się jako definicja niepoprawna, nigdy jako %.
    return `${head}${AMOUNT_LEGEND_MARKER}${range && isValidSurchargeRange(range) ? `${range.min}-${range.max}` : ""}`;
  }
  if (kind !== "perQty") return cats;
  const head = cats || SURCHARGE_CATS_LEGEND_PREFIX;
  return `${head}${PERQTY_LEGEND_MARKER}${encodeURIComponent(normalizeSurchargeQtyLabel(qtyLabel))}`;
}

/** Dekoduje legend: kategorie + typ + etykieta ilości; śmieci → typ %, pusta lista, bez wyjątku. */
export function decodeSurchargeLegend(legend: unknown): SurchargeLegendInfo {
  const categoryIds = decodeSurchargeCategoriesLegend(legend);
  const percent: SurchargeLegendInfo = {
    categoryIds,
    kind: "percent",
    qtyLabel: SURCHARGE_QTY_LABEL_DEFAULT,
  };
  if (typeof legend !== "string" || !legend.startsWith(SURCHARGE_CATS_LEGEND_PREFIX))
    return percent;
  const minimumAt = legend.indexOf(MINIMUM_LEGEND_MARKER);
  if (minimumAt >= 0) {
    let decoded = "";
    try {
      decoded = decodeURIComponent(legend.slice(minimumAt + MINIMUM_LEGEND_MARKER.length));
    } catch {
      decoded = "";
    }
    return {
      categoryIds,
      kind: "minimum",
      qtyLabel: SURCHARGE_QTY_LABEL_DEFAULT,
      message: normalizePriceMinimumMessage(decoded),
    };
  }
  const amountAt = legend.indexOf(AMOUNT_LEGEND_MARKER);
  if (amountAt >= 0) {
    const range = parseAmountRangeText(legend.slice(amountAt + AMOUNT_LEGEND_MARKER.length));
    return range
      ? { categoryIds, kind: "amount", qtyLabel: SURCHARGE_QTY_LABEL_DEFAULT, range }
      : { categoryIds, kind: "amount", qtyLabel: SURCHARGE_QTY_LABEL_DEFAULT };
  }
  const at = legend.indexOf(PERQTY_LEGEND_MARKER);
  if (at < 0) return percent;
  let decoded = "";
  try {
    decoded = decodeURIComponent(legend.slice(at + PERQTY_LEGEND_MARKER.length));
  } catch {
    decoded = "";
  }
  return { categoryIds, kind: "perQty", qtyLabel: normalizeSurchargeQtyLabel(decoded) };
}

/** 0 < min ≤ max ≤ 99 999, każda liczba max 2 miejsca po przecinku. */
export function isValidSurchargeRange(range: SurchargeRange): boolean {
  const two = (n: number): boolean => Number.isFinite(n) && Math.round(n * 100) / 100 === n;
  return (
    two(range.min) &&
    two(range.max) &&
    range.min > 0 &&
    range.min <= range.max &&
    range.max <= SURCHARGE_AMOUNT_LIMIT
  );
}

function parseAmountRangeText(text: string): SurchargeRange | null {
  const m = /^(\d{1,5}(?:\.\d{1,2})?)-(\d{1,5}(?:\.\d{1,2})?)$/.exec(text);
  if (!m) return null;
  const range = { min: Number(m[1]), max: Number(m[2]) };
  return isValidSurchargeRange(range) ? range : null;
}

/** Dekoduje pole zapasowe; uszkodzone dane i śmieci → pusta lista, nigdy wyjątek. */
export function decodeSurchargeCategoriesLegend(legend: unknown): string[] {
  if (typeof legend !== "string" || !legend.startsWith(SURCHARGE_CATS_LEGEND_PREFIX)) return [];
  const markers = [PERQTY_LEGEND_MARKER, AMOUNT_LEGEND_MARKER, MINIMUM_LEGEND_MARKER]
    .map((m) => legend.indexOf(m))
    .filter((i) => i >= 0);
  const markerAt = markers.length === 0 ? -1 : Math.min(...markers);
  const idsPart = markerAt < 0 ? legend : legend.slice(0, markerAt);
  const ids = idsPart
    .slice(SURCHARGE_CATS_LEGEND_PREFIX.length)
    .split(",")
    .map((id) => id.trim())
    .filter((id) => SURCHARGE_CATEGORY_ID_RE.test(id));
  return Array.from(new Set(ids));
}

/** appliesToCategoryIds, gdy niepuste; w przeciwnym razie pole zapasowe (legend). */
export function resolveSurchargeCategoryIds(
  variant: Pick<VariantDefinition, "appliesToCategoryIds" | "legend">
): string[] {
  const direct = Array.isArray(variant.appliesToCategoryIds)
    ? variant.appliesToCategoryIds.filter((id): id is string => typeof id === "string")
    : [];
  return direct.length > 0 ? direct : decodeSurchargeCategoriesLegend(variant.legend);
}

export interface SurchargeDefinition {
  id: string;
  label: string;
  /** Live value (0.20 = +20%) — resolved via resolveStoredPrice, so an admin override on the plain price-table row always wins. */
  percent: number;
  categoryIds: string[];
  /** D-234: typ dopłaty (z legend; brak znacznika = "percent"). Dla "perQty" `percent` jest ZAWSZE 0 — wartość klucza to złotówki i nie wolno jej czytać jako ułamka. */
  kind: SurchargeKind;
  /** D-234: kwota w zł za 1 szt. (wartość klucza) dla typu zł × ilość; 0 dla typu %. */
  amount: number;
  /** D-234: etykieta pola ilości (istotna tylko dla typu zł × ilość). */
  qtyLabel: string;
  /** D-235: zakres min–max typu „kwota wpisywana”; dla niego `amount` = kwota DOMYŚLNA. Brak przy typie „amount” = definicja niepoprawna. */
  range?: SurchargeRange;
  /** D-236: treść komunikatu typu „minimum”; `amount` = kwota minimum w zł. */
  message?: string;
}

/** All admin-defined surcharges, regardless of which categories they target. */
export function getSurchargeDefinitions(): SurchargeDefinition[] {
  const result: SurchargeDefinition[] = [];
  for (const v of getVariantDefinitions()) {
    if (v.subcategoryPrefix !== SURCHARGE_ASSIGNMENT_PREFIX) continue;
    const id = parseSurchargeAssignmentKey(v.key);
    if (!id) continue;
    const meta = decodeSurchargeLegend(v.legend);
    const stored = resolveStoredPrice(surchargeRateKey(id), 0);
    result.push({
      id,
      label: v.label || id,
      percent: meta.kind === "percent" ? stored : 0,
      categoryIds: resolveSurchargeCategoryIds(v),
      kind: meta.kind,
      amount: meta.kind === "percent" ? 0 : stored,
      qtyLabel: meta.qtyLabel,
      ...(meta.range ? { range: meta.range } : {}),
      ...(meta.kind === "minimum" ? { message: meta.message ?? "" } : {}),
    });
  }
  return result;
}

/** Surcharges an admin has assigned to ONE specific category — what that category's view should render a checkbox for. */
export function getSurchargesForCategory(categoryId: string): SurchargeDefinition[] {
  // D-235: dopłata „kwota wpisywana” bez poprawnego zakresu nie jest renderowana ani liczona.
  // D-236: reguła minimum siedzi w tym samym rejestrze, ale NIGDY nie jest dopłatą — to jedyne miejsce odfiltrowania.
  return getSurchargeDefinitions().filter(
    (s) =>
      isChargeableSurcharge(s) &&
      s.categoryIds.includes(categoryId) &&
      (s.kind !== "amount" || s.range !== undefined)
  );
}

/**
 * Renders one checkbox per surcharge assigned to `categoryId`. Cards share
 * one look (.surcharge-grid / .surcharge-option — a self-contained grid, scoped
 * CSS only for these classes, so it drops into any category's form without
 * touching its layout); categories that want different presentation can read
 * getSurchargesForCategory() directly and render their own markup instead.
 *
 * `idPrefix` disambiguates multiple independent instances on the same page
 * (e.g. Dyplomy's main tab vs its nested "Ekonomiczny" tab) — without it,
 * checkbox ids would collide and collectCheckedSurchargeIds's scoped
 * querySelectorAll would still work (class-based), but duplicate `id`
 * attributes are invalid HTML and break label `for` association.
 *
 * Z-01 (XSS): the output is injected via `innerHTML` at every call site, and
 * both `s.label` (admin-edited) and `s.id` (round-tripped verbatim through
 * catalog.save/GAS) are attacker-influenced under the catalog threat model.
 * `s.label` is a text node, `s.id` lands in double-quoted attributes — escape
 * BOTH with escapeHtml. The browser decodes attributes on parse, so the
 * escaped `data-surcharge-id` still reads back raw via dataset, and the
 * `id`/`for` pair still matches. The sibling text helpers
 * (formatCheckedSurchargeNames / formatCheckedSurchargeSummary) stay RAW on
 * purpose: their sinks already escape (cart via escapeHtml in main.ts,
 * summary via textContent in viewHelpers) — escaping here too would
 * double-encode legitimate labels.
 */
export function renderSurchargeCheckboxesHtml(categoryId: string, idPrefix = ""): string {
  const surcharges = getSurchargesForCategory(categoryId);
  if (surcharges.length === 0) return "";
  const cards = surcharges
    .map((s) => {
      const checkboxId = escapeHtml(`${idPrefix}dyn-surcharge-${s.id}`);
      const surchargeIdAttr = escapeHtml(s.id);
      if (s.kind === "perQty") {
        return renderPerQtyCardHtml(s, checkboxId, surchargeIdAttr, idPrefix);
      }
      if (s.kind === "amount") {
        return renderAmountCardHtml(s, checkboxId, surchargeIdAttr, idPrefix);
      }
      const pct = Math.round(s.percent * 100);
      return `<label for="${checkboxId}" class="dyn-surcharge-row surcharge-option">
        <input type="checkbox" id="${checkboxId}" class="dyn-surcharge-check surcharge-option-input" data-surcharge-id="${surchargeIdAttr}">
        <span class="surcharge-option-text">${escapeHtml(s.label)} <strong class="surcharge-option-price">(+${pct}%)</strong></span>
      </label>`;
    })
    .join("");
  // Jeden kontener-siatka na wszystkie karty (style: .surcharge-grid w styles.css).
  return `<div class="surcharge-grid">${cards}</div>`;
}

/**
 * D-234: karta „zł × ilość” — ta sama karta co przy %, plus pole ilości pod nią.
 * Pole jest w DOM zawsze (wartość przeżywa odznaczenie); widoczność robi CSS
 * `.surcharge-qty-card:has(.dyn-surcharge-check:checked)`, jeden mechanizm dla
 * wszystkich widoków. Brak stawki (≤ 0) = „—” zamiast 0,00 zł (D-102).
 * Z-01: nazwa, id i etykieta ilości przez escapeHtml.
 */
function renderPerQtyCardHtml(
  s: SurchargeDefinition,
  checkboxId: string,
  surchargeIdAttr: string,
  idPrefix: string
): string {
  const qtyId = escapeHtml(`${idPrefix}dyn-surcharge-qty-${s.id}`);
  const price = s.amount > 0 ? `${formatRateFixed(s.amount)} zł/szt.` : "— zł/szt.";
  return `<div class="surcharge-qty-card">
      <label for="${checkboxId}" class="dyn-surcharge-row surcharge-option">
        <input type="checkbox" id="${checkboxId}" class="dyn-surcharge-check surcharge-option-input" data-surcharge-id="${surchargeIdAttr}" data-surcharge-kind="perqty">
        <span class="surcharge-option-text">${escapeHtml(s.label)} <strong class="surcharge-option-price">(${price})</strong></span>
      </label>
      <div class="surcharge-qty-field">
        <label for="${qtyId}" class="surcharge-qty-label">${escapeHtml(s.qtyLabel)}:</label>
        <input type="number" id="${qtyId}" class="dyn-surcharge-qty" min="1" max="${SURCHARGE_QTY_MAX}" step="1" inputmode="numeric" placeholder="np. 1">
      </div>
    </div>`;
}

/**
 * Kwota dopłaty zł × ilość z pola tekstowego: liczba > 0, przecinek lub kropka,
 * maksymalnie 2 miejsca po przecinku; inaczej null (bez zgadywania).
 */
export function parseSurchargeAmountInput(raw: string): number | null {
  const text = raw.trim().replace(/\s/g, "");
  if (!AMOUNT_TEXT_RE.test(text)) return null;
  const value = Math.round(Number.parseFloat(text.replace(",", ".")) * 100) / 100;
  return value > 0 ? value : null;
}

/** Format kwoty w zł: do 6 cyfr, przecinek lub kropka, max 2 miejsca — jedyna definicja formatu dla obu parserów kwoty. */
const AMOUNT_TEXT_RE = /^\d{1,6}([.,]\d{1,2})?$/;

export type SurchargeAmountDefinitionResult =
  | { ok: true; amount: number; range: SurchargeRange }
  | { ok: false; field: "amount" | "min" | "max"; message: string };

/**
 * D-235: walidacja definicji w Ustawieniach (dodawanie i edycja):
 * 0 < min ≤ domyślna ≤ max ≤ 99 999, max 2 miejsca po przecinku. Komunikat
 * wskazuje pole po nazwie; zwraca pole do ustawienia fokusu.
 */
export function validateSurchargeAmountDefinition(
  rawAmount: string,
  rawMin: string,
  rawMax: string
): SurchargeAmountDefinitionResult {
  const fmt = "większą od 0, maksymalnie 2 miejsca po przecinku, nie więcej niż 99 999";
  const parse = (raw: string): number | null => {
    const v = parseSurchargeAmountInput(raw);
    return v !== null && v <= SURCHARGE_AMOUNT_LIMIT ? v : null;
  };
  const min = parse(rawMin);
  if (min === null)
    return { ok: false, field: "min", message: `⚠️ Podaj poprawne Minimum (zł) ${fmt}.` };
  const max = parse(rawMax);
  if (max === null)
    return { ok: false, field: "max", message: `⚠️ Podaj poprawne Maksimum (zł) ${fmt}.` };
  const amount = parse(rawAmount);
  if (amount === null)
    return { ok: false, field: "amount", message: `⚠️ Podaj poprawną Kwotę domyślną (zł) ${fmt}.` };
  if (min > max)
    return {
      ok: false,
      field: "min",
      message: "⚠️ Minimum (zł) nie może być większe niż Maksimum (zł).",
    };
  if (amount < min || amount > max)
    return {
      ok: false,
      field: "amount",
      message: `⚠️ Kwota domyślna (zł) musi mieścić się w zakresie Minimum–Maksimum (${formatSurchargeRange({ min, max })}).`,
    };
  return { ok: true, amount, range: { min, max } };
}

/** D-235: liczba zakresu do podpowiedzi — całkowite bez „,00”, ułamkowe z przecinkiem („20,50”). */
function formatRangeNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
}

/** D-235: „20–50 zł”. */
export function formatSurchargeRange(range: SurchargeRange): string {
  return `${formatRangeNumber(range.min)}–${formatRangeNumber(range.max)} zł`;
}

export type SurchargeAmountState = "empty" | "valid" | "out-of-range" | "invalid";

/**
 * D-235: JEDYNA walidacja wpisanej kwoty dopłaty „kwota wpisywana”. Na niej
 * opierają się cena (applySurcharges), nazwa, podsumowanie i stan błędu pola —
 * dolicza się tylko „valid”. „empty” = puste albo 0; „invalid” = tekst, ujemna,
 * >2 miejsc po przecinku (albo brak zakresu w definicji); „out-of-range” = poza
 * min–max. Nigdy nie przycina kwoty do zakresu.
 */
export function evaluateSurchargeAmountEntry(
  def: Pick<SurchargeDefinition, "range">,
  raw: string
): { state: SurchargeAmountState; amount?: number } {
  const text = raw.trim().replace(/\s/g, "");
  if (text === "") return { state: "empty" };
  if (!AMOUNT_TEXT_RE.test(text)) return { state: "invalid" };
  const value = Math.round(Number.parseFloat(text.replace(",", ".")) * 100) / 100;
  if (value === 0) return { state: "empty" };
  if (!def.range) return { state: "invalid" };
  const cents = Math.round(value * 100);
  if (cents < Math.round(def.range.min * 100) || cents > Math.round(def.range.max * 100))
    return { state: "out-of-range" };
  return { state: "valid", amount: value };
}

/** Surowa wartość tokenu po separatorze (null, gdy token jest samym id). */
function tokenRawValue(token: string): string | null {
  const at = token.indexOf(SURCHARGE_QTY_TOKEN_SEPARATOR);
  return at < 0 ? null : token.slice(at + 1);
}

/**
 * D-235: karta „kwota wpisywana” — ta sama karta co przy %, plus pole kwoty pod
 * nią (widoczne po zaznaczeniu, wartość startowa = kwota domyślna) i stała
 * podpowiedź zakresu. Pole zostaje w DOM po odznaczeniu. Z-01: nazwa i id przez escapeHtml.
 */
function renderAmountCardHtml(
  s: SurchargeDefinition,
  checkboxId: string,
  surchargeIdAttr: string,
  idPrefix: string
): string {
  const range = s.range as SurchargeRange;
  const amountId = escapeHtml(`${idPrefix}dyn-surcharge-amount-${s.id}`);
  const hintId = escapeHtml(`${idPrefix}dyn-surcharge-amount-hint-${s.id}`);
  const rangeText = formatSurchargeRange(range);
  const start = s.amount > 0 ? String(s.amount).replace(".", ",") : "";
  return `<div class="surcharge-amount-card">
      <label for="${checkboxId}" class="dyn-surcharge-row surcharge-option">
        <input type="checkbox" id="${checkboxId}" class="dyn-surcharge-check surcharge-option-input" data-surcharge-id="${surchargeIdAttr}" data-surcharge-kind="amount">
        <span class="surcharge-option-text">${escapeHtml(s.label)} <strong class="surcharge-option-price">(${escapeHtml(rangeText)})</strong></span>
      </label>
      <div class="surcharge-amount-field">
        <label for="${amountId}" class="surcharge-amount-label">Kwota (zł):</label>
        <input type="text" id="${amountId}" class="dyn-surcharge-amount" inputmode="decimal" autocomplete="off" value="${escapeHtml(start)}" aria-describedby="${hintId}" data-range-text="${escapeHtml(rangeText)}">
        <span id="${hintId}" class="surcharge-amount-hint">Zakres: ${escapeHtml(rangeText)}</span>
      </div>
    </div>`;
}

/**
 * Stan błędu pola kwoty (aria-invalid, klasa, tekst podpowiedzi — błąd nie tylko
 * kolorem). Wołane z collectCheckedSurchargeIds, które każdy widok woła przy
 * przeliczeniu — jeden mechanizm zamiast nasłuchu per widok.
 */
function syncAmountFieldState(input: HTMLInputElement, def: SurchargeDefinition | undefined): void {
  const range = def?.range;
  const state = range ? evaluateSurchargeAmountEntry({ range }, input.value).state : "empty";
  const bad = state === "out-of-range" || state === "invalid";
  const rangeText = input.dataset.rangeText ?? "";
  if (bad) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
  input.classList.toggle("surcharge-amount--invalid", bad);
  const hint = input.closest(".surcharge-amount-field")?.querySelector(".surcharge-amount-hint");
  if (hint) {
    hint.classList.toggle("surcharge-amount-hint--invalid", bad);
    hint.textContent =
      state === "out-of-range"
        ? `Poza zakresem: ${rangeText}`
        : state === "invalid"
          ? `Niepoprawna kwota. Zakres: ${rangeText}`
          : `Zakres: ${rangeText}`;
  }
}

/** Wynik parsowania tokenu „{id}” / „{id}*{ilość}”; qty = null, gdy brak albo nieprawidłowa (całkowita 1..9999). */
export interface SurchargeToken {
  id: string;
  hasQty: boolean;
  qty: number | null;
}

/**
 * JEDYNE miejsce, które rozumie token zaznaczonej dopłaty. Dopłata % = samo id
 * (jak dziś), zł × ilość = `id*ilość`. Ilość: tylko cyfry, 1..9999 — „0”, puste,
 * „2,5”, „-1”, tekst → qty null (dopłata się nie dolicza).
 */
export function parseSurchargeToken(token: string): SurchargeToken {
  const at = token.indexOf(SURCHARGE_QTY_TOKEN_SEPARATOR);
  if (at < 0) return { id: token, hasQty: false, qty: null };
  const raw = token.slice(at + 1).trim();
  const qty = /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : null;
  return { id: token.slice(0, at), hasQty: true, qty };
}

/**
 * Czy karta dopłaty jest ukryta przez kontener w obrębie własnego formularza?
 * Idziemy od checkboxa w górę do granicy formularza/zakładki (.calculator-form,
 * .dyp-tab, panel zakładki) i sprawdzamy display:none/hidden po drodze —
 * zakładka, w której leży cały box, NIE jest brana pod uwagę: jej wynik jest
 * liczony z jej własnego boxa i nie wolno go zmieniać tylko dlatego, że
 * zakładka jest chwilowo nieaktywna (po powrocie nikt nie przeliczy ceny).
 */
function isHiddenWithinForm(box: HTMLElement): boolean {
  const boundary = ".calculator-form, .dyp-tab, .tab-content, [role='tabpanel'], form";
  for (let el: HTMLElement | null = box; el; el = el.parentElement) {
    if (el !== box && el.matches(boundary)) return false;
    if (el.hidden || el.style.display === "none") return true;
    // Ukrycie klasą CSS (np. .is-hidden) — tylko dla elementów w dokumencie.
    if (el.isConnected && getComputedStyle(el).display === "none") return true;
  }
  return false;
}

/**
 * Reads which of a scope's rendered surcharge checkboxes are currently checked
 * AND not hidden (ukryta dopłata się nie dolicza). `scope` is whatever contains
 * the renderSurchargeCheckboxesHtml() output (a form container, a table row, ...).
 */
export function collectCheckedSurchargeIds(scope: ParentNode): string[] {
  const boxes = scope.querySelectorAll<HTMLInputElement>(".dyn-surcharge-check:checked");
  const ids: string[] = [];
  // D-235: stan błędu pól kwoty odświeżamy przy każdym przeliczeniu (też gdy karta odznaczona).
  scope.querySelectorAll<HTMLInputElement>(".dyn-surcharge-amount").forEach((input) => {
    const card = input.closest(".surcharge-amount-card");
    const sid = card?.querySelector<HTMLInputElement>(".dyn-surcharge-check")?.dataset.surchargeId;
    syncAmountFieldState(
      input,
      getSurchargeDefinitions().find((d) => d.id === sid)
    );
  });
  boxes.forEach((box) => {
    if (isHiddenWithinForm(box)) return;
    const id = box.dataset.surchargeId;
    if (!id) return;
    if (box.dataset.surchargeKind === "amount") {
      // D-235: token niesie surową, znormalizowaną kropką wartość pola; czy się liczy — decyduje evaluateSurchargeAmountEntry.
      const field = box
        .closest(".surcharge-amount-card")
        ?.querySelector<HTMLInputElement>(".dyn-surcharge-amount");
      const normalized = (field?.value ?? "").trim().replace(/\s/g, "").replace(",", ".");
      ids.push(`${id}${SURCHARGE_QTY_TOKEN_SEPARATOR}${normalized}`);
      return;
    }
    if (box.dataset.surchargeKind === "perqty") {
      // D-234: typ zł × ilość niesie ilość w tokenie; nieprawidłowa ilość = brak dopłaty.
      const qtyInput = box
        .closest(".surcharge-qty-card")
        ?.querySelector<HTMLInputElement>(".dyn-surcharge-qty");
      const { qty } = parseSurchargeToken(
        `${id}${SURCHARGE_QTY_TOKEN_SEPARATOR}${qtyInput?.value ?? ""}`
      );
      if (qty !== null) ids.push(`${id}${SURCHARGE_QTY_TOKEN_SEPARATOR}${qty}`);
      return;
    }
    ids.push(id);
  });
  return ids;
}

/**
 * Applies every CHECKED surcharge assigned to `categoryId` to `basePrice`.
 * Surcharges stack additively on the percent (consistent with how
 * express/satyna/modigliani already combine today, e.g. dyplomy.ts:
 * `1 + satynaRate + expressRate`), not compounding multiplicatively — two
 * independent +X%/+Y% surcharges on the same order mean +（X+Y)%, not
 * (1+X)*(1+Y). `checkedIds` not targeting this category are ignored, so a
 * caller can pass the full checked-ids list from a shared scope without
 * filtering first.
 */
export function applySurcharges(
  categoryId: string,
  basePrice: number,
  checkedIds: string[],
  express = false
): number {
  if (checkedIds.length === 0) return basePrice;
  const applicable = getSurchargesForCategory(categoryId);
  let totalPercent = 0;
  // D-234: kwota stała (stawka × ilość) dochodzi PO procentach — nie podlega % innych dopłat.
  let fixedTotal = 0;
  const seenPerQty = new Set<string>();
  for (const token of checkedIds) {
    const { id, hasQty, qty } = parseSurchargeToken(token);
    const surcharge = applicable.find((s) => s.id === id);
    if (!surcharge) continue;
    if (surcharge.kind === "amount") {
      // D-235: kwota stała, raz do ceny pozycji; dolicza się wyłącznie stan „valid”.
      const entry = evaluateSurchargeAmountEntry(surcharge, tokenRawValue(token) ?? "");
      if (entry.state === "valid" && entry.amount !== undefined && !seenPerQty.has(id)) {
        seenPerQty.add(id);
        fixedTotal += entry.amount;
      }
    } else if (surcharge.kind === "perQty") {
      if (hasQty && qty !== null && surcharge.amount > 0 && !seenPerQty.has(id)) {
        seenPerQty.add(id);
        fixedTotal += Math.round(surcharge.amount * qty * 100) / 100;
      }
    } else if (!hasQty) {
      totalPercent += surcharge.percent;
    }
  }
  const afterPercent = totalPercent === 0 ? basePrice : basePrice * (1 + totalPercent);
  // D-249 pkt 2: gdy `basePrice` jest już z EXPRESS (mnożnik przed dopłatami), kwoty stałe
  // też mnożymy przez EXPRESS — tak samo jak przy EXPRESS liczonym po dopłatach.
  const fixedWithExpress =
    express && fixedTotal !== 0
      ? fixedTotal * (1 + resolveStoredPrice("modifier-express", 0.2))
      : fixedTotal;
  return fixedWithExpress === 0 ? afterPercent : afterPercent + fixedWithExpress;
}

/**
 * Czytelne nazwy zaznaczonych dopłat przypisanych do `categoryId`, w kolejności
 * renderu checkboxów (getSurchargesForCategory) — stabilnej i spójnej między
 * widokami. `checkedIds` spoza tej kategorii są ignorowane, więc wołający może
 * podać pełną listę ze wspólnego scope, dokładnie jak applySurcharges. Wyłącznie
 * prezentacja (opis pozycji koszyka) — nie dotyka ceny. Źródłować z TYCH SAMYCH
 * checkedIds i categoryId, co applySurcharges w danym widoku, żeby nazwa i cena
 * nigdy się nie rozjechały.
 */
/**
 * Zaznaczone dopłaty przypisane do `categoryId`, w kolejności renderu
 * checkboxów (getSurchargesForCategory) — jedno źródło prawdy dla etykiety
 * (nazwa koszyka) i żywego podsumowania, żeby nigdy się nie rozjechały.
 */
export function collectCheckedSurcharges(
  categoryId: string,
  checkedIds: string[]
): SurchargeDefinition[] {
  return collectCheckedSurchargeEntries(categoryId, checkedIds).map((e) => e.surcharge);
}

/**
 * Zaznaczona dopłata + ilość (null dla typu %). Dopłata zł × ilość z
 * nieprawidłową ilością albo bez stawki jest pomijana — dokładnie jak w
 * applySurcharges, żeby nazwa/podsumowanie nigdy nie pokazały dopłaty, której
 * cena nie zawiera (i odwrotnie).
 */
export interface CheckedSurchargeEntry {
  surcharge: SurchargeDefinition;
  qty: number | null;
  /** D-235: wpisana, poprawna kwota typu „kwota wpisywana” (brak dla pozostałych typów). */
  enteredAmount?: number;
}

export function collectCheckedSurchargeEntries(
  categoryId: string,
  checkedIds: string[]
): CheckedSurchargeEntry[] {
  if (checkedIds.length === 0) return [];
  const tokens = checkedIds.map(parseSurchargeToken);
  const entries: CheckedSurchargeEntry[] = [];
  for (const s of getSurchargesForCategory(categoryId)) {
    if (s.kind === "amount") {
      const t = checkedIds.find(
        (x) => parseSurchargeToken(x).id === s.id && tokenRawValue(x) !== null
      );
      const entry =
        t === undefined ? null : evaluateSurchargeAmountEntry(s, tokenRawValue(t) ?? "");
      if (entry?.state === "valid" && entry.amount !== undefined)
        entries.push({ surcharge: s, qty: null, enteredAmount: entry.amount });
    } else if (s.kind === "perQty") {
      const t = tokens.find((x) => x.id === s.id && x.hasQty && x.qty !== null);
      if (t && s.amount > 0) entries.push({ surcharge: s, qty: t.qty });
    } else if (tokens.some((x) => x.id === s.id && !x.hasQty)) {
      entries.push({ surcharge: s, qty: null });
    }
  }
  return entries;
}

export function collectCheckedSurchargeLabels(categoryId: string, checkedIds: string[]): string[] {
  return collectCheckedSurcharges(categoryId, checkedIds).map((s) => s.label);
}

/** Jak collectCheckedSurchargeLabels, ale złączone przecinkiem do opisu pozycji ("" gdy brak); typ zł × ilość z dopiskiem „ ×{ilość}”. */
export function formatCheckedSurchargeNames(categoryId: string, checkedIds: string[]): string {
  return collectCheckedSurchargeEntries(categoryId, checkedIds)
    .map((e) =>
      e.enteredAmount !== undefined
        ? `${e.surcharge.label} ${formatRateFixed(e.enteredAmount)} zł`
        : e.qty === null
          ? e.surcharge.label
          : `${e.surcharge.label} ×${e.qty}`
    )
    .join(", ");
}

/**
 * Linie do żywego podsumowania (data-region="summary", ADR-I §2.5): dla każdej
 * zaznaczonej dopłaty „+ {nazwa} ({procent}%)" ze stawki żywej (formatRatePercent,
 * konwencja D-104). Nazwa pochodzi z TEGO SAMEGO źródła co opis koszyka
 * (collectCheckedSurcharges), więc podsumowanie i koszyk nie mogą się rozjechać.
 */
export function formatCheckedSurchargeSummary(categoryId: string, checkedIds: string[]): string[] {
  return collectCheckedSurchargeEntries(categoryId, checkedIds).map((e) => {
    if (e.enteredAmount !== undefined)
      return `+ ${e.surcharge.label} (${formatRateFixed(e.enteredAmount)} zł)`;
    if (e.qty === null)
      return `+ ${e.surcharge.label} (${formatRatePercent(e.surcharge.percent)}%)`;
    // D-234: „+ Nazwa (3 × 5,00 zł = 15,00 zł)”.
    const sum = Math.round(e.surcharge.amount * e.qty * 100) / 100;
    return `+ ${e.surcharge.label} (${e.qty} × ${formatRateFixed(e.surcharge.amount)} zł = ${formatRateFixed(sum)} zł)`;
  });
}

export function buildSurchargeVariant(
  surchargeId: string,
  label: string,
  categoryIds: string[],
  kind: SurchargeKind = "percent",
  qtyLabel?: string,
  range?: SurchargeRange,
  message?: string
): VariantDefinition {
  const now = new Date().toISOString();
  return {
    key: buildSurchargeAssignmentKey(surchargeId),
    categoryId: "modifiers",
    subcategoryPrefix: SURCHARGE_ASSIGNMENT_PREFIX,
    subgroupLabel: "",
    label,
    legend: encodeSurchargeLegend(categoryIds, kind, qtyLabel, range, message),
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    appliesToCategoryIds: categoryIds,
  };
}

/** D-236: wiersz reguły minimalnej ceny usługi (id stałe „minimum-{kategoria}”, jedna na kategorię). */
export function buildPriceMinimumVariant(
  categoryId: string,
  message: string,
  label = `Minimalna cena usługi — ${categoryId}`
): VariantDefinition {
  return buildSurchargeVariant(
    priceMinimumRuleId(categoryId),
    label,
    [categoryId],
    "minimum",
    undefined,
    undefined,
    message
  );
}

/**
 * Aktualizacja istniejącej definicji dopłaty (edycja z listy w Ustawieniach).
 * Zmienia WYŁĄCZNIE label i kategorie (oba pola naraz: appliesToCategoryIds +
 * pole zapasowe legend, D-227); key, createdAt, sortOrder itd. zostają, więc
 * klucze __surcharge__{id} i modifier-dyn-{id} nie tracą powiązania.
 */
export function buildUpdatedSurchargeVariant(
  existing: VariantDefinition,
  label: string,
  categoryIds: string[],
  qtyLabel?: string,
  range?: SurchargeRange,
  message?: string
): VariantDefinition {
  const cats = Array.from(new Set(categoryIds));
  // D-234: typ jest niezmienny — czytamy go z istniejącego legend; zmienia się
  // tylko etykieta ilości (gdy podana) i kategorie.
  const meta = decodeSurchargeLegend(existing.legend);
  return {
    ...existing,
    label,
    legend: encodeSurchargeLegend(
      cats,
      meta.kind,
      qtyLabel ?? meta.qtyLabel,
      range ?? meta.range,
      message ?? meta.message
    ),
    appliesToCategoryIds: cats,
    updatedAt: new Date().toISOString(),
  };
}

/** Kategorie obecne w `before`, a nieobecne w `after` (co zniknie po edycji). */
export function diffRemovedSurchargeCategories(
  before: readonly string[],
  after: readonly string[]
): string[] {
  const kept = new Set(after);
  return before.filter((id) => !kept.has(id));
}

/**
 * Inna dopłata (id != selfId) o tym samym slugu lub etykiecie (bez rozróżniania
 * wielkości liter) — nazwa zajęta. `slug` liczy wołający (slugifyKeySegment).
 */
export function findSurchargeNameCollision(
  others: ReadonlyArray<{ id: string; label: string }>,
  selfId: string,
  newLabel: string,
  newSlug: string
): { id: string; label: string } | null {
  const wanted = newLabel.trim().toLowerCase();
  return (
    others.find(
      (o) => o.id !== selfId && (o.id === newSlug || o.label.trim().toLowerCase() === wanted)
    ) ?? null
  );
}
