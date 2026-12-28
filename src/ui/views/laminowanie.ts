import { View, ViewContext } from "../types";
import { autoCalc } from "../autoCalc";
import {
  quoteLaminowanie,
  quoteIntroligatornia,
  quoteFoliowanie,
  getLaminowanieFormats,
  getLaminowanieFormatTiers,
  getIntroligatorniaServices,
  getFoliowanieTiers,
  resolveIntroligatorniaUnitPrice,
  isIntroServiceUnavailable,
} from "../../categories/laminowanie";
import { formatPLN } from "../../core/money";
import { escapeHtml } from "../../core/validation";
import {
  resolveStoredPrice,
  resolveStoredPriceOrNull,
  isStoredPriceTombstoned,
} from "../../core/compat";
import {
  applySurcharges,
  renderSurchargeCheckboxesHtml,
  collectCheckedSurchargeIds,
  formatCheckedSurchargeNames,
  formatCheckedSurchargeSummary,
} from "../../core/dynamicSurcharges";
import { getPrice, getVariantDefinitions } from "../../services/priceService";
import {
  BINDOWANIE_PLASTIK_QTY_COLUMNS,
  bindowaniePlastikColumnForQty,
  bindowaniePlastikRowForPages,
} from "../../core/bindowanieLabels";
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
import { resolveExpressRate } from "../../core/modifiers";
import { formatExpressPercent } from "../../core/rateLabels";

type BreakdownRow = {
  label: string;
  value: string;
  separatorTop?: boolean;
  strongValue?: boolean;
};

function normalizePolishText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/CiÄ™cie/g, "Cięcie")
    .replace(/ciÄ™cie/g, "cięcie")
    .replace(/rÄ™czne/g, "ręczne")
    .replace(/powyĹĽej/g, "powyżej")
    .replace(/docinanie/g, "docinanie");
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

const BINDOWANIE_FALLBACK = {
  plastik: {
    "1-50": { do20: { listwa: 7.0, spirala: 6.0 }, "21-100": 5.0, "100+": 4.0 },
    "51-100": { do20: 9.0, "21-100": 8.0, "100+": 7.0 },
    "101-200": { do20: 13.0, "21-100": 12.0, "100+": 11.0 },
  },
  metal: {
    "1-50": { do40: 11.0, do80: 13.0, do120: 15.0 },
    "51-100": { do40: 10.0, do80: 11.0, do120: 13.0 },
  },
} as const;

/**
 * D-231: cena pozycji Introligatorni z trwałym ✕ (nagrobek) = 0, nigdy literał z
 * kodu. 0 oznacza „brak ceny" (D-102): widok pokazuje „—" i blokuje koszyk.
 */
const rs = (key: string, defaultValue: number): number =>
  resolveStoredPriceOrNull(key, defaultValue) ?? 0;

/** Legenda: stawka ≤ 0 (brak ceny / ✕) → „—", nigdy „0,00 zł" (D-102). */
const legendPLN = (value: number): string => (value > 0 ? formatPLN(value) : "—");

export const BIND_CUSTOM_PREFIX = "laminowanie-bindowanie-custom-";
export const OPR_CUSTOM_PREFIX = "laminowanie-oprawa-custom-";

/** Własne pozycje bindowania/opraw dodane w Ustawieniach (cena 0 = brak ceny). */
export function getLaminowanieCustomItems(
  prefix: string
): Array<{ id: string; name: string; price: number }> {
  return getVariantDefinitions()
    .filter((v) => v.categoryId === "laminowanie" && v.subcategoryPrefix === prefix)
    .map((v) => ({ id: v.key, name: v.label, price: rs(v.key, 0) }));
}

function getBindowaniePrices() {
  const data = getPrice("laminowanie") as any;
  const source = data?.bindowanie ?? {};

  const do20Source = source?.plastik?.["1-50"]?.do20;
  const do20ListwaBase =
    typeof do20Source === "object" ? Number(do20Source?.listwa) : Number(do20Source);
  const do20SpiralaBase =
    typeof do20Source === "object" ? Number(do20Source?.spirala) : Number(do20Source);

  const do20Listwa = rs(
    "laminowanie-bindowanie-plastik-1-50-do20-listwa",
    Number.isFinite(do20ListwaBase)
      ? do20ListwaBase
      : BINDOWANIE_FALLBACK.plastik["1-50"].do20.listwa
  );
  const do20Spirala = rs(
    "laminowanie-bindowanie-plastik-1-50-do20-spirala",
    Number.isFinite(do20SpiralaBase)
      ? do20SpiralaBase
      : BINDOWANIE_FALLBACK.plastik["1-50"].do20.spirala
  );

  return {
    plastik: {
      "1-50": {
        do20: { listwa: do20Listwa, spirala: do20Spirala },
        "21-100": rs(
          "laminowanie-bindowanie-plastik-1-50-21-100",
          Number(
            source?.plastik?.["1-50"]?.["21-100"] ?? BINDOWANIE_FALLBACK.plastik["1-50"]["21-100"]
          )
        ),
        "100+": rs(
          "laminowanie-bindowanie-plastik-1-50-100plus",
          Number(source?.plastik?.["1-50"]?.["100+"] ?? BINDOWANIE_FALLBACK.plastik["1-50"]["100+"])
        ),
      },
      "51-100": {
        do20: rs(
          "laminowanie-bindowanie-plastik-51-100-do20",
          Number(source?.plastik?.["51-100"]?.do20 ?? BINDOWANIE_FALLBACK.plastik["51-100"].do20)
        ),
        "21-100": rs(
          "laminowanie-bindowanie-plastik-51-100-21-100",
          Number(
            source?.plastik?.["51-100"]?.["21-100"] ??
              BINDOWANIE_FALLBACK.plastik["51-100"]["21-100"]
          )
        ),
        "100+": rs(
          "laminowanie-bindowanie-plastik-51-100-100plus",
          Number(
            source?.plastik?.["51-100"]?.["100+"] ?? BINDOWANIE_FALLBACK.plastik["51-100"]["100+"]
          )
        ),
      },
      "101-200": {
        do20: rs(
          "laminowanie-bindowanie-plastik-101-200-do20",
          Number(source?.plastik?.["101-200"]?.do20 ?? BINDOWANIE_FALLBACK.plastik["101-200"].do20)
        ),
        "21-100": rs(
          "laminowanie-bindowanie-plastik-101-200-21-100",
          Number(
            source?.plastik?.["101-200"]?.["21-100"] ??
              BINDOWANIE_FALLBACK.plastik["101-200"]["21-100"]
          )
        ),
        "100+": rs(
          "laminowanie-bindowanie-plastik-101-200-100plus",
          Number(
            source?.plastik?.["101-200"]?.["100+"] ?? BINDOWANIE_FALLBACK.plastik["101-200"]["100+"]
          )
        ),
      },
    },
    metal: {
      "1-50": {
        do40: rs(
          "laminowanie-bindowanie-metal-1-50-do40",
          Number(source?.metal?.["1-50"]?.do40 ?? BINDOWANIE_FALLBACK.metal["1-50"].do40)
        ),
        do80: rs(
          "laminowanie-bindowanie-metal-1-50-do80",
          Number(source?.metal?.["1-50"]?.do80 ?? BINDOWANIE_FALLBACK.metal["1-50"].do80)
        ),
        do120: rs(
          "laminowanie-bindowanie-metal-1-50-do120",
          Number(source?.metal?.["1-50"]?.do120 ?? BINDOWANIE_FALLBACK.metal["1-50"].do120)
        ),
      },
      "51-100": {
        do40: rs(
          "laminowanie-bindowanie-metal-51-100-do40",
          Number(source?.metal?.["51-100"]?.do40 ?? BINDOWANIE_FALLBACK.metal["51-100"].do40)
        ),
        do80: rs(
          "laminowanie-bindowanie-metal-51-100-do80",
          Number(source?.metal?.["51-100"]?.do80 ?? BINDOWANIE_FALLBACK.metal["51-100"].do80)
        ),
        do120: rs(
          "laminowanie-bindowanie-metal-51-100-do120",
          Number(source?.metal?.["51-100"]?.do120 ?? BINDOWANIE_FALLBACK.metal["51-100"].do120)
        ),
      },
    },
  } as const;
}

export function getOprawyPrices() {
  const data = getPrice("laminowanie") as any;
  const source = data?.oprawy ?? {};

  return {
    grzbietowa: {
      do30: {
        A4: rs(
          "laminowanie-oprawa-grzbietowa-a4-do30",
          Number(source?.grzbietowa?.A4?.do30 ?? 3.5)
        ),
        A3: rs(
          "laminowanie-oprawa-grzbietowa-a3-do30",
          Number(source?.grzbietowa?.A3?.do30 ?? 7.0)
        ),
      },
      do60: {
        A4: rs(
          "laminowanie-oprawa-grzbietowa-a4-do60",
          Number(source?.grzbietowa?.A4?.do60 ?? 4.5)
        ),
        A3: rs(
          "laminowanie-oprawa-grzbietowa-a3-do60",
          Number(source?.grzbietowa?.A3?.do60 ?? 8.0)
        ),
      },
      do90: {
        A4: rs(
          "laminowanie-oprawa-grzbietowa-a4-do90",
          Number(source?.grzbietowa?.A4?.do90 ?? 5.5)
        ),
        A3: rs(
          "laminowanie-oprawa-grzbietowa-a3-do90",
          Number(source?.grzbietowa?.A3?.do90 ?? 9.0)
        ),
      },
      do150: {
        A4: rs(
          "laminowanie-oprawa-grzbietowa-a4-do150",
          Number(source?.grzbietowa?.A4?.do150 ?? 7.0)
        ),
        A3: rs(
          "laminowanie-oprawa-grzbietowa-a3-do150",
          Number(source?.grzbietowa?.A3?.do150 ?? 14.0)
        ),
      },
    },
    kanałowa: {
      standard: rs(
        "laminowanie-oprawa-kanalowa-standard",
        Number(source?.kanalowa?.standard ?? 25.0)
      ),
      pozostale: rs(
        "laminowanie-oprawa-kanalowa-pozostale",
        Number(source?.kanalowa?.pozostale ?? 35.0)
      ),
      bezNapisu: rs(
        "laminowanie-oprawa-kanalowa-bez-napisu",
        Number(source?.kanalowa?.bezNapisu ?? 20.0)
      ),
      wkarta: rs("laminowanie-oprawa-kanalowa-wkarta", Number(source?.kanalowa?.wkarta ?? 10.0)),
    },
    zaciskowa: {
      miękka: rs("laminowanie-oprawa-zaciskowa-miekka", Number(source?.zaciskowa?.miekka ?? 15.0)),
      thermoBiala: rs(
        "laminowanie-oprawa-zaciskowa-thermo-biala",
        Number(source?.zaciskowa?.thermoBiala ?? 8.0)
      ),
      skoroszytZszywanie: rs(
        "laminowanie-oprawa-zaciskowa-skoroszyt-zszywanie",
        Number(source?.zaciskowa?.skoroszytZszywanie ?? 7.0)
      ),
    },
    zbijana: {
      zbijanePrintedHere: rs(
        "laminowanie-oprawa-zbijane-printed-here",
        Number(source?.zbijana?.printedHere?.zbijane ?? 50.0)
      ),
      skrecanePrintedHere: rs(
        "laminowanie-oprawa-skrecane-printed-here",
        Number(source?.zbijana?.printedHere?.skrecane ?? 60.0)
      ),
      zbijaneClientSupplied: rs(
        "laminowanie-oprawa-zbijane-client-supplied",
        Number(source?.zbijana?.clientSupplied?.zbijane ?? 60.0)
      ),
      skrecaneClientSupplied: rs(
        "laminowanie-oprawa-skrecane-client-supplied",
        Number(source?.zbijana?.clientSupplied?.skrecane ?? 70.0)
      ),
      extraPerCmPrintedHere: rs(
        "laminowanie-oprawa-zbijane-extra-per-cm-printed-here",
        Number(source?.zbijana?.extraPerCm?.printedHere ?? 10.0)
      ),
      extraPerCmClientSupplied: rs(
        "laminowanie-oprawa-zbijane-extra-per-cm-client-supplied",
        Number(source?.zbijana?.extraPerCm?.clientSupplied ?? 12.0)
      ),
    },
  } as const;
}

