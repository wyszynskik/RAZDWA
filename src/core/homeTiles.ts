/**
 * Grupy kafelków kategorii: jedno źródło dla strony głównej (router) i dla
 * podglądu cennika (D-254). Kolejność i podział identyczne jak dotąd na stronie
 * głównej; zmiana tu zmienia oba miejsca naraz.
 */
export interface HomeTileGroup {
  title: string;
  ids: string[];
}

/** Id kafelka, który jest linkiem zewnętrznym (ViperPrint), nie kategorią. */
export const EXTERNAL_HOME_TILE_ID = "zamowienia-zewnetrzne";

export const HOME_TILE_GROUPS: ReadonlyArray<HomeTileGroup> = [
  {
    title: "Druk Cyfrowy",
    ids: [
      "druk-a4-a3",
      "ulotki-cyfrowe",
      "wizytowki-druk-cyfrowy",
      "dyplomy",
      "zaproszenia-kreda",
      "vouchery",
      "plakaty-a4-a3",
      "broszury-katalogi",
    ],
  },
  {
    title: "Ploter i Wielki Format",
    ids: ["druk-cad", "cad-upload", "plakaty", "banner", "canvas", "roll-up"],
  },
  {
    title: "Cięcie i Folie",
    ids: ["wlepki-naklejki", "folia-szroniona", "wycinanie-folii"],
  },
  {
    title: "Wykończenie i Inne",
    ids: ["laminowanie", "artykuly-biurowe", "uslugi", "offset", EXTERNAL_HOME_TILE_ID],
  },
];

/** Id kafelków, które są kategoriami (bez linku zewnętrznego) — 21 sztuk. */
export function getCategoryTileIds(): string[] {
  return HOME_TILE_GROUPS.flatMap((g) => g.ids).filter((id) => id !== EXTERNAL_HOME_TILE_ID);
}
