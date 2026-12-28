import { View, ViewContext } from "../types";
import { autoCalc } from "../autoCalc";
import { calculateDrukCAD } from "../../categories/druk-cad";
import { quoteCadFold, quoteCadWfScan } from "../../categories/cad-ops";
import { formatPLN } from "../../core/money";
import { getPrice } from "../../services/priceService";
import {
  resolveStoredPrice,
  resolveOptionalRate,
  resolveZadruk25Rate,
  isStoredPriceTombstoned,
} from "../../core/compat";
import { isCadFoldUnavailable } from "../../core/compat-logic";
import { formatRateOrDash, formatZadruk25Percent } from "../../core/rateLabels";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import {
  getCombinedCadBase,
  getCombinedCadPrice,
  getDynamicCadFormats,
} from "../../core/dynamicCadFormats";
import {
  setFieldHint,
  flashFieldHints,
  setButtonGuarded,
  isButtonGuardDisabled,
  applyPriceMinimumGuard,
  updatePriceMinimumNotice,
  mountInOptionsRegion,
  updateSurchargeSummary,
} from "../viewHelpers";

export const DrukCADView: View = {
  id: "druk-cad",
  name: "Druk CAD wielkoformatowy",
  async mount(container, ctx) {
    try {
      const templateUrl = new URL("categories/druk-cad.html", document.baseURI).href;
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 10000);
      const response = await fetch(templateUrl, { signal: controller.signal });
      window.clearTimeout(timeout);
      if (!response.ok) throw new Error(`Failed to load template: ${response.status}`);
      container.innerHTML = await response.text();
      this.initLogic?.(container, ctx);
    } catch (err) {
      console.error("[DrukCAD] mount error", err);
      container.innerHTML = `<div class="error">Błąd ładowania: ${err instanceof Error ? err.message : err}</div>`;
    }
  },

  initLogic(container: HTMLElement, ctx: ViewContext) {
    let listenersBound = false;
    const data = getPrice("drukCAD");
    if (!data?.price || !data?.base) {
      container.innerHTML = `<div class="error">Błąd: brak danych cennika CAD</div>`;
      return;
    }

    const modeSelect = container.querySelector("#cad-mode") as HTMLSelectElement;
    const formatSelect = container.querySelector("#cad-format") as HTMLSelectElement;

    const populateDynamicCadFormatOptions = () => {
      const existingIds = new Set(Array.from(formatSelect.options).map((o) => o.value));
      for (const format of getDynamicCadFormats()) {
        if (existingIds.has(format.id)) continue;
        const opt = document.createElement("option");
        opt.value = format.id;
        opt.text = `${format.label} (${format.baseLengthMm} mm)`;
        formatSelect.appendChild(opt);
      }
    };
    populateDynamicCadFormatOptions();

    const lengthInput = container.querySelector("#cad-length") as HTMLInputElement;
    const qtySheetsInput = container.querySelector("#qty-sheets") as HTMLInputElement;
    const qtySheetsGroup = container.querySelector("#qty-sheets-group") as HTMLElement;
    const useBaseBtn = container.querySelector("#cad-use-base") as HTMLButtonElement;
    const baseInfo = container.querySelector("#cad-base-info") as HTMLElement;
    const foldStatus = container.querySelector("#cad-fold-status") as HTMLElement | null;
    const scanStatus = container.querySelector("#cad-scan-status") as HTMLElement | null;

    const addToCartBtn = container.querySelector("#cad-add-to-cart") as HTMLButtonElement;
    const surchargesBox = document.createElement("div");
    surchargesBox.id = "cad-surcharges";
    mountInOptionsRegion(surchargesBox, container, addToCartBtn);
    const renderSurcharges = (): void => {
      surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("druk-cad");
    };
    renderSurcharges();
    const qtySheetsHint = container.querySelector("#qty-sheets-hint") as HTMLElement | null;
    const cadLengthHint = container.querySelector("#cad-length-hint") as HTMLElement | null;
    const resultDisplay = container.querySelector("#cad-result-display") as HTMLElement;
    const totalPriceSpan = container.querySelector("#cad-total-price") as HTMLElement | null;
    const qtyHintSpan = container.querySelector("#cad-qty-hint") as HTMLElement | null;
    const grandTotalSpan = container.querySelector("#cad-grand-total") as HTMLElement | null;
    const expressHint = container.querySelector("#cad-express-hint") as HTMLElement;
    const optZadruk25 = container.querySelector("#cad-opt-zadruk25") as HTMLInputElement | null;
    const optScale = container.querySelector("#cad-opt-scale") as HTMLInputElement | null;
    const optEmail = container.querySelector("#cad-opt-email") as HTMLInputElement | null;
    const optionsSummary = container.querySelector("#cad-options-summary") as HTMLElement | null;
    const summaryLines = container.querySelector("#cad-summary-lines") as HTMLElement | null;
    const optZadruk25PriceSpan = container.querySelector(
      "#cad-opt-zadruk25-price"
    ) as HTMLElement | null;
    const optScalePriceSpan = container.querySelector("#cad-opt-scale-price") as HTMLElement | null;
    const optEmailPriceSpan = container.querySelector("#cad-opt-email-price") as HTMLElement | null;
    const totalWithOptionsSpan = container.querySelector(
      "#cad-total-with-options"
    ) as HTMLElement | null;

    const foldFormatSelect = container.querySelector(
      "#cad-fold-format"
    ) as HTMLSelectElement | null;
    const foldQtyInput = container.querySelector("#cad-fold-qty") as HTMLInputElement | null;
    const foldAddBtn = container.querySelector("#cad-fold-add") as HTMLButtonElement | null;
    const wfScanCmInput = container.querySelector("#cad-wf-scan-cm") as HTMLInputElement | null;
    const wfScanQtyInput = container.querySelector("#cad-wf-scan-qty") as HTMLInputElement | null;
    const wfScanAddBtn = container.querySelector("#cad-wf-scan-add") as HTMLButtonElement | null;

    const optKlientSkladanie = container.querySelector(
      "#cad-opt-klient-skladanie"
    ) as HTMLInputElement | null;
    const klientSkladanieQtyRow = container.querySelector(
      "#cad-klient-skladanie-qty-row"
    ) as HTMLElement | null;
    const klientSkladanieQtyInput = container.querySelector(
      "#cad-klient-skladanie-qty"
    ) as HTMLInputElement | null;
    const optNieformatoweSkladanie = container.querySelector(
      "#cad-opt-nieformatowe-skladanie"
    ) as HTMLInputElement | null;
    const nieformatoweSkladanieQtyRow = container.querySelector(
      "#cad-nieformatowe-skladanie-qty-row"
    ) as HTMLElement | null;
    const nieformatoweSkladanieQtyInput = container.querySelector(
      "#cad-nieformatowe-skladanie-qty"
    ) as HTMLInputElement | null;
    const optPaskiWzmacniajace = container.querySelector(
      "#cad-opt-paski-wzmacniajace"
    ) as HTMLInputElement | null;
    const paskiWzmacniajaceQtyRow = container.querySelector(
      "#cad-paski-wzmacniajace-qty-row"
    ) as HTMLElement | null;
    const paskiWzmacniajaceQtyInput = container.querySelector(
      "#cad-paski-wzmacniajace-qty"
    ) as HTMLInputElement | null;

    const ensureLegend = () => {
      let legend = container.querySelector<HTMLElement>("#cad-dynamic-legend");
      if (!legend) {
        legend = document.createElement("div");
        legend.id = "cad-dynamic-legend";
        legend.className = "card";
        legend.style.marginTop = "50px";
        const anchor = container.querySelector("#cad-summary-lines") as HTMLElement | null;
        (
          anchor ??
          container.querySelector("#cad-breakdown-display") ??
          resultDisplay
        ).insertAdjacentElement("afterend", legend);
      }

      const collectRowsForMode = (mode: "bw" | "color", modeLabel: string) => {
        const modeKey = mode === "bw" ? "bw" : "kolor";
        const fmtMap = getCombinedCadPrice()[mode]?.formatowe ?? {};
        const mbMap = getCombinedCadPrice()[mode]?.mb ?? {};
        const allFormats = Array.from(new Set([...Object.keys(fmtMap), ...Object.keys(mbMap)]));

        return allFormats
          .map((format) => {
            const normalized = String(format)
              .toLowerCase()
              .replace("0p", "0plus")
              .replace("1p", "1plus")
              .replace("r1067", "mb1067");
            const fmtBase = Number((fmtMap as any)[format] ?? 0);
            const mbBase = Number((mbMap as any)[format] ?? 0);
            const fmtKey = `druk-cad-${modeKey}-fmt-${normalized}`;
            const mbKey = `druk-cad-${modeKey}-mb-${normalized}`;

            const fmtPrice =
              (fmtMap as any)[format] == null ? "-" : formatRateOrDash(fmtKey, fmtBase);
            const mbPrice = (mbMap as any)[format] == null ? "-" : formatRateOrDash(mbKey, mbBase);

            return `<tr><td class="col-mode">${modeLabel}</td><td class="col-format">${displayCadFormat(String(format))}</td><td class="col-format-price">${fmtPrice}</td><td class="col-nonformat-price">${mbPrice}</td></tr>`;
          })
          .join("");
      };

      const bwRows = collectRowsForMode("bw", "Czarno-biały");
      const colorRows = collectRowsForMode("color", "Kolorowy");

      legend.innerHTML = `
        <table class="cad-legend-table">
          <tr>
            <th class="col-mode">Tryb</th>
            <th class="col-format">Format</th>
            <th class="col-format-price"><span class="cad-legend-break">Cena<br>formatowa</span></th>
            <th class="col-nonformat-price"><span class="cad-legend-break">Cena<br>nieformatowa</span></th>
          </tr>
          <tr><td colspan="4" class="cad-legend-section" style="border-top:2px solid #0f172a;background:#f8fafc;">CZARNO-BIAŁE</td></tr>
          ${bwRows}
          <tr><td colspan="4" class="cad-legend-section" style="border-top:3px solid #0f172a;background:#eff6ff;">KOLOROWE</td></tr>
          ${colorRows}
          <tr><td colspan="4" class="cad-legend-section" style="border-top:2px solid #0f172a;background:#fff7ed;">USŁUGI DODATKOWE</td></tr>
          <tr><td colspan="2">Składanie od klienta</td><td colspan="2">${formatRateOrDash("cad-klient-skladanie", 4.0)} / szt</td></tr>
          <tr><td colspan="2">Składanie nieformatowych</td><td colspan="2">${formatRateOrDash("cad-nieformatowe-skladanie", 2.5)} / m²</td></tr>
          <tr><td colspan="2">Doklejanie pasków wzmacniających</td><td colspan="2">${formatRateOrDash("cad-paski-wzmacniajace", 0.8)} / szt</td></tr>
        </table>
        <div class="hint" style="margin-top:8px;">Składanie i skan WF rozliczane wg aktualnych stawek z ustawień.</div>
      `;
    };

    type CadOpItem = {
      id: string;
      name: string;
      quantity: number;
      unit: string;
      unitPrice: number;
      totalPrice: number;
      optionsHint: string;
      payload: any;
    };

    const cadOps: CadOpItem[] = [];
    let foldStatusTimer: number | null = null;
    let scanStatusTimer: number | null = null;

    const flashAddedStatus = (element: HTMLElement | null, kind: "fold" | "scan") => {
      if (!element) return;

      element.textContent = "DODANO do podsumowania";
      element.style.display = "block";

      const previousTimer = kind === "fold" ? foldStatusTimer : scanStatusTimer;
      if (previousTimer != null) window.clearTimeout(previousTimer);

      const nextTimer = window.setTimeout(() => {
        element.style.display = "none";
      }, 2000);

      if (kind === "fold") foldStatusTimer = nextTimer;
      else scanStatusTimer = nextTimer;
    };

    const normalizeFoldFormat = (format: string): string => {
      if (format === "A0+") return "A0p";
      if (format === "A1+") return "A1p";
      if (format === "A3-poprzeczne") return "A3L";
      return format;
    };

    const STATIC_CAD_FORMAT_IDS = new Set(["A0p", "A0", "A1p", "A1", "A2", "A3", "R1067"]);
    const displayCadFormat = (format: string): string => {
      if (format === "A0p") return "A0+";
      if (format === "A1p") return "A1+";
      if (STATIC_CAD_FORMAT_IDS.has(format)) return format;
      return getCombinedCadBase()[format]?.label ?? format;
    };

    const getInlineKlientSkladanieOp = (): CadOpItem | null => {
      if (!optKlientSkladanie?.checked || !klientSkladanieQtyInput) return null;
      const qty = parseInt(klientSkladanieQtyInput.value, 10);
      if (isNaN(qty) || qty <= 0) return null;
      const price = resolveOptionalRate("cad-klient-skladanie", 4.0);
      return {
        id: "cad-klient-skladanie-inline",
        name: "Składanie rysunków od klienta",
        quantity: qty,
        unit: "szt",
        unitPrice: price,
        totalPrice: parseFloat((price * qty).toFixed(2)),
        optionsHint: `${qty} szt.`,
        payload: { price, qty },
      };
    };

    const getInlineNieformatoweSkladanieOp = (): CadOpItem | null => {
      if (!optNieformatoweSkladanie?.checked || !nieformatoweSkladanieQtyInput) return null;
      const qty = parseFloat(nieformatoweSkladanieQtyInput.value.replace(",", "."));
      if (isNaN(qty) || qty <= 0) return null;
      const price = resolveOptionalRate("cad-nieformatowe-skladanie", 2.5);
      return {
        id: "cad-nieformatowe-skladanie-inline",
        name: "Składanie rysunków nieformatowych",
        quantity: qty,
        unit: "m²",
        unitPrice: price,
        totalPrice: parseFloat((price * qty).toFixed(2)),
        optionsHint: `${qty} m²`,
        payload: { price, qty },
      };
    };

    const getInlinePaskiWzmacniajaceOp = (): CadOpItem | null => {
      if (!optPaskiWzmacniajace?.checked || !paskiWzmacniajaceQtyInput) return null;
      const qty = parseInt(paskiWzmacniajaceQtyInput.value, 10);
      if (isNaN(qty) || qty <= 0) return null;
      const price = resolveOptionalRate("cad-paski-wzmacniajace", 0.8);
      return {
        id: "cad-paski-wzmacniajace-inline",
        name: "Doklejanie pasków wzmacniających",
        quantity: qty,
        unit: "szt",
        unitPrice: price,
        totalPrice: parseFloat((price * qty).toFixed(2)),
        optionsHint: `${qty} szt.`,
        payload: { price, qty },
      };
    };

    const collectCommitOps = (): CadOpItem[] => {
      const ops: CadOpItem[] = [...cadOps];
      const klientOp = getInlineKlientSkladanieOp();
      if (klientOp) ops.push(klientOp);
      const nieformatoweOp = getInlineNieformatoweSkladanieOp();
      if (nieformatoweOp) ops.push(nieformatoweOp);
      const paskiOp = getInlinePaskiWzmacniajaceOp();
      if (paskiOp) ops.push(paskiOp);
      return ops;
    };

    const updateCadOpsSummary = () => {
      if (!summaryLines) return;

      const effectiveOps = collectCommitOps();
      const lines: string[] = [];

      const pushLine = (label: string, value: number, cls = "") => {
        lines.push(`
          <div class="cad-option-line${cls ? " " + cls : ""}">
            <span>${label}</span>
            <span>${formatPLN(value)}</span>
          </div>
        `);
      };

      const pushIfValue = (label: string, value: number) => {
        if (value > 0) pushLine(label, value);
      };

      // Zawsze pokazuj linię druku bazowego gdy jest wynik
      if (currentResult && currentOptions) {
        const qty = currentOptions.qty || 1;
        const formatLabel = displayCadFormat(currentOptions.format);
        let drukHint: string;
        if (currentResult.isMeter) {
          const mbPerSheet = currentOptions.lengthMm / 1000;
          drukHint = `${qty} × ${mbPerSheet.toFixed(3)} mb (${formatLabel}, ${currentOptions.lengthMm} mm)`;
        } else {
          drukHint = `${qty} × ${formatLabel}`;
        }
        if (currentResult.totalPrice > 0) pushLine(`Druk (${drukHint}):`, currentResult.totalPrice);
      }

      const printBreakdown = currentResult
        ? getPrintOptionsBreakdown(currentResult.totalPrice)
        : { zadruk25: 0, scale: 0, email: 0, total: 0 };
      pushIfValue(`Zadruk >25% (+${formatZadruk25Percent()}%):`, printBreakdown.zadruk25);
      pushIfValue("Skalowanie (+50%):", printBreakdown.scale);
      pushIfValue("Wysyłka e-mail:", printBreakdown.email);

      // Wszystkie usługi dodatkowe (składanie, skan, inne)
      for (const op of effectiveOps) {
        pushLine(`${op.name} (${op.optionsHint})`, op.totalPrice);
      }

      summaryLines.innerHTML = lines.join("");
      if (optionsSummary) optionsSummary.style.display = currentResult ? "block" : "none";
    };

    // D-231: rozmiar z ✕ (pozycja główna bez ceny) — sumy „—", nie same opcje.
    const mainBlocked = (): boolean => currentResult !== null && !(currentResult.totalPrice > 0);

    const getCadOpsTotal = () => collectCommitOps().reduce((sum, op) => sum + op.totalPrice, 0);

    // Funkcja, nie stała: ✕ (D-232) może zmienić stawkę bez remountu widoku.
    const getZadrukFactor = () => resolveZadruk25Rate();
    // Funkcja, nie stała: stawka z ✕ (D-231) może się zmienić bez remountu widoku.
    const getEmailFeeUnit = () => resolveOptionalRate("druk-email", 1);

    const getPrintOptionsBreakdown = (printTotal: number) => {
      const zadruk25 = optZadruk25?.checked ? printTotal * getZadrukFactor() : 0;
      const scale = optScale?.checked ? printTotal * 0.5 : 0;
      const email = optEmail?.checked ? getEmailFeeUnit() : 0;
      const total = zadruk25 + scale + email;

      return {
        zadruk25: parseFloat(zadruk25.toFixed(2)),
        scale: parseFloat(scale.toFixed(2)),
        email: parseFloat(email.toFixed(2)),
        total: parseFloat(total.toFixed(2)),
      };
    };

    const updateOptionsSummary = () => {
      const printTotal = currentResult?.totalPrice ?? 0;
      const breakdown = getPrintOptionsBreakdown(printTotal);

      if (optZadruk25PriceSpan) optZadruk25PriceSpan.innerText = formatPLN(breakdown.zadruk25);
      if (optScalePriceSpan) optScalePriceSpan.innerText = formatPLN(breakdown.scale);
      if (optEmailPriceSpan) optEmailPriceSpan.innerText = formatPLN(breakdown.email);

      const opsTotal = getCadOpsTotal();
      if (totalWithOptionsSpan)
        totalWithOptionsSpan.innerText = mainBlocked()
          ? "—"
          : formatPLN(printTotal + breakdown.total + opsTotal);
      updateCadOpsSummary();
      syncMinimum();
    };

    const updateGrandTotal = () => {
      if (!grandTotalSpan) return;
      const printTotal = currentResult?.totalPrice ?? 0;
      const optionsTotal = getPrintOptionsBreakdown(printTotal).total;
      const opsTotal = getCadOpsTotal();
      grandTotalSpan.innerText = mainBlocked()
        ? "—"
        : formatPLN(printTotal + optionsTotal + opsTotal);
    };

    foldAddBtn?.addEventListener("click", () => {
      if (!foldFormatSelect || !foldQtyInput) return;
      const qty = parseInt(foldQtyInput.value, 10);
      if (isNaN(qty) || qty <= 0) return;

      try {
        const formatKey = normalizeFoldFormat(foldFormatSelect.value);
        const result = quoteCadFold({ format: formatKey, qty });
        // D-231: stawka składania tego formatu z ✕ — pozycja niedostępna, nic nie dodajemy.
        if (!(result.unit > 0)) return;
        const labelFmt = foldFormatSelect.value;
        cadOps.push({
          id: `cad-fold-${Date.now()}`,
          name: `Składanie (${labelFmt})`,
          quantity: qty,
          unit: "szt",
          unitPrice: result.unit,
          totalPrice: result.total,
          optionsHint: `${qty} szt.`,
          payload: result,
        });
        if (resultDisplay.style.display === "none") resultDisplay.style.display = "block";
        flashAddedStatus(foldStatus, "fold");
        updateCadOpsSummary();
        updateOptionsSummary();
        updateGrandTotal();
      } catch (err) {
        console.warn("Składanie CAD:", (err as Error).message);
      }
    });

    foldQtyInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        foldAddBtn?.click();
      }
    });

    wfScanAddBtn?.addEventListener("click", () => {
      if (!wfScanCmInput || !wfScanQtyInput) return;
      const cm = parseFloat(wfScanCmInput.value);
      const qty = parseInt(wfScanQtyInput.value, 10);
      if (isNaN(cm) || cm <= 0 || isNaN(qty) || qty <= 0) return;

      try {
        const mm = Math.round(cm * 10);
        const result = quoteCadWfScan({ lengthMm: mm, qty });
        // D-231: skanowanie z ✕ (cad-skanowanie) — niedostępne, nic nie dodajemy.
        if (!(result.unitPrice > 0)) return;
        cadOps.push({
          id: `cad-wf-scan-${Date.now()}`,
          name: "Skanowanie wielkoformatowe",
          quantity: qty,
          unit: "szt",
          unitPrice: result.unitPrice,
          totalPrice: result.total,
          optionsHint: `${qty} szt., ${cm} cm`,
          payload: result,
        });
        if (resultDisplay.style.display === "none") resultDisplay.style.display = "block";
        flashAddedStatus(scanStatus, "scan");
        updateCadOpsSummary();
        updateOptionsSummary();
        updateGrandTotal();
      } catch (err) {
        console.warn("Skanowanie WF:", (err as Error).message);
      }
    });

    wfScanQtyInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        wfScanAddBtn?.click();
      }
    });

    optKlientSkladanie?.addEventListener("change", () => {
      if (klientSkladanieQtyRow)
        klientSkladanieQtyRow.style.display = optKlientSkladanie.checked ? "block" : "none";
      updateCadOpsSummary();
      updateOptionsSummary();
      updateGrandTotal();
    });
    optNieformatoweSkladanie?.addEventListener("change", () => {
      if (nieformatoweSkladanieQtyRow)
        nieformatoweSkladanieQtyRow.style.display = optNieformatoweSkladanie.checked
          ? "block"
          : "none";
      updateCadOpsSummary();
      updateOptionsSummary();
      updateGrandTotal();
    });
    optPaskiWzmacniajace?.addEventListener("change", () => {
      if (paskiWzmacniajaceQtyRow)
        paskiWzmacniajaceQtyRow.style.display = optPaskiWzmacniajace.checked ? "block" : "none";
      updateCadOpsSummary();
      updateOptionsSummary();
      updateGrandTotal();
    });
    [klientSkladanieQtyInput, nieformatoweSkladanieQtyInput, paskiWzmacniajaceQtyInput].forEach(
      (el) => {
        el?.addEventListener("input", () => {
          updateCadOpsSummary();
          updateOptionsSummary();
          updateGrandTotal();
        });
      }
    );

    const updateUI = () => {
      const format = formatSelect.value;
      const baseLen = getCombinedCadBase()[format]?.l;
      baseInfo.innerText = `Wymiar bazowy: ${baseLen} mm`;

      if (qtySheetsGroup) qtySheetsGroup.style.display = "grid";

      return baseLen;
    };

    // --- Bind listeners only once ---
    if (!listenersBound) {
      formatSelect.onchange = () => {
        const baseLen = getCombinedCadBase()[formatSelect.value]?.l;
        if (baseLen != null) lengthInput.value = String(baseLen);
        updateUI();
        ensureLegend();
      };
      modeSelect.onchange = () => {
        updateUI();
        ensureLegend();
      };
      lengthInput.oninput = updateUI;
      useBaseBtn.onclick = () => {
        lengthInput.value = updateUI().toString();
        updateUI();
      };
      listenersBound = true;
    }

    const initBase = getCombinedCadBase()[formatSelect.value]?.l;
    if (initBase != null) lengthInput.value = String(initBase);
    updateUI();
    ensureLegend();

    let currentResult: any = null;
    let currentOptions: any = null;
    let blockedHints: (HTMLElement | null)[] = [];
    let currentServicePrice = 0;

    // D-242: cena CAŁEJ pozycji przed EXPRESS i dopłatami globalnymi: druk (basePrice)
    // + opcje (zadruk/skalowanie/e-mail liczone od basePrice) + usługi CAD z koszyka widoku.
    const computeServicePrice = (): number =>
      currentResult && currentResult.totalPrice > 0
        ? parseFloat(
            (
              currentResult.basePrice +
              getPrintOptionsBreakdown(currentResult.basePrice).total +
              getCadOpsTotal()
            ).toFixed(2)
          )
        : 0;
    const syncMinimum = () => {
      if (!currentResult) return;
      const valid = currentResult.totalPrice > 0;
      currentServicePrice = computeServicePrice();
      const minimum = applyPriceMinimumGuard({
        categoryId: "druk-cad",
        servicePrice: currentServicePrice,
        valid,
        scope: resultDisplay,
        host: resultDisplay,
        button: addToCartBtn,
      });
      blockedHints = !valid ? [cadLengthHint] : minimum.blocked ? [minimum.notice] : [];
    };

    const resetCadScanState = () => {
      if (foldStatusTimer != null) {
        window.clearTimeout(foldStatusTimer);
        foldStatusTimer = null;
      }
      if (scanStatusTimer != null) {
        window.clearTimeout(scanStatusTimer);
        scanStatusTimer = null;
      }
      cadOps.splice(0, cadOps.length);
      if (wfScanCmInput) wfScanCmInput.value = "";
      if (wfScanQtyInput) wfScanQtyInput.value = "";
      if (foldStatus) {
        foldStatus.style.display = "none";
        foldStatus.textContent = "";
      }
      if (scanStatus) {
        scanStatus.style.display = "none";
        scanStatus.textContent = "";
      }
      if (klientSkladanieQtyRow) klientSkladanieQtyRow.style.display = "none";
      if (nieformatoweSkladanieQtyRow) nieformatoweSkladanieQtyRow.style.display = "none";
      if (paskiWzmacniajaceQtyRow) paskiWzmacniajaceQtyRow.style.display = "none";
      currentResult = null;
      currentOptions = null;
      resultDisplay.style.display = "none";
      setFieldHint(qtySheetsHint, "Podaj ilość arkuszy, aby zobaczyć cenę.");
      setFieldHint(cadLengthHint, null);
      setButtonGuarded(addToCartBtn, false);
      updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
      blockedHints = [qtySheetsHint];
      updateOptionsSummary();
      updateGrandTotal();
    };

    container.addEventListener("cad:reset", resetCadScanState);

    const performCalculation = () => {
      if (qtySheetsInput && qtySheetsInput.value.trim() === "") {
        resultDisplay.style.display = "none";
        setFieldHint(qtySheetsHint, "Podaj ilość arkuszy, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        blockedHints = [qtySheetsHint];
        currentResult = null;
        updateOptionsSummary();
        updateGrandTotal();
        return;
      }
      const parsedQty = qtySheetsInput ? parseInt(qtySheetsInput.value, 10) : NaN;
      if (isNaN(parsedQty) || parsedQty <= 0) {
        resultDisplay.style.display = "none";
        setFieldHint(qtySheetsHint, "Podaj poprawną ilość arkuszy, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        blockedHints = [qtySheetsHint];
        currentResult = null;
        updateOptionsSummary();
        updateGrandTotal();
        return;
      }
      setFieldHint(qtySheetsHint, null);
      const parsedLength = parseInt(lengthInput.value, 10);
      if (isNaN(parsedLength) || parsedLength <= 0) {
        resultDisplay.style.display = "none";
        setFieldHint(cadLengthHint, "Podaj długość, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        blockedHints = [cadLengthHint];
        currentResult = null;
        updateOptionsSummary();
        updateGrandTotal();
        return;
      }
      setFieldHint(cadLengthHint, null);

      currentOptions = {
        mode: modeSelect.value,
        format: formatSelect.value,
        lengthMm: parsedLength,
        qty: parsedQty,
        express: ctx.expressMode,
        checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
      };

      const result = calculateDrukCAD(currentOptions, data);
      currentResult = result;

      if (qtyHintSpan) {
        const qty = currentOptions.qty || 1;
        const formatLabel = displayCadFormat(currentOptions.format);
        if (result.isMeter) {
          const mbPerSheet = currentOptions.lengthMm / 1000;
          qtyHintSpan.innerText = `${qty} × ${mbPerSheet.toFixed(3)} mb (${formatLabel}, ${currentOptions.lengthMm} mm) = ${result.basePrice > 0 ? formatPLN(result.basePrice) : "—"}`;
        } else {
          qtyHintSpan.innerText = `${qty} × ${formatLabel} = ${result.basePrice > 0 ? formatPLN(result.basePrice) : "—"}`;
        }
      }
      // D-231: rozmiar z ✕ → „—" (D-102), nigdy „0,00 zł".
      if (totalPriceSpan)
        totalPriceSpan.innerText = result.totalPrice > 0 ? formatPLN(result.totalPrice) : "—";
      if (expressHint) expressHint.style.display = ctx.expressMode ? "block" : "none";
      resultDisplay.style.display = "block";
      const cadIsValid = result.totalPrice > 0;
      setFieldHint(
        cadLengthHint,
        cadIsValid ? null : "Brak ceny dla tej kombinacji — skontaktuj się z nami."
      );
      syncMinimum();
      updateSurchargeSummary(
        resultDisplay,
        resultDisplay,
        cadIsValid
          ? formatCheckedSurchargeSummary("druk-cad", currentOptions.checkedSurchargeIds ?? [])
          : []
      );

      updateOptionsSummary();
      updateGrandTotal();

      const optionsTotal = getPrintOptionsBreakdown(result.totalPrice).total;
      ctx.updateLastCalculated(
        result.totalPrice + optionsTotal + getCadOpsTotal(),
        "Druk CAD + usługi"
      );
    };

    autoCalc({ root: container, calc: performCalculation, cancelOn: [addToCartBtn] });

    // D-231 (reguła 2): przyciski „dodaj składanie / skan" wyszarzone, gdy stawka
    // ma ✕ — opcja zostaje w miejscu z dopiskiem, nie da się jej dodać.
    const syncCadOpsAvailability = () => {
      const foldOff =
        !!foldFormatSelect && isCadFoldUnavailable(normalizeFoldFormat(foldFormatSelect.value));
      const scanOff = isStoredPriceTombstoned("cad-skanowanie");
      const mark = (btn: HTMLButtonElement | null, off: boolean, label: string) => {
        if (!btn) return;
        btn.disabled = off;
        if (off) {
          btn.setAttribute("aria-disabled", "true");
          btn.title = `${label} — niedostępne`;
        } else {
          btn.removeAttribute("aria-disabled");
          btn.removeAttribute("title");
        }
      };
      mark(foldAddBtn, foldOff, "Składanie");
      mark(wfScanAddBtn, scanOff, "Skanowanie");
    };
    foldFormatSelect?.addEventListener("change", syncCadOpsAvailability);
    syncCadOpsAvailability();

    ctx?.on?.("prices-updated", () => {
      syncCadOpsAvailability();
      populateDynamicCadFormatOptions();
      ensureLegend();
      renderSurcharges();
      performCalculation();
    });

    addToCartBtn.onclick = () => {
      if (isButtonGuardDisabled(addToCartBtn)) {
        flashFieldHints(blockedHints);
        return;
      }
      if (currentResult && currentOptions) {
        const qtyLabel = currentResult.isMeter ? "" : `${currentOptions.qty} szt, `;
        const printOptions = getPrintOptionsBreakdown(currentResult.totalPrice);
        const printTotalWithOptions = parseFloat(
          (currentResult.totalPrice + printOptions.total).toFixed(2)
        );
        const effectiveOps = collectCommitOps();
        const opsTotalBeforeClear = parseFloat(
          effectiveOps.reduce((sum, op) => sum + op.totalPrice, 0).toFixed(2)
        );
        const printBreakdownHint = currentResult.isMeter
          ? `${currentOptions.qty} × ${(currentOptions.lengthMm / 1000).toFixed(3)} mb (${displayCadFormat(currentOptions.format)}) = ${formatPLN(currentResult.basePrice)}`
          : `${currentOptions.qty} × ${displayCadFormat(currentOptions.format)} = ${formatPLN(currentResult.basePrice)}`;
        const opts = [
          `${displayCadFormat(currentOptions.format)} (${currentOptions.mode === "bw" ? "CZ-B" : "KOLOR"})`,
          `${qtyLabel}${currentOptions.lengthMm} mm`,
          `Cena druku: ${printBreakdownHint}`,
          optZadruk25?.checked && !isStoredPriceTombstoned("modifier-druk-zadruk25")
            ? `Zadruk >25% (+${formatZadruk25Percent()}%)`
            : "",
          optScale?.checked ? "Skalowanie (+50%)" : "",
          optEmail?.checked ? `Wysyłka e-mail (+${formatPLN(getEmailFeeUnit())})` : "",
          ctx.expressMode ? "EXPRESS" : "",
          formatCheckedSurchargeNames("druk-cad", currentOptions.checkedSurchargeIds ?? []),
        ]
          .filter(Boolean)
          .join(", ");

        ctx.cart.addItem(
          {
            id: `cad-${Date.now()}`,
            category: "Druk CAD wielkoformatowy",
            name: `${displayCadFormat(currentOptions.format)} ${currentOptions.mode === "bw" ? "CZ-B" : "KOLOR"}`,
            quantity: currentOptions.lengthMm,
            unit: "mm",
            unitPrice: printTotalWithOptions / currentOptions.lengthMm,
            isExpress: ctx.expressMode,
            totalPrice: parseFloat((printTotalWithOptions + opsTotalBeforeClear).toFixed(2)),
            optionsHint: [
              opts,
              ...effectiveOps.map(
                (op) => `${op.name}: ${op.optionsHint} = ${formatPLN(op.totalPrice)}`
              ),
            ]
              .filter(Boolean)
              // „|” rozdziela pozycje w arkuszu zamówień (D-255), dodatki łączymy „; ”.
              .join("; "),
            payload: {
              ...currentResult,
              // Liczba arkuszy: eksport zamówienia podaje ją jako ilość (ilość pozycji to mm).
              sheets: currentOptions.qty,
              options: {
                zadruk25: optZadruk25?.checked || false,
                scale: optScale?.checked || false,
                email: optEmail?.checked || false,
                zadruk25Price: printOptions.zadruk25,
                scalePrice: printOptions.scale,
                emailPrice: printOptions.email,
                optionsTotal: printOptions.total,
              },
              ops: effectiveOps,
              opsTotal: opsTotalBeforeClear,
              totalWithOptions: parseFloat(
                (printTotalWithOptions + opsTotalBeforeClear).toFixed(2)
              ),
            },
          },
          { categoryId: "druk-cad", servicePrice: computeServicePrice() }
        );

        cadOps.splice(0, cadOps.length);
        if (wfScanCmInput) wfScanCmInput.value = "";
        if (wfScanQtyInput) wfScanQtyInput.value = "";
        updateCadOpsSummary();
        updateGrandTotal();

        ctx.updateLastCalculated(printTotalWithOptions + opsTotalBeforeClear, "Druk CAD + usługi");

        currentResult = null;
        currentOptions = null;
        resultDisplay.style.display = "none";
        setFieldHint(qtySheetsHint, "Podaj ilość arkuszy, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        blockedHints = [qtySheetsHint];
        container.dispatchEvent(new CustomEvent("view:reset"));
      }
    };

    [optZadruk25, optScale, optEmail].forEach((el) => {
      el?.addEventListener("change", () => {
        updateOptionsSummary();
        updateGrandTotal();
        if (currentResult) {
          const optionsTotal = getPrintOptionsBreakdown(currentResult.totalPrice).total;
          ctx.updateLastCalculated(
            currentResult.totalPrice + optionsTotal + getCadOpsTotal(),
            "Druk CAD + usługi"
          );
        }
      });
    });

    updateOptionsSummary();
    updateGrandTotal();
  },
};
