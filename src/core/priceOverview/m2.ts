import { calculateBanner, resolveStaticBannerTiers } from "../../categories/banner";
import {
  calculateFoliaSzroniona,
  getFoliaCustomQuoteLimit,
  isFoliaCustomService,
  resolveFoliaServiceTiers,
  resolveStaticFoliaTiers,
} from "../../categories/folia-szroniona";
import { resolveActiveRate, resolveStaticFoilTiers } from "../../categories/wycinanie-folii";
import { calculateRollUp, getRollUpFormats, isFactoryRollUpFormat } from "../../categories/roll-up";
import { getCombinedMaterials } from "../dynamicMaterials";
import { resolveOptionalRate } from "../compat";
import { formatPLN } from "../money";
import { cardsGroup } from "./cards";
import { amountOrNull, cell, noPriceRow, safeAmount } from "./common";
import { materialRow, tierCells } from "./materials";
import type { CategoryAdapter, OverviewGroup, OverviewRow } from "./types";

/** Kwota za jednostkę: wynik funkcji liczącej dla `area` podzielony przez `area` (liczenie jest liniowe w zakresie). */
const perUnit = (total: number | null, area: number): number | null =>
  total === null ? null : Math.round((total / area) * 100) / 100;

export const bannerAdapter: CategoryAdapter = () => {
  const pool = getCombinedMaterials("banner", undefined, resolveStaticBannerTiers);
  const rows: OverviewRow[] = pool.map((m) =>
    materialRow(
      "banner",
      m,
      pool,
      tierCells(m.tiers, "m²", (t) =>
        perUnit(
          safeAmount(
            () =>
              calculateBanner({ material: m.id, areaM2: t.min, oczkowanie: false, express: false })
                .totalPrice
          ),
          t.min
        )
      ),
      "Cena za m² wpisana w cenniku."
    )
  );
  const oczko = amountOrNull(resolveOptionalRate("banner-oczkowanie", 2.5));
  const extras: OverviewRow[] = [
    oczko === null
      ? noPriceRow("Oczkowanie")
      : {
          label: "Oczkowanie (dopłata za m²)",
          source: "own",
          recipe: "Kwota za m² wpisana w cenniku.",
          cells: [cell("za m²", oczko)],
        },
  ];
  const groups: OverviewGroup[] = [
    { title: "Materiały (cena za m²)", rows },
    { title: "Dopłaty", rows: extras },
  ];
  const cards = cardsGroup("banner");
  if (cards) groups.push(cards);
  return {
    title: "Bannery",
    howItWorks:
      "Cena to powierzchnia w m² razy cena za m² z zakresu, w którym mieści się powierzchnia.",
    groups,
  };
};

export const foliaAdapter: CategoryAdapter = () => {
  const pool = getCombinedMaterials("foliaSzroniona", undefined, resolveStaticFoliaTiers);
  const rows: OverviewRow[] = pool.map((m) => {
    const tiers = resolveFoliaServiceTiers(m);
    const row = materialRow(
      "foliaSzroniona",
      m,
      pool,
      tierCells(tiers, "m²", (t) =>
        perUnit(
          safeAmount(
            () =>
              calculateFoliaSzroniona({
                widthMm: 1000,
                heightMm: 1000 * Math.max(t.min, 1),
                serviceId: m.id,
                express: false,
              }).totalPrice
          ),
          Math.max(t.min, 1)
        )
      ),
      "Cena za m² wpisana w cenniku."
    );
    return isFoliaCustomService(m.id)
      ? {
          ...row,
          note: `Powyżej ${getFoliaCustomQuoteLimit(m.id)} m² albo ostatniego wycenionego zakresu: wycena indywidualna.`,
        }
      : row;
  });
  const groups: OverviewGroup[] = [{ title: "Usługi (cena za m²)", rows }];
  const cards = cardsGroup("folia-szroniona");
  if (cards) groups.push(cards);
  return {
    title: "Folia szroniona",
    howItWorks:
      "Cena to powierzchnia w m² (najmniej 1 m²) razy cena za m² z zakresu. Oklejanie powyżej ostatniego wycenionego zakresu to wycena indywidualna.",
    groups,
  };
};

export const wycinanieAdapter: CategoryAdapter = () => {
  const pool = getCombinedMaterials("wycinanieFolii", undefined, resolveStaticFoilTiers);
  const rows: OverviewRow[] = pool.map((m) =>
    materialRow(
      "wycinanieFolii",
      m,
      pool,
      [
        cell("poniżej 1 m²", amountOrNull(resolveActiveRate(m, 0.5))),
        cell("od 1 m²", amountOrNull(resolveActiveRate(m, 1))),
      ],
      "Stawka za m² wpisana w cenniku."
    )
  );
  const groups: OverviewGroup[] = [{ title: "Rodzaje folii (stawka za m²)", rows }];
  const cards = cardsGroup("wycinanie-folii");
  if (cards) groups.push(cards);
  return {
    title: "Wycinanie z folii",
    howItWorks: `Cena to powierzchnia razy stawka za m² (osobna poniżej 1 m² i od 1 m²). Domyślnie najmniej ${formatPLN(30)}; reguła minimalnej ceny z Ustawień ma pierwszeństwo.`,
    groups,
  };
};

export const rollUpAdapter: CategoryAdapter = () => {
  const formats = getRollUpFormats();
  const komplet: OverviewRow[] = formats.map((m) =>
    materialRow(
      "rollup",
      m,
      formats,
      tierCells(m.tiers, "szt.", (t) =>
        perUnit(
          safeAmount(
            () =>
              calculateRollUp({ format: m.id, qty: t.min, isReplacement: false, express: false })
                .totalPrice
          ),
          t.min
        )
      ),
      "Cena za sztukę wpisana w cenniku."
    )
  );
  const wymiana: OverviewRow[] = formats
    .filter((m) => isFactoryRollUpFormat(m.id))
    .map((m) => {
      const amount = safeAmount(
        () =>
          calculateRollUp({ format: m.id, qty: 1, isReplacement: true, express: false }).totalPrice
      );
      return amount === null
        ? noPriceRow(m.name)
        : {
            label: m.name,
            source: "own" as const,
            recipe: "Powierzchnia razy stawka za m² plus robocizna (stawki z cennika).",
            cells: [cell("1 szt.", amount)],
          };
    });
  const groups: OverviewGroup[] = [
    { title: "Komplet (cena za sztukę)", rows: komplet },
    { title: "Wymiana wkładu", rows: wymiana },
  ];
  const cards = cardsGroup("roll-up");
  if (cards) groups.push(cards);
  return {
    title: "Roll-up",
    howItWorks:
      "Komplet: ilość razy cena za sztukę z zakresu, a powyżej ostatniego zakresu cena z ostatniego. Wymiana wkładu: powierzchnia razy stawka za m² plus robocizna (tylko formaty fabryczne).",
    groups,
  };
};
