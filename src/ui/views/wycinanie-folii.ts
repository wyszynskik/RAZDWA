import { View, ViewContext } from "../types";
import { resolveExpressRate } from "../../core/modifiers";
import { autoCalc } from "../autoCalc";
import {
  calculateWycinanieFolii,
  resolveVariantRates,
  resolveActiveRate,
  resolveStaticFoilTiers,
  WycinanieFoliiOptions,
} from "../../categories/wycinanie-folii";
import { formatPLN } from "../../core/money";
import { formatAreaM2 } from "../../core/areaFormat";
import { getPrice } from "../../services/priceService";
import { getCombinedMaterials, type MaterialDefinition } from "../../core/dynamicMaterials";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import { escapeHtml } from "../../core/validation";
import {
  setFieldHint,
  flashFieldHints,
  setButtonGuarded,
  isButtonGuardDisabled,
  mountInOptionsRegion,
  updateSurchargeSummary,
  updatePriceMinimumNotice,
  applyPriceMinimumGuard,
} from "../viewHelpers";
import { getPriceMinimumRule } from "../../core/priceMinimum";

export const WycinanieFoliiView: View = {
  id: "wycinanie-folii",
  name: "Wycinanie z folii",
  async mount(container, ctx) {
    try {
      const response = await fetch("categories/wycinanie-folii.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();
      this.initLogic?.(container, ctx);
    } catch (err) {
      container.innerHTML = `<div class="error">Błąd ładowania: ${err}</div>`;
    }
  },

  initLogic(container: HTMLElement, ctx: ViewContext) {
    const widthInput = container.querySelector("#wf-width") as HTMLInputElement;
    const heightInput = container.querySelector("#wf-height") as HTMLInputElement;
    const foilListEl = container.querySelector("#wf-foil-type-list") as HTMLElement | null;
    const addBtn = container.querySelector("#wf-add-to-cart") as HTMLButtonElement;
    const surchargesBox = document.createElement("div");
    surchargesBox.id = "wf-surcharges";
    mountInOptionsRegion(surchargesBox, container, addBtn);
    const renderSurcharges = (): void => {
      surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("wycinanie-folii");
    };
    renderSurcharges();
    const colorHintEl = container.querySelector("#wf-color-hint") as HTMLElement | null;

    const resultEl = container.querySelector("#wfResult") as HTMLElement;
    const breakdownDisplay = container.querySelector("#wfBreakdownHint") as HTMLElement;
    const unitEl = container.querySelector("#wf-unit") as HTMLElement | null;
    const totalEl = container.querySelector("#wf-total") as HTMLElement;
    const expressEl = container.querySelector("#wfExpressHint") as HTMLElement | null;
    const areaInput = container.querySelector("#wf-area") as HTMLInputElement | null;
    const computedAreaInfo = container.querySelector(
      "#wf-computed-area-info"
    ) as HTMLElement | null;
    const legendMinEl = container.querySelector("#wf-legend-min") as HTMLElement | null;
    const legendBodyEl = container.querySelector("#wf-legend-body") as HTMLElement | null;
    const legendNoteEl = container.querySelector("#wf-legend-note") as HTMLElement | null;
    const priceTiersEl = container.querySelector("#wf-price-tiers") as HTMLElement;

    let materials: MaterialDefinition[] = [];

    const getSelectedMaterialId = (): string | undefined =>
      foilListEl?.querySelector<HTMLInputElement>(".wf-foil-type:checked")?.value;

    const renderFoilTypeList = () => {
      materials = getCombinedMaterials("wycinanieFolii", undefined, resolveStaticFoilTiers);
      if (!foilListEl) return;
      const previouslySelected = getSelectedMaterialId();

      foilListEl.innerHTML = materials
        .map(
          (m) => `
        <label class="checkbox-label" style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
          <input type="checkbox" class="wf-foil-type" value="${escapeHtml(m.id)}" style="width: 18px; height: 18px; cursor: pointer;">
          <span>${escapeHtml(m.name)}</span>
        </label>`
        )
        .join("");

      const checkboxes = foilListEl.querySelectorAll<HTMLInputElement>(".wf-foil-type");
      checkboxes.forEach((checkbox) => {
        checkbox.addEventListener("change", () => {
          if (!checkbox.checked) return;
          checkboxes.forEach((other) => {
            if (other !== checkbox) other.checked = false;
          });
          calculate();
        });
      });

      if (previouslySelected && materials.some((m) => m.id === previouslySelected)) {
        const match = Array.from(checkboxes).find((cb) => cb.value === previouslySelected);
        if (match) match.checked = true;
      }
    };

    const updateLegend = () => {
      const data = getPrice("wycinanieFolii") as any;
      // D-236: gdy istnieje reguła „minimalna cena usługi”, legenda pokazuje jej kwotę;
      // bez reguły bez zmian (literał z tabeli, domyślnie 30).
      const minRule =
        getPriceMinimumRule("wycinanie-folii")?.amount ??
        (data?.rules ?? []).find((r: any) => r.type === "minimum" && r.unit === "pln")?.value ??
        30;
      if (legendMinEl) legendMinEl.innerText = `${formatPLN(minRule)} / zlecenie`;

      // D-102: tombstone daje below/above=0 — legenda nigdy nie pokazuje "0,00 zł".
      const rateLabel = (rate: number): string => (rate > 0 ? `${formatPLN(rate)}/m²` : "—");

      if (legendBodyEl) {
        legendBodyEl.innerHTML = materials
          .map((m) => {
            const { below, above } = resolveVariantRates(m);
            return `<tr><td>${escapeHtml(m.name)}</td><td>${rateLabel(below)}</td><td>${rateLabel(above)}</td></tr>`;
          })
          .join("");
      }

      if (legendNoteEl) {
        const note = (data?.notes ?? [])[0] ?? "Cena zawiera: folia + wycinanie + wybieranie";
        legendNoteEl.innerText = `* ${note}`;
      }

      if (priceTiersEl) {
        priceTiersEl.innerHTML = materials
          .map((m) => {
            const { below, above } = resolveVariantRates(m);
            return [
              `<div>Poniżej 1 m² → ${rateLabel(below)} (${escapeHtml(m.name)})</div>`,
              `<div>Od 1 m² → ${rateLabel(above)} (${escapeHtml(m.name)})</div>`,
            ].join("");
          })
          .join("");
      }
    };

    renderFoilTypeList();
    updateLegend();

    let currentOptions: (WycinanieFoliiOptions & { colorLabel?: string }) | null = null;
    let currentResult: any = null;
    let blockedHints: (HTMLElement | null)[] = [];

    const updateAreaMonitor = () => {
      const width = parseInt(widthInput.value, 10) || 0;
      const height = parseInt(heightInput.value, 10) || 0;
      const areaM2 = (width * height) / 1_000_000;
      if (areaInput) {
        areaInput.value = width > 0 && height > 0 ? String(parseFloat(areaM2.toFixed(4))) : "";
      }
      if (computedAreaInfo) {
        computedAreaInfo.textContent =
          width > 0 && height > 0
            ? `Wyliczona powierzchnia: ${formatAreaM2(areaM2)} m² (${width} mm × ${height} mm)`
            : "Wyliczona powierzchnia: -";
      }
    };

    widthInput?.addEventListener("input", updateAreaMonitor);
    heightInput?.addEventListener("input", updateAreaMonitor);
    updateAreaMonitor();

    const calculate = () => {
      const variantId = getSelectedMaterialId();
      const material = materials.find((m) => m.id === variantId);

      if (!variantId || !material) {
        if (resultEl) resultEl.style.display = "none";
        setFieldHint(colorHintEl, "Wybierz kolor/rodzaj folii, aby zobaczyć cenę.");
        setButtonGuarded(addBtn, false);
        blockedHints = [colorHintEl];
        updatePriceMinimumNotice(resultEl, resultEl, null);
        currentResult = null;
        currentOptions = null;
        return;
      }
      setFieldHint(colorHintEl, null);

      const widthMm = parseInt(widthInput.value) || 0;
      const heightMm = parseInt(heightInput.value) || 0;
      if (widthMm <= 0 || heightMm <= 0) {
        if (resultEl) resultEl.style.display = "none";
        setButtonGuarded(addBtn, false);
        blockedHints = [computedAreaInfo];
        updatePriceMinimumNotice(resultEl, resultEl, null);
        currentResult = null;
        currentOptions = null;
        return;
      }

      const options: WycinanieFoliiOptions = {
        variantId,
        widthMm,
        heightMm,
        express: ctx.expressMode,
        checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
      };

      const result = calculateWycinanieFolii(options);
      const areaM2 = (options.widthMm * options.heightMm) / 1_000_000;
      const appliedRate = resolveActiveRate(material, areaM2);
      const isValid = result.totalPrice > 0;

      // D-102: brak ceny (tombstone) nigdy nie pokazuje "0,00 zł" — stawka
      // i cena idą na "—" razem z blokadą koszyka poniżej, nie osobno.
      if (unitEl) unitEl.innerText = isValid ? formatPLN(result.tierPrice) : "—";
      totalEl.innerText = isValid ? formatPLN(result.totalPrice) : "—";
      if (expressEl) expressEl.style.display = options.express ? "block" : "none";
      if (breakdownDisplay) {
        breakdownDisplay.textContent = isValid
          ? `${formatAreaM2(areaM2)} m², przedział: ${areaM2 < 1 ? "poniżej 1 m²" : "od 1 m²"} → ${formatPLN(appliedRate)}/m²${options.express ? ` × ${(1 + resolveExpressRate(0.2)).toFixed(2)} (EXPRESS)` : ""}`
          : `${formatAreaM2(areaM2)} m² — brak ceny dla tego przedziału`;
      }
      if (resultEl) resultEl.style.display = "block";
      // D-236: minimum porównujemy z ceną SAMEJ usługi (basePrice: przed dopłatami i EXPRESS);
      // cena „—” (D-102/D-224) nie dostaje komunikatu minimum. Cena nie jest podnoszona.
      const minimum = applyPriceMinimumGuard({
        categoryId: "wycinanie-folii",
        servicePrice: result.basePrice,
        valid: isValid,
        scope: resultEl,
        host: resultEl,
        button: addBtn,
      });
      setFieldHint(
        colorHintEl,
        isValid ? null : "Brak ceny dla tej kombinacji — skontaktuj się z nami."
      );
      blockedHints = !isValid ? [colorHintEl] : minimum.blocked ? [minimum.notice] : [];
      if (resultEl)
        updateSurchargeSummary(
          resultEl,
          resultEl,
          isValid
            ? formatCheckedSurchargeSummary("wycinanie-folii", options.checkedSurchargeIds ?? [])
            : []
        );

      currentOptions = {
        ...options,
        colorLabel: material.name,
      };
      currentResult = result;
      ctx.updateLastCalculated(result.totalPrice, "Wycinanie z folii");
    };

    autoCalc({ root: container, calc: calculate, cancelOn: [addBtn] });
    ctx?.on?.("prices-updated", () => {
      renderFoilTypeList();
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

      const foilName = currentOptions.colorLabel
        ? // Nazwa materiału bywa już „Folia …” — bez podwójnego słowa.
          /^folia/i.test(currentOptions.colorLabel)
          ? currentOptions.colorLabel
          : `Folia ${currentOptions.colorLabel}`
        : "Wycinanie z folii";
      const areaM2 = (currentOptions.widthMm * currentOptions.heightMm) / 1_000_000;
      const colorHint = currentOptions.colorLabel ? `, kolor: ${currentOptions.colorLabel}` : "";
      const surchargeNames = formatCheckedSurchargeNames(
        "wycinanie-folii",
        currentOptions.checkedSurchargeIds ?? []
      );
      const surchargeLabel = surchargeNames ? `, ${surchargeNames}` : "";

      ctx.cart.addItem(
        {
          id: `wycinanie-${Date.now()}`,
          category: "Wycinanie z folii",
          name: foilName,
          quantity: areaM2,
          unit: "m2",
          unitPrice: currentResult.tierPrice,
          isExpress: currentOptions.express,
          totalPrice: currentResult.totalPrice,
          optionsHint: `${currentOptions.widthMm}x${currentOptions.heightMm} mm, ${formatAreaM2(areaM2)} m²${colorHint}${currentOptions.express ? ", EXPRESS" : ""}${surchargeLabel}`,
          payload: {
            ...currentOptions,
            ...currentResult,
          },
        },
        { categoryId: "wycinanie-folii", servicePrice: currentResult.basePrice }
      );

      currentResult = null;
      currentOptions = null;
      if (resultEl) resultEl.style.display = "none";
      updatePriceMinimumNotice(resultEl, resultEl, null);
      setFieldHint(colorHintEl, "Wybierz kolor/rodzaj folii, aby zobaczyć cenę.");
      setButtonGuarded(addBtn, false);
      blockedHints = [colorHintEl];
      container.dispatchEvent(new CustomEvent("view:reset"));
    };
  },
};
