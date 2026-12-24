import { View, ViewContext } from "../types";
import { quoteWizytowki } from "../../categories/wizytowki-druk-cyfrowy";
import { formatPLN } from "../../core/money";
import { mergeStoredQuantityTable, resolveStoredPrice } from "../../core/compat";
import {
  deluxeStoragePrefix,
  isWizytowkiNoPriceError,
  type DeluxeOpt,
} from "../../core/compat-logic";
import {
  EXPRESS_RATE_DEFAULT,
  SATYNA_RATE_DEFAULT,
  SATYNA_RATE_KEY,
} from "../../core/satynaPricing";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import { autoCalc } from "../autoCalc";
import { getPrice } from "../../services/priceService";
import { parseNumericInput } from "../../core/numericInput";
import { resolveExpressRate } from "../../core/modifiers";
import {
  setFieldHint,
  flashFieldHints,
  setButtonGuarded,
  isButtonGuardDisabled,
  renderPriceResult,
  mountInOptionsRegion,
  updateSurchargeSummary,
  applyPriceMinimumGuard,
  updatePriceMinimumNotice,
} from "../viewHelpers";

type BreakdownRow = {
  label: string;
  value: string;
  separatorTop?: boolean;
  strongValue?: boolean;
};

const DELUXE_LEGEND_LABELS: Record<DeluxeOpt, string> = {
  uv3d_softtouch: "WIZYTÓWKI DELUXE – UV 3D + SOFTTOUCH",
  uv3d_gold_softtouch: "WIZYTÓWKI DELUXE – UV 3D + ZŁOCENIE + SOFTTOUCH",
};

const DELUXE_CART_LABELS: Record<DeluxeOpt, string> = {
  uv3d_softtouch: "UV 3D + SOFTTOUCH",
  uv3d_gold_softtouch: "UV 3D + ZŁOCENIE + SOFTTOUCH",
};

function renderBreakdownRows(target: HTMLElement, rows: BreakdownRow[]): void {
  target.replaceChildren();

  for (const row of rows) {
    const line = document.createElement("div");
    if (row.separatorTop) {
      line.style.paddingTop = "8px";
      line.style.borderTop = "1px solid rgba(255,255,255,0.08)";
    }

    const strong = document.createElement("strong");
    strong.textContent = `${row.label}:`;
    line.appendChild(strong);
    line.appendChild(document.createTextNode(" "));

    if (row.strongValue) {
      const valueStrong = document.createElement("strong");
      valueStrong.textContent = row.value;
      line.appendChild(valueStrong);
    } else {
      line.appendChild(document.createTextNode(row.value));
    }

    target.appendChild(line);
  }
}

/**
 * Komórka ceny w legendzie wizytówek: wartość dodatnia → sformatowana kwota,
 * brak ceny lub 0 → „—" (D-102: w widoku wizytówek nie pokazujemy 0,00 zł —
 * np. kolumna „90×50 z folią", gdy nie ma wprowadzonych cen foliowane 90×50).
 *
 * Exported for unit tests only.
 */
export function formatWizytowkiLegendPrice(price: number): string {
  return price > 0 ? formatPLN(price) : "—";
}

/** Wybór folii dla Foliowanych (D-247): tylko opis dla drukarni, bez wpływu na cenę. */
export type WizytowkiFolia = "mat" | "blysk";
const WIZYTOWKI_FOLIA_LABELS: Record<WizytowkiFolia, string> = { mat: "mat", blysk: "błysk" };
const FOLIA_MISSING_HINT = "Wybierz folię: mat albo błysk.";

/**
 * Buduje wiersze rozbicia ceny wizytówek. Dla DELUXE dokłada wiersz „Rozmiar"
 * (wybór klienta, który NIE wpływa na cenę ani klucze). Czysta funkcja — jedno
 * źródło dla widoku i testu.
 */