export function getCurrentOprawyCdPrice(): number {
  // D-231: płyta CD z ✕ = opcja niedostępna (0). Przy ✕ nie wolno liczyć z innej
  // pozycji (uslugi-archiwizacja-cd / artykuly-plyty-dvd).
  if (isStoredPriceTombstoned("artykuly-plyty-cd")) return 0;
  const second = resolveStoredPriceOrNull(
    "uslugi-archiwizacja-cd",
    resolveStoredPriceOrNull("artykuly-plyty-dvd", 3.2) ?? 0
  );
  const raw = resolveStoredPrice("artykuly-plyty-cd", second ?? 0);

  return Number.isFinite(raw) && raw > 0 ? raw : second === null ? 0 : 3.2;
}
// Funkcje, nie stałe modułu: stawka z ✕ (D-231) musi działać bez przeładowania.
const getOprawaTwardaRozszycie = (): number => rs("laminowanie-oprawa-twarda-rozszycie", 25);
const getOprawaTwardaPonowneZszycie = (): number =>
  rs("laminowanie-oprawa-twarda-ponowne-zszycie", 25);

export function getBindingUnitPrice(
  type: "plastik" | "metal",
  subtype: "spirala" | "listwa",
  qty: number,
  pages: number
): number {
  const prices = getBindowaniePrices();

  if (type === "plastik") {
    // D-249 pkt 6: wiersz = liczba KARTEK, kolumna = liczba SZTUK.
    const row = prices.plastik[bindowaniePlastikRowForPages(pages)];
    const column = bindowaniePlastikColumnForQty(qty);
    if (column === "do20") {
      return typeof row.do20 === "number"
        ? row.do20
        : subtype === "listwa"
          ? row.do20.listwa
          : row.do20.spirala;
    }
    return column === "21-100" ? row["21-100"] : row["100+"];
  }

  const tier = qty >= 101 ? "101-200" : qty >= 51 ? "51-100" : "1-50";
  const row = prices.metal[tier === "101-200" ? "51-100" : tier];
  if (pages <= 40) return row.do40;
  if (pages <= 80) return row.do80;
  return row.do120;
}

export function getOprUnitPrice(
  type: "grzbietowa" | "kanałowa" | "zaciskowa" | "thermo" | "skoroszyt" | "zbijana" | "skrecana",
  format: "A4" | "A3",
  pages: number,
  color: string
): number {
  const oprawyPrices = getOprawyPrices();

  if (type === "grzbietowa") {
    if (pages <= 30) return oprawyPrices.grzbietowa.do30[format];
    if (pages <= 60) return oprawyPrices.grzbietowa.do60[format];
    if (pages <= 90) return oprawyPrices.grzbietowa.do90[format];
    return oprawyPrices.grzbietowa.do150[format];
  }

  if (type === "kanałowa") {
    if (color === "bezNapisu") return oprawyPrices.kanałowa.bezNapisu;
    if (color === "wkarta") return oprawyPrices.kanałowa.wkarta;
    return color === "pozostale" ? oprawyPrices.kanałowa.pozostale : oprawyPrices.kanałowa.standard;
  }

  if (type === "zaciskowa") {
    return oprawyPrices.zaciskowa.miękka;
  }

  if (type === "thermo") {
    return oprawyPrices.zaciskowa.thermoBiala;
  }

  if (type === "skoroszyt") {
    return oprawyPrices.zaciskowa.skoroszytZszywanie;
  }

  if (type === "zbijana") {
    return oprawyPrices.zbijana.zbijanePrintedHere;
  }

  return oprawyPrices.zbijana.skrecanePrintedHere;
}

