import { View, ViewContext } from "../types";
import { autoCalc } from "../autoCalc";
import {
  getVoucheryLegendRows,
  getVoucheryVariantSource,
  quoteVouchery,
} from "../../categories/vouchery";
import type { VoucheryFormat } from "../../core/voucheryPaperTables";
import { formatPLN } from "../../core/money";
import { resolveStoredPrice } from "../../core/compat";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import {
  setFieldHint,
  flashFieldHints,
  setButtonGuarded,
  isButtonGuardDisabled,
  mountInOptionsRegion,
  updateSurchargeSummary,
  applyPriceMinimumGuard,
  updatePriceMinimumNotice,
} from "../viewHelpers";
import { resolveExpressRate } from "../../core/modifiers";
import { formatExpressPercent } from "../../core/rateLabels";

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

export const VoucheryView: View = {
  id: "vouchery",
  name: "Vouchery",
  async mount(container, ctx) {
    try {
      const response = await fetch("categories/vouchery.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();

      this.initLogic?.(container, ctx);
    } catch (err) {
      container.innerHTML = `<div class="error">Błąd ładowania: ${err}</div>`;
    }
  },

  initLogic(container: HTMLElement, ctx: ViewContext) {
    const qtyInput = container.querySelector("#v-qty") as HTMLInputElement;
    const formatSelect = container.querySelector("#v-format") as HTMLSelectElement | null;
    const paperSelect = container.querySelector("#v-paper") as HTMLSelectElement;

    const readFormat = (): VoucheryFormat => {
      const v = formatSelect?.value;
      return v === "DL" || v === "A5" || v === "A6" ? v : "A4";
    };
    const readSides = (): "single" | "double" => {
      const sidesInput = container.querySelector(
        'input[name="v-sides"]:checked'
      ) as HTMLInputElement | null;
      return sidesInput?.value === "double" ? "double" : "single";
    };
    const envelopeEnabled = container.querySelector("#v-envelope-enabled") as HTMLInputElement;
    const envelopeFields = container.querySelector("#v-envelope-fields") as HTMLElement;
    const envelopeTypeSelect = container.querySelector("#v-envelope-type") as HTMLSelectElement;
    const envelopeQtyInput = container.querySelector("#v-envelope-qty") as HTMLInputElement;
    const addToCartBtn = container.querySelector("#v-add-to-cart") as HTMLButtonElement;
    const surchargesBox = document.createElement("div");
    surchargesBox.id = "v-surcharges";
    mountInOptionsRegion(surchargesBox, container, addToCartBtn);
    const renderSurcharges = (): void => {
      surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("vouchery");
    };
    renderSurcharges();
    const qtyHint = container.querySelector("#v-qty-hint") as HTMLElement | null;
    const fallbackHint = container.querySelector(
      "#v-add-to-cart-fallback-hint"
    ) as HTMLElement | null;
    const resultDisplay = container.querySelector("#v-result-display") as HTMLElement;
    const basePriceSpan = container.querySelector("#v-base-price") as HTMLElement;
    const modifiersRow = container.querySelector("#v-modifiers-row") as HTMLElement;
    const modifiersTotalSpan = container.querySelector("#v-modifiers-total") as HTMLElement;
    const totalPriceSpan = container.querySelector("#v-total-price") as HTMLElement;
    const breakdownDisplay = container.querySelector("#v-breakdown-display") as HTMLElement;
    const breakdownLines = container.querySelector("#v-breakdown-lines") as HTMLElement;
    const tierHint = container.querySelector("#v-tier-hint") as HTMLElement;
    const expressHint = container.querySelector("#v-express-hint") as HTMLElement;
    const satinHint = container.querySelector("#v-satin-hint") as HTMLElement;
    const modiglianiHint = container.querySelector("#v-modigliani-hint") as HTMLElement;
    const envelopeSummaryRow = container.querySelector("#v-envelope-summary-row") as HTMLElement;
    const envelopeSummaryLabel = container.querySelector(
      "#v-envelope-summary-label"
    ) as HTMLElement;
    const envelopeSummaryValue = container.querySelector(
      "#v-envelope-summary-value"
    ) as HTMLElement;
    const legendTitle = container.querySelector("#v-legend-title") as HTMLElement | null;
    const legendRows = container.querySelector("#v-legend-rows") as HTMLElement | null;

    let currentResult: any = null;
    let currentOptions: any = null;
    // D-242: cena usługi przed dopłatami globalnymi i EXPRESS (zapamiętana razem z currentResult).
    let currentServicePrice: number | null = null;
    let blockedHints: (HTMLElement | null)[] = [qtyHint, fallbackHint];

    const getEnvelopeLabel = (key: string): string => `Koperta ${key.toUpperCase()}`;

    const updateLegend = () => {
      if (!legendRows) return;

      const format = readFormat();
      const sides = readSides();
      const sideLabel = sides === "single" ? "jednostronne" : "dwustronne";
      const paperVal = paperSelect?.value ?? "kreda_200";
      const isSatin = paperVal.startsWith("satyna");
      const isModigliani = paperVal === "modigliani";
      const gramatura = /_(\d+)$/.exec(paperVal)?.[1];
      const paperLabel = isModigliani
        ? "Modigliani"
        : isSatin
          ? `Satyna ${gramatura}g`
          : `Kreda ${gramatura}g`;

      if (legendTitle) {
        legendTitle.innerText = `CENNIK VOUCHERY ${format} ${sideLabel} (${paperLabel})`;
      }

      const source = getVoucheryVariantSource(format, paperVal, sides);
      const rows = getVoucheryLegendRows(format, paperVal, sides);
      // Format inny niż A4 bez własnej grupy liczy się po cenniku A4 (D-221) —
      // sygnalizujemy to dopiskiem pod tytułem (wiersz muted, wzorzec Dyplomów).
      const note =
        format !== "A4" && source === "a4"
          ? `<tr><td colspan="2" style="color:#64748b;padding-top:6px;">wg cennika A4</td></tr>`
          : "";

      legendRows.innerHTML =
        note +
        rows
          .map(
            (row) =>
              `<tr><td>${row.qty} szt</td><td>${row.price === null ? "—" : formatPLN(row.price)}</td></tr>`
          )
          .join("");
    };

    const updateEnvelopeVisibility = () => {
      const enabled = envelopeEnabled?.checked;
      if (envelopeFields) envelopeFields.style.display = enabled ? "block" : "none";
    };

    envelopeEnabled?.addEventListener("change", updateEnvelopeVisibility);
    updateEnvelopeVisibility();
    container.querySelectorAll('input[name="v-sides"]').forEach((el) => {
      el.addEventListener("change", updateLegend);
    });
    paperSelect?.addEventListener("change", updateLegend);
    formatSelect?.addEventListener("change", updateLegend);

    const renderBreakdown = (result: any, options: any) => {
      const satinRate = resolveStoredPrice("modifier-satyna", 0.12);
      const modiglianiRate = resolveStoredPrice("modifier-modigliani", 0.2);
      const expressRate = resolveExpressRate(0.2);
      const materialLabel = options.sides === "single" ? "jednostronny" : "dwustronny";
      const basePrice = result.basePrice;
      // Cena z grupy JUŻ zawiera papier — satyna/Modigliani nie są osobną
      // dopłatą (D-221), więc nie pokazujemy ich wierszy w rozbiciu.
      const fromGroup = result.variantSource === "grupa";

      let satinAmount = 0;
      let modiglianiAmount = 0;

      if (!fromGroup && options.modigliani) {
        satinAmount = parseFloat((basePrice * satinRate).toFixed(2));
        const satinSubtotal = basePrice + satinAmount;
        modiglianiAmount = parseFloat((satinSubtotal * modiglianiRate).toFixed(2));
      } else if (!fromGroup && options.satin) {
        satinAmount = parseFloat((basePrice * satinRate).toFixed(2));
      }

      const envelopeUnitPrice =
        typeof options.envelopeUnitPrice === "number" ? options.envelopeUnitPrice : 0;
      const envelopeQty = typeof options.envelopeQty === "number" ? options.envelopeQty : 0;
      const envelopeTotal = typeof options.envelopeTotal === "number" ? options.envelopeTotal : 0;

      // D-113: EXPRESS to mnożnik najbardziej zewnętrzny (po dopłatach globalnych),
      // więc realny udział liczymy wstecznie z podsumowania quoteVouchery bez
      // kopert (T - T/(1+stawka)) — inaczej wiersze nie sumują się do „Razem".
      // Koperty są poza EXPRESS.
      const totalWithoutEnvelopes = result.totalPrice - envelopeTotal;
      const expressAmount = options.express
        ? parseFloat((totalWithoutEnvelopes - totalWithoutEnvelopes / (1 + expressRate)).toFixed(2))
        : 0;

      const lines: BreakdownRow[] = [
        { label: "Nakład i typ", value: `${options.qty} szt, ${materialLabel}` },
        { label: "Cena", value: formatPLN(basePrice) },
      ];

      if (!fromGroup && options.modigliani) {
        lines.push({
          label: "Satyna",
          value: `${Math.round(satinRate * 100)}% × ${formatPLN(basePrice)} = ${formatPLN(satinAmount)}`,
        });
        lines.push({
          label: "Modigliani",
          value: `${Math.round(modiglianiRate * 100)}% × (${formatPLN(basePrice)} + ${formatPLN(satinAmount)}) = ${formatPLN(modiglianiAmount)}`,
        });
      } else if (!fromGroup && options.satin) {
        lines.push({
          label: "Satyna",
          value: `${Math.round(satinRate * 100)}% × ${formatPLN(basePrice)} = ${formatPLN(satinAmount)}`,
        });
      }

      if (options.express) {
        lines.push({
          label: "EXPRESS",
          value: `+${Math.round(expressRate * 100)}% od podsumowania = ${formatPLN(expressAmount)}`,
        });
      }

      if (options.withEnvelopes) {
        lines.push({
          label: options.envelopeLabel,
          value: `${envelopeQty} szt × ${formatPLN(envelopeUnitPrice)} = ${formatPLN(envelopeTotal)}`,
        });
      }

      lines.push({
        label: "Razem",
        value: formatPLN(result.totalPrice),
        separatorTop: true,
        strongValue: true,
      });
      renderBreakdownRows(breakdownLines, lines);
      breakdownDisplay.style.display = "block";
    };

    const performCalculation = (): boolean => {
      if (!qtyInput?.value || parseInt(qtyInput.value) <= 0) {
        resultDisplay.style.display = "none";
        breakdownDisplay.style.display = "none";
        setFieldHint(fallbackHint, null);
        setFieldHint(qtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        blockedHints = [qtyHint, fallbackHint];
        currentServicePrice = null;
        setButtonGuarded(addToCartBtn, false);
        return false;
      }
      setFieldHint(qtyHint, null);
      const sidesInput = container.querySelector(
        'input[name="v-sides"]:checked'
      ) as HTMLInputElement;
      const sides = (sidesInput ? sidesInput.value : "single") as "single" | "double";
      const paperVal = paperSelect.value;
      const isSatin = paperVal.startsWith("satyna");
      const isModigliani = paperVal === "modigliani";
      const usesSatinBase = isSatin || isModigliani;

      currentOptions = {
        qty: parseInt(qtyInput.value),
        sides,
        format: readFormat(),
        paper: paperVal,
        satin: isSatin,
        modigliani: isModigliani,
        express: ctx.expressMode,
        withEnvelopes: Boolean(envelopeEnabled?.checked),
        envelopeType: (envelopeTypeSelect?.value || "a").toLowerCase(),
        envelopeQty: Math.max(1, parseInt(envelopeQtyInput?.value || "1", 10) || 1),
        checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
      };

      try {
        const result = quoteVouchery(currentOptions);
        const envelopeLabel = getEnvelopeLabel(currentOptions.envelopeType);

        // D-102: brak ceny bazowej — koperty nie ratują braku ceny, więc
        // sprawdzamy to PRZED dotknięciem envelopeTotal (żeby `null + liczba`
        // nie podstawił po cichu samej kwoty koperty jako totalPrice).
        if (result.basePrice === null || result.totalPrice === null) {
          basePriceSpan.innerText = "—";
          modifiersRow.style.display = "none";
          envelopeSummaryRow.style.display = "none";
          envelopeSummaryValue.innerText = "-";
          totalPriceSpan.innerText = "—";
          if (tierHint) tierHint.innerText = "";
          if (expressHint) expressHint.style.display = "none";
          if (satinHint) satinHint.style.display = "none";
          if (modiglianiHint) modiglianiHint.style.display = "none";
          breakdownDisplay.style.display = "none";
          resultDisplay.style.display = "block";
          setFieldHint(fallbackHint, "Brak ceny w cenniku — uzupełnij w Ustawieniach");
          setButtonGuarded(addToCartBtn, false);
          updateSurchargeSummary(resultDisplay, resultDisplay, []);
          updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
          blockedHints = [qtyHint, fallbackHint];
          currentServicePrice = null;
          currentResult = null;
          currentOptions = null;
          return false;
        }

        const envelopeKey = `koperty-${currentOptions.envelopeType}`;
        const envelopeUnitPrice = currentOptions.withEnvelopes
          ? resolveStoredPrice(envelopeKey, 0)
          : 0;
        const envelopeTotal = currentOptions.withEnvelopes
          ? parseFloat((envelopeUnitPrice * currentOptions.envelopeQty).toFixed(2))
          : 0;
        const totalPrice = parseFloat((result.totalPrice + envelopeTotal).toFixed(2));
        currentResult = {
          ...result,
          totalPrice,
          usesSatinBase,
          isModigliani,
          envelopeType: currentOptions.envelopeType,
          envelopeLabel,
          envelopeQty: currentOptions.withEnvelopes ? currentOptions.envelopeQty : 0,
          envelopeUnitPrice,
          envelopeTotal,
        };
        currentOptions.envelopeLabel = envelopeLabel;
        currentOptions.envelopeUnitPrice = envelopeUnitPrice;
        currentOptions.envelopeTotal = envelopeTotal;

        basePriceSpan.innerText = formatPLN(result.basePrice);

        if (result.modifiersTotal > 0) {
          modifiersRow.style.display = "flex";
          modifiersTotalSpan.innerText = "+" + formatPLN(result.modifiersTotal);
        } else {
          modifiersRow.style.display = "none";
        }

        if (currentOptions.withEnvelopes) {
          envelopeSummaryRow.style.display = "flex";
          envelopeSummaryLabel.innerText = `${envelopeLabel}:`;
          envelopeSummaryValue.innerText = `${currentOptions.envelopeQty} szt (${formatPLN(envelopeTotal)})`;
        } else {
          envelopeSummaryRow.style.display = "none";
          envelopeSummaryValue.innerText = "-";
        }

        totalPriceSpan.innerText = formatPLN(totalPrice);
        if (tierHint)
          tierHint.innerText = `Dla ${currentOptions.qty} szt cena bazowa: ${formatPLN(result.basePrice)} (papier: ${paperVal.replace("_", " ")})`;
        if (expressHint) expressHint.style.display = ctx.expressMode ? "block" : "none";
        // Cena z grupy już zawiera papier — nie pokazujemy dopłaty satyny/
        // Modigliani (D-221); ścieżka A4 (satyna/Modigliani jako dopłata) bez zmian.
        const fromGroup = result.variantSource === "grupa";
        if (satinHint) satinHint.style.display = usesSatinBase && !fromGroup ? "block" : "none";
        if (modiglianiHint)
          modiglianiHint.style.display = isModigliani && !fromGroup ? "block" : "none";
        renderBreakdown(currentResult, currentOptions);
        resultDisplay.style.display = "block";
        setFieldHint(fallbackHint, null);
        // basePrice + dopłata materiałowa (satyna/Modigliani; 0 dla grupy) + koperty —
        // przed dopłatami globalnymi i EXPRESS, które nie ratują ceny poniżej minimum.
        currentServicePrice = parseFloat(
          (result.basePrice + result.modifiersTotal + envelopeTotal).toFixed(2)
        );
        const minimum = applyPriceMinimumGuard({
          categoryId: "vouchery",
          servicePrice: currentServicePrice,
          valid: true,
          scope: resultDisplay,
          host: resultDisplay,
          button: addToCartBtn,
        });
        blockedHints = minimum.blocked ? [minimum.notice] : [qtyHint, fallbackHint];
        updateSurchargeSummary(
          resultDisplay,
          resultDisplay,
          totalPrice > 0
            ? formatCheckedSurchargeSummary("vouchery", currentOptions.checkedSurchargeIds)
            : []
        );

        ctx.updateLastCalculated(totalPrice, "Vouchery");
        return true;
      } catch (err) {
        resultDisplay.style.display = "none";
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        blockedHints = [qtyHint, fallbackHint];
        currentServicePrice = null;
        setButtonGuarded(addToCartBtn, false);
        const msg =
          err instanceof Error ? err.message : "Nie udało się obliczyć ceny dla wybranych opcji.";
        setFieldHint(fallbackHint, msg);
        return false;
      }
    };

    autoCalc({ root: container, calc: performCalculation, cancelOn: [addToCartBtn] });
    updateLegend();
    ctx?.on?.("prices-updated", () => {
      updateLegend();
      renderSurcharges();
      performCalculation();
    });

    addToCartBtn.onclick = () => {
      if (isButtonGuardDisabled(addToCartBtn)) {
        flashFieldHints([qtyHint, fallbackHint]);
        return;
      }
      if (!performCalculation()) {
        flashFieldHints([qtyHint, fallbackHint]);
        return;
      }
      // Ponowne przeliczenie mogło zablokować przycisk minimum ceny (D-242).
      if (isButtonGuardDisabled(addToCartBtn)) {
        flashFieldHints(blockedHints);
        return;
      }
      if (currentResult && currentOptions && currentServicePrice !== null) {
        const pv = currentOptions.paper;
        const paperLabel =
          pv === "modigliani"
            ? "Modigliani"
            : pv.startsWith("satyna_")
              ? `Satyna ${pv.slice(7)}g`
              : `Kreda ${pv.slice(6)}g`;
        const format = (currentOptions.format ?? "A4") as VoucheryFormat;
        const sidesLabel = currentOptions.sides === "single" ? "Jednostronne" : "Dwustronne";
        const parts: string[] = [
          `Format ${format}`,
          `${currentOptions.qty} szt`,
          sidesLabel,
          paperLabel,
        ];
        if (currentOptions.withEnvelopes) {
          parts.push(
            `${currentOptions.envelopeLabel}: ${currentOptions.envelopeQty} szt (+${formatPLN(currentResult.envelopeTotal)})`
          );
        }
        if (currentOptions.express) parts.push(`EXPRESS (+${formatExpressPercent()}%)`);
        const surchargeNames = formatCheckedSurchargeNames(
          "vouchery",
          currentOptions.checkedSurchargeIds ?? []
        );
        if (surchargeNames) parts.push(surchargeNames);

        ctx.cart.addItem(
          {
            id: `vouchery-${Date.now()}`,
            category: "Vouchery",
            name: `Vouchery ${format}`,
            quantity: currentOptions.qty,
            unit: "szt",
            unitPrice: currentResult.totalPrice / currentOptions.qty,
            isExpress: currentOptions.express,
            // D-255: koperty nie podlegają EXPRESS (decyzja z 25.12), koszyk ich nie mnoży.
            ...(currentOptions.withEnvelopes && currentResult.envelopeTotal > 0
              ? { expressExemptPrice: currentResult.envelopeTotal }
              : {}),
            totalPrice: currentResult.totalPrice,
            optionsHint: parts.join(", "),
            payload: currentResult,
          },
          { categoryId: "vouchery", servicePrice: currentServicePrice }
        );

        currentResult = null;
        currentOptions = null;
        currentServicePrice = null;
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        resultDisplay.style.display = "none";
        breakdownDisplay.style.display = "none";
        setFieldHint(qtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        container.dispatchEvent(new CustomEvent("view:reset"));
      }
    };
  },
};
