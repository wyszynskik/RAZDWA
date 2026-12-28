import { View } from "../types";
import { autoCalc } from "../autoCalc";
import {
  calculateWlepki,
  calculateWlepkiSzt,
  getWlepkiM2Groups,
  getWlepkiSztTables,
  resolveWlepkiGroupTiers,
  resolveWlepkiSztTiers,
  WlepkiCalculation,
  type WlepkiM2Result,
  type WlepkiSztResult,
} from "../../categories/wlepki-naklejki";
import { formatPLN } from "../../core/money";
import { parseNumericInput } from "../../core/numericInput";
import { getPrice } from "../../services/priceService";
import {
  resolveStoredPrice,
  resolveOptionalRate,
  isStoredPriceTombstoned,
} from "../../core/compat";
import { formatRateOrDash, formatRatePercent, formatExpressPercent } from "../../core/rateLabels";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import { escapeHtml } from "../../core/validation";
import type { MaterialDefinition } from "../../core/dynamicMaterials";
import {
  setFieldHint,
  flashFieldHints,
  setButtonGuarded,
  isButtonGuardDisabled,
  applyPriceMinimumGuard,
  updatePriceMinimumNotice,
  updateSurchargeSummary,
  renderPriceResult,
} from "../viewHelpers";
import { isExpressAvailable, resolveExpressRate } from "../../core/modifiers";

type BreakdownRow = {
  label: string;
  value: string;
  separatorTop?: boolean;
};

const WLEPKI_CANONICAL_TITLES: Record<string, string> = {
  wlepki_obrys_folia: "Wlepki po obrysie (Folia Biała/Trans)",
  wlepki_polipropylen: "Wlepki po obrysie - Polipropylen",
  wlepki_standard_folia: "Folia Biała / Transparentna (standard)",
  "papier-sra3": "Papier SRA3 (papier z klejem mat/błysk)",
  "folia-sra3": "Folia SRA3 (folia biała / bezbarwna)",
  "plotowane-papier": "Plotowane + cięte na sztuki (papier)",
  "plotowane-folia": "Plotowane + cięte na sztuki (folia)",
};

function normalizePolishMojibake(text: string): string {
  return text
    .replace(/BiaĹ‚a|Biaa|Bia�a/g, "Biała")
    .replace(/biaĹ‚a|biaa|bia�a/g, "biała")
    .replace(/bĹ‚ysk|bysk|b�ysk/g, "błysk")
    .replace(/ciÄ™te|ci�te/g, "cięte")
    .replace(/CiÄ™te|Ci�te/g, "Cięte");
}

function getDisplayTitle(id: string | undefined, fallback: string | undefined): string {
  if (id && WLEPKI_CANONICAL_TITLES[id]) return WLEPKI_CANONICAL_TITLES[id];
  return normalizePolishMojibake(fallback ?? id ?? "");
}

/** Jedyne pole obecne wyłącznie w WlepkiSztResult — bezpieczny dyskryminator unii. */
function isSztResult(result: WlepkiM2Result | WlepkiSztResult): result is WlepkiSztResult {
  return "tableTitle" in result;
}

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
    line.appendChild(document.createTextNode(` ${row.value}`));
    target.appendChild(line);
  }
}

