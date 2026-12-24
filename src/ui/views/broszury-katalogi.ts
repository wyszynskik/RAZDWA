import { View, ViewContext } from "../types";
import type { CartItem } from "../../core/types";
import { autoCalc } from "../autoCalc";
import { formatPLN } from "../../core/money";
import { getDefaultPricesMap } from "../../core/compat";
import { formatRatePercent } from "../../core/rateLabels";
import { isExpressAvailable } from "../../core/modifiers";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import {
  BROSZURY_DEFAULT_PAGES,
  BROSZURY_FORMAT_LABELS,
  BROSZURY_PAPER_LABELS,
  formatBroszuryPages,
  getBroszuryPoints,
  isBroszuryFormat,
  isBroszuryPaper,
  listBroszuryPageCounts,
  quoteBroszury,
  type BroszuryFormat,
  type BroszuryPaper,
  type BroszuryQuote,
} from "../../core/broszuryCennik";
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

export const BROSZURY_UNAVAILABLE_HINT =
  "Brak ceny dla tego papieru, formatu i liczby stron — skontaktuj się z nami.";

/**
 * Opcje #bk-pages: dotychczasowe 8–64 PLUS liczby stron z cennika Broszur
 * (unia, rosnąco, bez duplikatów). Exported for unit tests.
 */
export function buildBroszuryPagesOptions(prices: Readonly<Record<string, unknown>>): number[] {
  const set = new Set<number>([...BROSZURY_DEFAULT_PAGES, ...listBroszuryPageCounts(prices)]);
  return [...set].sort((a, b) => a - b);
}

/**
 * Legenda dla WYBRANEGO papieru i formatu: tabela na każdą liczbę stron
 * z cennika. Exported for unit tests.
 */
export function buildBroszuryLegendHtml(
  prices: Readonly<Record<string, unknown>>,
  paper: BroszuryPaper,
  format: BroszuryFormat
): string {
  const title = `${BROSZURY_PAPER_LABELS[paper]} ${BROSZURY_FORMAT_LABELS[format]}`;
  const tables = listBroszuryPageCounts(prices, { paper, format })
    .map((pages) => ({ pages, points: getBroszuryPoints(prices, paper, format, pages) }))
    .filter((t) => t.points.length > 0)
    .map(({ pages, points }) => {
      const rows = points
        .map(
          (p) =>
            `<tr><td>${p.qty} szt.</td><td>${formatPLN(p.price)}</td><td>${formatPLN(Math.round((p.price / p.qty) * 100) / 100)}</td></tr>`
        )
        .join("");
      return `<h4 style="margin:10px 0 6px;">${formatBroszuryPages(pages)}</h4><table><tr><th>Nakład</th><th>Cena za nakład</th><th>Cena za szt.</th></tr>${rows}</table>`;
    })
    .join("");
  const body = tables
    ? `<h3 style="margin:0 0 6px;font-size:15px;">${title}</h3>${tables}`
    : `<div class="hint">Brak cen dla ${title} — ceny dodaje się w Ustawieniach.</div>`;
  // D-239: po ✕ wzmianka o EXPRESS znika w całości.
  const expressNote = isExpressAvailable()
    ? `<div class="hint" style="margin-top:8px;">EXPRESS: +<span data-rate-key="modifier-express" data-rate-default="0.2">20</span>%</div>`
    : "";
  return `${body}${expressNote}`;
}

/**
 * Wiersze „Jak liczona jest cena" (dopłaty dopisuje updateSurchargeSummary).
 * EXPRESS jest osobną linią liczoną od ceny po dopłatach (D-113).
 * Exported for unit tests.
 */
export function buildBroszuryBreakdownRows(opts: {
  paper: BroszuryPaper;
  format: BroszuryFormat;
  pages: number;
  qty: number;
  quote: BroszuryQuote;
  express: boolean;
}): BreakdownRow[] {
  const { quote } = opts;
  const rows: BreakdownRow[] = [
    { label: "Format", value: BROSZURY_FORMAT_LABELS[opts.format] },
    { label: "Papier", value: BROSZURY_PAPER_LABELS[opts.paper] },
    { label: "Liczba stron", value: `${opts.pages}` },
    { label: "Nakład", value: `${opts.qty} szt.` },
    {
      label: "Cena bazowa (z cennika)",
      value: quote.basePrice !== null ? formatPLN(quote.basePrice) : "—",
    },
  ];
  if (opts.express && quote.afterSurcharges !== null) {
    rows.push({
      label: "EXPRESS",
      value: `+${formatRatePercent(quote.expressRate)}% × ${formatPLN(quote.afterSurcharges)} = ${formatPLN(quote.expressCost)}`,
    });
  }
  rows.push({
    label: "Razem",
    value: quote.totalPrice !== null ? formatPLN(quote.totalPrice) : "—",
    separatorTop: true,
    strongValue: true,
  });
  return rows;
}