export function buildWizytowkiBreakdownRows(args: {
  basePrice: number;
  totalPrice: number;
  qty: number;
  family?: string;
  size?: string;
  isSatin: boolean;
  express: boolean;
  satinRate: number;
  expressRate: number;
  folia?: WizytowkiFolia;
}): BreakdownRow[] {
  const { basePrice, totalPrice, qty, family, size, isSatin, express, satinRate, expressRate } =
    args;
  const rows: BreakdownRow[] = [{ label: "Nakład", value: `${qty} szt` }];
  if (family === "deluxe" && size) {
    rows.push({ label: "Rozmiar", value: `${size} mm` });
  }
  // Folia to wybór sprzedawcy dla drukarni — nie wpływa na cenę (D-247).
  if (args.folia) rows.push({ label: "Folia", value: WIZYTOWKI_FOLIA_LABELS[args.folia] });
  rows.push({ label: "Cena", value: formatPLN(basePrice) });
  if (isSatin) {
    const satinAmount = parseFloat((basePrice * satinRate).toFixed(2));
    rows.push({
      label: "Satyna",
      value: `${Math.round(satinRate * 100)}% × ${formatPLN(basePrice)} = ${formatPLN(satinAmount)}`,
    });
  }
  if (express) {
    const expressAmount = parseFloat((basePrice * expressRate).toFixed(2));
    rows.push({
      label: "EXPRESS",
      value: `${Math.round(expressRate * 100)}% × ${formatPLN(basePrice)} = ${formatPLN(expressAmount)}`,
    });
  }
  rows.push({
    label: "Razem",
    value: formatPLN(totalPrice),
    separatorTop: true,
    strongValue: true,
  });
  return rows;
}

/**
 * Opis pozycji koszyka dla DELUXE. Rozmiar to wybór klienta i trafia do opisu,
 * ale nie do ceny ani kluczy. Czysta funkcja — współdzielona z testem.
 */
export function buildDeluxeOptionsHint(args: {
  qty: number;
  size: string;
  express: boolean;
  expressRate?: number;
  surchargeNames?: string | null;
}): string {
  const parts: string[] = [`${args.qty} szt`, `${args.size} mm`];
  if (args.express) parts.push(formatExpressLabel(args.expressRate));
  if (args.surchargeNames) parts.push(args.surchargeNames);
  return parts.join(", ");
}

/** Opis pozycji koszyka dla Standard/Foliowane/SoftTouch. Czysta funkcja. */
export function buildStandardOptionsHint(args: {
  qty: number;
  size: string;
  paperLabel: string;
  express: boolean;
  expressRate?: number;
  surchargeNames?: string | null;
  folia?: WizytowkiFolia;
}): string {
  const parts: string[] = [`${args.qty} szt`, `${args.size} mm`, args.paperLabel];
  if (args.folia) parts.push(`folia ${WIZYTOWKI_FOLIA_LABELS[args.folia]}`);
  if (args.express) parts.push(formatExpressLabel(args.expressRate));
  if (args.surchargeNames) parts.push(args.surchargeNames);
  return parts.join(", ");
}

// Procent EXPRESS z AKTUALNEJ stawki (modifier-express), nie na sztywno „20%”.
function formatExpressLabel(expressRate: number = EXPRESS_RATE_DEFAULT): string {
  return `EXPRESS (+${Math.round(expressRate * 100)}%)`;
}

// Stawki czytane przy każdym użyciu — zmiana po prices-updated ma być widoczna
// bez przeładowania strony (wcześniej: raz przy montażu widoku).
const readSatinRate = (): number => resolveStoredPrice(SATYNA_RATE_KEY, SATYNA_RATE_DEFAULT);
const readExpressRate = (): number => resolveExpressRate(EXPRESS_RATE_DEFAULT);

/** Wiersze legendy: pusta tabela → jeden wiersz z „—” w każdej komórce (D-102). */
function legendRowsHtml(rows: string[], columns: number): string {
  if (rows.length) return rows.join("");
  return `<tr>${"<td>—</td>".repeat(columns)}</tr>`;
}

const parseQtyFromKey = (key: string): number | null => {
  const match = key.match(/^(?:.*-)?(\d+)szt$/i);
  return match ? Number.parseInt(match[1], 10) : null;
};

