import { View } from "../types";
import { autoCalc } from "../autoCalc";
import {
  calculateDyplomy,
  DyplomyOptions,
  getResolvedDyplomyTiers,
  getDyplomyKredaMaterials,
  getDyplomyLegendRows,
  calculateDyplomyEko,
  DyplomyEkoFormat,
  getResolvedDyplomyEkoTiers,
} from "../../categories/dyplomy";
import { formatPLN } from "../../core/money";
import { resolveStoredPrice } from "../../core/compat";
import {
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import { escapeHtml } from "../../core/validation";
import { mountDynamicSubgroupContainers } from "../dynamicSubgroups";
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
import { resolveExpressRate } from "../../core/modifiers";
import { formatExpressPercent } from "../../core/rateLabels";

export const DyplomyView: View = {
  id: "dyplomy",
  name: "Dyplomy",
  async mount(container, ctx) {
    try {
      const response = await fetch("categories/dyplomy.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();

      const switchTab = (tab: "standard" | "eko") => {
        const stdTab = container.querySelector("#dypTab-standard") as HTMLElement;
        const ekoTab = container.querySelector("#dypTab-eko") as HTMLElement;
        const stdBtn = container.querySelector("#tabBtn-standard") as HTMLButtonElement;
        const ekoBtn = container.querySelector("#tabBtn-eko") as HTMLButtonElement;
        if (tab === "standard") {
          stdTab.style.display = "";
          ekoTab.style.display = "none";
          stdBtn.style.color = "#2563eb";
          stdBtn.style.borderBottomColor = "#2563eb";
          ekoBtn.style.color = "#64748b";
          ekoBtn.style.borderBottomColor = "transparent";
        } else {
          stdTab.style.display = "none";
          ekoTab.style.display = "";
          ekoBtn.style.color = "#2563eb";
          ekoBtn.style.borderBottomColor = "#2563eb";
          stdBtn.style.color = "#64748b";
          stdBtn.style.borderBottomColor = "transparent";
        }
      };

      container
        .querySelector("#tabBtn-standard")
        ?.addEventListener("click", () => switchTab("standard"));
      container.querySelector("#tabBtn-eko")?.addEventListener("click", () => switchTab("eko"));

      const formatSel = container.querySelector("#dypFormat") as HTMLSelectElement;
      const qtyInput = container.querySelector("#dypQty") as HTMLInputElement;
      const paperSel = container.querySelector("#dypPaper") as HTMLSelectElement;
      const addToCartBtn = container.querySelector("#addToCartBtn") as HTMLButtonElement;
      const surchargesBox = document.createElement("div");
      surchargesBox.id = "dyp-surcharges-standard";
      mountInOptionsRegion(
        surchargesBox,
        addToCartBtn.closest(".dyp-tab") ?? container,
        addToCartBtn
      );
      const renderSurcharges = (): void => {
        surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("dyplomy", "std-");
      };
      renderSurcharges();
      const qtyHint = container.querySelector("#dypQty-hint") as HTMLElement | null;
      const resultArea = container.querySelector("#dypResult") as HTMLElement;
      const breakdownBox = container.querySelector("#dypBreakdown") as HTMLElement;
      const legendRows = container.querySelector("#dyp-legend-rows") as HTMLElement | null;

      // Format wybrany w #dypFormat (A4/A5/A3). A3 liczy się wyłącznie z tabel
      // papieru A3 (D-219) — bez tabeli: „—" w wycenie i pusty stan w legendzie.
      const readFormat = (): "A4" | "A5" | "A3" => {
        const v = formatSel?.value;
        return v === "A5" ? "A5" : v === "A3" ? "A3" : "A4";
      };

      const updateLegend = () => {
        if (!legendRows) return;
        const format = readFormat();
        const kredaMaterials = getDyplomyKredaMaterials(format);

        // Nowy model (papier jako wymiar ceny): legenda odzwierciedla WYBRANY
        // papier i jego efektywne progi. Ceny liczy getDyplomyLegendRows przez
        // calculateDyplomy — grosz w grosz z wyceną i koszykiem. Bez wycenionej
        // kredy — stara, płaska legenda poniżej.
        if (kredaMaterials.length > 0) {
          const paperVal = paperSel?.value ?? "";
          const isSatin = paperVal.startsWith("satyna");
          const isModigliani = paperVal === "modigliani";
          const gramatura = /_(\d+)$/.exec(paperVal)?.[1];
          const paperTitle = isModigliani
            ? `Modigliani (${format})`
            : isSatin
              ? `Satyna ${gramatura}g (${format})`
              : `Kreda ${gramatura}g (${format})`;

          const header = `<tr><td colspan="2" style="padding-top:4px;"><strong>${escapeHtml(paperTitle)}</strong></td></tr>`;
          const priceRows = getDyplomyLegendRows(format, paperVal)
            .map(
              (row) =>
                `<tr><td>${row.qty} szt</td><td>${row.price === null ? "—" : formatPLN(row.price)}</td></tr>`
            )
            .join("");

          // D-105: stawki modyfikatorów z Ustawień, jak w wycenie.
          const notes: string[] = [];
          if (isSatin) {
            const satinRate = resolveStoredPrice("modifier-satyna", 0.12);
            notes.push(
              `<tr><td colspan="2" style="padding-top:10px; color:#64748b;">Satyna: cena kredy tej gramatury +${Math.round(satinRate * 100)}%. Gramatury pomiędzy wycenionymi liczone proporcjonalnie.</td></tr>`
            );
          }
          if (isModigliani) {
            const satinRate = resolveStoredPrice("modifier-satyna", 0.12);
            const modiglianiRate = resolveStoredPrice("modifier-modigliani", 0.2);
            notes.push(
              `<tr><td colspan="2" style="padding-top:10px; color:#64748b;">Modigliani: cena satyny Kredy 350g (+${Math.round(satinRate * 100)}%), powiększona o +${Math.round(modiglianiRate * 100)}%.</td></tr>`
            );
          }

          legendRows.innerHTML = header + priceRows + notes.join("");
          return;
        }

        // D-219: A3 nie ma starej płaskiej tabeli (dyplomy-qty-*). Bez tabeli
        // papieru A3 pokazujemy pusty stan, nie dziedziczymy cennika A4/A5.
        if (format === "A3") {
          legendRows.innerHTML =
            '<tr><td colspan="2" style="color:#64748b;padding-top:8px;">Brak cennika A3 — ceny uzupełnisz w Ustawieniach (Dyplomy → Dodaj wariant, rozmiar A3).</td></tr>';
          return;
        }

        const tiers = getResolvedDyplomyTiers();
        legendRows.innerHTML = tiers
          .map((tier) => `<tr><td>${tier.qty} szt</td><td>${formatPLN(tier.price)}</td></tr>`)
          .join("");
      };
      formatSel?.addEventListener("change", updateLegend);
      paperSel?.addEventListener("change", updateLegend);

      // Elementy do mignięcia, gdy kliknięcie zablokowane (brak ilości / minimum D-242).
      let blockedHints: (HTMLElement | null)[] = [qtyHint];
      const calculate = () => {
        const satinRate = resolveStoredPrice("modifier-satyna", 0.12);
        const modiglianiRate = resolveStoredPrice("modifier-modigliani", 0.2);
        const expressRate = resolveExpressRate(0.2);
        if (!qtyInput?.value || parseInt(qtyInput.value) <= 0) {
          resultArea.style.display = "none";
          breakdownBox.style.display = "none";
          updatePriceMinimumNotice(resultArea, resultArea, null);
          blockedHints = [qtyHint];
          setButtonGuarded(addToCartBtn, false);
          setFieldHint(qtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
          return null;
        }
        const paperVal = paperSel.value;
        const isSatin = paperVal.startsWith("satyna");
        const isModigliani = paperVal === "modigliani";
        const usesSatinBase = isSatin || isModigliani;
        // Gramatura wybranego papieru (kreda/satyna) — klucz do nowego
        // mechanizmu cen per-papier (core/dynamicMaterials, "Dodaj materiał" →
        // Dyplomy A4/A5). Modigliani nie niesie gramatury — liczy się zawsze
        // od kredy 350g tego formatu, patrz calculateDyplomy.
        const gramaturaMatch = /_(\d+)$/.exec(paperVal);
        const gramatura = gramaturaMatch ? Number(gramaturaMatch[1]) : undefined;
        const options: DyplomyOptions = {
          format: readFormat(),
          qty: parseInt(qtyInput.value),
          isSatin,
          isModigliani,
          gramatura,
          express: ctx.expressMode,
          checkedSurchargeIds: collectCheckedSurchargeIds(surchargesBox),
        };

        const result = calculateDyplomy(options);
        // D-102: brak ceny bazowej (drabina bez ani jednego dodatniego progu)
        // — sprawdzamy PRZED jakąkolwiek arytmetyką (satyna/Modigliani/
        // EXPRESS), żeby `null` nie podstawił się po cichu jako 0.
        // renderPriceResult(totalPrice: null) pisze "—" do #resTotalPrice/
        // #resUnitPrice i blokuje przycisk — bez tego pola zostałyby przy
        // surowym szablonie "0.00 zł" (nic ich nigdy by nie nadpisało).
        if (result.basePrice === null || result.totalPrice === null || result.tierPrice === null) {
          breakdownBox.style.display = "none";
          resultArea.style.display = "block";
          renderPriceResult({
            totalPrice: null,
            totalEl: container.querySelector<HTMLElement>("#resTotalPrice"),
            unitEl: container.querySelector<HTMLElement>("#resUnitPrice"),
            button: addToCartBtn,
            hintEl: qtyHint,
            unavailableHint: "Brak ceny w cenniku — uzupełnij w Ustawieniach",
          });
          updateSurchargeSummary(resultArea, resultArea, []);
          updatePriceMinimumNotice(resultArea, resultArea, null);
          blockedHints = [qtyHint];
          return null;
        }
        const totalPrice = result.totalPrice;
        const tierPrice = result.tierPrice;

        let satinAmount = 0;
        let modiglianiAmount = 0;
        if (options.isModigliani) {
          // Modigliani = satyna (+modifier-satyna) z bazy, potem +modifier-modigliani
          // od sumy (baza + satyna) — tak samo w obu modelach (D-201).
          satinAmount = parseFloat((result.basePrice * satinRate).toFixed(2));
          modiglianiAmount = parseFloat(
            ((result.basePrice + satinAmount) * modiglianiRate).toFixed(2)
          );
        } else if (options.isSatin) {
          satinAmount = parseFloat((result.basePrice * satinRate).toFixed(2));
        }
        // D-113: EXPRESS to mnożnik najbardziej zewnętrzny (po satynie/Modigliani
        // i dopłatach globalnych), więc jego realny udział liczymy wstecznie od
        // totalPrice, a nie jako % bazy — inaczej pozycje breakdown nie sumują
        // się do „Razem".
        const expressAmount = options.express
          ? parseFloat((result.totalPrice - result.totalPrice / (1 + expressRate)).toFixed(2))
          : 0;

        const breakdown = [
          `<div><strong>Parametry:</strong> ${options.qty} szt, format ${options.format}</div>`,
          `<div><strong>Cena z tabeli:</strong> ${formatPLN(tierPrice)}</div>`,
        ];

        if (options.isModigliani) {
          breakdown.push(
            `<div><strong>Satyna:</strong> ${Math.round(satinRate * 100)}% × ${formatPLN(result.basePrice)} = ${formatPLN(satinAmount)}</div>`
          );
          breakdown.push(
            `<div><strong>Modigliani:</strong> ${Math.round(modiglianiRate * 100)}% × (${formatPLN(result.basePrice)} + ${formatPLN(satinAmount)}) = ${formatPLN(modiglianiAmount)}</div>`
          );
        } else if (options.isSatin) {
          breakdown.push(
            `<div><strong>Satyna:</strong> ${Math.round(satinRate * 100)}% × ${formatPLN(result.basePrice)} = ${formatPLN(satinAmount)}</div>`
          );
        }

        if (options.express) {
          breakdown.push(
            `<div><strong>EXPRESS:</strong> +${Math.round(expressRate * 100)}% od podsumowania = ${formatPLN(expressAmount)}</div>`
          );
        }

        breakdown.push(
          `<div style="padding-top: 8px; border-top: 1px solid #e2e8f0;"><strong>Razem:</strong> <strong>${formatPLN(result.totalPrice)}</strong></div>`
        );
        while (breakdownBox.children.length > 1) breakdownBox.removeChild(breakdownBox.lastChild!);
        Object.assign(breakdownBox.style, {
          gap: "8px",
          fontSize: "14px",
          lineHeight: "1.45",
          color: "#334155",
        });
        breakdownBox.insertAdjacentHTML("beforeend", breakdown.join(""));
        breakdownBox.style.display = "grid";

        resultArea.style.display = "block";
        const stdValid = renderPriceResult({
          totalPrice,
          totalEl: container.querySelector<HTMLElement>("#resTotalPrice"),
          unitPrice: totalPrice / options.qty,
          unitEl: container.querySelector<HTMLElement>("#resUnitPrice"),
          button: addToCartBtn,
          hintEl: qtyHint,
        });
        updateSurchargeSummary(
          resultArea,
          resultArea,
          stdValid
            ? formatCheckedSurchargeSummary("dyplomy", options.checkedSurchargeIds ?? [])
            : []
        );
        // D-242: minimum liczymy od ceny usługi z papierem (baza + satyna/Modigliani),
        // PRZED dopłatami globalnymi i EXPRESS — te nie ratują ceny poniżej minimum.
        // Mnożniki jak w calculateDyplomy (bez pośredniego zaokrąglania).
        const servicePrice = parseFloat(
          (options.isModigliani
            ? result.basePrice * (1 + satinRate) * (1 + modiglianiRate)
            : options.isSatin
              ? result.basePrice * (1 + satinRate)
              : result.basePrice
          ).toFixed(2)
        );
        const minimum = applyPriceMinimumGuard({
          categoryId: "dyplomy",
          servicePrice,
          valid: stdValid,
          scope: resultArea,
          host: resultArea,
          button: addToCartBtn,
        });
        blockedHints = minimum.blocked ? [minimum.notice] : [qtyHint];
        const tierHintEl = container.querySelector("#resTierHint") as HTMLElement;
        if (tierHintEl) {
          tierHintEl.textContent = `Dla ${options.qty} szt użyto ceny tabeli ${formatPLN(tierPrice)} (papier: ${paperVal.replace("_", " ")})`;
        }
        (container.querySelector("#resExpressHint") as HTMLElement).style.display = options.express
          ? "block"
          : "none";
        (container.querySelector("#resSatinHint") as HTMLElement).style.display = usesSatinBase
          ? "block"
          : "none";
        (container.querySelector("#resModiglianiHint") as HTMLElement).style.display =
          options.isModigliani ? "block" : "none";

        ctx.updateLastCalculated(totalPrice, `Dyplomy ${options.format}`);
        return { options, result, servicePrice };
      };

      autoCalc({
        root: container.querySelector("#dypTab-standard") as HTMLElement,
        calc: calculate,
        cancelOn: [addToCartBtn],
      });
      updateLegend();

      ctx?.on?.("prices-updated", () => {
        if (!container.isConnected) return;
        updateLegend();
        renderSurcharges();
        calculate();
      });

      const ekoFormatSel = container.querySelector("#ekoFormat") as HTMLSelectElement;
      const ekoQtyInput = container.querySelector("#ekoQty") as HTMLInputElement;
      const ekoPaperSel = container.querySelector("#ekoPaper") as HTMLSelectElement;
      const ekoAddToCartBtn = container.querySelector("#ekoAddToCartBtn") as HTMLButtonElement;
      const ekoSurchargesBox = document.createElement("div");
      ekoSurchargesBox.id = "dyp-surcharges-eko";
      mountInOptionsRegion(
        ekoSurchargesBox,
        ekoAddToCartBtn.closest(".dyp-tab") ?? container,
        ekoAddToCartBtn
      );
      const renderEkoSurcharges = (): void => {
        ekoSurchargesBox.innerHTML = renderSurchargeCheckboxesHtml("dyplomy-eko", "eko-");
      };
      renderEkoSurcharges();
      const ekoQtyHint = container.querySelector("#ekoQty-hint") as HTMLElement | null;
      const ekoResultArea = container.querySelector("#ekoResult") as HTMLElement;
      const ekoBreakdownBox = container.querySelector("#ekoBreakdown") as HTMLElement;
      const ekoLegendRows = container.querySelector("#eko-legend-rows") as HTMLElement;

      const updateEkoLegend = (format: DyplomyEkoFormat) => {
        if (!ekoLegendRows) return;
        const tiers = getResolvedDyplomyEkoTiers(format);
        ekoLegendRows.innerHTML = tiers
          .map((t) => `<tr><td>${t.qty} szt</td><td>${formatPLN(t.price)}</td></tr>`)
          .join("");
        const titleEl = container.querySelector("#eko-legend-title") as HTMLElement | null;
        if (titleEl) titleEl.textContent = `CENNIK DYPLOMY EKONOMICZNY – ${format}`;
      };

      let ekoBlockedHints: (HTMLElement | null)[] = [ekoQtyHint];
      const calculateEko = () => {
        const satinRate = resolveStoredPrice("modifier-satyna-eko", 0.07);
        const expressRate = resolveExpressRate(0.2);
        if (!ekoQtyInput?.value || parseInt(ekoQtyInput.value) <= 0) {
          ekoResultArea.style.display = "none";
          ekoBreakdownBox.style.display = "none";
          updatePriceMinimumNotice(ekoResultArea, ekoResultArea, null);
          ekoBlockedHints = [ekoQtyHint];
          setButtonGuarded(ekoAddToCartBtn, false);
          setFieldHint(ekoQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
          return null;
        }
        const format = (ekoFormatSel.value as DyplomyEkoFormat) ?? "A4";
        const qty = parseInt(ekoQtyInput.value);
        const paperVal = ekoPaperSel.value;
        const isSatin = paperVal.startsWith("satyna");
        const paperLabel = paperVal.startsWith("satyna_")
          ? `Satyna ${paperVal.slice(7)}g`
          : `Kreda ${paperVal.slice(6)}g`;

        const checkedSurchargeIds = collectCheckedSurchargeIds(ekoSurchargesBox);
        const result = calculateDyplomyEko({
          format,
          qty,
          isSatin,
          express: ctx.expressMode,
          checkedSurchargeIds,
        });

        // D-102: brak ceny bazowej (drabina Eko bez ani jednego dodatniego
        // progu, np. próg dodany bez ceny) — sprawdzamy PRZED jakąkolwiek
        // arytmetyką (satyna/EXPRESS), żeby `null` nie podstawił się po
        // cichu jako 0; handler „Dodaj do koszyka” blokuje przez `!calc`.
        // renderPriceResult(totalPrice: null) pisze "—" do #ekoTotalPrice/
        // #ekoUnitPrice — bez tego pola zostałyby przy surowym szablonie.
        if (result.basePrice === null || result.totalPrice === null) {
          ekoBreakdownBox.style.display = "none";
          ekoResultArea.style.display = "block";
          renderPriceResult({
            totalPrice: null,
            totalEl: container.querySelector<HTMLElement>("#ekoTotalPrice"),
            unitEl: container.querySelector<HTMLElement>("#ekoUnitPrice"),
            button: ekoAddToCartBtn,
            hintEl: ekoQtyHint,
            unavailableHint: "Brak ceny w cenniku — uzupełnij w Ustawieniach",
          });
          updateSurchargeSummary(ekoResultArea, ekoResultArea, []);
          updatePriceMinimumNotice(ekoResultArea, ekoResultArea, null);
          ekoBlockedHints = [ekoQtyHint];
          return null;
        }

        const breakdown = [
          `<div><strong>Parametry:</strong> ${qty} szt, ${escapeHtml(format)}, ${escapeHtml(paperLabel)}</div>`,
          `<div><strong>Cena bazowa:</strong> ${formatPLN(result.basePrice)}</div>`,
        ];
        if (isSatin) {
          const satinAmount = parseFloat((result.basePrice * satinRate).toFixed(2));
          breakdown.push(
            `<div><strong>Satyna:</strong> ${Math.round(satinRate * 100)}% × ${formatPLN(result.basePrice)} = ${formatPLN(satinAmount)}</div>`
          );
        }
        if (ctx.expressMode) {
          // D-113: EXPRESS mnożnikiem na końcu — udział liczony wstecznie od
          // totalPrice, nie jako % bazy (patrz standard calculate).
          const expressAmount = parseFloat(
            (result.totalPrice - result.totalPrice / (1 + expressRate)).toFixed(2)
          );
          breakdown.push(
            `<div><strong>EXPRESS:</strong> +${Math.round(expressRate * 100)}% od podsumowania = ${formatPLN(expressAmount)}</div>`
          );
        }
        breakdown.push(
          `<div style="padding-top:8px;border-top:1px solid #e2e8f0;"><strong>Razem:</strong> <strong>${formatPLN(result.totalPrice)}</strong></div>`
        );

        while (ekoBreakdownBox.children.length > 1)
          ekoBreakdownBox.removeChild(ekoBreakdownBox.lastChild!);
        Object.assign(ekoBreakdownBox.style, {
          gap: "8px",
          fontSize: "14px",
          lineHeight: "1.45",
          color: "#334155",
        });
        ekoBreakdownBox.insertAdjacentHTML("beforeend", breakdown.join(""));
        ekoBreakdownBox.style.display = "grid";

        ekoResultArea.style.display = "block";
        const ekoValid = renderPriceResult({
          totalPrice: result.totalPrice,
          totalEl: container.querySelector<HTMLElement>("#ekoTotalPrice"),
          unitPrice: result.totalPrice / qty,
          unitEl: container.querySelector<HTMLElement>("#ekoUnitPrice"),
          button: ekoAddToCartBtn,
          hintEl: ekoQtyHint,
        });
        updateSurchargeSummary(
          ekoResultArea,
          ekoResultArea,
          ekoValid ? formatCheckedSurchargeSummary("dyplomy-eko", checkedSurchargeIds) : []
        );
        // D-242: cena usługi z papierem Eko (baza + satyna Eko), przed dopłatami i EXPRESS.
        const servicePrice = parseFloat(
          (isSatin ? result.basePrice * (1 + satinRate) : result.basePrice).toFixed(2)
        );
        const ekoMinimum = applyPriceMinimumGuard({
          categoryId: "dyplomy-eko",
          servicePrice,
          valid: ekoValid,
          scope: ekoResultArea,
          host: ekoResultArea,
          button: ekoAddToCartBtn,
        });
        ekoBlockedHints = ekoMinimum.blocked ? [ekoMinimum.notice] : [ekoQtyHint];
        const ekoTierHintEl = container.querySelector("#ekoTierHint") as HTMLElement;
        if (ekoTierHintEl) {
          ekoTierHintEl.textContent = `${qty} szt ${format}, papier: ${paperLabel}`;
        }
        (container.querySelector("#ekoExpressHint") as HTMLElement).style.display = ctx.expressMode
          ? "block"
          : "none";
        (container.querySelector("#ekoSatinHint") as HTMLElement).style.display = isSatin
          ? "block"
          : "none";

        ctx.updateLastCalculated(result.totalPrice, `Dyplomy Ekonomiczny ${format}`);
        return { format, qty, isSatin, paperLabel, result, checkedSurchargeIds, servicePrice };
      };

      autoCalc({
        root: container.querySelector("#dypTab-eko") as HTMLElement,
        calc: calculateEko,
        cancelOn: [ekoAddToCartBtn],
      });
      updateEkoLegend("A4");

      // "dyplomy-eko" jest osobną kategorią cenową (BASE_PRICE_CATEGORIES),
      // ale dzieli tę samą trasę/stronę z "dyplomy" — router montuje generyczne
      // podgrupy automatycznie tylko dla JEDNEJ kategorii per trasa (dla
      // "dyplomy"). Bez tego wywołania admin-dodane niezależne podkategorie
      // dla Dyplomów Ekonomicznych nigdy by się nie wyświetliły klientowi.
      //
      // Własny hostId ("dyn-subgroups-host-eko") jest KONIECZNY, nie tylko
      // ostrożnościowy: querySelector(container) szuka w CAŁYM poddrzewie, nie
      // tylko bezpośrednich dzieciach — routerowe mountDynamicSubgroupsFor()
      // wywołuje tę samą funkcję z container=cała strona (kategoria "dyplomy"),
      // więc bez osobnego ID router znajdowałby TEN host (zagnieżdżony w
      // #dypTab-eko, więc wciąż w jego poddrzewie), czyścił go
      // (host.replaceChildren()) i zostawiał pusty, bo dla kategorii "dyplomy"
      // nie ma żadnych podgrup do pokazania. Znalezione empirycznie: test e2e
      // zapisywał poprawne dane i mountDynamicSubgroupContainers("dyplomy-eko")
      // poprawnie zwracał produkt, ale drugie, routerowe wywołanie zaraz potem
      // nadpisywało pustką ten sam element DOM.
      const ekoTab = container.querySelector<HTMLElement>("#dypTab-eko");
      const ekoSubgroupsSlot = container.querySelector<HTMLElement>("#dyn-subgroups-slot-eko");
      const mountEkoSubgroups = () => {
        if (!ekoTab) return;
        mountDynamicSubgroupContainers(
          ekoTab,
          ekoSubgroupsSlot ?? ekoTab,
          "dyplomy-eko",
          "Dyplomy Ekonomiczny",
          ctx,
          ekoSubgroupsSlot ? "beforebegin" : "beforeend",
          "dyn-subgroups-host-eko"
        );
      };
      mountEkoSubgroups();

      ctx?.on?.("prices-updated", () => {
        if (!container.isConnected) return;
        const activeFormat = (ekoFormatSel?.value as DyplomyEkoFormat) ?? "A5";
        updateEkoLegend(activeFormat);
        renderEkoSurcharges();
        calculateEko();
        mountEkoSubgroups();
      });

      ekoFormatSel?.addEventListener("change", () => {
        updateEkoLegend(ekoFormatSel.value as DyplomyEkoFormat);
      });

      ekoAddToCartBtn.addEventListener("click", () => {
        const calc = calculateEko();
        if (!calc) {
          flashFieldHints([ekoQtyHint]);
          return;
        }
        if (isButtonGuardDisabled(ekoAddToCartBtn)) {
          flashFieldHints(ekoBlockedHints);
          return;
        }
        const { format, qty, isSatin, paperLabel, result, checkedSurchargeIds, servicePrice } =
          calc;
        const surchargeNames = formatCheckedSurchargeNames(
          "dyplomy-eko",
          checkedSurchargeIds ?? []
        );

        ctx.cart.addItem(
          {
            id: `dyp-eko-${Date.now()}`,
            category: "Dyplomy",
            name: `Dyplomy Ekonomiczny ${format}`,
            quantity: qty,
            unit: "szt",
            unitPrice: result.totalPrice / qty,
            isExpress: ctx.expressMode,
            totalPrice: result.totalPrice,
            optionsHint: [
              `${qty} szt`,
              format,
              paperLabel,
              ...(ctx.expressMode ? [`EXPRESS (+${formatExpressPercent()}%)`] : []),
              ...(surchargeNames ? [surchargeNames] : []),
            ].join(", "),
            payload: { format, qty, isSatin, express: ctx.expressMode },
          },
          { categoryId: "dyplomy-eko", servicePrice }
        );

        updatePriceMinimumNotice(ekoResultArea, ekoResultArea, null);
        ekoResultArea.style.display = "none";
        if (ekoBreakdownBox) ekoBreakdownBox.style.display = "none";
        setButtonGuarded(ekoAddToCartBtn, false);
        setFieldHint(ekoQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        container.dispatchEvent(new CustomEvent("view:reset"));
      });

      addToCartBtn.addEventListener("click", () => {
        const calc = calculate();
        if (!calc) {
          flashFieldHints([qtyHint]);
          return;
        }
        // Klik przelicza od nowa (calculate() wyżej), więc stan przycisku jest świeży:
        // blokada minimum (D-242) nie może zostać ominięta.
        if (isButtonGuardDisabled(addToCartBtn)) {
          flashFieldHints(blockedHints);
          return;
        }
        const { options, result, servicePrice } = calc;

        const dpv = paperSel.value;
        const dPaperLabel =
          dpv === "modigliani"
            ? "Modigliani"
            : dpv.startsWith("satyna_")
              ? `Satyna ${dpv.slice(7)}g`
              : `Kreda ${dpv.slice(6)}g`;
        const surchargeNames = formatCheckedSurchargeNames(
          "dyplomy",
          options.checkedSurchargeIds ?? []
        );

        ctx.cart.addItem(
          {
            id: `dyp-${Date.now()}`,
            category: "Dyplomy",
            name: `Dyplomy ${options.format}`,
            quantity: options.qty,
            unit: "szt",
            unitPrice: result.totalPrice / options.qty,
            isExpress: options.express,
            totalPrice: result.totalPrice,
            optionsHint: [
              `${options.qty} szt`,
              `${options.format}`,
              dPaperLabel,
              ...(options.express ? [`EXPRESS (+${formatExpressPercent()}%)`] : []),
              ...(surchargeNames ? [surchargeNames] : []),
            ].join(", "),
            payload: options,
          },
          { categoryId: "dyplomy", servicePrice }
        );

        updatePriceMinimumNotice(resultArea, resultArea, null);
        resultArea.style.display = "none";
        if (breakdownBox) breakdownBox.style.display = "none";
        setButtonGuarded(addToCartBtn, false);
        setFieldHint(qtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        container.dispatchEvent(new CustomEvent("view:reset"));
      });
    } catch (err) {
      container.innerHTML = `<div class="error">Błąd ładowania: ${err}</div>`;
    }
  },
};
