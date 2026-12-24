import { View, ViewContext } from "../types";
import { autoCalc } from "../autoCalc";
import {
  calculateCanvas,
  CanvasOptions,
  CanvasResult,
  formatCanvasSizeLabel,
  getCanvasFormatOptions,
  getCanvasMaterials,
  isCanvasCustomSizeAvailable,
  resolveCanvasUnitPrice,
  type CanvasFormatModeId,
} from "../../categories/canvas";
import { formatPLN } from "../../core/money";
import { formatAreaM2 } from "../../core/areaFormat";
import { escapeHtml } from "../../core/validation";
import { getPrice } from "../../services/priceService";
import { resolveStoredPriceOrNull } from "../../core/compat";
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
  updatePriceMinimumNotice,
  applyPriceMinimumGuard,
  mountInOptionsRegion,
  updateSurchargeSummary,
} from "../viewHelpers";
import { isExpressAvailable, resolveExpressRate } from "../../core/modifiers";
import { formatRatePercent } from "../../core/rateLabels";

export const CanvasView: View = {
  id: "canvas",
  name: "Canvas / P\u0142\u00F3tno",
  async mount(container, ctx) {
    try {
      const response = await fetch("categories/canvas.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();
      this.initLogic?.(container, ctx);
    } catch (err) {
      container.innerHTML = `<div class="error">B\u0142\u0105d \u0142adowania: ${err}</div>`;
    }
  },

  initLogic(container: HTMLElement, ctx: ViewContext) {
    const data = getPrice("canvas") as any;

    const modeSel = container.querySelector("#cv-mode") as HTMLSelectElement;
    const formatRow = container.querySelector("#cv-format-row") as HTMLElement;
    const formatSel = container.querySelector("#cv-format") as HTMLSelectElement;
    const sizeRow = container.querySelector("#cv-size-row") as HTMLElement;
    const widthInput = container.querySelector("#cv-width") as HTMLInputElement;
    const heightInput = container.querySelector("#cv-height") as HTMLInputElement;
    const qtyInput = container.querySelector("#cv-qty") as HTMLInputElement;

    const addBtn = container.querySelector("#cv-add") as HTMLButtonElement;
    const surchargesBox = document.createElement("div");
    surchargesBox.id = "cv-surcharges";
    mountInOptionsRegion(surchargesBox, container, addBtn);
    const renderSurcharges = (): void => {
      surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("canvas");
    };
    renderSurcharges();
    const modeHint = container.querySelector("#cv-mode-hint") as HTMLElement | null;
    const formatHint = container.querySelector("#cv-format-hint") as HTMLElement | null;
    const qtyHint = container.querySelector("#cv-qty-hint") as HTMLElement | null;

    const resultEl = container.querySelector("#cvResult") as HTMLElement;
    const totalEl = container.querySelector("#cv-total") as HTMLElement;
    const unitEl = container.querySelector("#cv-unit") as HTMLElement;
    const tierHintEl = container.querySelector("#cvTierHint") as HTMLElement;
    const expressHintEl = container.querySelector("#cvExpressHint") as HTMLElement;
    const breakdownEl = container.querySelector("#cvBreakdown") as HTMLElement;
    const breakdownLinesEl = container.querySelector("#cvBreakdownLines") as HTMLElement;
    const priceTiersEl = container.querySelector("#cv-price-tiers") as HTMLElement;
    const legendM2Rate = container.querySelector("#cv-legend-m2-rate") as HTMLElement | null;
    const legendExpress = container.querySelector("#cv-legend-express") as HTMLElement | null;
    const legendFramedRows = container.querySelector(
      "#cv-legend-framed-rows"
    ) as HTMLElement | null;
    const legendUnframedRows = container.querySelector(
      "#cv-legend-unframed-rows"
    ) as HTMLElement | null;
    const legendNote = container.querySelector("#cv-legend-note") as HTMLElement | null;

    let currentOptions: CanvasOptions | null = null;
    let currentResult: CanvasResult | null = null;
    let blockedHints: (HTMLElement | null)[] = [];

    const updateLegend = () => {
      const framedMode = data?.modes?.find((m: any) => m.id === "framed");
      const unframedMode = data?.modes?.find((m: any) => m.id === "unframed");
      const m2Mode = data?.modes?.find((m: any) => m.id === "m2-unframed");

      if (legendM2Rate) {
        const m2Rate = resolveStoredPriceOrNull("canvas-m2-unframed", m2Mode?.pricePerM2 ?? 180);
        legendM2Rate.innerText = m2Rate !== null && m2Rate > 0 ? `${formatPLN(m2Rate)} / m²` : "—";
      }
      if (legendExpress) {
        legendExpress.innerText = isExpressAvailable()
          ? `+${formatRatePercent(resolveExpressRate(0.2))}%`
          : "";
      }

      if (legendFramedRows && framedMode) {
        const rows = getCanvasMaterials("framed", framedMode)
          .map((m) => {
            const price = resolveCanvasUnitPrice("framed", framedMode, m);
            const label = m.name.replace("x", " × ");
            // D-102: tombstone daje price=0 — legenda nigdy nie pokazuje "0,00 zł".
            return `<tr><td>${escapeHtml(label)} cm</td><td>${price > 0 ? formatPLN(price) : "—"}</td></tr>`;
          })
          .join("");
        legendFramedRows.innerHTML = rows;
      }

      if (legendUnframedRows && unframedMode) {
        const rows = getCanvasMaterials("unframed", unframedMode)
          .map((m) => {
            const price = resolveCanvasUnitPrice("unframed", unframedMode, m);
            const label = m.name.replace("x", " × ");
            return `<tr><td>${escapeHtml(label)} cm</td><td>${price > 0 ? formatPLN(price) : "—"}</td></tr>`;
          })
          .join("");
        legendUnframedRows.innerHTML = rows;
      }

      if (legendNote) {
        const border = resolveStoredPriceOrNull(
          "canvas-framed-custom-border",
          framedMode?.customPricePerCmBorder ?? 0.22
        );
        const borderLabel = border !== null && border > 0 ? `${formatPLN(border)} / cm` : "—";
        legendNote.innerText = `* Format niestandardowy wyceniany indywidualnie. Cena oprawy na zamówienie: ${borderLabel}.`;
      }

      if (priceTiersEl) {
        const m2Rate = resolveStoredPriceOrNull("canvas-m2-unframed", m2Mode?.pricePerM2 ?? 180);
        const m2RateLabel = m2Rate !== null && m2Rate > 0 ? `${formatPLN(m2Rate)}/m²` : "—";
        priceTiersEl.innerHTML = `<div>Sam wydruk (m²): ${m2RateLabel}</div>`;
      }
    };

    const syncModeUI = () => {
      const modeId = modeSel.value;
      const mode = data?.modes?.find((m: any) => m.id === modeId);
      if (!mode) return;

      if (modeId === "m2-unframed") {
        formatRow.style.display = "none";
        sizeRow.style.display = "";
      } else {
        formatRow.style.display = "";
        sizeRow.style.display = "none";

        const previouslySelected = formatSel.value;
        formatSel.innerHTML = "";
        const placeholderOpt = document.createElement("option");
        placeholderOpt.value = "";
        placeholderOpt.disabled = true;
        placeholderOpt.selected = true;
        placeholderOpt.text = "— wybierz format —";
        formatSel.appendChild(placeholderOpt);

        const formatOptions = getCanvasFormatOptions(modeId as CanvasFormatModeId, data);
        formatOptions.forEach((f) => {
          const opt = document.createElement("option");
          opt.value = f.id;
          if (f.available) {
            opt.text = formatCanvasSizeLabel(f.name);
          } else {
            opt.text = `${formatCanvasSizeLabel(f.name)} — (brak ceny)`;
            opt.disabled = true;
          }
          formatSel.appendChild(opt);
        });
        // D-230: „Własny rozmiar" znika w trybie, w którym ✕ usunęło jego stawkę.
        const customEntries = isCanvasCustomSizeAvailable(modeId as CanvasFormatModeId, mode)
          ? (mode.formats ?? []).filter((f: any) => f.customSize || f.customQuote)
          : [];
        customEntries.forEach((f: any) => {
          const opt = document.createElement("option");
          opt.value = f.id;
          opt.text = f.label;
          formatSel.appendChild(opt);
        });

        const selectable = Array.from(formatSel.options).filter((o) => o.value && !o.disabled);
        if (
          previouslySelected &&
          Array.from(formatSel.options).some((o) => o.value === previouslySelected && !o.disabled)
        ) {
          formatSel.value = previouslySelected;
        } else if (previouslySelected && selectable.length > 0) {
          // D-230: wybrany rozmiar zniknął po ✕ — pierwszy dostępny i przeliczenie.
          formatSel.value = selectable[0].value;
        }
        if (selectable.length === 0) placeholderOpt.text = "Brak dostępnych rozmiarów";
      }

      formatSel.onchange = () => {
        const isCustom = formatSel.value === "custom";
        sizeRow.style.display = isCustom ? "" : "none";
      };

      if (modeId === "m2-unframed") {
        sizeRow.style.display = "";
      } else {
        sizeRow.style.display = formatSel.value === "custom" ? "" : "none";
      }
    };

    const calculate = () => {
      setFieldHint(modeHint, null);
      setFieldHint(formatHint, null);
      setFieldHint(qtyHint, null);

      if (!modeSel.value) {
        if (resultEl) resultEl.style.display = "none";
        setFieldHint(modeHint, "Wybierz tryb, aby zobaczyć cenę.");
        setButtonGuarded(addBtn, false);
        updatePriceMinimumNotice(resultEl, resultEl, null);
        blockedHints = [modeHint];
        return;
      }
      if (!qtyInput.value) {
        if (resultEl) resultEl.style.display = "none";
        setFieldHint(qtyHint, "Podaj ilość, aby zobaczyć cenę.");
        setButtonGuarded(addBtn, false);
        updatePriceMinimumNotice(resultEl, resultEl, null);
        blockedHints = [qtyHint];
        return;
      }
      if (modeSel.value !== "m2-unframed" && !formatSel.value) {
        if (resultEl) resultEl.style.display = "none";
        const noSizes = !Array.from(formatSel.options).some((o) => o.value && !o.disabled);
        setFieldHint(
          formatHint,
          noSizes ? "Brak dostępnych rozmiarów." : "Wybierz format, aby zobaczyć cenę."
        );
        setButtonGuarded(addBtn, false);
        updatePriceMinimumNotice(resultEl, resultEl, null);
        blockedHints = [formatHint];
        return;
      }
      const options: CanvasOptions = {
        modeId: modeSel.value as CanvasOptions["modeId"],
        formatId: formatSel.value,
        quantity: parseInt(qtyInput.value, 10) || 1,
        widthMm: parseInt(widthInput.value, 10) || 0,
        heightMm: parseInt(heightInput.value, 10) || 0,
        express: ctx.expressMode,
        checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
      };

      const result = calculateCanvas(options);

      if (!(result.totalPrice > 0)) {
        if (resultEl) resultEl.style.display = "none";
        setFieldHint(qtyHint, "Brak ceny dla tej kombinacji — skontaktuj się z nami.");
        setButtonGuarded(addBtn, false);
        updatePriceMinimumNotice(resultEl, resultEl, null);
        blockedHints = [qtyHint];
        return;
      }

      if (resultEl) resultEl.style.display = "block";
      totalEl.innerText = formatPLN(result.totalPrice);
      unitEl.innerText = formatPLN(result.tierPrice);
      if (tierHintEl) tierHintEl.innerText = `Cena jednostkowa: ${formatPLN(result.tierPrice)}`;
      if (expressHintEl) expressHintEl.style.display = options.express ? "block" : "none";

      if (breakdownEl && breakdownLinesEl) {
        breakdownEl.style.display = "block";
        const lines: string[] = [
          `<div class="canvas-breakdown-line">Tryb: ${escapeHtml(result.modeLabel)}</div>`,
          `<div class="canvas-breakdown-line">Format: ${escapeHtml(result.formatLabel)}</div>`,
          `<div class="canvas-breakdown-line">Ilość: ${Math.max(1, options.quantity)} szt</div>`,
          `<div class="canvas-breakdown-line">Cena jednostkowa: ${formatPLN(result.tierPrice)}</div>`,
          `<div class="canvas-breakdown-line">Razem: ${formatPLN(result.totalPrice)}</div>`,
        ];
        if (options.modeId === "m2-unframed" && typeof result.areaM2 === "number") {
          lines.splice(
            3,
            0,
            `<div class="canvas-breakdown-line">Powierzchnia: ${formatAreaM2(result.areaM2)} m²</div>`
          );
        }
        breakdownLinesEl.innerHTML = lines.join("");
      }

      // D-242: minimum liczone od basePrice (przed EXPRESS i dopłatami globalnymi).
      const minimum = applyPriceMinimumGuard({
        categoryId: "canvas",
        servicePrice: result.basePrice,
        valid: true,
        scope: resultEl,
        host: resultEl,
        button: addBtn,
      });
      blockedHints = minimum.blocked ? [minimum.notice] : [];
      if (resultEl)
        updateSurchargeSummary(
          resultEl,
          resultEl,
          formatCheckedSurchargeSummary("canvas", options.checkedSurchargeIds ?? [])
        );
      ctx.updateLastCalculated(result.totalPrice, "Canvas / P\u0142\u00F3tno");

      currentOptions = options;
      currentResult = result;
    };

    modeSel.onchange = syncModeUI;

    autoCalc({ root: container, calc: calculate, cancelOn: [addBtn] });
    updateLegend();
    ctx?.on?.("prices-updated", () => {
      if (modeSel.value && modeSel.value !== "m2-unframed") syncModeUI();
      updateLegend();
      renderSurcharges();
      calculate();
    });

    addBtn.onclick = () => {
      if (isButtonGuardDisabled(addBtn)) {
        flashFieldHints(blockedHints);
        return;
      }
      if (!currentOptions || !currentResult) return;

      const optionsHintParts = [
        currentResult.modeLabel,
        currentResult.formatLabel,
        `${Math.max(1, currentOptions.quantity)} szt`,
        currentOptions.modeId === "m2-unframed" && typeof currentResult.areaM2 === "number"
          ? `${formatAreaM2(currentResult.areaM2)} m² / szt`
          : "",
        currentOptions.express ? "EXPRESS" : "",
        formatCheckedSurchargeNames("canvas", currentOptions.checkedSurchargeIds ?? []),
      ].filter(Boolean);

      ctx.cart.addItem(
        {
          id: `canvas-${Date.now()}`,
          category: "Canvas / P\u0142\u00F3tno",
          name: `${currentResult.modeLabel} \u2014 ${currentResult.formatLabel}`,
          quantity: Math.max(1, currentOptions.quantity),
          unit: "szt",
          unitPrice: currentResult.totalPrice / Math.max(1, currentOptions.quantity),
          isExpress: currentOptions.express,
          totalPrice: currentResult.totalPrice,
          optionsHint: optionsHintParts.join(", "),
          payload: {
            ...currentOptions,
            ...currentResult,
          },
        },
        { categoryId: "canvas", servicePrice: currentResult.basePrice }
      );

      currentResult = null;
      currentOptions = null;
      if (resultEl) resultEl.style.display = "none";
      if (breakdownEl) breakdownEl.style.display = "none";
      setFieldHint(modeHint, "Wybierz tryb, aby zobaczyć cenę.");
      updatePriceMinimumNotice(resultEl, resultEl, null);
      setButtonGuarded(addBtn, false);
      blockedHints = [modeHint];
      container.dispatchEvent(new CustomEvent("view:reset"));
    };

    syncModeUI();
  },
};
