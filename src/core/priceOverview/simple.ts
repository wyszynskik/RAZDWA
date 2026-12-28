import {
  quoteArtykulyBiurowe,
  getRenderedArtykulyBiuroweCategories,
} from "../../categories/artykuly-biurowe";
import { quoteUslugi, getRenderedUslugiCategories } from "../../categories/uslugi";
import { cardsGroup } from "./cards";
import { cell, noPriceRow, safeAmount } from "./common";
import type { CategoryAdapter, OverviewGroup, OverviewRow } from "./types";

/** W Usługach tylko te dwie pozycje liczą się za godziny (jak w widoku Usług). */
const TIME_BASED_SERVICE_IDS = new Set(["formatowanie", "poprawki-graficzne"]);

export const artykulyAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = getRenderedArtykulyBiuroweCategories().map((category) => ({
    title: category.name,
    rows: category.items.map((item): OverviewRow => {
      const amount = safeAmount(
        () =>
          quoteArtykulyBiurowe({
            selectedItems: [
              {
                categoryName: category.name,
                itemId: item.id,
                itemName: item.name,
                quantity: 1,
                price: item.price ?? 0,
              },
            ],
          }).totalPrice
      );
      return amount === null
        ? noPriceRow(item.name, [cell("1 szt.", null)])
        : {
            label: item.name,
            source: "own",
            recipe: "Cena za sztukę wpisana w cenniku.",
            cells: [cell("1 szt.", amount)],
          };
    }),
  }));
  const cards = cardsGroup("artykuly-biurowe");
  if (cards) groups.push(cards);
  return {
    title: "Artykuły biurowe",
    howItWorks: "Cena to ilość razy cena za sztukę z cennika.",
    groups: groups.filter((g) => g.rows.length > 0),
  };
};

export const uslugiAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = getRenderedUslugiCategories().map((category) => ({
    title: category.name,
    rows: category.items.map((item): OverviewRow => {
      const timeBased = TIME_BASED_SERVICE_IDS.has(item.id);
      const amount = safeAmount(
        () =>
          quoteUslugi({
            selectedServices: [
              {
                serviceId: item.id,
                serviceName: item.name,
                price: item.price ?? 0,
                quantity: 1,
                hours: 1,
              },
            ],
          }).totalPrice
      );
      const unit = timeBased ? "1 godz." : "1 szt.";
      return amount === null
        ? { ...noPriceRow(item.name, [cell(unit, null)]), note: item.note }
        : {
            label: item.name,
            source: "own",
            recipe: timeBased
              ? "Stawka za godzinę wpisana w cenniku; klient podaje czas pracy."
              : "Cena za sztukę wpisana w cenniku.",
            cells: [cell(unit, amount)],
            note: item.note,
          };
    }),
  }));
  const cards = cardsGroup("uslugi");
  if (cards) groups.push(cards);
  return {
    title: "Usługi",
    howItWorks:
      "Cena to ilość razy cena z cennika; usługi rozliczane na czas (formatowanie, poprawki graficzne) to stawka za godzinę razy czas pracy.",
    groups: groups.filter((g) => g.rows.length > 0),
  };
};

export const offsetAdapter: CategoryAdapter = () => {
  const groups: OverviewGroup[] = [];
  const cards = cardsGroup("offset");
  if (cards) groups.push(cards);
  return {
    title: "OFFSET",
    howItWorks:
      "Kategoria bez własnego kalkulatora: każdy produkt liczy się z progów i cen dodanych w Ustawieniach (pozycja po pozycji). Brak pozycji oznacza, że nic nie jest jeszcze wyceniane.",
    groups,
  };
};