/** Odświeża opcje #bk-pages, zachowując wybraną wartość, jeśli nadal istnieje. */
function syncPagesOptions(
  select: HTMLSelectElement,
  prices: Readonly<Record<string, unknown>>
): void {
  const previous = select.value;
  const pages = buildBroszuryPagesOptions(prices);
  select.replaceChildren(
    ...pages.map((n) => {
      const option = document.createElement("option");
      option.value = String(n);
      option.textContent = formatBroszuryPages(n);
      return option;
    })
  );
  if (pages.some((n) => String(n) === previous)) select.value = previous;
}

export type BroszuryCartResult = BroszuryQuote & {
  basePrice: number;
  afterSurcharges: number;
  totalPrice: number;
  unitPrice: number;
};

export type BroszuryOptions = {
  format: BroszuryFormat;
  paper: BroszuryPaper;
  pages: number;
  qty: number;
  express: boolean;
  checkedSurchargeIds: string[];
};

function initBroszuryKatalogi(container: HTMLElement, ctx: ViewContext): void {
  const formatSelect = container.querySelector("#bk-format") as HTMLSelectElement;
  const paperSelect = container.querySelector("#bk-paper") as HTMLSelectElement;
  const pagesSelect = container.querySelector("#bk-pages") as HTMLSelectElement;
  const qtyInput = container.querySelector("#bk-qty") as HTMLInputElement;
  const addToCartBtn = container.querySelector("#bk-add-to-cart") as HTMLButtonElement;
  const surchargesBox = document.createElement("div");
  surchargesBox.id = "bk-surcharges";
  mountInOptionsRegion(surchargesBox, container, addToCartBtn);
  const renderSurcharges = (): void => {
    surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("broszury-katalogi");
  };
  renderSurcharges();
  const formatHint = container.querySelector("#bk-format-hint") as HTMLElement | null;
  const qtyHint = container.querySelector("#bk-qty-hint") as HTMLElement | null;
  const resultDisplay = container.querySelector("#bk-result-display") as HTMLElement;
  const breakdownDisplay = container.querySelector("#bk-breakdown-display") as HTMLElement;
  const breakdownLines = container.querySelector("#bk-breakdown-lines") as HTMLElement;
  const unitPriceSpan = container.querySelector("#bk-unit-price") as HTMLElement;
  const totalPriceSpan = container.querySelector("#bk-total-price") as HTMLElement;
  const expressHint = container.querySelector("#bk-express-hint") as HTMLElement;

  if (
    !formatSelect ||
    !paperSelect ||
    !pagesSelect ||
    !qtyInput ||
    !addToCartBtn ||
    !resultDisplay ||
    !breakdownDisplay ||
    !breakdownLines
  ) {
    console.error("BroszuryKatalogiView: missing required DOM elements");
    return;
  }

  const selectedPaper = (): BroszuryPaper =>
    isBroszuryPaper(paperSelect.value) ? paperSelect.value : "satyna120";
  const selectedFormat = (): BroszuryFormat =>
    isBroszuryFormat(formatSelect.value) ? formatSelect.value : "a4";

  const ensureLegend = (): void => {
    let legend = container.querySelector<HTMLElement>("#bk-dynamic-legend");
    if (!legend) {
      legend = document.createElement("div");
      legend.id = "bk-dynamic-legend";
      legend.className = "card";
      legend.style.marginTop = "16px";
      breakdownDisplay.insertAdjacentElement("afterend", legend);
    }
    legend.innerHTML = buildBroszuryLegendHtml(
      getDefaultPricesMap(),
      selectedPaper(),
      selectedFormat()
    );
  };

  syncPagesOptions(pagesSelect, getDefaultPricesMap());
  ensureLegend();

  let currentResult: BroszuryCartResult | null = null;
  let currentOptions: BroszuryOptions | null = null;
  let blockedHints: (HTMLElement | null)[] = [];

  const parsePositiveInt = (value: string): number | null => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };

  const performCalculation = (): void => {
    const qty = parsePositiveInt(qtyInput.value);
    if (!qty) {
      resultDisplay.style.display = "none";
      breakdownDisplay.style.display = "none";
      setFieldHint(formatHint, null);
      setFieldHint(qtyHint, "Podaj nakład, aby zobaczyć cenę.");
      updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
      setButtonGuarded(addToCartBtn, false);
      blockedHints = [qtyHint];
      return;
    }

    const format = selectedFormat();
    const paper = selectedPaper();
    const pages = Number.parseInt(pagesSelect.value, 10) || 8;
    const checkedSurchargeIds = collectCheckedSurchargeIds(surchargesBox);
    const express = !!ctx.expressMode;
    // Kolejność (D-113): baza z cennika → dopłaty globalne → EXPRESS.
    const quote = quoteBroszury({
      paper,
      format,
      pages,
      qty,
      surchargeIds: checkedSurchargeIds,
      express,
    });

    currentOptions = { format, paper, pages, qty, express, checkedSurchargeIds };
    currentResult =
      quote.basePrice !== null &&
      quote.afterSurcharges !== null &&
      quote.totalPrice !== null &&
      quote.unitPrice !== null
        ? {
            ...quote,
            basePrice: quote.basePrice,
            afterSurcharges: quote.afterSurcharges,
            totalPrice: quote.totalPrice,
            unitPrice: quote.unitPrice,
          }
        : null;

    if (expressHint) expressHint.style.display = express ? "block" : "none";

    renderBreakdownRows(
      breakdownLines,
      buildBroszuryBreakdownRows({ paper, format, pages, qty, quote, express })
    );
    breakdownDisplay.style.display = "block";
    resultDisplay.style.display = "block";
    setFieldHint(qtyHint, null);
    const isValid = renderPriceResult({
      totalPrice: quote.totalPrice,
      totalEl: totalPriceSpan,
      unitPrice: quote.unitPrice ?? undefined,
      unitEl: unitPriceSpan,
      button: addToCartBtn,
      hintEl: formatHint,
      unavailableHint: BROSZURY_UNAVAILABLE_HINT,
      placeholder: "—",
    });
    // D-242: quote.basePrice = cena z cennika PRZED dopłatami globalnymi i EXPRESS.
    const minimum = applyPriceMinimumGuard({
      categoryId: "broszury-katalogi",
      servicePrice: quote.basePrice,
      valid: isValid,
      scope: resultDisplay,
      host: resultDisplay,
      button: addToCartBtn,
    });
    blockedHints = !isValid ? [formatHint] : minimum.blocked ? [minimum.notice] : [];
    updateSurchargeSummary(
      resultDisplay,
      resultDisplay,
      isValid ? formatCheckedSurchargeSummary("broszury-katalogi", checkedSurchargeIds) : []
    );

    ctx.updateLastCalculated(quote.totalPrice ?? 0, "Broszury i katalogi");
  };

  autoCalc({ root: container, calc: performCalculation, cancelOn: [addToCartBtn] });

  // Legenda dotyczy wybranego papieru i formatu.
  paperSelect.addEventListener("change", ensureLegend);
  formatSelect.addEventListener("change", ensureLegend);

  ctx?.on?.("prices-updated", () => {
    syncPagesOptions(pagesSelect, getDefaultPricesMap());
    ensureLegend();
    renderSurcharges();
    performCalculation();
  });

  addToCartBtn.onclick = () => {
    if (isButtonGuardDisabled(addToCartBtn)) {
      flashFieldHints(blockedHints);
      return;
    }
    if (!currentResult || !currentOptions) return;
    ctx.cart.addItem(buildBroszuryCartItem(currentOptions, currentResult, Date.now()), {
      categoryId: "broszury-katalogi",
      servicePrice: currentResult.basePrice,
    });

    currentResult = null;
    currentOptions = null;
    updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
    resultDisplay.style.display = "none";
    breakdownDisplay.style.display = "none";
    setFieldHint(formatHint, null);
    setFieldHint(qtyHint, "Podaj nakład, aby zobaczyć cenę.");
    setButtonGuarded(addToCartBtn, false);
    blockedHints = [qtyHint];
    container.dispatchEvent(new CustomEvent("view:reset"));
  };
}