export const WlepkiView: View = {
  id: "wlepki-naklejki",
  name: "Wlepki / Naklejki",
  async mount(container, ctx) {
    const getTableData = () => getPrice("wlepkiNaklejki") as any;

    try {
      const response = await fetch("categories/wlepki-naklejki.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();
    } catch (err) {
      container.innerHTML = `<div class="error">Błąd ładowania szablonu: ${err}</div>`;
      return;
    }

    const groupSelect = container.querySelector("#wlepki-group") as HTMLSelectElement;
    const modeSelect = container.querySelector("#wlepki-mode") as HTMLSelectElement;
    const pieceTableSelect = container.querySelector("#wlepki-piece-table") as HTMLSelectElement;

    const populateGroupSelect = () => {
      const previouslySelected = groupSelect.value;
      const groups = getWlepkiM2Groups();
      groupSelect.innerHTML =
        `<option value="" disabled${previouslySelected ? "" : " selected"}>— wybierz rodzaj —</option>` +
        groups
          .map(
            (g) =>
              `<option value="${escapeHtml(g.id)}">${escapeHtml(getDisplayTitle(g.id, g.name))}</option>`
          )
          .join("");
      if (previouslySelected && groups.some((g) => g.id === previouslySelected)) {
        groupSelect.value = previouslySelected;
      }
    };

    const populatePieceTableSelect = () => {
      const previouslySelected = pieceTableSelect.value;
      const tables = getWlepkiSztTables();
      pieceTableSelect.innerHTML =
        `<option value="" disabled${previouslySelected ? "" : " selected"}>— wybierz typ —</option>` +
        tables
          .map(
            (t) =>
              `<option value="${escapeHtml(t.id)}">${escapeHtml(getDisplayTitle(t.id, t.name))}</option>`
          )
          .join("");
      if (previouslySelected && tables.some((t) => t.id === previouslySelected)) {
        pieceTableSelect.value = previouslySelected;
      }
    };

    populateGroupSelect();
    populatePieceTableSelect();
    const pieceQtyInput = container.querySelector("#wlepki-piece-qty") as HTMLInputElement;
    const pieceGroup = container.querySelector("#wlepki-piece-group") as HTMLElement;
    const areaGroup = container.querySelector("#wlepki-area-group") as HTMLElement;
    const modifiersGroup = container.querySelector("#wlepki-modifiers-group") as HTMLElement;
    const areaInput = container.querySelector("#wlepki-area") as HTMLInputElement;
    const addBtn = container.querySelector("#btn-add-to-cart") as HTMLButtonElement;
    const surchargesBox = document.createElement("div");
    surchargesBox.id = "wlepki-surcharges";
    // Własny kontener tuż ZA grupą „Opcje dodatkowe" (nie w niej): grupa jest
    // ukrywana w trybie szt. (syncMode), a dopłata globalna ma być widoczna w obu.
    modifiersGroup.insertAdjacentElement("afterend", surchargesBox);
    const renderSurcharges = (): void => {
      surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("wlepki");
    };
    renderSurcharges();
    const fallbackHint = container.querySelector(
      "#btn-add-to-cart-fallback-hint"
    ) as HTMLElement | null;
    const groupHint = container.querySelector("#wlepki-group-hint") as HTMLElement | null;
    const pieceTableHint = container.querySelector(
      "#wlepki-piece-table-hint"
    ) as HTMLElement | null;
    const piecePaperHint = container.querySelector(
      "#wlepki-piece-paper-hint"
    ) as HTMLElement | null;
    const pieceFoilHint = container.querySelector("#wlepki-piece-foil-hint") as HTMLElement | null;
    const pieceQtyHint = container.querySelector("#wlepki-piece-qty-hint") as HTMLElement | null;
    const areaFoilHint = container.querySelector("#wlepki-area-foil-hint") as HTMLElement | null;
    const areaFoilFinishHint = container.querySelector(
      "#wlepki-area-foil-finish-hint"
    ) as HTMLElement | null;
    const areaHint = container.querySelector("#wlepki-area-hint") as HTMLElement | null;
    const resultDiv = container.querySelector("#wlepki-result") as HTMLElement;
    const totalPriceEl = container.querySelector("#total-price") as HTMLElement;
    const breakdownLinesEl = container.querySelector(
      "#wlepki-breakdown-lines"
    ) as HTMLElement | null;
    const detailedBreakdownDisplay = container.querySelector(
      "#wlepki-breakdown-display"
    ) as HTMLElement | null;
    const unitLabelEl = container.querySelector("#wlepki-unit-label") as HTMLElement | null;
    const baseLabelEl = container.querySelector("#wlepki-base-label") as HTMLElement | null;
    const cennikPanel = container.querySelector("#wlepki-cennik-panel") as HTMLElement | null;

    const sztQtyErrEl = document.createElement("div");
    sztQtyErrEl.className = "field-error";
    sztQtyErrEl.style.display = "none";
    pieceQtyInput?.insertAdjacentElement("afterend", sztQtyErrEl);

    const m2AreaErrEl = document.createElement("div");
    m2AreaErrEl.className = "field-error";
    m2AreaErrEl.style.display = "none";
    areaInput?.insertAdjacentElement("afterend", m2AreaErrEl);

    const allModifiers = (getTableData().modifiers || []).map((m: any) => {
      const modKey = `wlepki-modifier-${String(m.id).replace(/_/g, "-")}`;
      return { ...m, value: resolveOptionalRate(modKey, m.value) };
    });

    const piecePaperGroup = container.querySelector("#wlepki-piece-paper-group") as HTMLElement;
    const pieceFoilGroup = container.querySelector("#wlepki-piece-foil-group") as HTMLElement;
    const areaFoilGroup = container.querySelector("#wlepki-area-foil-group") as HTMLElement;
    const areaFoilFinishGroup = container.querySelector(
      "#wlepki-area-foil-finish-group"
    ) as HTMLElement;

    const singleChoiceCheckboxes = (selector: string) =>
      Array.from(container.querySelectorAll(selector) as NodeListOf<HTMLInputElement>);

    const enforceSingleChoice = (selector: string) => {
      const checkboxes = singleChoiceCheckboxes(selector);
      checkboxes.forEach((checkbox) => {
        checkbox.addEventListener("change", () => {
          if (!checkbox.checked) return;
          checkboxes.forEach((other) => {
            if (other !== checkbox) other.checked = false;
          });
        });
      });
    };

    enforceSingleChoice(".wlepki-piece-paper");
    enforceSingleChoice(".wlepki-piece-foil");
    enforceSingleChoice(".wlepki-area-foil");
    enforceSingleChoice(".wlepki-area-foil-finish");

    const getSelectedValue = (selector: string): string | undefined => {
      const checked = container.querySelector(`${selector}:checked`) as HTMLInputElement | null;
      return checked?.value;
    };

    let currentResult: WlepkiM2Result | WlepkiSztResult | null = null;
    let currentInput:
      | (WlepkiCalculation & {
          mode: "m2";
          foilType?: "biala" | "transparentna";
          foilFinish?: "mat" | "blysk";
        })
      | {
          mode: "szt";
          tableId: string;
          qty: number;
          express?: boolean;
          paperFinish?: "mat" | "blysk";
          foilType?: "biala" | "transparentna";
          checkedSurchargeIds?: string[];
        }
      | null = null;
    let blockedHints: (HTMLElement | null)[] = [];
    let currentServicePrice: number | null = null;

    const syncMode = () => {
      const mode = modeSelect.value === "szt" ? "szt" : "m2";
      pieceGroup.style.display = mode === "szt" ? "" : "none";
      areaGroup.style.display = mode === "m2" ? "" : "none";
      modifiersGroup.style.display = mode === "m2" ? "" : "none";

      const selectedTable = pieceTableSelect.value;
      const requiresPaperFinish = selectedTable === "papier-sra3";
      const requiresPieceFoilType = selectedTable.includes("folia");
      const selectedGroup = groupSelect.value;
      const requiresAreaFoilType = selectedGroup.includes("folia");

      piecePaperGroup.style.display = mode === "szt" && requiresPaperFinish ? "" : "none";
      pieceFoilGroup.style.display = mode === "szt" && requiresPieceFoilType ? "" : "none";
      areaFoilGroup.style.display = mode === "m2" && requiresAreaFoilType ? "" : "none";
      areaFoilFinishGroup.style.display = mode === "m2" && requiresAreaFoilType ? "" : "none";

      if (mode === "szt") {
        if (unitLabelEl) unitLabelEl.textContent = "Cena wg progu:";
        if (baseLabelEl) baseLabelEl.textContent = "Ilość rozliczona:";
      } else {
        if (unitLabelEl) unitLabelEl.textContent = "Cena za m2:";
        if (baseLabelEl) baseLabelEl.textContent = "Baza (rozliczone m²):";
      }

      renderDynamicLegend();
    };

    modeSelect.addEventListener("change", syncMode);
    pieceTableSelect.addEventListener("change", syncMode);
    groupSelect.addEventListener("change", syncMode);
    syncMode();

    function renderDynamicLegend() {
      if (!cennikPanel) return;

      const mode = modeSelect.value === "szt" ? "szt" : "m2";
      if (mode === "m2") {
        const m2Blocks = getWlepkiM2Groups()
          .map((group: MaterialDefinition) => {
            const rows = resolveWlepkiGroupTiers(group)
              .map((tier: any) => {
                const label = tier.max == null ? `${tier.min}+ m²` : `${tier.min}-${tier.max} m²`;
                return `<tr><td>${label}</td><td>${formatPLN(tier.price)}</td></tr>`;
              })
              .join("");

            const groupTitle = getDisplayTitle(group.id, group.name);
            return `<div class="wlepki-cennik-block"><h5>${escapeHtml(groupTitle)}</h5><table class="wlepki-cennik-table"><thead><tr><th>Zakres</th><th>Cena</th></tr></thead><tbody>${rows}</tbody></table></div>`;
          })
          .join("");

        cennikPanel.innerHTML = `
          ${m2Blocks}
          <p class="wlepki-cennik-note">Dopłaty: mocny klej ${isStoredPriceTombstoned("wlepki-modifier-mocny-klej") ? "—" : `+${Math.round(resolveStoredPrice("wlepki-modifier-mocny-klej", 0.12) * 100)}%`}, arkusze ${formatRateOrDash("wlepki-modifier-arkusze", 2)}/m², pojedyncze ${formatRateOrDash("wlepki-modifier-pojedyncze", 10)}/m².</p>
        `;
        return;
      }

      const selectedTableId = pieceTableSelect.value || getWlepkiSztTables()[0]?.id;
      const blocks = getWlepkiSztTables()
        .map((piece: MaterialDefinition) => {
          const visible = piece.id === selectedTableId;
          const mergedTiers = resolveWlepkiSztTiers(piece);
          const rows = mergedTiers
            .map((tier) => `<tr><td>${tier.qty}</td><td>${formatPLN(tier.price)}</td></tr>`)
            .join("");
          const pieceTitle = getDisplayTitle(piece.id, piece.name);
          return `<div class="wlepki-cennik-block" style="display:${visible ? "block" : "none"}"><h5>${escapeHtml(pieceTitle)}</h5><table class="wlepki-cennik-table"><thead><tr><th>Ilość (szt)</th><th>Cena</th></tr></thead><tbody>${rows}</tbody></table></div>`;
        })
        .join("");

      cennikPanel.innerHTML = `
        ${blocks}
        ${isExpressAvailable() ? `<p class="wlepki-cennik-note">EXPRESS: +${formatRatePercent(resolveExpressRate(0.2))}%.</p>` : ""}
      `;
    }

    const calculate = () => {
      const mode = modeSelect.value === "szt" ? "szt" : "m2";

      // Clear every structural hint up front; the checks below re-populate
      // only the one(s) that are still actually unmet.
      setFieldHint(pieceTableHint, null);
      setFieldHint(groupHint, null);
      setFieldHint(piecePaperHint, null);
      setFieldHint(pieceFoilHint, null);
      setFieldHint(areaFoilHint, null);
      setFieldHint(areaFoilFinishHint, null);
      setFieldHint(pieceQtyHint, null);
      setFieldHint(areaHint, null);
      setFieldHint(fallbackHint, null);

      if (mode === "szt" && !pieceTableSelect.value) {
        if (resultDiv) resultDiv.style.display = "none";
        if (detailedBreakdownDisplay) detailedBreakdownDisplay.style.display = "none";
        setFieldHint(pieceTableHint, "Wybierz rozmiar naklejki, aby zobaczyć cenę.");
        setButtonGuarded(addBtn, false);
        updatePriceMinimumNotice(resultDiv, resultDiv, null);
        blockedHints = [pieceTableHint];
        return;
      }
      if (mode === "m2" && !groupSelect.value) {
        if (resultDiv) resultDiv.style.display = "none";
        if (detailedBreakdownDisplay) detailedBreakdownDisplay.style.display = "none";
        setFieldHint(groupHint, "Wybierz rodzaj folii/materiału, aby zobaczyć cenę.");
        setButtonGuarded(addBtn, false);
        updatePriceMinimumNotice(resultDiv, resultDiv, null);
        blockedHints = [groupHint];
        return;
      }

      let lastThrownHint: HTMLElement | null = null;

      try {
        if (mode === "szt") {
          const selectedTable = pieceTableSelect.value;
          // Tylko pola widoczne dla wybranej tabeli: ukryte radio zachowuje stary wybór
          // (np. po przejściu z Folii SRA3 na Papier SRA3).
          const paperFinish = (
            selectedTable === "papier-sra3" ? getSelectedValue(".wlepki-piece-paper") : undefined
          ) as "mat" | "blysk" | undefined;
          const foilType = (
            selectedTable.includes("folia") ? getSelectedValue(".wlepki-piece-foil") : undefined
          ) as "biala" | "transparentna" | undefined;

          if (selectedTable === "papier-sra3" && !paperFinish) {
            const msg = "Wybierz wykończenie: mat albo błysk.";
            setFieldHint(piecePaperHint, msg);
            lastThrownHint = piecePaperHint;
            throw new Error(msg);
          }

          if (selectedTable.includes("folia") && !foilType) {
            const msg = "Wybierz rodzaj folii: biała albo transparentna.";
            setFieldHint(pieceFoilHint, msg);
            lastThrownHint = pieceFoilHint;
            throw new Error(msg);
          }

          const qty = parseNumericInput(pieceQtyInput.value, { integer: true, min: 1 });
          if (qty === null) {
            if (pieceQtyInput.value.trim() !== "") {
              sztQtyErrEl.textContent = "Podaj ilość (min. 1 szt).";
              sztQtyErrEl.style.display = "";
            } else {
              sztQtyErrEl.style.display = "none";
            }
            if (resultDiv) resultDiv.style.display = "none";
            setFieldHint(pieceQtyHint, "Podaj ilość sztuk (min. 1), aby zobaczyć cenę.");
            setButtonGuarded(addBtn, false);
            updatePriceMinimumNotice(resultDiv, resultDiv, null);
            blockedHints = [pieceQtyHint];
            return;
          }
          sztQtyErrEl.style.display = "none";

          const input = {
            mode: "szt" as const,
            tableId: selectedTable,
            qty,
            express: ctx.expressMode,
            paperFinish,
            foilType,
            checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
          };
          const result = calculateWlepkiSzt(input);
          currentInput = input;
          currentResult = result;

          if (
            result.basePrice === null ||
            result.totalPrice === null ||
            result.unitPrice === null
          ) {
            // D-102: brak dodatniego progu dla tej ilości w tabeli dynamicznej
            // — ten sam wzorzec co area===null w gałęzi m² poniżej. "—" i
            // blokada koszyka, nigdy 0 zł.
            if (resultDiv) resultDiv.style.display = "none";
            if (detailedBreakdownDisplay) detailedBreakdownDisplay.style.display = "none";
            setButtonGuarded(addBtn, false);
            updatePriceMinimumNotice(resultDiv, resultDiv, null);
            setFieldHint(
              pieceQtyHint,
              "Brak ceny dla podanej ilości — poza zakresem zdefiniowanych progów tej tabeli."
            );
            blockedHints = [pieceQtyHint];
            return;
          }
          currentServicePrice = result.basePrice;

          const technicalDetails: string[] = [];
          if (input.paperFinish)
            technicalDetails.push(`Papier: ${input.paperFinish === "mat" ? "mat" : "błysk"}`);
          if (input.foilType)
            technicalDetails.push(
              `Folia: ${input.foilType === "biala" ? "biała" : "transparentna"}`
            );
          const selectedTitle = getDisplayTitle(
            selectedTable,
            pieceTableSelect.options[pieceTableSelect.selectedIndex]?.text ?? selectedTable
          );

          const detailsRows: BreakdownRow[] = [
            {
              label: "Parametry",
              value: `${result.requestedQty} szt, ${selectedTitle}${technicalDetails.length ? `, ${technicalDetails.join(", ")}` : ""}`,
            },
            {
              label: "Próg rozliczeniowy",
              value: `${result.requestedQty} → ${result.chargedQty} szt`,
            },
            {
              label: "Cena z tabeli",
              value: `${formatPLN(result.basePrice)} (próg ${result.chargedQty} szt)`,
            },
          ];

          if (result.modifiersTotal > 0) {
            const expressRate = resolveExpressRate(0.2);
            detailsRows.push({
              label: "EXPRESS",
              value: `${Math.round(expressRate * 100)}% × ${formatPLN(result.basePrice)} = ${formatPLN(result.modifiersTotal)}`,
            });
          }

          const razem =
            result.modifiersTotal > 0
              ? `${formatPLN(result.basePrice)} + ${formatPLN(result.modifiersTotal)} = ${formatPLN(result.totalPrice)}`
              : formatPLN(result.totalPrice);
          detailsRows.push({
            label: "Razem",
            value: razem,
            separatorTop: true,
          });

          if (breakdownLinesEl) renderBreakdownRows(breakdownLinesEl, detailsRows);
        } else {
          const modCheckboxes = container.querySelectorAll(
            ".wlepki-mod:checked"
          ) as NodeListOf<HTMLInputElement>;
          const modifiers = Array.from(modCheckboxes).map((cb) => cb.value);
          const foilType = (
            groupSelect.value.includes("folia") ? getSelectedValue(".wlepki-area-foil") : undefined
          ) as "biala" | "transparentna" | undefined;

          if (groupSelect.value.includes("folia") && !foilType) {
            const msg = "Wybierz kolor folii: biała albo transparentna.";
            setFieldHint(areaFoilHint, msg);
            lastThrownHint = areaFoilHint;
            throw new Error(msg);
          }

          const foilFinish = (
            groupSelect.value.includes("folia")
              ? getSelectedValue(".wlepki-area-foil-finish")
              : undefined
          ) as "mat" | "blysk" | undefined;

          if (groupSelect.value.includes("folia") && !foilFinish) {
            const msg = "Wybierz wykończenie: mat albo błysk.";
            setFieldHint(areaFoilFinishHint, msg);
            lastThrownHint = areaFoilFinishHint;
            throw new Error(msg);
          }

          const area = parseNumericInput(areaInput.value);
          if (area === null) {
            if (areaInput.value.trim() !== "") {
              m2AreaErrEl.textContent = "Podaj powierzchnię większą niż 0.";
              m2AreaErrEl.style.display = "";
            } else {
              m2AreaErrEl.style.display = "none";
            }
            if (resultDiv) resultDiv.style.display = "none";
            setFieldHint(areaHint, "Podaj powierzchnię większą niż 0, aby zobaczyć cenę.");
            setButtonGuarded(addBtn, false);
            updatePriceMinimumNotice(resultDiv, resultDiv, null);
            blockedHints = [areaHint];
            return;
          }
          m2AreaErrEl.style.display = "none";

          const input = {
            mode: "m2" as const,
            groupId: groupSelect.value,
            area,
            express: ctx.expressMode,
            modifiers,
            foilType,
            foilFinish,
            checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
          };

          const result = calculateWlepki(input);
          currentInput = input;
          currentResult = result;

          if (
            result.basePrice === null ||
            result.tierPrice === null ||
            result.totalPrice === null
          ) {
            // D-102: brak ceny dla tej powierzchni — luka dynamicznej grupy m²
            // poza zakresem zdefiniowanych progów (przed pierwszym / za
            // ostatnim). "—" i blokada koszyka, nigdy 0 zł — ten sam wzorzec
            // co area===null wyżej w tej funkcji.
            if (resultDiv) resultDiv.style.display = "none";
            if (detailedBreakdownDisplay) detailedBreakdownDisplay.style.display = "none";
            setButtonGuarded(addBtn, false);
            updatePriceMinimumNotice(resultDiv, resultDiv, null);
            setFieldHint(
              areaHint,
              "Brak ceny dla podanej powierzchni — poza zakresem zdefiniowanych progów tej grupy."
            );
            blockedHints = [areaHint];
            return;
          }
          // D-242: cena usługi przed EXPRESS i dopłatami globalnymi (opcje kalkulatora zostają) —
          // ten sam kalkulator, bez EXPRESS i bez dopłat; wyniki widoku bez zmian.
          currentServicePrice = calculateWlepki({
            ...input,
            express: false,
            checkedSurchargeIds: [],
          }).totalPrice;

          const activeModifierIds = [...input.modifiers];
          if (input.express) activeModifierIds.push("express");

          // Kopia lokalna: narrowing `result.basePrice !== null` z guardu wyżej
          // nie przechodzi przez granicę domknięcia .map() niżej.
          const basePrice = result.basePrice;

          const modifierDetails = activeModifierIds
            .map((modId) => {
              const mod = allModifiers.find((m: any) => m.id === modId);
              if (!mod) return null;

              let amount = 0;
              let details = "";

              if (mod.type === "percent") {
                amount = basePrice * mod.value;
                details = `+${(mod.value * 100).toFixed(0)}% × ${formatPLN(basePrice)}`;
              } else if (mod.type === "fixed_per_unit") {
                amount = mod.value * result.effectiveQuantity;
                details = `${formatPLN(mod.value)}/m² × ${result.effectiveQuantity} m²`;
              } else {
                amount = mod.value;
                details = "dopłata stała";
              }

              const roundedAmount = parseFloat(amount.toFixed(2));

              return {
                label: mod.name,
                value: `${details} = ${formatPLN(roundedAmount)}`,
                amount: roundedAmount,
              };
            })
            .filter(
              (row): row is { label: string; value: string; amount: number } =>
                row !== null && row.amount > 0
            );

          const modifierRows: BreakdownRow[] = modifierDetails.map((row) => ({
            label: row.label,
            value: row.value,
          }));

          const modifiersTotal = parseFloat(
            modifierDetails.reduce((sum, row) => sum + row.amount, 0).toFixed(2)
          );

          const groupMaterial = getWlepkiM2Groups().find((g) => g.id === input.groupId);
          const appliedTier = (groupMaterial ? resolveWlepkiGroupTiers(groupMaterial) : []).find(
            (tier: any) => {
              const withinMin = result.effectiveQuantity >= Number(tier.min ?? 0);
              const withinMax = tier.max == null || result.effectiveQuantity <= Number(tier.max);
              return withinMin && withinMax;
            }
          );
          const tierLabel = appliedTier
            ? appliedTier.max == null
              ? `${appliedTier.min}+ m²`
              : `${appliedTier.min}-${appliedTier.max} m²`
            : "-";

          const breakdownRows: BreakdownRow[] = [
            {
              label: "Parametry",
              value: `${input.area} m², grupa: ${groupSelect.options[groupSelect.selectedIndex]?.text ?? input.groupId}`,
            },
            { label: "Rozliczona powierzchnia", value: `${result.effectiveQuantity} m²` },
            { label: "Próg cenowy", value: tierLabel },
            { label: "Cena za m²", value: formatPLN(result.tierPrice) },
            {
              label: "Cena bazowa",
              value: `${result.effectiveQuantity} m² × ${formatPLN(result.tierPrice)} = ${formatPLN(result.basePrice)}`,
            },
          ];

          breakdownRows.push(...modifierRows);
          if (input.foilType)
            breakdownRows.push({
              label: "Kolor folii",
              value: input.foilType === "biala" ? "biała" : "transparentna",
            });
          if (input.foilFinish)
            breakdownRows.push({
              label: "Wykończenie folii",
              value: input.foilFinish === "mat" ? "mat" : "błysk",
            });
          if (!modifierRows.length && !input.foilType && !input.foilFinish)
            breakdownRows.push({ label: "Opcje dodatkowe", value: "brak dopłat" });
          const parts: string[] = [formatPLN(result.basePrice)];
          if (modifiersTotal > 0) parts.push(formatPLN(modifiersTotal));
          const equation = parts.join(" + ");
          breakdownRows.push({
            label: "Razem",
            value: `${equation} = ${formatPLN(result.totalPrice)}`,
            separatorTop: true,
          });

          if (breakdownLinesEl) renderBreakdownRows(breakdownLinesEl, breakdownRows);
        }

        const priceValid = renderPriceResult({
          totalPrice: currentResult.totalPrice,
          totalEl: totalPriceEl,
          button: addBtn,
          hintEl: fallbackHint,
        });
        const minimum = applyPriceMinimumGuard({
          categoryId: "wlepki",
          servicePrice: currentServicePrice,
          valid: priceValid,
          scope: resultDiv,
          host: resultDiv,
          button: addBtn,
        });
        updateSurchargeSummary(
          container,
          resultDiv,
          formatCheckedSurchargeSummary("wlepki", currentInput?.checkedSurchargeIds ?? [])
        );
        if (resultDiv) resultDiv.style.display = "block";
        if (detailedBreakdownDisplay) detailedBreakdownDisplay.style.display = "block";
        blockedHints = !priceValid ? [fallbackHint] : minimum.blocked ? [minimum.notice] : [];

        // updateLastCalculated to dziś no-op (patrz main.ts), ale sygnatura
        // oczekuje liczby — przy braku ceny (D-102, luka m² poza zakresem)
        // po prostu pomijamy to wywołanie zamiast przepuszczać null/0.
        if (currentResult.totalPrice !== null) {
          ctx.updateLastCalculated(currentResult.totalPrice, "Wlepki");
        }
      } catch (err) {
        if (resultDiv) resultDiv.style.display = "none";
        if (detailedBreakdownDisplay) detailedBreakdownDisplay.style.display = "none";
        setButtonGuarded(addBtn, false);
        updatePriceMinimumNotice(resultDiv, resultDiv, null);
        if (lastThrownHint) {
          blockedHints = [lastThrownHint];
        } else {
          const msg =
            err instanceof Error ? err.message : "Uzupełnij wymagane opcje, aby zobaczyć cenę.";
          setFieldHint(fallbackHint, msg);
          blockedHints = [fallbackHint];
        }
      }
    };

    autoCalc({ root: container, calc: calculate, cancelOn: [addBtn] });
    pieceTableSelect.addEventListener("change", renderDynamicLegend);
    modeSelect.addEventListener("change", renderDynamicLegend);
    renderDynamicLegend();

    ctx?.on?.("prices-updated", () => {
      populateGroupSelect();
      populatePieceTableSelect();
      renderDynamicLegend();
      renderSurcharges();
      calculate();
    });

    addBtn.addEventListener("click", () => {
      if (isButtonGuardDisabled(addBtn)) {
        flashFieldHints(blockedHints);
        return;
      }
      if (!currentResult || !currentInput) return;

      const surchargeNames = formatCheckedSurchargeNames(
        "wlepki",
        currentInput.checkedSurchargeIds ?? []
      );
      const surchargeLabel = surchargeNames ? `, ${surchargeNames}` : "";

      if (currentInput.mode === "szt") {
        if (!isSztResult(currentResult)) return;
        // D-102: brak ceny — nigdy nie dodawaj do koszyka pozycji za
        // null/0 zł. isButtonGuardDisabled już to blokuje wizualnie; to jest
        // egzekwowany przez kompilator, ostateczny warunek przed addItem.
        if (currentResult.totalPrice === null || currentResult.unitPrice === null) return;
        const selectedTitle =
          pieceTableSelect.options[pieceTableSelect.selectedIndex]?.text ?? "Naklejki sztukowe";
        const technical: string[] = [];
        if (currentInput.paperFinish)
          technical.push(`Papier: ${currentInput.paperFinish === "mat" ? "mat" : "błysk"}`);
        if (currentInput.foilType)
          technical.push(`Folia: ${currentInput.foilType === "biala" ? "biała" : "transparentna"}`);
        ctx.cart.addItem(
          {
            id: `wlepki-${Date.now()}`,
            category: "Wlepki / Naklejki",
            name: getDisplayTitle(currentInput.tableId, selectedTitle),
            quantity: currentInput.qty,
            unit: "szt",
            unitPrice: currentResult.unitPrice,
            isExpress: !!currentInput.express,
            totalPrice: currentResult.totalPrice,
            optionsHint: `${currentResult.requestedQty} szt (próg ${currentResult.chargedQty} szt)${technical.length ? `, ${technical.join(", ")}` : ""}${currentInput.express ? ", EXPRESS" : ""}${surchargeLabel}`,
            payload: {
              ...currentResult,
              pieceTableId: currentInput.tableId,
              paperFinish: currentInput.paperFinish,
              foilType: currentInput.foilType,
            },
          },
          { categoryId: "wlepki", servicePrice: currentServicePrice ?? 0 }
        );
      } else {
        if (isSztResult(currentResult)) return;
        // D-102: brak ceny (luka m² dynamicznej grupy poza zakresem progów) —
        // nigdy nie dodawaj do koszyka pozycji za null/0 zł. isButtonGuardDisabled
        // już to blokuje wizualnie; to jest egzekwowany przez kompilator,
        // ostateczny warunek przed ctx.cart.addItem.
        if (currentResult.totalPrice === null || currentResult.tierPrice === null) return;
        const currentInputM2 = currentInput;
        const group = getWlepkiM2Groups().find((g) => g.id === currentInputM2.groupId);

        const modsLabel = currentInputM2.modifiers.map((mId) => {
          const m = getTableData().modifiers.find((mod: any) => mod.id === mId);
          return m ? m.name : mId;
        });

        if (currentInputM2.foilType) {
          modsLabel.push(
            `Kolor: ${currentInputM2.foilType === "biala" ? "biała" : "transparentna"}`
          );
        }
        if (currentInputM2.foilFinish) {
          modsLabel.push(`Wykończenie: ${currentInputM2.foilFinish === "mat" ? "mat" : "błysk"}`);
        }

        if (currentInputM2.express) modsLabel.unshift(`EXPRESS (+${formatExpressPercent()}%)`);

        ctx.cart.addItem(
          {
            id: `wlepki-${Date.now()}`,
            category: "Wlepki / Naklejki",
            name: getDisplayTitle(group?.id, group?.name || "Wlepki"),
            quantity: currentInputM2.area,
            unit: "m2",
            unitPrice: currentResult.tierPrice,
            isExpress: !!currentInputM2.express,
            totalPrice: currentResult.totalPrice,
            optionsHint: [
              `${currentInputM2.area} m²`,
              ...(modsLabel.length ? modsLabel : ["Standard"]),
              ...(surchargeNames ? [surchargeNames] : []),
            ].join(", "),
            payload: {
              ...currentResult,
              groupId: currentInputM2.groupId,
              foilType: currentInputM2.foilType,
              foilFinish: currentInputM2.foilFinish,
            },
          },
          { categoryId: "wlepki", servicePrice: currentServicePrice ?? 0 }
        );
      }

      currentResult = null;
      currentInput = null;
      if (resultDiv) resultDiv.style.display = "none";
      if (detailedBreakdownDisplay) detailedBreakdownDisplay.style.display = "none";
      setButtonGuarded(addBtn, false);
      updatePriceMinimumNotice(resultDiv, resultDiv, null);
      setFieldHint(fallbackHint, "Wybierz opcje, aby zobaczyć cenę.");
      blockedHints = [fallbackHint];
      container.dispatchEvent(new CustomEvent("view:reset"));
    });
  },
};