export const LaminowanieView: View = {
  id: "laminowanie",
  name: "Introligatornia",
  async mount(container, ctx) {
    try {
      const response = await fetch("categories/laminowanie.html");
      if (!response.ok) throw new Error("Failed to load template");
      container.innerHTML = await response.text();

      this.initLogic?.(container, ctx);
    } catch (err) {
      container.innerHTML = `<div class="error">Błąd ładowania: ${err}</div>`;
    }
  },

  initLogic(container: HTMLElement, ctx: ViewContext) {
    const tabBtns = Array.from(container.querySelectorAll<HTMLButtonElement>(".tab-btn"));
    const tabContents = Array.from(container.querySelectorAll<HTMLElement>(".tab-content"));
    const calcBreakdownBox = container.querySelector("#lam-calc-breakdown") as HTMLElement | null;
    const calcBreakdownDetails = container.querySelector("#lam-calc-details") as HTMLElement | null;

    const renderCalcBreakdown = (title: string, lines: string[]) => {
      if (!calcBreakdownBox || !calcBreakdownDetails) return;

      calcBreakdownDetails.replaceChildren();

      const header = document.createElement("div");
      header.style.fontWeight = "700";
      header.style.marginBottom = "8px";
      header.textContent = title;
      calcBreakdownDetails.appendChild(header);

      for (const line of lines) {
        const row = document.createElement("div");
        row.textContent = `• ${line}`;
        calcBreakdownDetails.appendChild(row);
      }

      calcBreakdownBox.style.display = "block";
    };

    const clearCalcBreakdown = () => {
      if (!calcBreakdownBox || !calcBreakdownDetails) return;
      calcBreakdownDetails.innerHTML = "";
      calcBreakdownBox.style.display = "none";
    };

    /**
     * Bindowanie i Oprawy mają nieregularne, wielowymiarowe macierze cen
     * (typ × strony × ilość × podtyp) — nowa pozycja dodana przez admina NIE
     * wpina się w tę macierz (byłby to osobny, znacznie większy projekt:
     * edytor reguł). Zamiast tego renderuje się jak w artykuly-biurowe.ts /
     * uslugi.ts: samodzielna pozycja z etykietą i jedną ceną za sztukę,
     * czytana wprost z getVariantDefinitions() (prefiks
     * "laminowanie-{bindowanie|oprawa}-custom-", zapisywana już dziś przez
     * generyczny formularz "Dodaj wariant" w trybie nazwa+cena).
     */
    const setupCustomItemsWidget = (
      prefix: string,
      cartCategoryLabel: string,
      ids: { groupId: string; selectId: string; qtyId: string; addBtnId: string }
    ) => {
      const group = container.querySelector<HTMLElement>(`#${ids.groupId}`);
      const select = container.querySelector<HTMLSelectElement>(`#${ids.selectId}`);
      const qtyInput = container.querySelector<HTMLInputElement>(`#${ids.qtyId}`);
      const addBtn = container.querySelector<HTMLButtonElement>(`#${ids.addBtnId}`);
      if (!group || !select || !qtyInput || !addBtn) return { refresh: () => {}, render: () => {} };

      const getItems = () => getLaminowanieCustomItems(prefix);

      const recalc = () => {
        const items = getItems();
        const item = items.find((i) => i.id === select.value);
        const qty = Number.parseInt(qtyInput.value, 10);
        // D-102 (LAM-03): pozycja bez uzupełnionej ceny (resolveStoredPrice → 0)
        // nie może trafić do koszyka — przycisk zablokowany z góry, nie dopiero
        // toast po kliknięciu. Brak pola ceny w tym widżecie → sama blokada.
        const isValid = Boolean(item) && (item?.price ?? 0) > 0 && Number.isFinite(qty) && qty > 0;
        // D-242: minimum liczone od ceny samej pozycji (cena × ilość), bez dopłat globalnych.
        const minimum = applyPriceMinimumGuard({
          categoryId: "laminowanie",
          servicePrice: isValid && item ? parseFloat((item.price * qty).toFixed(2)) : null,
          valid: isValid,
          scope: noticeHost,
          host: noticeHost,
          button: addBtn,
        });
        blockedHints = minimum.blocked ? [minimum.notice] : [];
      };

      // Pusty host komunikatu minimum — nie zajmuje miejsca, dopóki nie ma komunikatu.
      const noticeHost = document.createElement("div");
      noticeHost.id = `${ids.groupId}-minimum`;
      let blockedHints: (HTMLElement | null)[] = [];

      // D-243: pozycje płaskie (za sztukę) też przyjmują dopłaty kategorii „laminowanie".
      const surchargesBox = document.createElement("div");
      surchargesBox.id = `${ids.groupId}-surcharges`;
      addBtn.insertAdjacentElement("beforebegin", surchargesBox);
      surchargesBox.insertAdjacentElement("afterend", noticeHost);
      const renderSurcharges = (): void => {
        surchargesBox.innerHTML = renderSurchargeCheckboxesHtml("laminowanie", `${ids.addBtnId}-`);
      };
      renderSurcharges();

      const populate = () => {
        const items = getItems();
        group.style.display = items.length > 0 ? "" : "none";
        if (items.length === 0) return;

        const previouslySelected = select.value;
        select.innerHTML = items
          .map(
            (i) =>
              `<option value="${escapeHtml(i.id)}">${escapeHtml(normalizePolishText(i.name))}</option>`
          )
          .join("");
        if (previouslySelected && items.some((i) => i.id === previouslySelected)) {
          select.value = previouslySelected;
        }
        recalc();
      };

      addBtn.addEventListener("click", () => {
        if (isButtonGuardDisabled(addBtn)) {
          flashFieldHints(blockedHints);
          return;
        }
        const items = getItems();
        const item = items.find((i) => i.id === select.value);
        const qty = Number.parseInt(qtyInput.value, 10);
        if (!item || item.price <= 0 || !Number.isFinite(qty) || qty <= 0) return;

        const checkedIds = collectCheckedSurchargeIds(surchargesBox);
        const totalPrice = parseFloat(
          applySurcharges(
            "laminowanie",
            parseFloat((item.price * qty).toFixed(2)),
            checkedIds
          ).toFixed(2)
        );
        const surchargeNames = formatCheckedSurchargeNames("laminowanie", checkedIds);
        ctx.cart.addItem(
          {
            id: `${prefix}${Date.now()}`,
            category: cartCategoryLabel,
            name: item.name,
            quantity: qty,
            unit: "szt",
            unitPrice:
              checkedIds.length > 0 ? parseFloat((totalPrice / qty).toFixed(2)) : item.price,
            isExpress: false,
            totalPrice,
            optionsHint: `${qty} szt.${surchargeNames ? `, ${surchargeNames}` : ""}`,
            payload: { key: item.id, price: item.price, qty },
          },
          {
            categoryId: "laminowanie",
            servicePrice: parseFloat((item.price * qty).toFixed(2)),
          }
        );

        qtyInput.value = "";
        updatePriceMinimumNotice(noticeHost, noticeHost, null);
        blockedHints = [];
        setButtonGuarded(addBtn, false);
        ctx.updateLastCalculated(totalPrice, cartCategoryLabel);
        container.dispatchEvent(new CustomEvent("view:reset"));
      });

      select.addEventListener("change", recalc);
      qtyInput.addEventListener("input", recalc);

      populate();
      return { refresh: populate, render: renderSurcharges };
    };

    const bindCustomItems = setupCustomItemsWidget(BIND_CUSTOM_PREFIX, "Introligatornia", {
      groupId: "bind-custom-group",
      selectId: "bind-custom-item",
      qtyId: "bind-custom-qty",
      addBtnId: "bind-custom-add",
    });
    const oprCustomItems = setupCustomItemsWidget(OPR_CUSTOM_PREFIX, "Introligatornia", {
      groupId: "opr-custom-group",
      selectId: "opr-custom-item",
      qtyId: "opr-custom-qty",
      addBtnId: "opr-custom-add",
    });

    const ensureLegend = (activeTab: string = "laminowanie") => {
      let legend = container.querySelector<HTMLElement>("#lam-dynamic-legend");
      const activeTabEl = container.querySelector<HTMLElement>(`#tab-${activeTab}`);
      if (!activeTabEl) return;

      if (!legend) {
        legend = document.createElement("div");
        legend.id = "lam-dynamic-legend";
        legend.className = "cennik-table pricing-legend";
        legend.style.marginTop = "16px";
      }

      if (legend.parentElement !== activeTabEl) {
        const formInTab = activeTabEl.querySelector<HTMLElement>(".form");
        if (formInTab) {
          formInTab.insertAdjacentElement("afterend", legend);
        } else {
          activeTabEl.appendChild(legend);
        }
      }

      const laminowanieMaterials = getLaminowanieFormats();
      const rangeOrder: string[] = [];
      const rangeIndex = new Set<string>();
      const formatRangePrice: Record<string, Record<string, number>> = {};

      laminowanieMaterials.forEach((material) => {
        formatRangePrice[material.id] = {};

        getLaminowanieFormatTiers(material).forEach((tier) => {
          const range = tier.max == null ? `${tier.min}+ szt` : `${tier.min}-${tier.max} szt`;

          if (!rangeIndex.has(range)) {
            rangeIndex.add(range);
            rangeOrder.push(range);
          }

          formatRangePrice[material.id][range] = tier.price;
        });
      });

      const lamRows = rangeOrder
        .map((range) => {
          const cells = laminowanieMaterials
            .map((material) => {
              const price = formatRangePrice[material.id]?.[range];
              return `<td>${typeof price === "number" ? formatPLN(price) : "-"}</td>`;
            })
            .join("");
          return `<tr><td>${range}</td>${cells}</tr>`;
        })
        .join("");

      const lamHeaderCells = laminowanieMaterials
        .map((material) => `<th>${normalizePolishText(material.name)}</th>`)
        .join("");

      const lamTables = `
        <div class="legend-head">
          <div>
            <h4>Laminowanie (cena / szt.)</h4>
          </div>
        </div>
        <table>
          <tr><th>Nakład</th>${lamHeaderCells}</tr>
          ${lamRows}
        </table>
      `;

      const introRows = getIntroligatorniaServices()
        .map((item) => {
          const price = resolveIntroligatorniaUnitPrice(item);
          return `<tr><td>${normalizePolishText(item.name)}</td><td>${isIntroServiceUnavailable(item.id) ? "—" : legendPLN(price)}</td></tr>`;
        })
        .join("");

      const oprawy = getOprawyPrices();

      const introTable = `
        <div class="legend-head">
          <div>
            <h4>Introligatornia (usługi)</h4>
            <p class="legend-subtitle">Stawki jednostkowe za operację.</p>
          </div>
        </div>
        <table><tr><th>Usługa</th><th>Cena / szt.</th></tr>${introRows}</table>
      `;

      const bindowaniePrices = getBindowaniePrices();

      const bindowanieBlock = `
        <div class="legend-head">
          <div>
            <h4>Bindowanie</h4>
          </div>
        </div>
        <h5 style="margin:8px 0 6px;">Plastik (listwa zatrzaskowa / spirala plastik)</h5>
        <table>
          <tr><th>Kartek w egzemplarzu / sztuk</th><th>${BINDOWANIE_PLASTIK_QTY_COLUMNS[0].label}</th><th>${BINDOWANIE_PLASTIK_QTY_COLUMNS[1].label}</th><th>${BINDOWANIE_PLASTIK_QTY_COLUMNS[2].label}</th></tr>
          <tr>
            <td>1-50 kartek</td>
            <td>${legendPLN(bindowaniePrices.plastik["1-50"].do20.listwa)} / ${legendPLN(bindowaniePrices.plastik["1-50"].do20.spirala)}</td>
            <td>${legendPLN(bindowaniePrices.plastik["1-50"]["21-100"])}</td>
            <td>${legendPLN(bindowaniePrices.plastik["1-50"]["100+"])}</td>
          </tr>
          <tr>
            <td>51-100 kartek</td>
            <td>${legendPLN(bindowaniePrices.plastik["51-100"].do20)}</td>
            <td>${legendPLN(bindowaniePrices.plastik["51-100"]["21-100"])}</td>
            <td>${legendPLN(bindowaniePrices.plastik["51-100"]["100+"])}</td>
          </tr>
          <tr>
            <td>101-200 kartek (i więcej)</td>
            <td>${legendPLN(bindowaniePrices.plastik["101-200"].do20)}</td>
            <td>${legendPLN(bindowaniePrices.plastik["101-200"]["21-100"])}</td>
            <td>${legendPLN(bindowaniePrices.plastik["101-200"]["100+"])}</td>
          </tr>
        </table>
        <h5 style="margin:10px 0 6px;">Metal (spirala metalowa)</h5>
        <table>
          <tr><th>Ilość kartek</th><th>do 40</th><th>do 80</th><th>do 120</th></tr>
          <tr>
            <td>1-50 szt.</td>
            <td>${legendPLN(bindowaniePrices.metal["1-50"].do40)}</td>
            <td>${legendPLN(bindowaniePrices.metal["1-50"].do80)}</td>
            <td>${legendPLN(bindowaniePrices.metal["1-50"].do120)}</td>
          </tr>
          <tr>
            <td>51-100 szt.</td>
            <td>${legendPLN(bindowaniePrices.metal["51-100"].do40)}</td>
            <td>${legendPLN(bindowaniePrices.metal["51-100"].do80)}</td>
            <td>${legendPLN(bindowaniePrices.metal["51-100"].do120)}</td>
          </tr>
        </table>
      `;

      const oprawyBlock = `
        <div class="legend-head">
          <div>
            <h4 style="color: var(--text-primary);">Oprawy</h4>
          </div>
        </div>
        <h5 style="margin:8px 0 6px; font-size:12px; color: var(--text-primary); text-transform: uppercase; letter-spacing: 0.04em;">Oprawa grzbietowa (listwa wsuwana)</h5>
        <table>
          <tr><th>Ilość stron</th><th>A4</th><th>A3</th></tr>
          <tr><td>do 30</td><td>${legendPLN(oprawy.grzbietowa.do30.A4)}</td><td>${legendPLN(oprawy.grzbietowa.do30.A3)}</td></tr>
          <tr><td>do 60</td><td>${legendPLN(oprawy.grzbietowa.do60.A4)}</td><td>${legendPLN(oprawy.grzbietowa.do60.A3)}</td></tr>
          <tr><td>do 90</td><td>${legendPLN(oprawy.grzbietowa.do90.A4)}</td><td>${legendPLN(oprawy.grzbietowa.do90.A3)}</td></tr>
          <tr><td>do 150</td><td>${legendPLN(oprawy.grzbietowa.do150.A4)}</td><td>${legendPLN(oprawy.grzbietowa.do150.A3)}</td></tr>
        </table>
        <h5 style="margin:10px 0 6px; font-size:12px; color: var(--text-primary); text-transform: uppercase; letter-spacing: 0.04em;">Oprawy kanałowe / zaciskowe</h5>
        <table>
          <tr><th>Pozycja</th><th>Cena</th></tr>
          <tr><td>Kanałowa standard</td><td>${legendPLN(oprawy.kanałowa.standard)}</td></tr>
          <tr><td>Kanałowa pozostałe kolory</td><td>${legendPLN(oprawy.kanałowa.pozostale)}</td></tr>
          <tr><td>Kanałowa bez napisu</td><td>${legendPLN(oprawy.kanałowa.bezNapisu)}</td></tr>
          <tr><td>Kanałowa własna okładka</td><td>${legendPLN(oprawy.kanałowa.wkarta)}</td></tr>
          <tr><td>Zaciskowa miękka</td><td>${legendPLN(oprawy.zaciskowa.miękka)}</td></tr>
          <tr><td>Biała – zszywka THERMO</td><td>${legendPLN(oprawy.zaciskowa.thermoBiala)}</td></tr>
          <tr><td>Skoroszyt + zszywanie</td><td>${legendPLN(oprawy.zaciskowa.skoroszytZszywanie)}</td></tr>
        </table>
        <div style="margin-top:8px;">Dopłata za każdy dodatkowy 1 cm powyżej 5 cm: ${legendPLN(oprawy.zbijana.extraPerCmPrintedHere)} (drukowane u nas) / ${legendPLN(oprawy.zbijana.extraPerCmClientSupplied)} (dostarczone przez klienta).</div>
      `;

      if (activeTab === "bindowanie") {
        legend.innerHTML = `
          ${bindowanieBlock}
        `;
        return;
      }

      if (activeTab === "oprawy") {
        legend.innerHTML = `
          ${oprawyBlock}
        `;
        return;
      }

      if (activeTab === "introligatornia") {
        legend.innerHTML = `
          ${introTable}
        `;
        return;
      }

      if (activeTab === "foliowanie") {
        const foliowanieTiers = getFoliowanieTiers();
        const foliowanieRows = foliowanieTiers
          .map((tier, index) => {
            const from = index === 0 ? 1 : foliowanieTiers[index - 1].qty + 1;
            const range = from === tier.qty ? `${tier.qty} szt` : `${from}-${tier.qty} szt`;
            return `<tr><td>${range}</td><td>${formatPLN(tier.unitPrice)}</td></tr>`;
          })
          .join("");

        const foliowanieTable =
          foliowanieTiers.length > 0
            ? `<table><tr><th>Nakład</th><th>Cena / szt.</th></tr>${foliowanieRows}</table>`
            : `<p class="legend-subtitle">Brak zdefiniowanych przedziałów — ceny ustaw w panelu Ustawienia.</p>`;

        legend.innerHTML = `
          <div class="legend-head">
            <div>
              <h4>Foliowanie (cena / szt. wg przedziału ilości)</h4>
              <p class="legend-subtitle">Cena za sztukę zależy od całkowitej ilości w zamówieniu.</p>
            </div>
          </div>
          ${foliowanieTable}
        `;
        return;
      }

      legend.innerHTML = `
        ${lamTables}
      `;
    };

    ensureLegend("laminowanie");

    const getActiveTab = (): string =>
      tabBtns.find((b) => b.classList.contains("active"))?.dataset.tab ?? "laminowanie";

    tabBtns.forEach((btn) => {
      btn.onclick = () => {
        const targetTab = btn.dataset.tab;
        tabBtns.forEach((b) => {
          b.classList.remove("active");
          b.style.borderBottom = "3px solid transparent";
        });
        btn.classList.add("active");
        btn.style.borderBottom = "3px solid #2B8A3E";

        tabContents.forEach((content) => {
          content.style.display = content.id === `tab-${targetTab}` ? "block" : "none";
        });

        clearCalcBreakdown();
        ensureLegend(targetTab ?? "laminowanie");
        // Przełączenie zakładki samo w sobie nigdy nie wywoływało przeliczenia
        // (ani ghost-hintów spoczynkowych) — tylko autoCalc po pierwszym
        // input/change w POPRZEDNIO aktywnej zakładce to robiło. Nowa
        // zakładka wisiała bez hinta aż do pierwszego wpisania czegokolwiek.
        // recalcAll() jest zdefiniowane niżej w tej samej funkcji — domknięcie
        // referencji działa, bo to wywołanie uruchamia się dopiero przy
        // kliknięciu, długo po przypisaniu stałej.
        recalcAll();
      };
    });

    const formatSelect = container.querySelector("#lam-format") as HTMLSelectElement;

    const populateLamFormatSelect = () => {
      const previouslySelected = formatSelect.value;
      const materials = getLaminowanieFormats();
      formatSelect.innerHTML =
        `<option value="" disabled${previouslySelected ? "" : " selected"}>— wybierz format —</option>` +
        materials
          .map(
            (m) =>
              `<option value="${escapeHtml(m.id)}">${escapeHtml(normalizePolishText(m.name))}</option>`
          )
          .join("");
      if (previouslySelected && materials.some((m) => m.id === previouslySelected)) {
        formatSelect.value = previouslySelected;
      }
    };
    populateLamFormatSelect();

    const qtyInput = container.querySelector("#lam-qty") as HTMLInputElement;
    const addToCartBtn = container.querySelector("#lam-add-to-cart") as HTMLButtonElement;
    const lamSurchargesBox = document.createElement("div");
    lamSurchargesBox.id = "lam-surcharges";
    mountInOptionsRegion(
      lamSurchargesBox,
      addToCartBtn.closest(".tab-content") ?? container,
      addToCartBtn
    );
    const renderLamSurcharges = (): void => {
      lamSurchargesBox.innerHTML = renderSurchargeCheckboxesHtml("laminowanie", "lam-");
    };
    renderLamSurcharges();
    const lamFormatHint = container.querySelector("#lam-format-hint") as HTMLElement | null;
    const lamQtyHint = container.querySelector("#lam-qty-hint") as HTMLElement | null;
    const resultDisplay = container.querySelector("#lamResult") as HTMLElement;
    const totalPriceSpan = container.querySelector("#lam-total-price") as HTMLElement;
    const lamTierHint = container.querySelector("#lamTierHint") as HTMLElement;
    const lamBreakdownBox = container.querySelector("#lamBreakdown") as HTMLElement;
    const lamBreakdownLines = container.querySelector("#lamBreakdownLines") as HTMLElement;

    let currentResult: any = null;
    let currentOptions: any = null;
    let lamBlockedHints: (HTMLElement | null)[] = [];

    const performCalculation = () => {
      const qty = parseInt(qtyInput.value);
      if (isNaN(qty) || qty <= 0) {
        if (totalPriceSpan) totalPriceSpan.innerText = "0.00 zł";
        setFieldHint(lamQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        lamBlockedHints = [lamQtyHint];
        clearCalcBreakdown();
        return;
      }
      setFieldHint(lamQtyHint, null);
      if (!formatSelect.value) {
        if (totalPriceSpan) totalPriceSpan.innerText = "0.00 zł";
        setFieldHint(lamFormatHint, "Wybierz format, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        lamBlockedHints = [lamFormatHint];
        return;
      }
      setFieldHint(lamFormatHint, null);

      const formatLabel =
        getLaminowanieFormats().find((m) => m.id === formatSelect.value)?.name ??
        formatSelect.value;

      currentOptions = {
        format: formatSelect.value,
        formatLabel,
        qty: qty,
        express: ctx.expressMode,
        checkedSurchargeIds: collectCheckedSurchargeIds(lamSurchargesBox),
      };

      const result = quoteLaminowanie(currentOptions);
      currentResult = result;

      totalPriceSpan.innerText = formatPLN(result.totalPrice);
      const unitPrice = result.totalPrice / qty;
      const unitPriceSpan = container.querySelector("#lam-unit-price") as HTMLElement;
      if (unitPriceSpan) {
        unitPriceSpan.innerText = legendPLN(unitPrice);
      }
      if (lamTierHint) {
        lamTierHint.textContent = `${qty} szt, format: ${formatLabel} → ${legendPLN(unitPrice)} zł/szt${ctx.expressMode ? ` × ${(1 + resolveExpressRate(0.2)).toFixed(2)} (EXPRESS)` : ""}`;
      }

      // Add breakdown section for laminowanie
      if (lamBreakdownBox && lamBreakdownLines) {
        const breakdown: BreakdownRow[] = [
          { label: "Parametry", value: `${qty} szt, format ${formatLabel}` },
          { label: "Cena z tabeli", value: formatPLN(result.tierPrice) },
          { label: "Cena bazowa", value: formatPLN(result.basePrice) },
        ];

        if (result.appliedModifiers && result.appliedModifiers.length > 0) {
          result.appliedModifiers.forEach((mod) => {
            if (mod === "express") {
              const expressAmount = parseFloat(
                (result.basePrice * resolveExpressRate(0.2)).toFixed(2)
              );
              breakdown.push({
                label: "EXPRESS",
                value: `${formatExpressPercent()}% × ${formatPLN(result.basePrice)} = ${formatPLN(expressAmount)}`,
              });
            }
          });
        }

        breakdown.push({ label: "Razem", value: formatPLN(result.totalPrice), separatorTop: true });
        renderBreakdownRows(lamBreakdownLines, breakdown);
        lamBreakdownBox.style.display = "block";
      }

      if (resultDisplay) resultDisplay.style.display = "block";
      const lamIsValid = result.totalPrice > 0;
      // D-242: minimum liczone od ceny samej usługi (basePrice = próg × ilość, przed EXPRESS i dopłatami).
      const lamMinimum = applyPriceMinimumGuard({
        categoryId: "laminowanie",
        servicePrice: result.basePrice,
        valid: lamIsValid,
        scope: resultDisplay,
        host: resultDisplay,
        button: addToCartBtn,
      });
      setFieldHint(
        lamFormatHint,
        lamIsValid ? null : "Brak ceny dla tej kombinacji — skontaktuj się z nami."
      );
      lamBlockedHints = !lamIsValid
        ? [lamFormatHint]
        : lamMinimum.blocked
          ? [lamMinimum.notice]
          : [];
      if (resultDisplay)
        updateSurchargeSummary(
          resultDisplay,
          resultDisplay,
          lamIsValid
            ? formatCheckedSurchargeSummary("laminowanie", currentOptions.checkedSurchargeIds ?? [])
            : []
        );

      ctx.updateLastCalculated(result.totalPrice, "Introligatornia - laminowanie");
    };

    addToCartBtn.onclick = () => {
      if (isButtonGuardDisabled(addToCartBtn)) {
        flashFieldHints(lamBlockedHints);
        return;
      }
      if (currentResult && currentOptions) {
        const expressLabel = currentOptions.express ? ", EXPRESS" : "";
        const surchargeNames = formatCheckedSurchargeNames(
          "laminowanie",
          currentOptions.checkedSurchargeIds ?? []
        );
        const surchargeLabel = surchargeNames ? `, ${surchargeNames}` : "";

        ctx.cart.addItem(
          {
            id: `laminowanie-${Date.now()}`,
            category: "Introligatornia",
            name: `Laminowanie ${currentOptions.formatLabel ?? currentOptions.format}`,
            quantity: currentOptions.qty,
            unit: "szt",
            unitPrice: currentResult.totalPrice / currentOptions.qty,
            isExpress: currentOptions.express,
            totalPrice: currentResult.totalPrice,
            optionsHint: `${currentOptions.qty} szt, Format ${currentOptions.formatLabel ?? currentOptions.format}${expressLabel}${surchargeLabel}`,
            payload: currentResult,
          },
          { categoryId: "laminowanie", servicePrice: currentResult.basePrice }
        );

        currentResult = null;
        currentOptions = null;
        updatePriceMinimumNotice(resultDisplay, resultDisplay, null);
        if (resultDisplay) resultDisplay.style.display = "none";
        if (lamBreakdownBox) lamBreakdownBox.style.display = "none";
        setFieldHint(lamQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        setButtonGuarded(addToCartBtn, false);
        lamBlockedHints = [lamQtyHint];
        clearCalcBreakdown();
        container.dispatchEvent(new CustomEvent("view:reset"));
      }
    };

    const bindTypeChecks = Array.from(
      container.querySelectorAll<HTMLInputElement>(".bind-type-check")
    );
    const bindColorChecks = Array.from(
      container.querySelectorAll<HTMLInputElement>(".bind-color-check")
    );
    const bindQty = container.querySelector("#bind-qty") as HTMLInputElement | null;
    const bindPages = container.querySelector("#bind-pages") as HTMLInputElement | null;
    const bindAddBtn = container.querySelector("#bind-add-to-cart") as HTMLButtonElement | null;
    const bindTypeHint = container.querySelector("#bind-type-hint") as HTMLElement | null;
    const bindColorHint = container.querySelector("#bind-color-hint") as HTMLElement | null;
    const bindQtyHint = container.querySelector("#bind-qty-hint") as HTMLElement | null;
    const bindResult = container.querySelector("#bindResult") as HTMLElement | null;
    const bindUnitPrice = container.querySelector("#bind-unit-price") as HTMLElement | null;
    const bindTotalPrice = container.querySelector("#bind-total-price") as HTMLElement | null;
    const bindTierHint = container.querySelector("#bindTierHint") as HTMLElement | null;
    const bindBreakdown = container.querySelector("#bindBreakdown") as HTMLElement | null;
    const bindBreakdownLines = container.querySelector("#bindBreakdownLines") as HTMLElement | null;
    // D-243: Bindowanie nie miało kart dopłat globalnych kategorii „laminowanie".
    const bindSurchargesBox = document.createElement("div");
    bindSurchargesBox.id = "bind-surcharges";
    if (bindAddBtn) {
      mountInOptionsRegion(
        bindSurchargesBox,
        bindAddBtn.closest(".tab-content") ?? container,
        bindAddBtn
      );
    }
    const renderBindSurcharges = (): void => {
      bindSurchargesBox.innerHTML = renderSurchargeCheckboxesHtml("laminowanie", "bind-");
    };
    renderBindSurcharges();
    let bindSurchargeNames = "";

    const enforceSingleChoice = (checks: HTMLInputElement[]) => {
      checks.forEach((check) => {
        check.addEventListener("change", () => {
          if (!check.checked) {
            check.checked = true;
            return;
          }
          checks.forEach((other) => {
            if (other !== check) other.checked = false;
          });
        });
      });
    };

    enforceSingleChoice(bindTypeChecks);
    enforceSingleChoice(bindColorChecks);

    let bindState: {
      type: "plastik" | "metal";
      subtype: "spirala" | "listwa";
      color: "czarny" | "biały";
      qty: number;
      pages: number;
      unitPrice: number;
      total: number;
    } | null = null;
    let bindBlockedHints: (HTMLElement | null)[] = [];
    // Cena samej usługi (przed EXPRESS i dopłatami) zapamiętana z obliczenia — dla bramki minimum.
    let bindServicePrice = 0;

    const recalcBind = () => {
      if (!bindQty || !bindPages) return;

      const selectedType = bindTypeChecks.find((c) => c.checked);
      const selectedColor = bindColorChecks.find((c) => c.checked);
      if (!selectedType || !selectedColor) {
        if (bindResult) bindResult.style.display = "none";
        setFieldHint(bindTypeHint, selectedType ? null : "Wybierz typ bindowania.");
        setFieldHint(bindColorHint, selectedColor ? null : "Wybierz kolor.");
        if (bindAddBtn) setButtonGuarded(bindAddBtn, false);
        updatePriceMinimumNotice(bindResult ?? bindQty, bindResult, null);
        bindBlockedHints = [bindTypeHint, bindColorHint];
        clearCalcBreakdown();
        return;
      }
      setFieldHint(bindTypeHint, null);
      setFieldHint(bindColorHint, null);
      // Pusta, 0 lub ujemna ilość = brak ceny (nie liczymy jako 1).
      if (!(parseInt(bindQty.value, 10) >= 1)) {
        if (bindResult) bindResult.style.display = "none";
        setFieldHint(bindQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        if (bindAddBtn) setButtonGuarded(bindAddBtn, false);
        updatePriceMinimumNotice(bindResult ?? bindQty, bindResult, null);
        bindBlockedHints = [bindQtyHint];
        clearCalcBreakdown();
        return;
      }
      setFieldHint(bindQtyHint, null);

      const type = (selectedType.dataset.type === "metal" ? "metal" : "plastik") as
        | "plastik"
        | "metal";
      const subtype = (selectedType.dataset.subtype === "listwa" ? "listwa" : "spirala") as
        | "spirala"
        | "listwa";
      const color = (selectedColor.value === "biały" ? "biały" : "czarny") as "czarny" | "biały";
      const qty = parseInt(bindQty.value, 10);
      const pages = parseInt(bindPages.value, 10) || 1;
      const unitPrice = getBindingUnitPrice(type, subtype, qty, pages);
      const expressFactor = ctx.expressMode ? 1 + resolveExpressRate(0.2) : 1;
      const bindBaseWithExpress = parseFloat((unitPrice * qty * expressFactor).toFixed(2));
      const bindCheckedSurchargeIds = collectCheckedSurchargeIds(bindSurchargesBox);
      const total = parseFloat(
        applySurcharges(
          "laminowanie",
          bindBaseWithExpress,
          bindCheckedSurchargeIds,
          ctx.expressMode
        ).toFixed(2)
      );
      bindSurchargeNames = formatCheckedSurchargeNames("laminowanie", bindCheckedSurchargeIds);

      bindState = { type, subtype, color, qty, pages, unitPrice, total };
      if (bindUnitPrice) bindUnitPrice.innerText = legendPLN(unitPrice * expressFactor);
      if (bindTotalPrice) bindTotalPrice.innerText = legendPLN(total);
      if (bindTierHint)
        bindTierHint.innerText = `Liczone: ${qty} szt. × ${legendPLN(unitPrice)}${ctx.expressMode ? ` + EXPRESS ${formatExpressPercent()}%` : ""}.`;
      if (bindResult) bindResult.style.display = "block";
      // D-102: brak ceny bazowej blokuje pozycję — dopłata nie może jej „uratować".
      const bindIsValid = bindBaseWithExpress > 0 && total > 0;
      // D-242: minimum od ceny samej usługi — bez EXPRESS i dopłat globalnych.
      bindServicePrice = parseFloat((unitPrice * qty).toFixed(2));
      const bindMinimum = applyPriceMinimumGuard({
        categoryId: "laminowanie",
        servicePrice: bindServicePrice,
        valid: bindIsValid,
        scope: bindResult ?? bindQty,
        host: bindResult,
        button: bindAddBtn,
      });
      setFieldHint(
        bindQtyHint,
        bindIsValid ? null : "Brak ceny dla tej kombinacji — skontaktuj się z nami."
      );
      bindBlockedHints = !bindIsValid
        ? [bindQtyHint]
        : bindMinimum.blocked
          ? [bindMinimum.notice]
          : [];

      if (!bindIsValid) {
        // D-231: brak ceny — bez rozbicia z „0,00 zł".
        clearCalcBreakdown();
        if (bindBreakdown) bindBreakdown.style.display = "none";
        return;
      }
      renderCalcBreakdown("Bindowanie", [
        `Typ: ${type} / ${subtype}`,
        `Kolor: ${color}`,
        `Ilość: ${qty} szt`,
        `Kartki: ${pages}`,
        `Cena jednostkowa: ${legendPLN(unitPrice)}`,
        ctx.expressMode ? `EXPRESS: +${formatExpressPercent()}%` : "EXPRESS: nie",
        `Cena końcowa: ${formatPLN(total)}`,
      ]);

      // Add breakdown section for bindowanie
      if (bindBreakdown && bindBreakdownLines) {
        const baseTotal = parseFloat((unitPrice * qty).toFixed(2));
        const breakdown: BreakdownRow[] = [
          {
            label: "Parametry",
            value: `${qty} szt, ${type} ${subtype}, kolor: ${color}, ${pages} kartek`,
          },
          { label: "Cena jednostkowa", value: legendPLN(unitPrice) },
          {
            label: "Cena bazowa",
            value: `${qty} × ${legendPLN(unitPrice)} = ${formatPLN(baseTotal)}`,
          },
        ];

        if (ctx.expressMode) {
          const expressAmount = parseFloat((baseTotal * resolveExpressRate(0.2)).toFixed(2));
          breakdown.push({
            label: "EXPRESS",
            value: `${formatExpressPercent()}% × ${formatPLN(baseTotal)} = ${formatPLN(expressAmount)}`,
          });
        }

        breakdown.push({ label: "Razem", value: formatPLN(total), separatorTop: true });
        renderBreakdownRows(bindBreakdownLines, breakdown);
        bindBreakdown.style.display = "block";
      }
      if (bindResult)
        updateSurchargeSummary(
          bindResult,
          bindResult,
          formatCheckedSurchargeSummary("laminowanie", bindCheckedSurchargeIds)
        );

      ctx.updateLastCalculated(total, "Bindowanie");
    };

    bindAddBtn?.addEventListener("click", () => {
      if (bindAddBtn && isButtonGuardDisabled(bindAddBtn)) {
        flashFieldHints(bindBlockedHints);
        return;
      }
      if (!bindState) return;

      ctx.cart.addItem(
        {
          id: `bindowanie-${Date.now()}`,
          category: "Introligatornia",
          name: `Bindowanie ${bindState.type === "plastik" ? "plastik" : "metal"} ${bindState.subtype}`,
          quantity: bindState.qty,
          unit: "szt",
          unitPrice: bindState.total / bindState.qty,
          isExpress: ctx.expressMode,
          totalPrice: bindState.total,
          optionsHint: `${bindState.qty} szt., ${bindState.pages} kartek, ${bindState.type}/${bindState.subtype}, kolor: ${bindState.color}${bindSurchargeNames ? `, ${bindSurchargeNames}` : ""}`,
          payload: bindState,
        },
        { categoryId: "laminowanie", servicePrice: bindServicePrice }
      );

      bindState = null;
      updatePriceMinimumNotice(bindResult ?? container, bindResult, null);
      if (bindAddBtn) setButtonGuarded(bindAddBtn, false);
      setFieldHint(bindQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
      bindBlockedHints = [bindQtyHint];
      if (bindResult) bindResult.style.display = "none";
      if (bindBreakdown) bindBreakdown.style.display = "none";
      clearCalcBreakdown();
      container.dispatchEvent(new CustomEvent("view:reset"));
    });

    const oprType = container.querySelector("#opr-type") as HTMLSelectElement | null;
    const oprFormat = container.querySelector("#opr-format") as HTMLSelectElement | null;
    const oprPages = container.querySelector("#opr-pages") as HTMLInputElement | null;
    const oprDocSource = container.querySelector("#opr-doc-source") as HTMLSelectElement | null;
    const oprQty = container.querySelector("#opr-qty") as HTMLInputElement | null;
    const oprGrzbietColor = container.querySelector(
      "#opr-grzbiet-color"
    ) as HTMLSelectElement | null;
    const oprZaciskColor = container.querySelector("#opr-zacisk-color") as HTMLSelectElement | null;
    const oprColor = container.querySelector("#opr-color") as HTMLSelectElement | null;
    const oprCustomColor = container.querySelector("#opr-custom-color") as HTMLInputElement | null;
    const oprGrzbietColorRow = container.querySelector(
      "#opr-grzbiet-color-row"
    ) as HTMLElement | null;
    const oprZaciskColorRow = container.querySelector(
      "#opr-zacisk-color-row"
    ) as HTMLElement | null;
    const oprColorRow = container.querySelector("#opr-color-row") as HTMLElement | null;
    const oprCustomColorRow = container.querySelector(
      "#opr-custom-color-row"
    ) as HTMLElement | null;
    const oprFormatRow = container.querySelector("#opr-format-row") as HTMLElement | null;
    const oprPagesRow = container.querySelector("#opr-pages-row") as HTMLElement | null;
    const oprThicknessRow = container.querySelector("#opr-thickness-row") as HTMLElement | null;
    const oprThicknessCm = container.querySelector("#opr-thickness-cm") as HTMLInputElement | null;
    const oprAddBtn = container.querySelector("#opr-add-to-cart") as HTMLButtonElement | null;
    // D-243: Oprawy nie miały kart dopłat globalnych kategorii „laminowanie".
    const oprSurchargesBox = document.createElement("div");
    oprSurchargesBox.id = "opr-surcharges";
    if (oprAddBtn) {
      mountInOptionsRegion(
        oprSurchargesBox,
        oprAddBtn.closest(".tab-content") ?? container,
        oprAddBtn
      );
    }
    const renderOprSurcharges = (): void => {
      oprSurchargesBox.innerHTML = renderSurchargeCheckboxesHtml("laminowanie", "opr-");
    };
    renderOprSurcharges();
    let oprSurchargeNames = "";
    const oprTypeHint = container.querySelector("#opr-type-hint") as HTMLElement | null;
    const oprQtyHint = container.querySelector("#opr-qty-hint") as HTMLElement | null;
    const oprResult = container.querySelector("#oprResult") as HTMLElement | null;
    const oprUnitPrice = container.querySelector("#opr-unit-price") as HTMLElement | null;
    const oprTotalPrice = container.querySelector("#opr-total-price") as HTMLElement | null;
    const oprTierHint = container.querySelector("#oprTierHint") as HTMLElement | null;
    const oprExpressHint = container.querySelector("#opr-express-hint") as HTMLElement | null;
    const oprBreakdown = container.querySelector("#oprBreakdown") as HTMLElement | null;
    const oprBreakdownLines = container.querySelector("#oprBreakdownLines") as HTMLElement | null;
    const oprRozszycieRow = container.querySelector("#opr-rozszycie-row") as HTMLElement | null;
    const oprHardUnbindCheck = container.querySelector(
      "#opr-hard-unbind-check"
    ) as HTMLInputElement | null;
    const oprHardUnbindPrice = container.querySelector(
      "#opr-hard-unbind-price"
    ) as HTMLInputElement | null;
    const oprHardResewCheck = container.querySelector(
      "#opr-hard-resew-check"
    ) as HTMLInputElement | null;
    const oprHardResewPrice = container.querySelector(
      "#opr-hard-resew-price"
    ) as HTMLInputElement | null;
    const oprCdCheck = container.querySelector("#opr-cd-check") as HTMLInputElement | null;
    const oprCdLabel = container.querySelector("#opr-cd-label") as HTMLElement | null;
    const oprDocSourceRow = container.querySelector("#opr-doc-source-row") as HTMLElement | null;
    const oprZbijaneInfoWrap = container.querySelector(
      "#opr-zbijane-info-wrap"
    ) as HTMLElement | null;
    const oprZbPriceZbijaneUs = container.querySelector(
      "#opr-zb-price-zbijane-us"
    ) as HTMLElement | null;
    const oprZbPriceZbijaneClient = container.querySelector(
      "#opr-zb-price-zbijane-client"
    ) as HTMLElement | null;
    const oprZbPriceSkrecaneUs = container.querySelector(
      "#opr-zb-price-skrecane-us"
    ) as HTMLElement | null;
    const oprZbPriceSkrecaneClient = container.querySelector(
      "#opr-zb-price-skrecane-client"
    ) as HTMLElement | null;

    if (oprCdLabel) {
      oprCdLabel.innerText = `Dodaj (+${legendPLN(getCurrentOprawyCdPrice())})`;
    }

    if (oprHardUnbindPrice) {
      oprHardUnbindPrice.value = getOprawaTwardaRozszycie().toString();
    }

    if (oprHardResewPrice) {
      oprHardResewPrice.value = getOprawaTwardaPonowneZszycie().toString();
    }

    const oprawyPricesForTable = getOprawyPrices();
    if (oprZbPriceZbijaneUs) {
      oprZbPriceZbijaneUs.innerText = legendPLN(oprawyPricesForTable.zbijana.zbijanePrintedHere);
    }

    if (oprZbPriceZbijaneClient) {
      oprZbPriceZbijaneClient.innerText = legendPLN(
        oprawyPricesForTable.zbijana.zbijaneClientSupplied
      );
    }

    if (oprZbPriceSkrecaneUs) {
      oprZbPriceSkrecaneUs.innerText = legendPLN(oprawyPricesForTable.zbijana.skrecanePrintedHere);
    }

    if (oprZbPriceSkrecaneClient) {
      oprZbPriceSkrecaneClient.innerText = legendPLN(
        oprawyPricesForTable.zbijana.skrecaneClientSupplied
      );
    }

    let oprState: {
      type:
        | "grzbietowa"
        | "kanałowa"
        | "zaciskowa"
        | "thermo"
        | "skoroszyt"
        | "zbijana"
        | "skrecana";
      format: "A4" | "A3";
      pages: number;
      qty: number;
      color: string;
      customColor?: string;
      thicknessCm?: number;
      extraCmUnits?: number;
      extraThicknessPrice?: number;
      unitPrice: number;
      total: number;
      hardUnbind: boolean;
      hardUnbindPrice: number;
      hardResew: boolean;
      hardResewPrice: number;
      cdBurn: boolean;
      cdPrice: number;
      grzbietColor?: "czarna" | "biała";
      zaciskColor?: "czarny" | "biały";
      docSource?: "printed-here" | "client-supplied";
    } | null = null;

    const syncOprCustomColorRow = () => {
      if (!oprColor || !oprCustomColorRow) return;
      const noColorVariants = ["bezNapisu", "wkarta"];
      oprCustomColorRow.style.display =
        !noColorVariants.includes(oprColor.value) && oprColor.value === "pozostale" ? "" : "none";
    };

    const parseHardCoverServicePrice = (
      value: string | undefined | null,
      fallback: number
    ): number => {
      const parsed = parseFloat((value ?? "").replace(",", ".").trim());
      const candidate = Number.isFinite(parsed) ? parsed : fallback;
      const clamped = Math.min(40, Math.max(25, candidate));
      return parseFloat(clamped.toFixed(2));
    };

    const syncOprRows = () => {
      if (
        !oprType ||
        !oprColorRow ||
        !oprFormatRow ||
        !oprPagesRow ||
        !oprCustomColorRow ||
        !oprGrzbietColorRow ||
        !oprZaciskColorRow ||
        !oprThicknessRow
      )
        return;
      const type = oprType.value;

      const hardCoverOnly = type === "kanałowa";
      if (oprHardUnbindCheck) {
        if (!hardCoverOnly) oprHardUnbindCheck.checked = false;
        oprHardUnbindCheck.disabled =
          !hardCoverOnly || isStoredPriceTombstoned("laminowanie-oprawa-twarda-rozszycie");
      }
      if (oprHardResewCheck) {
        if (!hardCoverOnly) oprHardResewCheck.checked = false;
        oprHardResewCheck.disabled =
          !hardCoverOnly || isStoredPriceTombstoned("laminowanie-oprawa-twarda-ponowne-zszycie");
      }
      if (oprHardUnbindPrice) {
        if (!hardCoverOnly) oprHardUnbindPrice.value = getOprawaTwardaRozszycie().toString();
        oprHardUnbindPrice.disabled = !hardCoverOnly;
      }
      if (oprHardResewPrice) {
        if (!hardCoverOnly) oprHardResewPrice.value = getOprawaTwardaPonowneZszycie().toString();
        oprHardResewPrice.disabled = !hardCoverOnly;
      }

      if (type === "grzbietowa") {
        oprFormatRow.style.display = "";
        oprPagesRow.style.display = "";
        oprGrzbietColorRow.style.display = "";
        oprZaciskColorRow.style.display = "none";
        if (oprDocSourceRow) oprDocSourceRow.style.display = "none";
        if (oprZbijaneInfoWrap) oprZbijaneInfoWrap.style.display = "none";
        oprColorRow.style.display = "none";
        oprCustomColorRow.style.display = "none";
        oprThicknessRow.style.display = "none";
        if (oprRozszycieRow) oprRozszycieRow.style.display = "none";
      } else if (type === "kanałowa") {
        oprFormatRow.style.display = "none";
        oprPagesRow.style.display = "none";
        oprGrzbietColorRow.style.display = "none";
        oprZaciskColorRow.style.display = "none";
        if (oprDocSourceRow) oprDocSourceRow.style.display = "none";
        if (oprZbijaneInfoWrap) oprZbijaneInfoWrap.style.display = "none";
        oprThicknessRow.style.display = "none";
        oprColorRow.style.display = "";
        syncOprCustomColorRow();
        if (oprRozszycieRow) oprRozszycieRow.style.display = "";
      } else if (type === "zaciskowa") {
        oprFormatRow.style.display = "none";
        oprPagesRow.style.display = "none";
        oprGrzbietColorRow.style.display = "none";
        oprZaciskColorRow.style.display = "";
        if (oprDocSourceRow) oprDocSourceRow.style.display = "none";
        if (oprZbijaneInfoWrap) oprZbijaneInfoWrap.style.display = "none";
        oprThicknessRow.style.display = "none";
        oprColorRow.style.display = "none";
        oprCustomColorRow.style.display = "none";
        if (oprRozszycieRow) oprRozszycieRow.style.display = "none";
      } else if (type === "thermo" || type === "skoroszyt") {
        oprFormatRow.style.display = "none";
        oprPagesRow.style.display = "none";
        oprGrzbietColorRow.style.display = "none";
        oprZaciskColorRow.style.display = "none";
        if (oprDocSourceRow) oprDocSourceRow.style.display = "none";
        if (oprZbijaneInfoWrap) oprZbijaneInfoWrap.style.display = "none";
        oprThicknessRow.style.display = "none";
        oprColorRow.style.display = "none";
        oprCustomColorRow.style.display = "none";
        if (oprRozszycieRow) oprRozszycieRow.style.display = "none";
      } else {
        oprFormatRow.style.display = "none";
        oprPagesRow.style.display = "none";
        oprGrzbietColorRow.style.display = "none";
        oprZaciskColorRow.style.display = "none";
        if (oprDocSourceRow) oprDocSourceRow.style.display = "";
        if (oprZbijaneInfoWrap) oprZbijaneInfoWrap.style.display = "";
        oprThicknessRow.style.display = "";
        oprColorRow.style.display = "none";
        oprCustomColorRow.style.display = "none";
        if (oprRozszycieRow) oprRozszycieRow.style.display = "none";
      }
    };

    oprType?.addEventListener("change", syncOprRows);
    oprColor?.addEventListener("change", syncOprCustomColorRow);
    syncOprRows();

    let oprBlockedHints: (HTMLElement | null)[] = [];
    // Cena pozycji przed EXPRESS i dopłatami globalnymi, zapamiętana z obliczenia — dla bramki minimum.
    let oprServicePrice = 0;

    const recalcOpr = () => {
      if (!oprType || !oprFormat || !oprPages || !oprQty || !oprColor) return;
      if (!oprType.value) {
        if (oprResult) oprResult.style.display = "none";
        setFieldHint(oprTypeHint, "Wybierz typ oprawy, aby zobaczyć cenę.");
        if (oprAddBtn) setButtonGuarded(oprAddBtn, false);
        updatePriceMinimumNotice(oprResult ?? oprQty, oprResult, null);
        oprBlockedHints = [oprTypeHint];
        clearCalcBreakdown();
        return;
      }
      setFieldHint(oprTypeHint, null);
      // Pusta, 0 lub ujemna ilość = brak ceny (nie liczymy jako 1).
      if (!(parseInt(oprQty.value, 10) >= 1)) {
        if (oprResult) oprResult.style.display = "none";
        setFieldHint(oprQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        if (oprAddBtn) setButtonGuarded(oprAddBtn, false);
        updatePriceMinimumNotice(oprResult ?? oprQty, oprResult, null);
        oprBlockedHints = [oprQtyHint];
        clearCalcBreakdown();
        return;
      }
      setFieldHint(oprQtyHint, null);
      const type = (
        oprType.value === "kanałowa" ||
        oprType.value === "zaciskowa" ||
        oprType.value === "thermo" ||
        oprType.value === "skoroszyt" ||
        oprType.value === "zbijana" ||
        oprType.value === "skrecana"
          ? oprType.value
          : "grzbietowa"
      ) as
        | "grzbietowa"
        | "kanałowa"
        | "zaciskowa"
        | "thermo"
        | "skoroszyt"
        | "zbijana"
        | "skrecana";
      const format = (oprFormat.value === "A3" ? "A3" : "A4") as "A4" | "A3";
      const pages = parseInt(oprPages.value, 10) || 1;
      const qty = parseInt(oprQty.value, 10);
      const color = oprColor.value;
      const grzbietColor = (oprGrzbietColor?.value === "biała" ? "biała" : "czarna") as
        | "czarna"
        | "biała";
      const zaciskColor = (oprZaciskColor?.value === "biały" ? "biały" : "czarny") as
        | "czarny"
        | "biały";
      const customColor = color === "pozostale" ? oprCustomColor?.value?.trim() || "" : "";
      let unitPrice = getOprUnitPrice(type, format, pages, color);
      const currentCdPrice = getCurrentOprawyCdPrice();
      if (oprCdLabel) {
        oprCdLabel.innerText = `Dodaj (+${legendPLN(currentCdPrice)})`;
      }

      const docSource = (
        oprDocSource?.value === "client-supplied" ? "client-supplied" : "printed-here"
      ) as "printed-here" | "client-supplied";

      const oprawyPrices = getOprawyPrices();

      if (type === "zbijana" || type === "skrecana") {
        unitPrice =
          docSource === "client-supplied"
            ? type === "skrecana"
              ? oprawyPrices.zbijana.skrecaneClientSupplied
              : oprawyPrices.zbijana.zbijaneClientSupplied
            : type === "skrecana"
              ? oprawyPrices.zbijana.skrecanePrintedHere
              : oprawyPrices.zbijana.zbijanePrintedHere;
      }

      const thicknessCmRaw = parseFloat((oprThicknessCm?.value ?? "").replace(",", "."));
      const thicknessCm =
        Number.isFinite(thicknessCmRaw) && thicknessCmRaw > 0 ? thicknessCmRaw : 5;
      const extraCmUnits =
        type === "zbijana" || type === "skrecana" ? Math.max(0, Math.ceil(thicknessCm - 5)) : 0;
      const extraPerCm =
        docSource === "client-supplied"
          ? oprawyPrices.zbijana.extraPerCmClientSupplied
          : oprawyPrices.zbijana.extraPerCmPrintedHere;
      const extraThicknessPrice = parseFloat((extraCmUnits * extraPerCm).toFixed(2));

      const expressFactor = ctx.expressMode ? 1 + resolveExpressRate(0.2) : 1;
      const hardUnbind =
        type === "kanałowa" &&
        (oprHardUnbindCheck?.checked ?? false) &&
        !isStoredPriceTombstoned("laminowanie-oprawa-twarda-rozszycie");
      const hardUnbindUnitPrice = parseHardCoverServicePrice(
        oprHardUnbindPrice?.value,
        getOprawaTwardaRozszycie()
      );
      const hardUnbindPrice = hardUnbind ? hardUnbindUnitPrice : 0;
      const hardResew =
        type === "kanałowa" &&
        (oprHardResewCheck?.checked ?? false) &&
        !isStoredPriceTombstoned("laminowanie-oprawa-twarda-ponowne-zszycie");
      const hardResewUnitPrice = parseHardCoverServicePrice(
        oprHardResewPrice?.value,
        getOprawaTwardaPonowneZszycie()
      );
      const hardResewPrice = hardResew ? hardResewUnitPrice : 0;
      const cdBurn = oprCdCheck?.checked ?? false;
      const cdPrice = cdBurn ? currentCdPrice : 0;
      const oprBaseWithExpress = parseFloat(
        (
          (unitPrice * qty + extraThicknessPrice + hardUnbindPrice + hardResewPrice + cdPrice) *
          expressFactor
        ).toFixed(2)
      );
      const oprCheckedSurchargeIds = collectCheckedSurchargeIds(oprSurchargesBox);
      const total = parseFloat(
        applySurcharges(
          "laminowanie",
          oprBaseWithExpress,
          oprCheckedSurchargeIds,
          ctx.expressMode
        ).toFixed(2)
      );
      oprSurchargeNames = formatCheckedSurchargeNames("laminowanie", oprCheckedSurchargeIds);

      oprState = {
        type,
        format,
        pages,
        qty,
        color,
        customColor,
        thicknessCm,
        extraCmUnits,
        extraThicknessPrice,
        unitPrice,
        total,
        hardUnbind,
        hardUnbindPrice,
        hardResew,
        hardResewPrice,
        cdBurn,
        cdPrice,
        grzbietColor,
        zaciskColor,
        docSource,
      };
      if (oprUnitPrice) oprUnitPrice.innerText = legendPLN(unitPrice * expressFactor);
      if (oprTotalPrice) oprTotalPrice.innerText = legendPLN(total);
      if (oprTierHint) {
        const extras: string[] = [];
        if ((extraThicknessPrice ?? 0) > 0)
          extras.push(`dopłata grubości ${formatPLN(extraThicknessPrice)}`);
        if (hardUnbind) extras.push(`rozszycie ${formatPLN(hardUnbindPrice)}`);
        if (hardResew) extras.push(`ponowne zszycie ${formatPLN(hardResewPrice)}`);
        if (cdBurn) extras.push(`płyta ${formatPLN(cdPrice)}`);
        const extrasHint = extras.length ? ` + ${extras.join(" + ")}` : "";
        oprTierHint.innerText = `Liczone: ${qty} szt. × ${legendPLN(unitPrice)}${extrasHint}${ctx.expressMode ? ` + EXPRESS ${formatExpressPercent()}%` : ""}.`;
      }
      if (oprExpressHint) oprExpressHint.style.display = ctx.expressMode ? "block" : "none";
      if (oprResult) oprResult.style.display = "block";
      if (oprResult)
        updateSurchargeSummary(
          oprResult,
          oprResult,
          formatCheckedSurchargeSummary("laminowanie", oprCheckedSurchargeIds)
        );
      // D-231: pozycja główna (wariant oprawy) bez ceny blokuje CAŁĄ pozycję —
      // same dodatki (rozszycie, płyta…) nie mogą jej „uratować" ani dać 0 + dodatki.
      // Dopłata za grubość z ✕ stawki też blokuje całość (składnik obowiązkowy).
      const thicknessUnpriced = extraCmUnits > 0 && extraPerCm <= 0;
      const oprIsValid = oprBaseWithExpress > 0 && total > 0 && unitPrice > 0 && !thicknessUnpriced;
      // D-242: minimum od ceny całej pozycji z dodatkami, ale przed EXPRESS i dopłatami globalnymi.
      oprServicePrice = parseFloat(
        (
          unitPrice * qty +
          extraThicknessPrice +
          hardUnbindPrice +
          hardResewPrice +
          cdPrice
        ).toFixed(2)
      );
      const oprMinimum = applyPriceMinimumGuard({
        categoryId: "laminowanie",
        servicePrice: oprServicePrice,
        valid: oprIsValid,
        scope: oprResult ?? oprQty,
        host: oprResult,
        button: oprAddBtn,
      });
      setFieldHint(
        oprQtyHint,
        oprIsValid ? null : "Brak ceny dla tej kombinacji — skontaktuj się z nami."
      );
      oprBlockedHints = !oprIsValid ? [oprQtyHint] : oprMinimum.blocked ? [oprMinimum.notice] : [];
      if (!oprIsValid) {
        // D-231: brak ceny pozycji głównej — bez rozbicia z „0,00 zł".
        clearCalcBreakdown();
        if (oprBreakdown) oprBreakdown.style.display = "none";
        return;
      }

      const typeLabel = type === "skrecana" ? "skręcana" : type;
      const details: string[] = [
        `Typ: ${typeLabel}`,
        `Ilość: ${qty} szt`,
        `Cena jednostkowa: ${legendPLN(unitPrice)}`,
        ctx.expressMode ? `EXPRESS: +${formatExpressPercent()}%` : "EXPRESS: nie",
      ];

      if (type === "grzbietowa") {
        details.splice(1, 0, `Format: ${format}`, `Strony: ${pages}`, `Kolor: ${grzbietColor}`);
      }
      if (type === "zaciskowa") {
        details.splice(1, 0, `Kolor: ${zaciskColor}`);
      }
      if (type === "thermo") {
        details.splice(1, 0, "Wariant: Biała – zszywka THERMO");
      }
      if (type === "skoroszyt") {
        details.splice(1, 0, "Wariant: Skoroszyt + zszywanie");
      }
      if (type === "kanałowa") {
        details.splice(
          1,
          0,
          `Wariant: ${color === "pozostale" ? customColor || "pozostałe" : color}`
        );
      }
      if (type === "zbijana" || type === "skrecana") {
        details.splice(
          1,
          0,
          `Dokumentacja: ${docSource === "client-supplied" ? "dostarczone przez klienta" : "drukowane u nas"}`
        );
        details.push(`Grubość: ${thicknessCm.toFixed(1)} cm`);
        if (extraCmUnits > 0) {
          details.push(
            `Dopłata za dodatkowy cm: ${extraCmUnits} × ${formatPLN(extraPerCm)} = ${formatPLN(extraThicknessPrice)}`
          );
        }
      }
      if (cdBurn) {
        details.push(`Nagrywanie płyty: +${formatPLN(cdPrice)}`);
      }
      if (hardUnbind) {
        details.push(`Rozszycie: +${formatPLN(hardUnbindPrice)}`);
      }
      if (hardResew) {
        details.push(`Ponowne zszycie: +${formatPLN(hardResewPrice)}`);
      }
      details.push(`Cena końcowa: ${formatPLN(total)}`);
      renderCalcBreakdown("Oprawy", details);

      // Add breakdown section for oprawy
      if (oprBreakdown && oprBreakdownLines) {
        const breakdown: BreakdownRow[] = [
          {
            label: "Parametry",
            value: `${qty} szt, typ: ${type === "skrecana" ? "skręcana" : type}`,
          },
          { label: "Cena jednostkowa", value: legendPLN(unitPrice) },
        ];

        if (extraThicknessPrice > 0) {
          breakdown.push({
            label: "Dopłata grubości",
            value: `${extraCmUnits} cm × ${formatPLN(extraPerCm)} = ${formatPLN(extraThicknessPrice)}`,
          });
        }
        if (hardUnbind) {
          breakdown.push({ label: "Rozszycie", value: formatPLN(hardUnbindPrice) });
        }
        if (hardResew) {
          breakdown.push({ label: "Ponowne zszycie", value: formatPLN(hardResewPrice) });
        }
        if (cdBurn) {
          breakdown.push({ label: "Nagrywanie płyty", value: formatPLN(cdPrice) });
        }

        const baseWithAddons = parseFloat(
          (
            unitPrice * qty +
            extraThicknessPrice +
            hardUnbindPrice +
            hardResewPrice +
            cdPrice
          ).toFixed(2)
        );
        if (type !== "skrecana" && type !== "zbijana") {
          breakdown.push({ label: "Cena bazowa", value: formatPLN(baseWithAddons) });
        }

        if (ctx.expressMode) {
          const expressAmount = parseFloat((baseWithAddons * resolveExpressRate(0.2)).toFixed(2));
          breakdown.push({
            label: "EXPRESS",
            value: `${formatExpressPercent()}% × ${formatPLN(baseWithAddons)} = ${formatPLN(expressAmount)}`,
          });
        }

        breakdown.push({ label: "Razem", value: formatPLN(total), separatorTop: true });
        renderBreakdownRows(oprBreakdownLines, breakdown);
        oprBreakdown.style.display = "block";
      }

      ctx.updateLastCalculated(total, "Oprawy");
    };

    oprAddBtn?.addEventListener("click", () => {
      if (oprAddBtn && isButtonGuardDisabled(oprAddBtn)) {
        flashFieldHints(oprBlockedHints);
        return;
      }
      if (!oprState) return;

      const options: string[] = [];
      if (oprState.type === "grzbietowa") {
        options.push(
          `${oprState.format}, ${oprState.pages} str., kolor: ${oprState.grzbietColor ?? "czarna"}`
        );
      } else if (oprState.type === "kanałowa") {
        options.push(
          oprState.color === "bezNapisu"
            ? "bez napisu"
            : oprState.color === "wkarta"
              ? "wkarta okładka"
              : `kolor: ${oprState.color === "pozostale" ? oprState.customColor || "pozostałe" : oprState.color}`
        );
      } else if (oprState.type === "thermo") {
        options.push("Biała – zszywka THERMO");
      } else if (oprState.type === "skoroszyt") {
        options.push("Skoroszyt + zszywanie");
      } else if (oprState.type === "zbijana" || oprState.type === "skrecana") {
        const sourceLabel =
          oprState.docSource === "client-supplied"
            ? "dostarczone przez klienta"
            : "drukowane u nas";
        options.push(`${oprState.type === "skrecana" ? "skręcane" : "zbijane"}, ${sourceLabel}`);
        options.push(`grubość: ${(oprState.thicknessCm ?? 5).toFixed(1)} cm`);
        if ((oprState.extraCmUnits ?? 0) > 0) {
          options.push(`dopłata +${formatPLN(oprState.extraThicknessPrice ?? 0)}`);
        }
      } else {
        options.push(`${oprState.type}, kolor: ${oprState.zaciskColor ?? "czarny"}`);
      }

      if (oprState.type === "kanałowa" && oprState.hardUnbind) {
        options.push(`rozszycie oprawy twardej (+${formatPLN(oprState.hardUnbindPrice)})`);
      }

      if (oprState.type === "kanałowa" && oprState.hardResew) {
        options.push(`ponowne zszycie oprawy twardej (+${formatPLN(oprState.hardResewPrice)})`);
      }

      if (oprState.cdBurn) {
        options.push(`nagrywanie płyty (+${formatPLN(oprState.cdPrice)})`);
      }

      ctx.cart.addItem(
        {
          id: `oprawa-${Date.now()}`,
          category: "Introligatornia",
          name:
            oprState.type === "thermo"
              ? "Oprawa THERMO"
              : oprState.type === "skoroszyt"
                ? "Skoroszyt + zszywanie"
                : oprState.type === "zbijana"
                  ? "Oprawa zbijana"
                  : oprState.type === "skrecana"
                    ? "Oprawa skręcana"
                    : `Oprawa ${oprState.type}`,
          quantity: oprState.qty,
          unit: "szt",
          unitPrice: oprState.total / oprState.qty,
          isExpress: ctx.expressMode,
          totalPrice: oprState.total,
          optionsHint: `${options.join(", ")}${oprSurchargeNames ? `, ${oprSurchargeNames}` : ""}`,
          payload: oprState,
        },
        { categoryId: "laminowanie", servicePrice: oprServicePrice }
      );

      oprState = null;
      updatePriceMinimumNotice(oprResult ?? container, oprResult, null);
      if (oprResult) oprResult.style.display = "none";
      if (oprBreakdown) oprBreakdown.style.display = "none";
      if (oprTierHint) oprTierHint.innerText = "";
      if (oprAddBtn) setButtonGuarded(oprAddBtn, false);
      setFieldHint(oprTypeHint, "Wybierz typ oprawy, aby zobaczyć cenę.");
      oprBlockedHints = [oprTypeHint];
      if (oprExpressHint) oprExpressHint.style.display = "none";
      clearCalcBreakdown();
      container.dispatchEvent(new CustomEvent("view:reset"));
      syncOprRows();
    });

    oprHardUnbindPrice?.addEventListener("blur", () => {
      const normalized = parseHardCoverServicePrice(
        oprHardUnbindPrice.value,
        getOprawaTwardaRozszycie()
      );
      oprHardUnbindPrice.value = normalized.toString();
    });

    oprHardResewPrice?.addEventListener("blur", () => {
      const normalized = parseHardCoverServicePrice(
        oprHardResewPrice.value,
        getOprawaTwardaPonowneZszycie()
      );
      oprHardResewPrice.value = normalized.toString();
    });

    const introService = container.querySelector("#intro-service") as HTMLSelectElement | null;
    const introQty = container.querySelector("#intro-qty") as HTMLInputElement | null;
    const introAddBtn = container.querySelector("#intro-add-to-cart") as HTMLButtonElement | null;
    const introSurchargesBox = document.createElement("div");
    introSurchargesBox.id = "intro-surcharges";
    if (introAddBtn) {
      mountInOptionsRegion(
        introSurchargesBox,
        introAddBtn.closest(".tab-content") ?? container,
        introAddBtn
      );
    }
    const renderIntroSurcharges = (): void => {
      introSurchargesBox.innerHTML = renderSurchargeCheckboxesHtml("laminowanie", "intro-");
    };
    renderIntroSurcharges();
    const introServiceHint = container.querySelector("#intro-service-hint") as HTMLElement | null;
    const introQtyHint = container.querySelector("#intro-qty-hint") as HTMLElement | null;
    const introResult = container.querySelector("#introResult") as HTMLElement | null;
    const introTotalPrice = container.querySelector("#intro-total-price") as HTMLElement | null;
    const introUnitPrice = container.querySelector("#intro-unit-price") as HTMLElement | null;
    const introTierHint = container.querySelector("#introTierHint") as HTMLElement | null;
    const introExpressHint = container.querySelector("#introExpressHint") as HTMLElement | null;
    const introBreakdown = container.querySelector("#introBreakdown") as HTMLElement | null;
    const introBreakdownLines = container.querySelector(
      "#introBreakdownLines"
    ) as HTMLElement | null;
    const introPriceTiers = container.querySelector("#intro-price-tiers") as HTMLElement;

    const populateIntroServiceSelect = () => {
      if (!introService) return;
      const previouslySelected = introService.value;
      const services = getIntroligatorniaServices();
      introService.innerHTML =
        `<option value="" disabled${previouslySelected ? "" : " selected"}>— wybierz usługę —</option>` +
        services
          .map((s) =>
            // D-231 (reguła 2): usługa z ✕ zostaje na liście, ale wyszarzona.
            isIntroServiceUnavailable(s.id)
              ? `<option value="${escapeHtml(s.id)}" disabled aria-disabled="true">${escapeHtml(normalizePolishText(s.name))} (niedostępne)</option>`
              : `<option value="${escapeHtml(s.id)}">${escapeHtml(normalizePolishText(s.name))}</option>`
          )
          .join("");
      if (
        previouslySelected &&
        services.some((s) => s.id === previouslySelected) &&
        !isIntroServiceUnavailable(previouslySelected)
      ) {
        introService.value = previouslySelected;
      }
    };

    const updateIntroPriceTiers = () => {
      if (!introPriceTiers) return;
      introPriceTiers.innerHTML = getIntroligatorniaServices()
        .map(
          (item) =>
            `<div>${normalizePolishText(item.name)} → ${isIntroServiceUnavailable(item.id) ? "—" : legendPLN(resolveIntroligatorniaUnitPrice(item))}</div>`
        )
        .join("");
    };

    populateIntroServiceSelect();
    updateIntroPriceTiers();

    let introState: ReturnType<typeof quoteIntroligatornia> | null = null;
    let introSurchargeNames = "";
    let introBlockedHints: (HTMLElement | null)[] = [];
    // Cena usługi przed dopłatami globalnymi, zapamiętana z obliczenia — dla bramki minimum.
    let introServicePrice = 0;

    const recalcIntro = () => {
      if (!introService || !introQty) return;
      if (!introService.value) {
        if (introResult) introResult.style.display = "none";
        setFieldHint(introServiceHint, "Wybierz usługę, aby zobaczyć cenę.");
        if (introAddBtn) setButtonGuarded(introAddBtn, false);
        updatePriceMinimumNotice(introResult ?? introQty, introResult, null);
        introBlockedHints = [introServiceHint];
        clearCalcBreakdown();
        return;
      }
      setFieldHint(introServiceHint, null);
      // Pusta, 0 lub ujemna ilość = brak ceny (nie liczymy jako 1).
      if (!(parseInt(introQty.value, 10) >= 1)) {
        if (introResult) introResult.style.display = "none";
        setFieldHint(introQtyHint, "Podaj ilość operacji, aby zobaczyć cenę.");
        if (introAddBtn) setButtonGuarded(introAddBtn, false);
        updatePriceMinimumNotice(introResult ?? introQty, introResult, null);
        introBlockedHints = [introQtyHint];
        clearCalcBreakdown();
        return;
      }
      setFieldHint(introQtyHint, null);
      const introCheckedSurchargeIds = collectCheckedSurchargeIds(introSurchargesBox);
      const result = quoteIntroligatornia({
        serviceId: introService.value,
        qty: parseInt(introQty.value, 10),
        express: false,
        checkedSurchargeIds: introCheckedSurchargeIds,
      });

      introState = result;
      introSurchargeNames = formatCheckedSurchargeNames("laminowanie", introCheckedSurchargeIds);
      const serviceName = normalizePolishText(result.serviceName);
      if (introResult) introResult.style.display = "block";
      if (introTotalPrice) introTotalPrice.innerText = legendPLN(result.totalPrice);
      if (introUnitPrice) introUnitPrice.innerText = legendPLN(result.totalPrice / result.qty);
      if (introTierHint)
        introTierHint.innerText = `Liczone: ${result.qty} operacji × ${legendPLN(result.totalPrice / result.qty)}.`;
      if (introExpressHint) introExpressHint.style.display = "none";
      const introIsValid = result.totalPrice > 0;
      // D-242: minimum od ceny samej usługi (jednostkowa × ilość), przed dopłatami globalnymi.
      introServicePrice = parseFloat((result.unitPrice * result.qty).toFixed(2));
      const introMinimum = applyPriceMinimumGuard({
        categoryId: "laminowanie",
        servicePrice: introServicePrice,
        valid: introIsValid,
        scope: introResult ?? introQty,
        host: introResult,
        button: introAddBtn,
      });
      setFieldHint(
        introQtyHint,
        introIsValid ? null : "Brak ceny dla tej usługi — skontaktuj się z nami."
      );
      introBlockedHints = !introIsValid
        ? [introQtyHint]
        : introMinimum.blocked
          ? [introMinimum.notice]
          : [];
      if (introResult)
        updateSurchargeSummary(
          introResult,
          introResult,
          introIsValid ? formatCheckedSurchargeSummary("laminowanie", introCheckedSurchargeIds) : []
        );

      const unitPrice = parseFloat((result.totalPrice / result.qty).toFixed(2));
      if (introBreakdown && introBreakdownLines) {
        introBreakdown.style.display = "block";
        introBreakdownLines.innerHTML = [
          `<div><strong>Usługa:</strong> ${serviceName}</div>`,
          `<div><strong>Ilość operacji:</strong> ${result.qty}</div>`,
          `<div><strong>Cena jednostkowa:</strong> ${legendPLN(unitPrice)}</div>`,
          `<div style="padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.08);"><strong>Razem:</strong> ${formatPLN(result.totalPrice)}</div>`,
        ].join("");
      }

      ctx.updateLastCalculated(result.totalPrice, "Introligatornia");
    };

    introAddBtn?.addEventListener("click", () => {
      if (introAddBtn && isButtonGuardDisabled(introAddBtn)) {
        flashFieldHints(introBlockedHints);
        return;
      }
      if (!introState) return;
      ctx.cart.addItem(
        {
          id: `intro-${Date.now()}`,
          category: "Introligatornia",
          name: `Introligatornia: ${introState.serviceName}`,
          quantity: introState.qty,
          unit: "szt",
          unitPrice: introState.totalPrice / introState.qty,
          isExpress: false,
          totalPrice: introState.totalPrice,
          optionsHint: `${introState.qty} operacji${introSurchargeNames ? `, ${introSurchargeNames}` : ""}`,
          payload: introState,
        },
        { categoryId: "laminowanie", servicePrice: introServicePrice }
      );

      introState = null;
      updatePriceMinimumNotice(introResult ?? container, introResult, null);
      if (introAddBtn) setButtonGuarded(introAddBtn, false);
      setFieldHint(introServiceHint, "Wybierz usługę, aby zobaczyć cenę.");
      introBlockedHints = [introServiceHint];
      if (introExpressHint) introExpressHint.style.display = "none";
      if (introResult) introResult.style.display = "none";
      if (introBreakdown) introBreakdown.style.display = "none";
      clearCalcBreakdown();
      container.dispatchEvent(new CustomEvent("view:reset"));
    });

    const folQty = container.querySelector("#fol-qty") as HTMLInputElement | null;
    const folAddBtn = container.querySelector("#fol-add-to-cart") as HTMLButtonElement | null;
    const folSurchargesBox = document.createElement("div");
    folSurchargesBox.id = "fol-surcharges";
    if (folAddBtn) {
      mountInOptionsRegion(
        folSurchargesBox,
        folAddBtn.closest(".tab-content") ?? container,
        folAddBtn
      );
    }
    const renderFolSurcharges = (): void => {
      folSurchargesBox.innerHTML = renderSurchargeCheckboxesHtml("laminowanie", "fol-");
    };
    renderFolSurcharges();
    const folQtyHint = container.querySelector("#fol-qty-hint") as HTMLElement | null;
    const folResult = container.querySelector("#folResult") as HTMLElement | null;
    const folTotalPrice = container.querySelector("#fol-total-price") as HTMLElement | null;
    const folUnitPrice = container.querySelector("#fol-unit-price") as HTMLElement | null;
    const folTierHint = container.querySelector("#folTierHint") as HTMLElement | null;
    const folBreakdown = container.querySelector("#folBreakdown") as HTMLElement | null;
    const folBreakdownLines = container.querySelector("#folBreakdownLines") as HTMLElement | null;

    let folState: ReturnType<typeof quoteFoliowanie> = null;
    let folStateQty = 0;
    let folSurchargeNames = "";
    let folBlockedHints: (HTMLElement | null)[] = [];
    // Cena usługi przed dopłatami globalnymi, zapamiętana z obliczenia — dla bramki minimum.
    let folServicePrice = 0;

    const resetFolResult = () => {
      folState = null;
      folStateQty = 0;
      updatePriceMinimumNotice(folResult ?? folQty ?? container, folResult, null);
      if (folResult) folResult.style.display = "none";
      if (folBreakdown) folBreakdown.style.display = "none";
      if (folAddBtn) setButtonGuarded(folAddBtn, false);
    };

    const recalcFol = () => {
      if (!folQty) return;
      const qty = parseInt(folQty.value, 10);
      if (!folQty.value || isNaN(qty) || qty <= 0) {
        resetFolResult();
        setFieldHint(folQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
        folBlockedHints = [folQtyHint];
        clearCalcBreakdown();
        return;
      }
      setFieldHint(folQtyHint, null);

      const folCheckedSurchargeIds = collectCheckedSurchargeIds(folSurchargesBox);
      const result = quoteFoliowanie({ qty, checkedSurchargeIds: folCheckedSurchargeIds });

      if (!result) {
        resetFolResult();
        if (folTotalPrice) folTotalPrice.innerText = "—";
        if (folUnitPrice) folUnitPrice.innerText = "—";
        setFieldHint(
          folQtyHint,
          "Brak ceny dla tej ilości — sprawdź przedziały w cenniku lub skontaktuj się z nami."
        );
        folBlockedHints = [folQtyHint];
        clearCalcBreakdown();
        return;
      }

      folState = result;
      folStateQty = result.qty;
      folSurchargeNames = formatCheckedSurchargeNames("laminowanie", folCheckedSurchargeIds);
      if (folResult) folResult.style.display = "block";
      if (folTotalPrice) folTotalPrice.innerText = formatPLN(result.totalPrice);
      if (folUnitPrice) folUnitPrice.innerText = formatPLN(result.unitPrice);
      if (folTierHint)
        folTierHint.innerText = `Liczone: ${result.qty} szt. × ${formatPLN(result.unitPrice)}/szt (przedział do ${result.tierQty} szt.).`;
      // D-242: minimum od ceny samej usługi (basePrice = stawka × ilość), przed dopłatami globalnymi.
      folServicePrice = result.basePrice;
      const folMinimum = applyPriceMinimumGuard({
        categoryId: "laminowanie",
        servicePrice: folServicePrice,
        valid: true,
        scope: folResult ?? folQty,
        host: folResult,
        button: folAddBtn,
      });
      folBlockedHints = folMinimum.blocked ? [folMinimum.notice] : [];
      if (folResult)
        updateSurchargeSummary(
          folResult,
          folResult,
          formatCheckedSurchargeSummary("laminowanie", folCheckedSurchargeIds)
        );

      if (folBreakdown && folBreakdownLines) {
        folBreakdown.style.display = "block";
        folBreakdownLines.innerHTML = [
          `<div><strong>Ilość:</strong> ${result.qty} szt.</div>`,
          `<div><strong>Przedział:</strong> do ${result.tierQty} szt.</div>`,
          `<div><strong>Cena za szt:</strong> ${formatPLN(result.unitPrice)}</div>`,
          `<div><strong>Cena bazowa:</strong> ${result.qty} × ${formatPLN(result.unitPrice)} = ${formatPLN(result.basePrice)}</div>`,
          `<div style="padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.08);"><strong>Razem:</strong> ${formatPLN(result.totalPrice)}</div>`,
        ].join("");
      }

      ctx.updateLastCalculated(result.totalPrice, "Foliowanie");
    };

    folAddBtn?.addEventListener("click", () => {
      if (folAddBtn && isButtonGuardDisabled(folAddBtn)) {
        flashFieldHints(folBlockedHints);
        return;
      }
      if (!folState) return;

      ctx.cart.addItem(
        {
          id: `foliowanie-${Date.now()}`,
          category: "Introligatornia",
          name: "Foliowanie",
          quantity: folStateQty,
          unit: "szt",
          unitPrice: folState.totalPrice / folStateQty,
          isExpress: false,
          totalPrice: folState.totalPrice,
          optionsHint: `${folStateQty} szt.${folSurchargeNames ? `, ${folSurchargeNames}` : ""}`,
          payload: folState,
        },
        { categoryId: "laminowanie", servicePrice: folServicePrice }
      );

      resetFolResult();
      setFieldHint(folQtyHint, "Podaj ilość sztuk, aby zobaczyć cenę.");
      folBlockedHints = [folQtyHint];
      clearCalcBreakdown();
      container.dispatchEvent(new CustomEvent("view:reset"));
    });

    const recalcAll = () => {
      const activeTab = getActiveTab();
      if (activeTab === "laminowanie") {
        performCalculation();
        return;
      }
      if (activeTab === "bindowanie") {
        recalcBind();
        return;
      }
      if (activeTab === "oprawy") {
        recalcOpr();
        return;
      }
      if (activeTab === "introligatornia") {
        recalcIntro();
        return;
      }
      if (activeTab === "foliowanie") {
        recalcFol();
        return;
      }
    };

    autoCalc({
      root: container,
      calc: recalcAll,
      cancelOn: [addToCartBtn, bindAddBtn, oprAddBtn, introAddBtn, folAddBtn],
    });
    ctx?.on?.("prices-updated", () => {
      populateLamFormatSelect();
      populateIntroServiceSelect();
      updateIntroPriceTiers();
      bindCustomItems.refresh();
      oprCustomItems.refresh();
      ensureLegend(getActiveTab());
      renderLamSurcharges();
      renderIntroSurcharges();
      renderFolSurcharges();
      renderBindSurcharges();
      renderOprSurcharges();
      bindCustomItems.render();
      oprCustomItems.render();
      recalcAll();
    });
  },
};