/**
 * Pozycja koszyka. baseTotalPrice/baseUnitPrice = cena po dopłatach (przed
 * EXPRESS), expressRate = stawka użyta w wycenie — przełącznik EXPRESS
 * w koszyku (cart.setExpressForAll) liczy od nich i nie dolicza EXPRESS
 * drugi raz. Exported for unit tests.
 */
export function buildBroszuryCartItem(
  options: BroszuryOptions,
  result: BroszuryCartResult,
  now: number
): CartItem {
  const formatLabel = BROSZURY_FORMAT_LABELS[options.format];
  const paperLabel = BROSZURY_PAPER_LABELS[options.paper];
  const surchargeNames = formatCheckedSurchargeNames(
    "broszury-katalogi",
    options.checkedSurchargeIds ?? []
  );
  const hint = `${formatLabel}, ${paperLabel}, ${options.pages} stron, ${options.qty} szt.${options.express ? ", EXPRESS" : ""}${surchargeNames ? `, ${surchargeNames}` : ""}`;
  return {
    id: `broszury-katalogi-${now}`,
    category: "Broszury i katalogi",
    name: `Broszura/katalog ${formatLabel}`,
    quantity: options.qty,
    unit: "szt",
    unitPrice: result.unitPrice,
    isExpress: options.express,
    ...(options.express ? { expressRate: result.expressRate } : {}),
    baseUnitPrice: Math.round((result.afterSurcharges / options.qty) * 100) / 100,
    baseTotalPrice: result.afterSurcharges,
    totalPrice: result.totalPrice,
    optionsHint: hint,
    payload: result,
  };
}

export const BroszuryKatalogiView: View = {
  id: "broszury-katalogi",
  name: "Broszury i katalogi",
  async mount(container, ctx) {
    try {
      const response = await fetch("categories/broszury-katalogi.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();
      initBroszuryKatalogi(container, ctx);
    } catch (err) {
      container.innerHTML = `<div class="error">Błąd ładowania: ${err}</div>`;
    }
  },
};