export const WizytowkiView: View = {
  id: "wizytowki-druk-cyfrowy",
  name: "Wizytówki",
  async mount(container, ctx) {
    try {
      const response = await fetch("categories/wizytowki-druk-cyfrowy.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();

      this.initLogic?.(container, ctx);
    } catch (err) {
      container.innerHTML = `<div class="error">Błąd ładowania: ${err}</div>`;
    }
  },

  initLogic(container: HTMLElement, ctx: ViewContext) {
    const familySelect = container.querySelector("#w-family") as HTMLSelectElement;
    const standardOpts = container.querySelector("#standard-options") as HTMLElement;
    const sizeSelect = container.querySelector("#w-size") as HTMLSelectElement;
    const paperSelect = container.querySelector("#w-paper") as HTMLSelectElement;
    const paperGroup = container.querySelector("#w-paper-group") as HTMLElement | null;
    const foliaSelect = container.querySelector("#w-folia") as HTMLSelectElement | null;
    const foliaGroup = container.querySelector("#w-folia-group") as HTMLElement | null;
    const foliaHint = container.querySelector("#w-folia-hint") as HTMLElement | null;
    // Folia dotyczy tylko rodzaju Foliowane; wartość NIE trafia do quoteWizytowki ani do `finish`.
    const readFolia = (): WizytowkiFolia | undefined => {
      if (familySelect?.value !== "foliowane") return undefined;
      const v = foliaSelect?.value;
      return v === "mat" || v === "blysk" ? v : undefined;
    };

    const qtyInput = container.querySelector("#w-qty") as HTMLInputElement;
    const qtyGroup = container.querySelector("#w-qty-group") as HTMLElement | null;
    const addToCartBtn = container.querySelector("#w-add-to-cart") as HTMLButtonElement | null;
    const surchargesBox = document.createElement("div");
    surchargesBox.id = "w-surcharges";
    if (addToCartBtn) {
      mountInOptionsRegion(surchargesBox, container, addToCartBtn);
    }
    const renderSurcharges = (): void => {
      surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("wizytowki");
    };
    renderSurcharges();
    const familyHint = container.querySelector("#w-family-hint") as HTMLElement | null;
    const qtyHint = container.querySelector("#w-qty-hint") as HTMLElement | null;
    const resultDisplay = container.querySelector("#w-result-display") as HTMLElement;
    const totalPriceSpan = container.querySelector("#w-total-price") as HTMLElement;
    const breakdownDisplay = container.querySelector("#w-breakdown-display") as HTMLElement;
    const breakdownLines = container.querySelector("#w-breakdown-lines") as HTMLElement;
    const unitPriceSpan = container.querySelector("#w-unit-price") as HTMLElement | null;
    const billedQtyHint = container.querySelector("#w-billed-qty-hint") as HTMLElement;
    const tierHint = container.querySelector("#w-tier-hint") as HTMLElement;
    const expressHint = container.querySelector("#w-express-hint") as HTMLElement;
    const satinHint = container.querySelector("#w-satin-hint") as HTMLElement;

    const deluxeOptionsEl = container.querySelector("#w-deluxe-options") as HTMLElement | null;
    // Rozmiar DELUXE jest wyborem klienta, ale NIE wchodzi do ceny ani kluczy —
    // trafia wyłącznie do opisu koszyka i rozbicia ceny (D: rozmiar jako wybór).
    const deluxeSizeSelect = container.querySelector("#w-deluxe-size") as HTMLSelectElement | null;
    const deluxeQtySoft = container.querySelector(
      "#w-deluxe-qty-softtouch"
    ) as HTMLInputElement | null;
    const deluxeQtyGold = container.querySelector("#w-deluxe-qty-gold") as HTMLInputElement | null;
    const deluxeSoftHint = container.querySelector(
      "#w-deluxe-qty-softtouch-hint"
    ) as HTMLElement | null;
    const deluxeGoldHint = container.querySelector("#w-deluxe-qty-gold-hint") as HTMLElement | null;

    const legendRows = container.querySelector("#w-legend-rows") as HTMLElement | null;
    const legendStandardEl = container.querySelector("#w-legend-standard") as HTMLElement | null;
    const legendFoliowaneRows = container.querySelector(
      "#w-legend-foliowane-rows"
    ) as HTMLElement | null;
    const legendFoliowaneEl = container.querySelector("#w-legend-foliowane") as HTMLElement | null;
    const legendSoftouchRows = container.querySelector(
      "#w-legend-softtouch-rows"
    ) as HTMLElement | null;
    const legendSoftouchEl = container.querySelector("#w-legend-softtouch") as HTMLElement | null;
    const legendDeluxeEl = container.querySelector("#w-legend-deluxe") as HTMLElement | null;
    const legendDeluxeRows = container.querySelector("#w-legend-deluxe-rows") as HTMLElement | null;
    const legendDeluxeTitle = container.querySelector(
      "#w-legend-deluxe-title"
    ) as HTMLElement | null;

    // DELUXE liczy się zawsze dla dokładnie JEDNEJ opcji naraz: wpisanie
    // ilości w jednej kolumnie czyści drugą i ustawia ją jako aktywną. null =
    // żadna kolumna nie ma ilości → wynik i legenda DELUXE schowane.
    let activeDeluxeOpt: DeluxeOpt | null = null;

    const deluxeInputFor = (opt: DeluxeOpt): HTMLInputElement | null =>
      opt === "uv3d_softtouch" ? deluxeQtySoft : deluxeQtyGold;
    const deluxeHintFor = (opt: DeluxeOpt): HTMLElement | null =>
      opt === "uv3d_softtouch" ? deluxeSoftHint : deluxeGoldHint;

    const updateLegend = () => {
      if (!legendRows) return;
      const biz = getPrice("wizytowki") as any;
      const table85none = mergeStoredQuantityTable(
        "wizytowki-85x55-none-",
        biz?.cyfrowe?.standardPrices?.["85x55"]?.noLam ?? {},
        parseQtyFromKey
      );
      const table90none = mergeStoredQuantityTable(
        "wizytowki-90x50-none-",
        biz?.cyfrowe?.standardPrices?.["90x50"]?.noLam ?? {},
        parseQtyFromKey
      );
      const qtyList = [...new Set([...Object.keys(table85none), ...Object.keys(table90none)])]
        .map((k) => Number(k))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b);

      legendRows.innerHTML = qtyList
        .map((qty) => {
          const p85none = resolveStoredPrice(
            `wizytowki-85x55-none-${qty}szt`,
            Number(table85none[qty] ?? 0)
          );
          const p90none = resolveStoredPrice(
            `wizytowki-90x50-none-${qty}szt`,
            Number(table90none[qty] ?? 0)
          );
          return `<tr><td>${qty}</td><td>${formatWizytowkiLegendPrice(p85none)}</td><td>${formatWizytowkiLegendPrice(p90none)}</td></tr>`;
        })
        .join("");

      if (!legendFoliowaneRows) return;
      const table85matt = mergeStoredQuantityTable(
        "wizytowki-85x55-matt_gloss-",
        biz?.cyfrowe?.standardPrices?.["85x55"]?.lam ?? {},
        parseQtyFromKey
      );
      const table90matt = mergeStoredQuantityTable(
        "wizytowki-90x50-matt_gloss-",
        biz?.cyfrowe?.standardPrices?.["90x50"]?.lam ?? {},
        parseQtyFromKey
      );
      const qtyListMatt = [...new Set([...Object.keys(table85matt), ...Object.keys(table90matt)])]
        .map((k) => Number(k))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b);

      legendFoliowaneRows.innerHTML = legendRowsHtml(
        qtyListMatt.map((qty) => {
          const p85matt = resolveStoredPrice(
            `wizytowki-85x55-matt_gloss-${qty}szt`,
            Number(table85matt[qty] ?? 0)
          );
          const p90matt = resolveStoredPrice(
            `wizytowki-90x50-matt_gloss-${qty}szt`,
            Number(table90matt[qty] ?? 0)
          );
          return `<tr><td>${qty}</td><td>${formatWizytowkiLegendPrice(p85matt)}</td><td>${formatWizytowkiLegendPrice(p90matt)}</td></tr>`;
        }),
        3
      );

      if (!legendSoftouchRows) return;
      const table85soft = mergeStoredQuantityTable(
        "wizytowki-85x55-softtouch-",
        biz?.cyfrowe?.softtouchPrices?.["85x55"]?.lam ?? {},
        parseQtyFromKey
      );
      const table90soft = mergeStoredQuantityTable(
        "wizytowki-90x50-softtouch-",
        biz?.cyfrowe?.softtouchPrices?.["90x50"]?.lam ?? {},
        parseQtyFromKey
      );
      const qtyListSoft = [...new Set([...Object.keys(table85soft), ...Object.keys(table90soft)])]
        .map((k) => Number(k))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b);

      legendSoftouchRows.innerHTML = legendRowsHtml(
        qtyListSoft.map((qty) => {
          const p85soft = resolveStoredPrice(
            `wizytowki-85x55-softtouch-${qty}szt`,
            Number(table85soft[qty] ?? 0)
          );
          const p90soft = resolveStoredPrice(
            `wizytowki-90x50-softtouch-${qty}szt`,
            Number(table90soft[qty] ?? 0)
          );
          return `<tr><td>${qty}</td><td>${formatWizytowkiLegendPrice(p85soft)}</td><td>${formatWizytowkiLegendPrice(p90soft)}</td></tr>`;
        }),
        3
      );
    };

    // Legenda DELUXE pokazuje WYŁĄCZNIE aktywną opcję (jedna tabela: ilość +
    // cena). DELUXE nie ma wymiaru rozmiaru w cenie — klucze idą przez
    // deluxeStoragePrefix(opt), to samo źródło co wycena i picker w Ustawieniach.
    const renderDeluxeLegend = () => {
      if (!legendDeluxeEl || !legendDeluxeRows) return;
      const isDeluxe = familySelect?.value === "deluxe";
      if (!isDeluxe || !activeDeluxeOpt) {
        legendDeluxeEl.style.display = "none";
        legendDeluxeRows.innerHTML = "";
        return;
      }
      const opt = activeDeluxeOpt;
      if (legendDeluxeTitle) legendDeluxeTitle.textContent = DELUXE_LEGEND_LABELS[opt];
      const prefix = deluxeStoragePrefix(opt);
      const table = mergeStoredQuantityTable(prefix, {}, parseQtyFromKey);
      const qtyList = Object.keys(table)
        .map((k) => Number(k))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b);
      legendDeluxeEl.style.display = "";
      legendDeluxeRows.innerHTML = legendRowsHtml(
        qtyList.map((qty) => {
          const p = resolveStoredPrice(`${prefix}${qty}szt`, Number(table[qty] ?? 0));
          return `<tr><td>${qty}</td><td>${formatWizytowkiLegendPrice(p)}</td></tr>`;
        }),
        2
      );
    };

    let currentResult: any = null;
    let currentOptions: any = null;
    let blockedHints: (HTMLElement | null)[] = [familyHint];
    // D-242: cena usługi (baza z papierem) przed dopłatami globalnymi i EXPRESS,
    // zapamiętana razem z currentResult.
    let currentServicePrice: number | null = null;

    // Baza × satyna, jak w finalizeSatynaPrice, ale PRZED dopłatami i EXPRESS.
    const computeServicePrice = (basePrice: unknown, isSatin: boolean): number | null =>
      typeof basePrice === "number" && Number.isFinite(basePrice)
        ? parseFloat((isSatin ? basePrice * (1 + readSatinRate()) : basePrice).toFixed(2))
        : null;

    const renderBreakdown = (result: any, options: any, isSatin: boolean) => {
      const lines = buildWizytowkiBreakdownRows({
        basePrice: result.basePrice,
        totalPrice: result.totalPrice,
        qty: options.qty,
        family: options.family,
        size: options.size,
        isSatin,
        express: !!options.express,
        satinRate: readSatinRate(),
        expressRate: readExpressRate(),
        folia: readFolia(),
      });
      if (breakdownLines) renderBreakdownRows(breakdownLines, lines);
      if (breakdownDisplay) breakdownDisplay.style.display = "block";
    };

    const hideResult = () => {
      if (resultDisplay) resultDisplay.style.display = "none";
      if (breakdownDisplay) breakdownDisplay.style.display = "none";
      if (resultDisplay) updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
      currentServicePrice = null;
      if (addToCartBtn) setButtonGuarded(addToCartBtn, false);
    };

    // Brak ceny rodzaju (D-102): wynik widoczny z „—”, koszyk zablokowany,
    // komunikat pod polem (Rodzaj albo ilość opcji DELUXE) — to nie błąd ilości.
    const showNoPrice = (message: string, hintEl: HTMLElement | null) => {
      renderPriceResult({
        totalPrice: null,
        totalEl: totalPriceSpan ?? null,
        unitEl: unitPriceSpan ?? null,
        button: addToCartBtn ?? null,
        hintEl,
        unavailableHint: message,
      });
      if (billedQtyHint) billedQtyHint.innerText = "";
      if (tierHint) tierHint.innerText = "";
      if (expressHint) expressHint.style.display = "none";
      if (satinHint) satinHint.style.display = "none";
      if (breakdownDisplay) breakdownDisplay.style.display = "none";
      if (resultDisplay) {
        resultDisplay.style.display = "block";
        updateSurchargeSummary(resultDisplay, resultDisplay, []);
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
      }
      currentServicePrice = null;
      currentResult = null;
      currentOptions = null;
      blockedHints = [hintEl];
    };

    const calculateDeluxe = () => {
      if (!activeDeluxeOpt) {
        hideResult();
        setFieldHint(familyHint, null);
        currentResult = null;
        currentOptions = null;
        blockedHints = [deluxeSoftHint, deluxeGoldHint];
        return;
      }
      const opt = activeDeluxeOpt;
      const input = deluxeInputFor(opt);
      const hint = deluxeHintFor(opt);
      const qty = parseNumericInput(input?.value, { integer: true, min: 1 });
      if (qty === null) {
        hideResult();
        setFieldHint(hint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        currentResult = null;
        currentOptions = null;
        blockedHints = [hint];
        return;
      }
      setFieldHint(hint, null);

      currentOptions = {
        family: "deluxe",
        deluxeOpt: opt,
        size: deluxeSizeSelect?.value ?? "85x55",
        qty,
        express: ctx.expressMode,
        isSatin: false,
        checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
      };

      try {
        const result = quoteWizytowki(currentOptions);
        const totalPrice = result.totalPrice;
        currentResult = { ...result, totalPrice, isSatin: false };

        const priceValid = renderPriceResult({
          totalPrice,
          totalEl: totalPriceSpan ?? null,
          unitPrice: totalPrice / currentOptions.qty,
          unitEl: unitPriceSpan ?? null,
          button: addToCartBtn ?? null,
          hintEl: hint,
        });
        if (billedQtyHint) billedQtyHint.innerText = `Rozliczono za: ${result.qtyBilled} szt.`;
        if (tierHint)
          tierHint.innerText = `Dla ${result.qtyBilled} szt użyto ceny bazowej ${formatPLN(result.basePrice)}`;
        if (expressHint) expressHint.style.display = ctx.expressMode ? "block" : "none";
        if (satinHint) satinHint.style.display = "none";
        renderBreakdown(currentResult, currentOptions, false);
        if (resultDisplay) resultDisplay.style.display = "block";
        currentServicePrice = computeServicePrice(result.basePrice, false);
        const minimum = applyPriceMinimumGuard({
          categoryId: "wizytowki",
          servicePrice: currentServicePrice,
          valid: priceValid,
          scope: resultDisplay,
          host: resultDisplay,
          button: addToCartBtn ?? null,
        });
        blockedHints = !priceValid ? [hint] : minimum.blocked ? [minimum.notice] : [];
        if (resultDisplay)
          updateSurchargeSummary(
            resultDisplay,
            resultDisplay,
            priceValid
              ? formatCheckedSurchargeSummary("wizytowki", currentOptions.checkedSurchargeIds)
              : []
          );
        ctx.updateLastCalculated(totalPrice, "Wizytówki");
      } catch (err) {
        if (isWizytowkiNoPriceError(err)) {
          showNoPrice(err.message, hint);
          return;
        }
        hideResult();
        currentResult = null;
        currentOptions = null;
        const msg =
          err instanceof Error ? err.message : "Nie udało się obliczyć ceny dla wybranych opcji.";
        setFieldHint(hint, msg);
        blockedHints = [hint];
      }
    };

    const calculate = () => {
      // Hint folii ustawia tylko ścieżka „cena poprawna, folia niewybrana”.
      setFieldHint(foliaHint, null);
      if (!familySelect?.value) {
        hideResult();
        setFieldHint(familyHint, "Wybierz rodzaj, aby zobaczyć cenę.");
        currentResult = null;
        currentOptions = null;
        blockedHints = [familyHint];
        return;
      }
      setFieldHint(familyHint, null);

      if (familySelect.value === "deluxe") {
        calculateDeluxe();
        return;
      }

      const qty = parseNumericInput(qtyInput?.value, { integer: true, min: 1 });
      if (qty === null) {
        hideResult();
        setFieldHint(qtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        blockedHints = [qtyHint];
        return;
      }
      setFieldHint(qtyHint, null);

      const paperVal = paperSelect.value;
      const isSatin = paperVal.startsWith("satyna");

      const isFoliowane = familySelect.value === "foliowane";
      const isSofttouch = familySelect.value === "softtouch";
      currentOptions = {
        family: "standard",
        format: sizeSelect.value,
        folia: isFoliowane || isSofttouch ? "matt_gloss" : "none",
        finish: isSofttouch ? "softtouch" : undefined,
        qty,
        express: ctx.expressMode,
        isSatin,
        checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
      };

      try {
        const result = quoteWizytowki(currentOptions);
        const totalPrice = result.totalPrice;
        currentResult = { ...result, totalPrice, isSatin };

        const priceValid = renderPriceResult({
          totalPrice,
          totalEl: totalPriceSpan ?? null,
          unitPrice: totalPrice / currentOptions.qty,
          unitEl: unitPriceSpan ?? null,
          button: addToCartBtn ?? null,
          hintEl: qtyHint,
        });
        if (billedQtyHint) billedQtyHint.innerText = `Rozliczono za: ${result.qtyBilled} szt.`;
        if (tierHint)
          tierHint.innerText = `Dla ${result.qtyBilled} szt użyto ceny bazowej ${formatPLN(result.basePrice)}`;
        if (expressHint) expressHint.style.display = ctx.expressMode ? "block" : "none";
        if (satinHint) satinHint.style.display = isSatin ? "block" : "none";
        renderBreakdown(currentResult, currentOptions, isSatin);
        if (resultDisplay) resultDisplay.style.display = "block";
        currentServicePrice = computeServicePrice(result.basePrice, isSatin);
        const minimum = applyPriceMinimumGuard({
          categoryId: "wizytowki",
          servicePrice: currentServicePrice,
          valid: priceValid,
          scope: resultDisplay,
          host: resultDisplay,
          button: addToCartBtn ?? null,
        });
        blockedHints = !priceValid ? [qtyHint] : minimum.blocked ? [minimum.notice] : [];
        // Brak ceny (D-102) ma pierwszeństwo; przy poprawnej cenie Foliowane bez folii nie idą do koszyka.
        if (priceValid && familySelect.value === "foliowane" && !readFolia()) {
          if (addToCartBtn) setButtonGuarded(addToCartBtn, false);
          setFieldHint(foliaHint, FOLIA_MISSING_HINT);
          blockedHints = [foliaHint];
        }
        if (resultDisplay)
          updateSurchargeSummary(
            resultDisplay,
            resultDisplay,
            priceValid
              ? formatCheckedSurchargeSummary("wizytowki", currentOptions.checkedSurchargeIds)
              : []
          );

        ctx.updateLastCalculated(totalPrice, "Wizytówki");
      } catch (err) {
        if (isWizytowkiNoPriceError(err)) {
          showNoPrice(err.message, familyHint);
          return;
        }
        hideResult();
        currentResult = null;
        currentOptions = null;
        const msg =
          err instanceof Error ? err.message : "Nie udało się obliczyć ceny dla wybranych opcji.";
        setFieldHint(qtyHint, msg);
        blockedHints = [qtyHint];
      }
    };

    const setActiveDeluxe = (opt: DeluxeOpt) => {
      if (activeDeluxeOpt === opt) return;
      activeDeluxeOpt = opt;
      const other: DeluxeOpt = opt === "uv3d_softtouch" ? "uv3d_gold_softtouch" : "uv3d_softtouch";
      const otherInput = deluxeInputFor(other);
      if (otherInput) otherInput.value = "";
      setFieldHint(deluxeHintFor(other), null);
    };

    const handleDeluxeInput = (opt: DeluxeOpt) => {
      const input = deluxeInputFor(opt);
      const hasValue = (input?.value ?? "").trim() !== "";
      if (hasValue) {
        setActiveDeluxe(opt);
      } else if (activeDeluxeOpt === opt) {
        activeDeluxeOpt = null;
      }
      renderDeluxeLegend();
      calculate();
    };

    deluxeQtySoft?.addEventListener("input", () => handleDeluxeInput("uv3d_softtouch"));
    deluxeQtyGold?.addEventListener("input", () => handleDeluxeInput("uv3d_gold_softtouch"));
    // Rozmiar nie zmienia ceny — przeliczenie tylko odświeża rozbicie i opis.
    deluxeSizeSelect?.addEventListener("change", () => calculate());

    const syncMode = () => {
      const family = familySelect?.value;
      const isDeluxe = family === "deluxe";
      if (standardOpts) standardOpts.style.display = isDeluxe ? "none" : "block";
      if (paperGroup) paperGroup.style.display = isDeluxe ? "none" : "";
      if (qtyGroup) qtyGroup.style.display = isDeluxe ? "none" : "";
      if (deluxeOptionsEl) deluxeOptionsEl.style.display = isDeluxe ? "block" : "none";

      if (!isDeluxe) {
        activeDeluxeOpt = null;
        if (deluxeQtySoft) deluxeQtySoft.value = "";
        if (deluxeQtyGold) deluxeQtyGold.value = "";
        setFieldHint(deluxeSoftHint, null);
        setFieldHint(deluxeGoldHint, null);
      }

      // Jedna legenda na aktywny rodzaj — ceny różnych wariantów są pod różnymi
      // kluczami, nie wolno ich mieszać.
      if (legendStandardEl) {
        legendStandardEl.style.display = family === "standard" || !family ? "" : "none";
      }
      if (legendFoliowaneEl) {
        legendFoliowaneEl.style.display = family === "foliowane" ? "" : "none";
      }
      if (legendSoftouchEl) {
        legendSoftouchEl.style.display = family === "softtouch" ? "" : "none";
      }
      renderDeluxeLegend();

      // Zmiana rodzaju (także powrót do Foliowanych) czyści wybór folii (D-247).
      if (foliaGroup) foliaGroup.style.display = family === "foliowane" ? "" : "none";
      if (foliaSelect) foliaSelect.value = "";
      setFieldHint(foliaHint, null);

      setFieldHint(familyHint, family ? null : "Wybierz rodzaj, aby zobaczyć cenę.");
      setFieldHint(qtyHint, null);
      blockedHints = [familyHint];
      currentResult = null;
      currentOptions = null;
      hideResult();
      calculate();
    };

    if (familySelect) familySelect.onchange = syncMode;
    // Folia nie zmienia ceny — przeliczenie odświeża blokadę, rozbicie i opis.
    foliaSelect?.addEventListener("change", () => calculate());

    autoCalc({ root: container, calc: calculate, cancelOn: [addToCartBtn] });
    updateLegend();
    ctx?.on?.("prices-updated", () => {
      updateLegend();
      renderDeluxeLegend();
      renderSurcharges();
      calculate();
    });

    if (addToCartBtn) {
      addToCartBtn.onclick = () => {
        if (isButtonGuardDisabled(addToCartBtn)) {
          flashFieldHints(blockedHints);
          return;
        }
        if (!currentResult || !currentOptions || currentServicePrice === null) return;
        // Własne sprawdzenie: calculate jest z debounce, więc stan przycisku bywa nieaktualny.
        if (familySelect.value === "foliowane" && !readFolia()) {
          setFieldHint(foliaHint, FOLIA_MISSING_HINT);
          blockedHints = [foliaHint];
          flashFieldHints(blockedHints);
          return;
        }

        if (currentOptions.family === "deluxe") {
          const opt = currentOptions.deluxeOpt as DeluxeOpt;
          const surchargeNames = formatCheckedSurchargeNames(
            "wizytowki",
            currentOptions.checkedSurchargeIds ?? []
          );

          ctx.cart.addItem(
            {
              id: `wizytowki-${Date.now()}`,
              category: "Wizytówki",
              name: `Wizytówki DELUXE – ${DELUXE_CART_LABELS[opt]}`,
              quantity: currentOptions.qty,
              unit: "szt",
              unitPrice: parseFloat((currentResult.totalPrice / currentOptions.qty).toFixed(2)),
              isExpress: currentOptions.express,
              totalPrice: currentResult.totalPrice,
              optionsHint: buildDeluxeOptionsHint({
                qty: currentOptions.qty,
                size: currentOptions.size ?? "85x55",
                express: currentOptions.express,
                expressRate: readExpressRate(),
                surchargeNames,
              }),
              payload: currentResult,
            },
            { categoryId: "wizytowki", servicePrice: currentServicePrice }
          );
        } else {
          const pv = paperSelect.value;
          const paperLabel = pv.startsWith("satyna_")
            ? `Satyna ${pv.slice(7)}g`
            : `Kreda ${pv.slice(6)}g`;
          const surchargeNames = formatCheckedSurchargeNames(
            "wizytowki",
            currentOptions.checkedSurchargeIds ?? []
          );

          ctx.cart.addItem(
            {
              id: `wizytowki-${Date.now()}`,
              category: "Wizytówki",
              name:
                familySelect.value === "foliowane"
                  ? "Wizytówki Foliowane"
                  : familySelect.value === "softtouch"
                    ? "Wizytówki SoftTouch"
                    : "Wizytówki Standard",
              quantity: currentOptions.qty,
              unit: "szt",
              unitPrice: parseFloat((currentResult.totalPrice / currentOptions.qty).toFixed(2)),
              isExpress: currentOptions.express,
              totalPrice: currentResult.totalPrice,
              optionsHint: buildStandardOptionsHint({
                qty: currentOptions.qty,
                size: sizeSelect.value,
                paperLabel,
                express: currentOptions.express,
                expressRate: readExpressRate(),
                surchargeNames,
                folia: readFolia(),
              }),
              payload: currentResult,
            },
            { categoryId: "wizytowki", servicePrice: currentServicePrice }
          );
        }

        if (foliaSelect) foliaSelect.value = "";
        setFieldHint(foliaHint, null);
        currentResult = null;
        currentOptions = null;
        activeDeluxeOpt = null;
        hideResult();
        setFieldHint(qtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        blockedHints = [qtyHint];
        container.dispatchEvent(new CustomEvent("view:reset"));
      };
    }

    syncMode();
  },
};
