import { View } from "../types";
import { autoCalc } from "../autoCalc";
import {
  calculateZaproszeniaKreda,
  resolveZaproszeniaPricing,
  resolveZaproszeniaSztDiscountRate,
  resolveZaproszeniaSztUnitPrice,
  ZaproszeniaKredaOptions,
  ZaproszeniaKredaResult,
} from "../../categories/zaproszenia-kreda";
import {
  ZAPROSZENIA_SZT_MATERIAL_LABELS,
  buildZaproszeniaSztLegendRows,
  formatZaproszeniaSztDiscountLabel,
  formatZaproszeniaSztMinimumMessage,
  resolveZaproszeniaPaper,
  resolveZaproszeniaPaperOptions,
} from "../../core/zaproszeniaSzt";
import { formatRatePercent, formatExpressPercent } from "../../core/rateLabels";
import { formatPLN } from "../../core/money";
import { resolveStoredPrice, getDefaultPricesMap } from "../../core/compat";
import { isTombstoned } from "../../core/tombstones";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import { getPrice } from "../../services/priceService";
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

export const ZaproszeniaKredaView: View = {
  id: "zaproszenia-kreda",
  name: "Zaproszenia KREDA",
  async mount(container, ctx) {
    try {
      const response = await fetch("categories/zaproszenia-kreda.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();

      const formatSel = container.querySelector("#zapFormat") as HTMLSelectElement;
      const sidesSel = container.querySelector("#zapSides") as HTMLSelectElement;
      const qtyInput = container.querySelector("#zapQty") as HTMLInputElement;
      const paperSel = container.querySelector("#zapPaper") as HTMLSelectElement;
      // Składane = stary mechanizm (progi `…-skladane-`), bez ceny za sztukę.
      const foldedCheck = container.querySelector("#zapFolded") as HTMLInputElement | null;
      const envelopeEnabled = container.querySelector("#zapEnvelopeEnabled") as HTMLInputElement;
      const envelopeFields = container.querySelector("#zapEnvelopeFields") as HTMLElement;
      const envelopeTypeSel = container.querySelector("#zapEnvelopeType") as HTMLSelectElement;
      const envelopeQtyInput = container.querySelector("#zapEnvelopeQty") as HTMLInputElement;
      const addToCartBtn = container.querySelector("#addToCartBtn") as HTMLButtonElement;
      const surchargesBox = document.createElement("div");
      surchargesBox.id = "zap-surcharges";
      mountInOptionsRegion(surchargesBox, container, addToCartBtn);
      const renderSurcharges = (): void => {
        surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("zaproszenia");
      };
      renderSurcharges();
      const formatHint = container.querySelector("#zapFormat-hint") as HTMLElement | null;
      const winietkaHint = container.querySelector("#zapWinietka-hint") as HTMLElement | null;
      const qtyHint = container.querySelector("#zapQty-hint") as HTMLElement | null;
      const fallbackHint = container.querySelector(
        "#addToCartBtn-fallback-hint"
      ) as HTMLElement | null;
      const resultArea = container.querySelector("#zapResult") as HTMLElement;
      const breakdownBox = container.querySelector("#zapBreakdown") as HTMLElement;
      const legendTitle = container.querySelector("#zap-legend-title") as HTMLElement | null;
      const legendSubtitle = container.querySelector("#zap-legend-subtitle") as HTMLElement | null;
      const legendModeBadge = container.querySelector(
        "#zap-legend-mode-badge"
      ) as HTMLElement | null;
      const legendRows = container.querySelector("#zap-legend-rows") as HTMLElement | null;
      const envelopeSummaryRow = container.querySelector("#resEnvelopeSummary") as HTMLElement;
      const envelopeSummaryValue = container.querySelector(
        "#resEnvelopeSummaryValue"
      ) as HTMLElement;

      // Formaty z dawną tabelą progów; 15x15 i Winietka mają wyłącznie cenę za sztukę.
      const LEGACY_FORMATS = new Set(["A6", "A5", "DL"]);
      const MISSING_RESULT: ZaproszeniaKredaResult = {
        basePrice: null,
        totalPrice: null,
        interpolated: false,
        mode: "missing",
      };
      // 13 papierów z 1cef14e6: 4 są materiałami cennika za sztukę, pozostałe
      // liczą się starą ścieżką (etykieta jak w koszyku na 1cef14e6: „Kreda 250g").
      const materialLabel = (value: string): string => {
        const choice = resolveZaproszeniaPaper(value);
        if ("material" in choice) return ZAPROSZENIA_SZT_MATERIAL_LABELS[choice.material];
        if (value.startsWith("satyna_")) return `Satyna ${value.slice(7)}g`;
        if (value.startsWith("kreda_")) return `Kreda ${value.slice(6)}g`;
        return value;
      };
      const paperMaterial = (value: string) => {
        const choice = resolveZaproszeniaPaper(value);
        return "material" in choice ? choice.material : null;
      };

      // Winietka: tylko jednostronna i bez Kredy 200g. Opcje niedozwolone są
      // wyłączone; już wybrana niedozwolona wartość przestawia się na
      // dozwoloną z komunikatem (nigdy cicha cudza cena).
      const applyWinietkaConstraints = () => {
        const isWinietka = formatSel.value === "Winietka";
        const doubleOpt = sidesSel.querySelector('option[value="2"]') as HTMLOptionElement | null;
        const kreda200Opt = paperSel.querySelector(
          'option[value="kreda_200"]'
        ) as HTMLOptionElement | null;
        if (doubleOpt) doubleOpt.disabled = isWinietka;
        if (kreda200Opt) kreda200Opt.disabled = isWinietka;
        const changes: string[] = [];
        if (isWinietka && sidesSel.value === "2") {
          sidesSel.value = "1";
          changes.push("zadruk zmieniono na jednostronny");
        }
        if (isWinietka && paperMaterial(paperSel.value) === "kreda200") {
          paperSel.value = "kreda_350";
          changes.push("papier zmieniono na Kreda 350g");
        }
        if (winietkaHint) {
          const changed = changes.length ? ` (${changes.join(", ")})` : "";
          winietkaHint.textContent = isWinietka
            ? `Winietka: tylko jednostronna, bez Kredy 200g.${changed}`
            : "";
          winietkaHint.hidden = !isWinietka;
        }
      };

      const updateLegend = () => {
        if (!legendRows) return;

        const data = getPrice("zaproszeniaKreda") as any;
        const format = formatSel.value || "A6";
        const sidesNum = parseInt(sidesSel.value, 10) || 1;
        const sidesKey = sidesNum === 1 ? "single" : "double";
        // Składane (decyzja 2026-12-13): stare progi składane, bez ceny za sztukę.
        const isFolded = Boolean(foldedCheck?.checked);
        const foldKey = isFolded ? "folded" : "normal";
        const foldStorageKey = isFolded ? "skladane" : "normal";
        const paperVal = paperSel.value;
        const paperChoice = resolveZaproszeniaPaper(paperVal);
        const material = "material" in paperChoice ? paperChoice.material : null;
        const isSatin =
          "legacy" in paperChoice
            ? paperChoice.legacy.isSatin
            : paperChoice.material === "satyna350" || paperChoice.material === "modigliani260";
        const paperBase: "kreda" | "satyna" = isSatin ? "satyna" : "kreda";
        const tiers =
          (paperBase === "satyna"
            ? (data?.satynaFormats?.[format]?.[sidesKey]?.[foldKey] ??
              data?.satynaFormats?.[format]?.[sidesKey]?.["skladane"])
            : (data?.formats?.[format]?.[sidesKey]?.[foldKey] ??
              data?.formats?.[format]?.[sidesKey]?.["skladane"])) ?? {};

        const keyPrefix = paperBase === "satyna" ? "zaproszenia-satyna" : "zaproszenia";
        const customPrefix = `${keyPrefix}-${format.toLowerCase()}-${sidesKey}-${foldStorageKey}-`;
        const qtySet = new Set(
          Object.keys(tiers)
            .map(Number)
            .filter((n) => Number.isFinite(n))
        );
        const defaultPricesMap = getDefaultPricesMap();
        for (const key of Object.keys(defaultPricesMap)) {
          if (!key.startsWith(customPrefix)) continue;
          const n = Number(key.slice(customPrefix.length));
          if (Number.isFinite(n)) qtySet.add(n);
        }
        // Pomiń progi trwale usunięte znacznikiem __deleted__.
        const qtyList = [...qtySet]
          .filter((n) => !isTombstoned(defaultPricesMap, `${customPrefix}${n}`))
          .sort((a, b) => a - b);

        if (legendTitle) {
          legendTitle.innerText = `CENNIK ZAPROSZENIA ${format.toUpperCase()} ${sidesNum === 1 ? "JEDNOSTRONNE" : "DWUSTRONNE"}${isFolded ? " SKŁADANE" : ""}`;
        }
        if (legendSubtitle) {
          legendSubtitle.innerText = "Cennik dla aktualnie wybranego wariantu.";
        }
        if (legendModeBadge) {
          legendModeBadge.textContent = `Wariant: ${format}, ${sidesNum === 1 ? "jednostronne" : "dwustronne"}${isFolded ? ", składane" : ""}, ${materialLabel(paperVal)}`;
        }

        legendRows.replaceChildren();
        const appendLegendRow = (label: string, value: string) => {
          const tr = document.createElement("tr");
          const labelTd = document.createElement("td");
          labelTd.textContent = label;
          const valueTd = document.createElement("td");
          valueTd.textContent = value;
          tr.append(labelTd, valueTd);
          legendRows.appendChild(tr);
        };

        // Cennik za sztukę (materiał × format × strony): cena za 1 szt. + linie
        // rabatu i minimum. Bez ceny: 15x15/Winietka → „—" (D-102), pozostałe
        // formaty → dawna legenda poniżej (stara ścieżka liczenia).
        // Składane: klucz za sztukę nie jest czytany; 15x15/Winietka nie mają
        // starych progów składanych → „—".
        // Papiery spoza cennika za sztukę (9 z 13): klucz za sztukę nieczytany.
        const sztUnitPrice =
          isFolded || !material ? null : resolveZaproszeniaSztUnitPrice(material, format, sidesNum);
        if (sztUnitPrice !== null || !LEGACY_FORMATS.has(format)) {
          if (legendSubtitle) {
            legendSubtitle.innerText =
              sztUnitPrice !== null
                ? "Cena liczona za sztukę × ilość."
                : isFolded
                  ? "Brak cennika składanych dla tego formatu."
                  : !material
                    ? "Brak cennika dla tego papieru w tym formacie."
                    : "Brak ceny za sztukę dla tego wariantu.";
          }
          for (const [label, value] of buildZaproszeniaSztLegendRows(
            sztUnitPrice,
            resolveZaproszeniaSztDiscountRate()
          )) {
            appendLegendRow(label, value);
          }
          return;
        }

        // Tryb „per-unit": jeśli wariant ma użyteczną cenę za 1 szt., legenda
        // pokazuje jeden wiersz „cena / szt" zamiast tabeli progów (D-212).
        const pricing = resolveZaproszeniaPricing(format, 1, sidesNum, isFolded, paperBase);
        if (pricing.mode === "per-unit" && typeof pricing.unitPrice === "number") {
          if (legendSubtitle) {
            legendSubtitle.innerText = "Cena liczona za sztukę × ilość.";
          }
          const tr = document.createElement("tr");
          const qtyTd = document.createElement("td");
          qtyTd.textContent = "Cena za sztukę";
          const priceTd = document.createElement("td");
          priceTd.textContent = `${formatPLN(pricing.unitPrice)} / szt`;
          tr.append(qtyTd, priceTd);
          legendRows.appendChild(tr);
          return;
        }

        qtyList.forEach((qty) => {
          const base = Number(tiers[String(qty)] ?? 0);
          const price = resolveStoredPrice(`${customPrefix}${qty}`, base);

          const tr = document.createElement("tr");
          const qtyTd = document.createElement("td");
          qtyTd.textContent = `${qty} szt`;
          const priceTd = document.createElement("td");
          priceTd.textContent = formatPLN(price);
          tr.append(qtyTd, priceTd);
          legendRows.appendChild(tr);
        });
      };

      const renderBreakdownRows = (
        rows: Array<{ label: string; value: string; isTotal?: boolean }>
      ) => {
        while (breakdownBox.children.length > 1) breakdownBox.removeChild(breakdownBox.lastChild!);
        Object.assign(breakdownBox.style, {
          gap: "8px",
          fontSize: "14px",
          lineHeight: "1.45",
          color: "#334155",
        });
        rows.forEach((row) => {
          const line = document.createElement("div");
          if (row.isTotal) {
            line.style.paddingTop = "8px";
            line.style.borderTop = "1px solid #e2e8f0";
          }

          const strong = document.createElement("strong");
          strong.textContent = `${row.label}: `;
          line.appendChild(strong);
          line.appendChild(document.createTextNode(row.value));
          breakdownBox.appendChild(line);
        });
      };

      const getEnvelopeLabel = (key: string): string => `Koperta ${key.toUpperCase()}`;
      const updateEnvelopeVisibility = () => {
        if (!envelopeFields) return;
        envelopeFields.style.display = envelopeEnabled?.checked ? "block" : "none";
      };

      envelopeEnabled?.addEventListener("change", updateEnvelopeVisibility);
      formatSel?.addEventListener("change", () => {
        applyWinietkaConstraints();
        updateLegend();
      });
      sidesSel?.addEventListener("change", updateLegend);
      paperSel?.addEventListener("change", updateLegend);
      foldedCheck?.addEventListener("change", updateLegend);
      applyWinietkaConstraints();
      updateEnvelopeVisibility();

      // Elementy do mignięcia, gdy kliknięcie zablokowane (brak danych / minimum D-242).
      let blockedHints: (HTMLElement | null)[] = [formatHint, qtyHint, fallbackHint];
      const calculate = () => {
        const qtyRaw = (qtyInput.value || "").trim();
        const qty = parseInt(qtyRaw, 10);
        const sides = parseInt(sidesSel.value, 10);

        const hasAllRequiredInputs =
          Boolean(formatSel.value) &&
          Number.isFinite(sides) &&
          sides > 0 &&
          Boolean(paperSel.value) &&
          qtyRaw.length > 0 &&
          Number.isFinite(qty) &&
          qty > 0;

        if (!hasAllRequiredInputs) {
          resultArea.style.display = "none";
          breakdownBox.style.display = "none";
          setFieldHint(formatHint, formatSel.value ? null : "Wybierz format, aby zobaczyć cenę.");
          const qtyValid = qtyRaw.length > 0 && Number.isFinite(qty) && qty > 0;
          setFieldHint(qtyHint, qtyValid ? null : "Podaj ilość sztuk, aby zobaczyć cenę.");
          const otherFieldMissing = !(Number.isFinite(sides) && sides > 0) || !paperSel.value;
          setFieldHint(
            fallbackHint,
            otherFieldMissing && formatSel.value && qtyValid
              ? "Uzupełnij pozostałe wymagane pola, aby zobaczyć cenę."
              : null
          );
          updatePriceMinimumNotice(resultArea, resultArea, null);
          blockedHints = [formatHint, qtyHint, fallbackHint];
          setButtonGuarded(addToCartBtn, false);
          return null;
        }
        setFieldHint(formatHint, null);
        setFieldHint(qtyHint, null);
        setFieldHint(fallbackHint, null);
        const paperVal = paperSel.value;
        // 4 materiały → ścieżka `material` (#317); pozostałe 9 papierów →
        // stara ścieżka bez `material`, dokładnie jak na 1cef14e6.
        const { isSatin, isModigliani, material } = resolveZaproszeniaPaperOptions(paperVal);
        const options: ZaproszeniaKredaOptions = {
          format: formatSel.value,
          qty,
          sides,
          isFolded: Boolean(foldedCheck?.checked),
          isSatin,
          isModigliani,
          express: ctx.expressMode,
          checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
          ...(material ? { material } : {}),
        };

        const modiglianiRate = resolveStoredPrice("modifier-modigliani", 0.2);
        const expressRate = resolveExpressRate(0.2);
        // Stary papier + 15x15/Winietka: brak starych progów → „—" (D-102).
        const result =
          !material && !LEGACY_FORMATS.has(options.format)
            ? MISSING_RESULT
            : calculateZaproszeniaKreda(options);

        // Brak ceny: wszystkie progi tego wariantu zostały trwale usunięte.
        // Pokaż „—", zablokuj koszyk (D-102), nie licz dalej na null.
        if (result.basePrice === null || result.totalPrice === null) {
          resultArea.style.display = "none";
          breakdownBox.style.display = "none";
          setFieldHint(
            fallbackHint,
            LEGACY_FORMATS.has(options.format)
              ? "Brak ceny dla tego wariantu — próg został usunięty w Ustawieniach. Uzupełnij cennik."
              : options.isFolded
                ? "Brak ceny dla składanych w tym formacie."
                : !material
                  ? "Brak ceny dla tego papieru w tym formacie."
                  : "Brak ceny za sztukę dla tego wariantu — uzupełnij cennik w Ustawieniach."
          );
          updatePriceMinimumNotice(resultArea, resultArea, null);
          blockedHints = [formatHint, qtyHint, fallbackHint];
          setButtonGuarded(addToCartBtn, false);
          ctx.updateLastCalculated(0, "Zaproszenia");
          return null;
        }
        const envelopeType = (envelopeTypeSel?.value || "a").toLowerCase();
        const envelopeQty = Math.max(1, parseInt(envelopeQtyInput?.value || "1", 10) || 1);
        const withEnvelopes = Boolean(envelopeEnabled?.checked);
        const envelopeKey = `koperty-${envelopeType}`;
        const envelopeLabel = getEnvelopeLabel(envelopeType);
        const envelopeUnitPrice = withEnvelopes ? resolveStoredPrice(envelopeKey, 0) : 0;
        const envelopeTotal = withEnvelopes
          ? parseFloat((envelopeUnitPrice * envelopeQty).toFixed(2))
          : 0;
        const totalPrice = parseFloat((result.totalPrice + envelopeTotal).toFixed(2));

        // Cena z klucza za sztukę: Modigliani ma własną cenę (bez dopłaty),
        // EXPRESS liczony od ceny po rabacie. Stara ścieżka — bez zmian.
        const isSzt = result.priceSource === "szt";
        const discountAmount = isSzt ? (result.discountAmount ?? 0) : 0;
        const discountRate = isSzt ? (result.discountRate ?? 0) : 0;
        // Stara ścieżka z Modigliani: EXPRESS liczony od ceny pozycji z Modigliani (D-113).
        const expressBase =
          isSzt && typeof result.discountedBasePrice === "number"
            ? result.discountedBasePrice
            : options.isModigliani && !isSzt
              ? parseFloat((result.basePrice * (1 + modiglianiRate)).toFixed(2))
              : result.basePrice;
        const minimumMessage = isSzt ? formatZaproszeniaSztMinimumMessage(options.qty) : null;

        let modiglianiAmount = 0;
        if (options.isModigliani && !isSzt) {
          modiglianiAmount = parseFloat((result.basePrice * modiglianiRate).toFixed(2));
        }
        const expressAmount = options.express
          ? parseFloat((expressBase * expressRate).toFixed(2))
          : 0;

        const breakdownRows: Array<{ label: string; value: string; isTotal?: boolean }> = [
          {
            label: "Parametry",
            value: `${options.qty} szt, ${options.format}, ${options.sides === 1 ? "jednostronne" : "dwustronne"}${options.isFolded ? ", składane" : ""}, ${materialLabel(paperVal)}`,
          },
          result.mode === "per-unit" && typeof result.unitPrice === "number"
            ? {
                label: "Cena za sztukę",
                value: `${formatPLN(result.unitPrice)} × ${options.qty} szt = ${formatPLN(result.basePrice)}`,
              }
            : { label: "Cena z tabeli", value: formatPLN(result.basePrice) },
        ];

        if (discountAmount > 0) {
          breakdownRows.push({
            label: formatZaproszeniaSztDiscountLabel(discountRate),
            value: `−${formatPLN(discountAmount)}`,
          });
        }

        if (isSzt) {
          // Własna cena materiału — bez wiersza dopłaty Modigliani/tabeli satyny.
        } else if (options.isModigliani) {
          breakdownRows.push({
            label: "Modigliani",
            value: `${Math.round(modiglianiRate * 100)}% × ${formatPLN(result.basePrice)} = ${formatPLN(modiglianiAmount)}`,
          });
        } else if (options.isSatin) {
          breakdownRows.push({
            label: "Satyna",
            value: "cena z osobnej tabeli SATYNA (bez dodatkowego +12%)",
          });
        }

        if (options.express) {
          breakdownRows.push({
            label: "EXPRESS",
            value: `${isSzt ? formatRatePercent(expressRate) : Math.round(expressRate * 100)}% × ${formatPLN(expressBase)} = ${formatPLN(expressAmount)}`,
          });
        }

        if (withEnvelopes) {
          breakdownRows.push({
            label: envelopeLabel,
            value: `${envelopeQty} szt × ${formatPLN(envelopeUnitPrice)} = ${formatPLN(envelopeTotal)}`,
          });
        }

        if (minimumMessage) {
          breakdownRows.push({ label: "Minimum", value: minimumMessage });
        }

        breakdownRows.push({
          label: "Razem",
          value: formatPLN(totalPrice),
          isTotal: true,
        });

        renderBreakdownRows(breakdownRows);
        breakdownBox.style.display = "grid";

        resultArea.style.display = "block";
        // Minimum (tylko cena za sztukę): cena widoczna, koszyk zablokowany.
        // D-242: minimum ceny usługi liczymy od ceny pozycji PRZED EXPRESS i dopłatami
        // globalnymi: po rabacie (ścieżka za sztukę) albo baza × (1 + Modigliani) (stara
        // ścieżka, gdzie EXPRESS jest dodawany do tego samego mnożnika), plus koperty.
        const servicePrice = parseFloat(
          (
            (isSzt && typeof result.discountedBasePrice === "number"
              ? result.discountedBasePrice
              : parseFloat(
                  (result.basePrice * (options.isModigliani ? 1 + modiglianiRate : 1)).toFixed(2)
                )) + envelopeTotal
          ).toFixed(2)
        );
        const minimum = applyPriceMinimumGuard({
          categoryId: "zaproszenia",
          servicePrice,
          valid: !minimumMessage,
          scope: resultArea,
          host: resultArea,
          button: addToCartBtn,
        });
        blockedHints = minimum.blocked ? [minimum.notice] : [formatHint, qtyHint, fallbackHint];
        setFieldHint(fallbackHint, minimumMessage);
        (container.querySelector("#resUnitPrice") as HTMLElement).textContent = formatPLN(
          totalPrice / options.qty
        );
        (container.querySelector("#resTotalPrice") as HTMLElement).textContent =
          formatPLN(totalPrice);
        if (withEnvelopes) {
          envelopeSummaryRow.style.display = "block";
          envelopeSummaryValue.textContent = `${envelopeLabel}, ${envelopeQty} szt (${formatPLN(envelopeTotal)})`;
        } else {
          envelopeSummaryRow.style.display = "none";
          envelopeSummaryValue.textContent = "0";
        }
        const tierHintEl = container.querySelector("#resTierHint") as HTMLElement;
        if (tierHintEl) {
          const priceSrc =
            result.mode === "per-unit"
              ? "cena za sztukę × ilość"
              : result.interpolated
                ? "interpolacja liniowa"
                : "cena z progu";
          tierHintEl.textContent = `Dla ${options.qty} szt: ${formatPLN(result.basePrice)} (${priceSrc}, papier: ${materialLabel(paperVal)})`;
        }
        (container.querySelector("#resExpressHint") as HTMLElement).style.display = options.express
          ? "block"
          : "none";
        (container.querySelector("#resSatinHint") as HTMLElement).style.display =
          options.isSatin && !isSzt ? "block" : "none";
        (container.querySelector("#resModiglianiHint") as HTMLElement).style.display =
          options.isModigliani && !isSzt ? "block" : "none";
        updateSurchargeSummary(
          resultArea,
          resultArea,
          totalPrice > 0
            ? formatCheckedSurchargeSummary("zaproszenia", options.checkedSurchargeIds ?? [])
            : []
        );

        if (minimumMessage) {
          ctx.updateLastCalculated(0, "Zaproszenia");
          return null;
        }
        ctx.updateLastCalculated(totalPrice, "Zaproszenia");
        return {
          options,
          result: {
            ...result,
            totalPrice,
            envelopeType,
            envelopeLabel,
            envelopeQty: withEnvelopes ? envelopeQty : 0,
            envelopeUnitPrice,
            envelopeTotal,
            withEnvelopes,
          },
          servicePrice,
        };
      };

      autoCalc({ root: container, calc: calculate, cancelOn: [addToCartBtn] });
      updateLegend();
      ctx?.on?.("prices-updated", () => {
        updateLegend();
        renderSurcharges();
        calculate();
      });

      addToCartBtn.addEventListener("click", () => {
        const calc = calculate();
        if (!calc) {
          flashFieldHints([formatHint, qtyHint, fallbackHint]);
          return;
        }
        // Klik przelicza od nowa, więc blokada minimum (D-242) jest aktualna.
        if (isButtonGuardDisabled(addToCartBtn)) {
          flashFieldHints(blockedHints);
          return;
        }
        const { options, result, servicePrice } = calc;

        const zPaperLabel = materialLabel(paperSel.value);

        ctx.cart.addItem(
          {
            id: `zap-${Date.now()}`,
            category: "Zaproszenia Kreda",
            name: `Zaproszenia ${options.format} ${options.sides === 1 ? "1-str" : "2-str"}${options.isFolded ? " składane" : ""}`,
            quantity: options.qty,
            unit: "szt",
            unitPrice: result.totalPrice / options.qty,
            isExpress: options.express,
            // D-255: koperty nie podlegają EXPRESS (decyzja z 25.12), koszyk ich nie mnoży.
            ...(result.envelopeTotal > 0 ? { expressExemptPrice: result.envelopeTotal } : {}),
            totalPrice: result.totalPrice,
            optionsHint: [
              `${options.qty} szt`,
              zPaperLabel,
              ...(result.priceSource === "szt" && (result.discountAmount ?? 0) > 0
                ? [formatZaproszeniaSztDiscountLabel(result.discountRate ?? 0)]
                : []),
              ...(result.withEnvelopes
                ? [
                    `${result.envelopeLabel}: ${result.envelopeQty} szt (+${formatPLN(result.envelopeTotal)})`,
                  ]
                : []),
              ...(options.express ? [`EXPRESS (+${formatExpressPercent()}%)`] : []),
              ...(() => {
                const surchargeNames = formatCheckedSurchargeNames(
                  "zaproszenia",
                  options.checkedSurchargeIds ?? []
                );
                return surchargeNames ? [surchargeNames] : [];
              })(),
            ].join(", "),
            payload: {
              ...options,
              envelope: result.withEnvelopes
                ? { type: result.envelopeType, qty: result.envelopeQty }
                : null,
            },
          },
          { categoryId: "zaproszenia", servicePrice }
        );

        updatePriceMinimumNotice(resultArea, resultArea, null);
        resultArea.style.display = "none";
        if (breakdownBox) breakdownBox.style.display = "none";
        setFieldHint(formatHint, "Wybierz format, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        container.dispatchEvent(new CustomEvent("view:reset"));
      });
    } catch (err) {
      const errDiv = document.createElement("div");
      errDiv.className = "error";
      errDiv.textContent = `Błąd ładowania: ${err instanceof Error ? err.message : String(err)}`;
      container.replaceChildren(errDiv);
    }
  },
};
