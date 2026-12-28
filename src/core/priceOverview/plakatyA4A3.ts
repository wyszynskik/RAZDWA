import {
  DUZY_CANON_MIN_QTY,
  calculatePlakatyDuzyCanon,
  calculatePlakatySatyna200,
  getDuzyCanonEffectiveTiers,
  getDuzyCanonSatynaResolvedTiers,
  isDuzyCanonSatynaPriceable,
  type PlakatySatynaFormat,
} from "../../categories/plakaty";
import { cardsGroup } from "./cards";
import { cell, mergeRows, noPriceRow, safeAmount } from "./common";
import type { CategoryAdapter, OverviewGroup, OverviewRow } from "./types";

/** Papiery z listy „Papier duży Canon” (widok składa ją w kodzie: 130, 170, 200 i satyna 200g). */
export const PLAKATY_A4A3_PAPER_VALUES = ["130", "170", "200", "satyna-200"];
/** Rozmiary z listy „Rozmiar” (A4, A3). */
export const PLAKATY_A4A3_FORMAT_VALUES: PlakatySatynaFormat[] = ["a4", "a3"];
/** Wartości #pa-duzy-canon-finish z docs/categories/plakaty-a4-a3.html (ta sama cena). */
export const PLAKATY_A4A3_FINISH_VALUES = ["mat", "blysk"];

// Ta sama reguła co resolveDuzyCanonVariantId w widoku: 200 ma własną tabelę, 130 i 170 dzielą jedną.
const variantIdFor = (format: PlakatySatynaFormat, paper: string): string =>
  `${format}-${paper === "200" ? "200-kreda-200" : "170-kreda-130-170"}`;

function kredaCells(format: PlakatySatynaFormat, paper: string) {
  const variantId = variantIdFor(format, paper);
  return getDuzyCanonEffectiveTiers(variantId).map((t) =>
    cell(
      t.qty,
      safeAmount(
        () => calculatePlakatyDuzyCanon({ variantId, qty: t.qty, express: false }).totalPrice
      )
    )
  );
}

function canonRows(format: PlakatySatynaFormat): OverviewRow[] {
  const rows: OverviewRow[] = [];
  for (const paper of PLAKATY_A4A3_PAPER_VALUES) {
    if (paper === "satyna-200") {
      const tiers = getDuzyCanonSatynaResolvedTiers(format);
      const cells = tiers.map((t) =>
        cell(
          t.qty,
          safeAmount(
            () => calculatePlakatySatyna200({ format, qty: t.qty, express: false }).totalPrice
          )
        )
      );
      if (cells.length === 0 || !isDuzyCanonSatynaPriceable(format)) {
        rows.push({
          ...noPriceRow("Satyna 200g", cells),
          note: "Satyna ma własny cennik: ceny pojawią się dopiero, gdy wpisane są wszystkie jej ilości.",
        });
      } else {
        rows.push({
          label: "Satyna 200g",
          source: "own",
          recipe: "Własny cennik satyny (nie jest liczony od kredy); wpisane są wszystkie ilości.",
          cells,
        });
      }
      continue;
    }
    const cells = kredaCells(format, paper);
    const label = `Kreda ${paper}g`;
    if (cells.length === 0 || cells.every((c) => c.amount === null)) {
      rows.push(noPriceRow(label, cells));
    } else if (paper === "130") {
      rows.push({ label, source: "same", recipe: "Tyle samo co kreda 170g.", cells });
    } else {
      rows.push({ label, source: "own", recipe: "Cena za komplet wpisana w cenniku.", cells });
    }
  }
  return mergeRows(rows);
}

export const plakatyA4A3Adapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = PLAKATY_A4A3_FORMAT_VALUES.map((format) => ({
    title: `Duży Canon ${format.toUpperCase()} (cena za komplet)`,
    rows: canonRows(format),
  }));
  const cards = cardsGroup("plakaty-a4-a3", "Osobne karty w zakładce Ekonomiczne");
  if (cards) groups.push({ ...cards, title: "Ekonomiczne i osobne karty pod formularzem" });
  return {
    title: "Plakaty A4-A3",
    howItWorks: `Cena to kwota z tabeli ilości dla wybranego papieru i rozmiaru (najmniej ${DUZY_CANON_MIN_QTY} szt.). Ilości pomiędzy wpisanymi są wyliczane proporcjonalnie, a powyżej ostatniej wpisanej cena sztuki z ostatniego progu razy ilość. Mat i błysk kosztują tak samo. Cięcie trymerem (2 cięcia +1 zł, 4 cięcia +2 zł za sztukę) doliczane jest w kalkulatorze. Kwoty za dany komplet, bez EXPRESS i dopłat.`,
    groups,
  };
};
