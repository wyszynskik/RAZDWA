// Fikcyjny cennik dla publicznego demo. Każda cena powstaje z reguł zapisanych niżej
// i z klucza pozycji (rodzina, format, próg ilości). Prawdziwe kwoty nie biorą udziału
// w obliczeniu, więc z demo nie da się ich odtworzyć. Z cennika bazowego pochodzi
// tylko lista pozycji i progów oraz informacja, że ceny brak (null albo 0).
import { readFileSync } from "node:fs";

/** Cena jednostkowa spadająca z progiem: [cena od 1 szt., wykładnik spadku]. */
const UNIT = {
  "druk-bw-a4": [0.7, 0.16],
  "druk-bw-a3": [1.35, 0.17],
  "druk-kolor-a4": [2.9, 0.16],
  "druk-kolor-a3": [5.4, 0.18],
  "skan-auto": [0.8, 0.22],
  "skan-reczne": [2.6, 0.3],
  "laminowanie-a3": [8.5, 0.09],
  "laminowanie-a4": [5.6, 0.1],
  "laminowanie-a5": [4.4, 0.1],
  "laminowanie-a6": [3.6, 0.12],
  "solwent-150g": [58, 0.08],
  "solwent-200g": [76, 0.1],
  "solwent-115g": [49, 0.07],
  "solwent-blockout-200g": [92, 0.09],
  "banner-powlekany": [46, 0.06],
  "banner-blockout": [72, 0.07],
  "rollup-85x200": [240, 0.07],
  "rollup-100x200": [275, 0.06],
  "rollup-120x200": [360, 0.08],
  "rollup-150x200": [480, 0.05],
  "folia-szroniona-wydruk": [74, 0.07],
  "folia-szroniona-oklejanie": [155, 0.06],
  "folia-szroniona-owv-wydruk": [79, 0.09],
  "folia-szroniona-owv-oklejanie": [168, 0.08],
  "wlepki-obrys-folia": [78, 0.08],
  "wlepki-polipropylen": [57, 0.09],
  "wlepki-standard-folia": [62, 0.07],
  "uslugi-scalanie": [9, -0.25],
};

/** Cena za cały nakład: [stała za przygotowanie, stawka za sztukę, wykładnik]. */
const BATCH = {
  "plakaty-duzy-canon-a4-170-kreda-130-170": [18, 2.4, 0.86],
  "plakaty-duzy-canon-a3-170-kreda-130-170": [22, 4.3, 0.87],
  "plakaty-duzy-canon-a4-200-kreda-200": [19, 2.9, 0.85],
  "plakaty-duzy-canon-a3-200-kreda-200": [24, 5.1, 0.86],
  "plakaty-duzy-canon-a4-200-satyna-200": [21, 3.3, 0.85],
  "plakaty-duzy-canon-a3-200-satyna-200": [26, 5.9, 0.86],
  "vouchery-jed": [11, 4.2, 0.83],
  "vouchery-dwu": [13, 5.6, 0.84],
  "wlepki-szt-papier-sra3": [9, 6.5, 0.88],
  "wlepki-szt-folia-sra3": [16, 27, 0.91],
  "wlepki-szt-plotowane-papier": [21, 13, 0.89],
  "wlepki-szt-plotowane-folia": [24, 19, 0.93],
  "wizytowki-85x55-none": [34, 0.72, 0.84],
  "wizytowki-90x50-none": [36, 0.81, 0.83],
  "dyplomy-qty": [12, 4.6, 0.78],
  "dyplomy-eko-A5-qty": [5, 3.2, 0.9],
  "dyplomy-eko-A4-qty": [6, 4.4, 0.9],
  "dyplomy-eko-A3-qty": [8, 6.9, 0.91],
  "ulotki-jed-a6": [19, 0.9, 0.82],
  "ulotki-jed-a5": [22, 1.35, 0.84],
  "ulotki-jed-dl": [20, 1.05, 0.83],
  "ulotki-jed-a4": [26, 2.7, 0.85],
  "ulotki-dwu-a6": [23, 1.3, 0.83],
  "ulotki-dwu-a5": [27, 1.95, 0.84],
  "ulotki-dwu-dl": [24, 1.5, 0.83],
  "ulotki-dwu-a4": [31, 3.8, 0.86],
  "zaproszenia-a6-single-normal": [17, 1.9, 0.87],
  "zaproszenia-a6-single-skladane": [24, 2.7, 0.88],
  "zaproszenia-a6-double-normal": [19, 2.4, 0.88],
  "zaproszenia-a6-double-skladane": [27, 3.5, 0.89],
  "zaproszenia-a5-single-normal": [19, 2.6, 0.87],
  "zaproszenia-a5-single-skladane": [28, 3.6, 0.88],
  "zaproszenia-a5-double-normal": [22, 3.3, 0.88],
  "zaproszenia-a5-double-skladane": [31, 4.7, 0.89],
  "zaproszenia-dl-single-normal": [18, 2.1, 0.87],
  "zaproszenia-dl-single-skladane": [25, 3, 0.88],
  "zaproszenia-dl-double-normal": [20, 2.8, 0.88],
  "zaproszenia-dl-double-skladane": [28, 3.9, 0.89],
};

const SINGLE = {
  "druk-email": 2,
  "druk-label-sticker": 2.4,
  "druk-koszulka": 0.6,
  "cad-klient-skladanie": 5.5,
  "cad-nieformatowe-skladanie": 3.4,
  "cad-paski-wzmacniajace": 1.3,
  "cad-skanowanie": 0.12,
  "laminowanie-intro-gilotyna": 0.12,
  "laminowanie-intro-trymer": 0.8,
  "laminowanie-intro-dziurkowanie-powyzej-20": 0.09,
  "laminowanie-intro-zszywanie": 0.45,
  "laminowanie-intro-broszurowanie": 0.9,
  "laminowanie-intro-bigowanie": 0.7,
  "laminowanie-bindowanie-plastik-1-50-do20-listwa": 8.5,
  "laminowanie-bindowanie-plastik-1-50-do20-spirala": 7.5,
  "laminowanie-bindowanie-plastik-1-50-21-100": 6.5,
  "laminowanie-bindowanie-plastik-1-50-100plus": 5.5,
  "laminowanie-bindowanie-plastik-51-100-do20": 11,
  "laminowanie-bindowanie-plastik-51-100-21-100": 9.5,
  "laminowanie-bindowanie-plastik-51-100-100plus": 8.5,
  "laminowanie-bindowanie-plastik-101-200-do20": 16,
  "laminowanie-bindowanie-plastik-101-200-21-100": 14,
  "laminowanie-bindowanie-plastik-101-200-100plus": 12.5,
  "laminowanie-bindowanie-metal-1-50-do40": 14,
  "laminowanie-bindowanie-metal-1-50-do80": 16.5,
  "laminowanie-bindowanie-metal-1-50-do120": 19,
  "laminowanie-bindowanie-metal-51-100-do40": 12,
  "laminowanie-bindowanie-metal-51-100-do80": 14.5,
  "laminowanie-bindowanie-metal-51-100-do120": 17,
  "laminowanie-oprawa-grzbietowa-a4-do30": 5,
  "laminowanie-oprawa-grzbietowa-a4-do60": 6,
  "laminowanie-oprawa-grzbietowa-a4-do90": 7.5,
  "laminowanie-oprawa-grzbietowa-a4-do150": 9,
  "laminowanie-oprawa-grzbietowa-a3-do30": 9.5,
  "laminowanie-oprawa-grzbietowa-a3-do60": 11,
  "laminowanie-oprawa-grzbietowa-a3-do90": 13,
  "laminowanie-oprawa-grzbietowa-a3-do150": 16,
  "laminowanie-oprawa-kanalowa-standard": 32,
  "laminowanie-oprawa-kanalowa-pozostale": 39,
  "laminowanie-oprawa-kanalowa-bez-napisu": 27,
  "laminowanie-oprawa-kanalowa-wkarta": 14,
  "laminowanie-oprawa-zaciskowa-miekka": 19,
  "laminowanie-oprawa-zaciskowa-thermo-biala": 11,
  "laminowanie-oprawa-zaciskowa-skoroszyt-zszywanie": 9,
  "laminowanie-oprawa-zbijane-printed-here": 62,
  "laminowanie-oprawa-skrecane-printed-here": 68,
  "laminowanie-oprawa-zbijane-client-supplied": 74,
  "laminowanie-oprawa-skrecane-client-supplied": 82,
  "laminowanie-oprawa-zbijane-extra-per-cm-printed-here": 8,
  "laminowanie-oprawa-zbijane-extra-per-cm-client-supplied": 9.5,
  "laminowanie-oprawa-twarda-rozszycie": 30,
  "laminowanie-oprawa-twarda-ponowne-zszycie": 34,
  "banner-oczkowanie": 3.5,
  "rollup-wymiana-labor": 65,
  "rollup-wymiana-m2": 70,
  "wycinanie-folii-kolorowa": 140,
  "wycinanie-folii-kolorowa-ponizej": 185,
  "wycinanie-folii-zloto-srebro": 175,
  "wycinanie-folii-zloto-srebro-ponizej": 235,
  "canvas-framed-50x30": 85,
  "canvas-framed-50x40": 99,
  "canvas-framed-70x50": 139,
  "canvas-framed-100x70": 229,
  "canvas-framed-120x80": 289,
  "canvas-unframed-50x30": 39,
  "canvas-unframed-50x40": 49,
  "canvas-unframed-70x50": 75,
  "canvas-unframed-100x70": 119,
  "canvas-unframed-120x80": 159,
  "canvas-m2-unframed": 165,
  "canvas-framed-custom-m2": 165,
  "canvas-unframed-custom-m2": 165,
  "canvas-framed-custom-border": 0.3,
  "wlepki-modifier-arkusze": 3,
  "wlepki-modifier-pojedyncze": 8,
  "artykuly-teczka-biala-gumka": 5.5,
  "artykuly-teczka-niebieska-twarda": 18,
  "artykuly-teczka-kolor-gumka": 6.5,
  "artykuly-teczka-biala-wiezanka": 4.5,
  "artykuly-skoroszyt-durable": 12,
  "artykuly-skoroszyt-wasm": 3.5,
  "artykuly-skoroszyt-wasm-wpinanie": 4,
  "artykuly-segregator-7cm": 16,
  "artykuly-koszulka-dokumenty": 0.5,
  "artykuly-papier-ryza-a4": 24,
  "artykuly-papier-ryza-a3": 47,
  "artykuly-dugopis": 3.5,
  "artykuly-olowek": 2.5,
  "artykuly-pendrive-32gb": 35,
  "artykuly-pendrive-4gb": 19,
  "artykuly-koperta-zwykla": 0.9,
  "artykuly-koperta-rozszerzona": 2.2,
  "artykuly-koperta-wysylkowa": 3.8,
  "artykuly-koperta-ozdobna": 1.9,
  "artykuly-pudelko-pakowe-80": 5.5,
  "artykuly-pudelko-pakowe-100": 6.5,
  "artykuly-pudelko-pakowe-120": 8,
  "artykuly-plyty-cd": 4,
  "artykuly-plyty-dvd": 4.5,
  "uslugi-formatowanie": 80,
  "uslugi-archiwizacja-cd": 8,
  "uslugi-archiwizacja-dvd": 9.5,
  "uslugi-poprawki-graficzne": 80,
  "uslugi-grafika-baner-prosty": 140,
  "uslugi-grafika-baner-zlozony": 290,
  "uslugi-grafika-wizytowka-jednostronna": 95,
  "uslugi-grafika-wizytowka-dwustronna": 150,
  "uslugi-grafika-ulotka-jednostronna": 170,
  "uslugi-grafika-ulotka-dwustronna": 260,
  "uslugi-grafika-logotyp": 690,
  "uslugi-pakiet-prosty": 399,
  "uslugi-pakiet-zlozony": 590,
  "uslugi-social-media-1-projekt": 95,
  "uslugi-social-media-3-projekty": 240,
  // Kwoty bez własnego klucza w defaultPrices.
  "demo-minimum-wycinanie-folii": 45,
  "demo-uslugi-minimum": 20,
  "demo-twarda-max": 55,
  "demo-trymer-2": 1.6,
  "demo-trymer-4": 2.8,
};

const CAD_SIZES = ["a3", "a2", "a1", "a1plus", "a0", "a0plus", "mb1067"];
const CAD = {
  "druk-cad-kolor-fmt": [6.5, 10.5, 16, 18, 29, 32, 36],
  "druk-cad-kolor-mb": [14.5, 16, 17.5, 18.5, 24, 26, 34],
  "druk-cad-bw-fmt": [4, 7, 9.5, 11, 13, 15, 17],
  "druk-cad-bw-mb": [7, 7.5, 9, 9.5, 11.5, 13, 15],
  "cad-fold": [1.4, 2, 2.7, 3.2, 3.8, 4.5],
};
const POSTER_SIZES = ["297x420", "420x594", "610x841", "841x1189", "914x1292", "rolka1067"];
const POSTERS = {
  "120g-formatowe": [14, 23, 34, 47, 58, 71],
  "120g-nieformatowe": [24, 33, 41, 54, 64, 78],
  "260g-satyna-formatowe": [27, 38, 57, 72, 96],
  "260g-satyna-nieformatowe": [39, 48, 66, 83, 109],
  "180g-pp-formatowe": [22, 34, 52, 68, 84],
  "180g-pp-nieformatowe": [35, 43, 61, 77, 98],
};
for (const [family, prices] of Object.entries(CAD))
  prices.forEach((price, i) => (SINGLE[`${family}-${CAD_SIZES[i]}`] = price));
SINGLE["cad-fold-a3l"] = 0.9;
for (const [family, prices] of Object.entries(POSTERS))
  prices.forEach((price, i) => (SINGLE[`plakaty-format-${family}-${POSTER_SIZES[i]}`] = price));

function round(price) {
  const step = price < 0.5 ? 0.01 : price < 3 ? 0.05 : price < 20 ? 0.5 : 1;
  return Number((Math.round(price / step) * step).toFixed(2));
}

/** Wymyślona cena dla klucza cennika; null, gdy żadna reguła go nie obejmuje. */
export function demoPrice(rawKey) {
  const key = rawKey
    .replace(/^vouchery-(\d+)-(jed|dwu)$/, "vouchery-$2-$1")
    .replace(/^(wizytowki-.+-\d+)szt$/, "$1")
    .replace(/^(plakaty-format-.+-)594x841$/, "$1610x841");
  if (key in SINGLE) return SINGLE[key];
  const match = /^(.+?)-(\d+)(?:-\d+|\+)?$/.exec(key);
  if (!match) return null;
  // Nazwa rodziny może sama kończyć się liczbą, dlatego sprawdzane są oba podziały.
  const splits = [match.slice(1, 3), /^(.+)-(\d+)\+?$/.exec(key)?.slice(1, 3)];
  for (const split of splits) {
    if (!split) continue;
    const [family, from] = [split[0], Math.max(1, Number(split[1]))];
    if (family in UNIT) return round(UNIT[family][0] * from ** -UNIT[family][1]);
    if (family in BATCH) {
      const [setup, rate, exponent] = BATCH[family];
      return round(setup + rate * from ** exponent);
    }
  }
  return null;
}

const SOLWENT = { "200g-polysk": "200g", blockout200g: "blockout-200g", "150g-polmat": "150g" };
const FOIL = {
  "material-only": "wydruk",
  "full-service": "oklejanie",
  "owv-material-only": "owv-wydruk",
  "owv-full-service": "owv-oklejanie",
};
const BINDERY = {
  "kanalowa/bezNapisu": "kanalowa-bez-napisu",
  "zaciskowa/thermoBiala": "zaciskowa-thermo-biala",
  "zaciskowa/skoroszytZszywanie": "zaciskowa-skoroszyt-zszywanie",
  "zbijana/printedHere/zbijane": "zbijane-printed-here",
  "zbijana/printedHere/skrecane": "skrecane-printed-here",
  "zbijana/clientSupplied/zbijane": "zbijane-client-supplied",
  "zbijana/clientSupplied/skrecane": "skrecane-client-supplied",
  "zbijana/extraPerCm/printedHere": "zbijane-extra-per-cm-printed-here",
  "zbijana/extraPerCm/clientSupplied": "zbijane-extra-per-cm-client-supplied",
  "twarda/rozszycieMin": "twarda-rozszycie",
  "twarda/ponowneZszycieMin": "twarda-ponowne-zszycie",
};
const CAD_FOLD = {
  klientSkladanie: "cad-klient-skladanie",
  nieformatoweSkladanie: "cad-nieformatowe-skladanie",
  paskiWzmacniajace: "cad-paski-wzmacniajace",
};
const cadSize = (size) =>
  size
    .toLowerCase()
    .replace(/p$|\+$/, "plus")
    .replace(/^r/, "mb");
const cad = (color, kind, size) =>
  `druk-cad-${color === "bw" ? "bw" : "kolor"}-${/^(formatowe|format_prices)$/.test(kind) ? "fmt" : "mb"}-${cadSize(size)}`;

/**
 * Miejsce ceny w plikach danych → klucz cennika. Elementy list występują w ścieżce
 * pod swoim id, a progi pod dolną granicą ilości.
 */
const PATHS = [
  [/^defaultPrices\/(.+)$/, (m) => m[1]],
  [/^drukA4A3\/print\/(bw|color)\/(A\d)\/(\d+)\/unit$/, (m) => a4a3(m[1], m[2], m[3])],
  [/^druk-a4-a3\/pricing\/print_(bw|color)\/tiers\/(\d+)\/(a\d)$/, (m) => a4a3(m[1], m[3], m[2])],
  [
    /^(?:drukA4A3\/scan\/|druk-a4-a3\/pricing\/scan_)(auto|manual)\/(?:tiers\/)?(\d+)\/(?:unit|price)$/,
    (m) => `skan-${m[1] === "auto" ? "auto" : "reczne"}-${m[2]}`,
  ],
  [/^(drukA4A3|druk-a4-a3\/pricing)\/email_(price|cost)$/, () => "druk-email"],
  [/^(drukA4A3|druk-a4-a3\/pricing)\/label_sticker_cost$/, () => "druk-label-sticker"],
  [/^drukCAD\/price\/(color|bw)\/(formatowe|mb)\/(\w+)$/, (m) => cad(m[1], m[2], m[3])],
  [/^druk-cad\/(format_prices)\/(color|bw)\/([^/]+)\/price$/, (m) => cad(m[2], m[1], m[3])],
  [/^druk-cad\/(meter_prices)\/(color|bw)\/([^/]+)$/, (m) => cad(m[2], m[1], m[3])],
  [/^drukCAD\/fold\/(\w+)$/, (m) => CAD_FOLD[m[1]] ?? `cad-fold-${cadSize(m[1])}`],
  [/^drukCAD\/wfScanPerCm$/, () => "cad-skanowanie"],
  [/^cad-(klient|nieformatowe|paski)-(\w+)\/price$/, (m) => `cad-${m[1]}-${m[2]}`],
  [
    /^wizytowki\/cyfrowe\/standardPrices\/(\w+)\/noLam\/(\d+)$/,
    (m) => `wizytowki-${m[1]}-none-${m[2]}`,
  ],
  [/^banner\/materials\/(\w+)\/tiers\/(\d+)\/price$/, (m) => `banner-${m[1]}-${m[2]}`],
  [/^banner\/modifiers\/oczkowanie\/value$/, () => "banner-oczkowanie"],
  [
    /^laminowanie\/formats\/(A\d)\/(\d+)\/price$/,
    (m) => `laminowanie-${m[1].toLowerCase()}-${m[2]}`,
  ],
  [/^laminowanie\/introligatornia\/items\/([\w-]+)\/price$/, (m) => `laminowanie-intro-${m[1]}`],
  [/^laminowanie\/bindowanie\/(.+)$/, (m) => binding(m[1])],
  [/^laminowanie\/oprawy\/twarda\/\w+Max$/, () => "demo-twarda-max"],
  [
    /^laminowanie\/oprawy\/(.+)$/,
    (m) => `laminowanie-oprawa-${BINDERY[m[1]] ?? m[1].toLowerCase().replaceAll("/", "-")}`,
  ],
  [
    /^vouchery\/(\d+)\/(single|double)$/,
    (m) => `vouchery-${m[2] === "single" ? "jed" : "dwu"}-${m[1]}`,
  ],
  [/^rollUp\/formats\/(\w+)\/tiers\/(\d+)\/price$/, (m) => `rollup-${m[1]}-${m[2]}`],
  [/^rollUp\/replacement\/labor$/, () => "rollup-wymiana-labor"],
  [/^rollUp\/replacement\/print_per_m2$/, () => "rollup-wymiana-m2"],
  [
    /^foliaSzroniona\/materials\/([\w-]+)\/tiers\/(\d+)\/price$/,
    (m) => `folia-szroniona-${FOIL[m[1]]}-${m[2]}`,
  ],
  [
    /^wycinanieFolii\/materials\/([\w-]+)\/tiers\/(\d+)\/price$/,
    (m) => `wycinanie-folii-${m[1]}${m[2] === "0" ? "-ponizej" : ""}`,
  ],
  [/^wycinanieFolii\/rules\/\d+\/value$/, () => "demo-minimum-wycinanie-folii"],
  [/^canvas\/modes\/(\w+)\/formats\/(\w+)\/price$/, (m) => `canvas-${m[1]}-${m[2]}`],
  [/^canvas\/modes\/(\w+)\/customPricePerM2$/, (m) => `canvas-${m[1]}-custom-m2`],
  [/^canvas\/modes\/framed\/customPricePerCmBorder$/, () => "canvas-framed-custom-border"],
  [/^canvas\/modes\/m2-unframed\/pricePerM2$/, () => "canvas-m2-unframed"],
  [
    /^wlepkiNaklejki\/groups\/wlepki_(\w+)\/tiers\/(\d+)\/price$/,
    (m) => `wlepki-${m[1].replaceAll("_", "-")}-${m[2]}`,
  ],
  [
    /^wlepkiNaklejki\/pieceTables\/([\w-]+)\/tiers\/(\d+)\/price$/,
    (m) => `wlepki-szt-${m[1]}-${m[2]}`,
  ],
  [/^wlepkiNaklejki\/modifiers\/(arkusze|pojedyncze)\/value$/, (m) => `wlepki-modifier-${m[1]}`],
  [
    /^zaproszeniaKreda\/(?:satynaF|f)ormats\/(\w+)\/(single|double)\/(normal|folded)\/(\d+)$/,
    (m) =>
      `zaproszenia-${m[1].toLowerCase()}-${m[2]}-${m[3] === "folded" ? "skladane" : "normal"}-${m[4]}`,
  ],
  [
    /^ulotki(Jedno|Dwu)stronne\/formats\/(\w+)\/tiers\/(\d+)\/price$/,
    (m) => `ulotki-${m[1] === "Jedno" ? "jed" : "dwu"}-${m[2].toLowerCase()}-${m[3]}`,
  ],
  [
    /^(?:solwentPlakaty|plakaty\/solwent)\/materials\/([\w-]+)\/tiers\/(\d+)\/price$/,
    (m) => `solwent-${SOLWENT[m[1]] ?? m[1].replace(/-mat$/, "")}-${m[2]}`,
  ],
  [/^plakaty\/legacy200g\/tiers\/(\d+)\/price$/, (m) => `solwent-200g-${m[1]}`],
  [
    /^plakaty\/formatowe\/materials\/([\w-]+)\/prices\/(\w+)$/,
    (m) => `plakaty-format-${m[1]}-${m[2]}`,
  ],
  [
    /^plakaty\/duzyCanon\/variants\/([\w-]+)\/tiers\/(\d+)\/price$/,
    (m) => `plakaty-duzy-canon-${m[1]}-${m[2]}`,
  ],
  [/^dyplomy\/(\d+)\/price$/, (m) => `dyplomy-qty-${m[1]}`],
  [/^dyplomy-eko\/(A\d)\/(\d+)\/price$/, (m) => `dyplomy-eko-${m[1]}-qty-${m[2]}`],
  [/^(uslugi|artykuly)\/([\w+-]+)\/price$/, (m) => `${m[1]}-${m[2]}`],
  [/^uslugi\/formatowanie\/price(Min|Max)$/, () => "uslugi-formatowanie"],
  [/^uslugi\/poprawki-graficzne\/priceMin$/, () => "demo-uslugi-minimum"],
];

function a4a3(color, format, from) {
  return `druk-${color === "bw" ? "bw" : "kolor"}-${format.toLowerCase()}-${from}`;
}

function binding(path) {
  return `laminowanie-bindowanie-${path.replaceAll("/", "-").replace("100+", "100plus")}`;
}

// Liczby, które nie są kwotami: ilości, wymiary, procenty i mnożniki rabatów.
const NOT_A_PRICE =
  /(^|\/)(from|to|min|max|qty|minQty|maxQty|width|height|w|l|length|tolerance|value|factor|satin|express|surcharge_factor|minimumM2|bulkDiscount\w*|modifier-[\w-]+|wlepki-modifier-mocny-klej)$/;

function pathSegment(item, index) {
  if (!item || typeof item !== "object") return String(index);
  return String(item.id ?? item.qty ?? item.from ?? item.min ?? index);
}

export const missingDemoPrices = new Set();

/** Klucz cennika dla miejsca w danych albo null, gdy to miejsce nie jest znane. */
export function priceKeyAt(path) {
  for (const [pattern, toKey] of PATHS) {
    const match = pattern.exec(path);
    if (match) return toKey(match);
  }
  return null;
}

function priceAt(path, original) {
  // Brak ceny (null, 0) zostaje brakiem, żeby demo pokazywało „—” tak jak program.
  if (!original) return original;
  const key = priceKeyAt(path);
  if (key !== null) {
    if (NOT_A_PRICE.test(key)) return original;
    const price = demoPrice(key);
    if (price === null) missingDemoPrices.add(path);
    return price;
  }
  if (NOT_A_PRICE.test(path)) return original;
  // Nieznana kwota nie trafia do demo: „—” zamiast prawdziwej ceny.
  missingDemoPrices.add(path);
  return null;
}

export function demoData(node, path = "", at = priceAt) {
  const join = (segment) => (path ? `${path}/${segment}` : segment);
  if (Array.isArray(node))
    return node.map((item, i) => demoData(item, join(pathSegment(item, i)), at));
  if (node && typeof node === "object")
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, demoData(v, join(k), at)]));
  if (typeof node === "number") return at(path, node);
  if (typeof node === "string" && path.endsWith("/note"))
    return node
      .replace(/\d+ zł = godzina/, `${SINGLE["uslugi-formatowanie"]} zł = godzina`)
      .replace(/(kwota) \d+ zł/, `$1 ${SINGLE["demo-uslugi-minimum"]} zł`);
  return node;
}

export function readDemoJson(path) {
  const data = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
  const file = path.split(/[\\/]/).pop();
  if (file === "uslugi.json" || file === "artykuly-biurowe.json") {
    const root = file === "uslugi.json" ? "uslugi" : "artykuly";
    return {
      ...data,
      categories: data.categories.map((c) => ({ ...c, items: demoData(c.items, root) })),
    };
  }
  if (file === "cad-upload.json") return { ...data, items: demoData(data.items) };
  if (!Array.isArray(data)) return demoData(data);
  // „Zamówienia zewnętrzne” to odnośnik do dostawcy Raz Dwa, nie funkcja programu.
  return demoData(data.filter((item) => item.id !== "zamowienia-zewnetrzne"));
}

export const pln = (key) => demoPrice(key).toFixed(2).replace(".", ",");
const whole = (key) => String(demoPrice(key));

function replaceStrict(text, pattern, value, where) {
  if (!text.match(pattern))
    throw new Error(`demo: w ${where} nie ma ${pattern}; popraw scripts/demo-prices.mjs`);
  return text.replace(pattern, value);
}

/** Kwoty wpisane na stałe w HTML. Te, które widok i tak podmienia, stają się „—”. */
const HTML = {
  "laminowanie.html": [
    [/STANDARD \(25 zł\)/, () => `STANDARD (${whole("laminowanie-oprawa-kanalowa-standard")} zł)`],
    [/KOLORY \(35 zł\)/, () => `KOLORY (${whole("laminowanie-oprawa-kanalowa-pozostale")} zł)`],
    [
      /Bez napisu Standard \(20 zł\)/,
      () => `Bez napisu Standard (${whole("laminowanie-oprawa-kanalowa-bez-napisu")} zł)`,
    ],
    [
      /Wkarta okładka \(10 zł\)/,
      () => `Wkarta okładka (${whole("laminowanie-oprawa-kanalowa-wkarta")} zł)`,
    ],
    [
      /Rozszycie oprawy twardej – od 25 do 40 zł/,
      () =>
        `Rozszycie oprawy twardej – od ${whole("laminowanie-oprawa-twarda-rozszycie")} do ${whole("demo-twarda-max")} zł`,
    ],
    [
      /Ponowne zszycie oprawy twardej – od 25 do 40 zł/,
      () =>
        `Ponowne zszycie oprawy twardej – od ${whole("laminowanie-oprawa-twarda-ponowne-zszycie")} do ${whole("demo-twarda-max")} zł`,
    ],
  ],
  "cad-upload.html": [
    [/Email \(\+1 zł\)/, () => `Email (+${whole("druk-email")} zł)`],
    [/od klienta \(4,00 zł/, () => `od klienta (${pln("cad-klient-skladanie")} zł`],
    [/nieformatowych \(2,50 zł/, () => `nieformatowych (${pln("cad-nieformatowe-skladanie")} zł`],
    [/wzmacniających \(0,80 zł/, () => `wzmacniających (${pln("cad-paski-wzmacniajace")} zł`],
  ],
  "druk-a4-a3-skan.html": [
    [/Naklejka A6 \(\+1,60 zł/, () => `Naklejka A6 (+${pln("druk-label-sticker")} zł`],
    [/Koszulka \(\+0,80 zł/, () => `Koszulka (+${pln("druk-koszulka")} zł`],
  ],
  "plakaty.html": trimmerLabels(),
  "plakaty-a4-a3.html": trimmerLabels(),
};

function trimmerLabels() {
  return [
    [/trymer \(\+1,00 zł/, () => `trymer (+${pln("demo-trymer-2")} zł`],
    [/trymer \(\+2,00 zł/, () => `trymer (+${pln("demo-trymer-4")} zł`],
  ];
}

export function demoHtml(file, html) {
  // Kwoty wstawione przez reguły są chronione znacznikiem przed zamianą na „—”.
  const keep = (text) => text.replace(/\d+(?:,\d+)?(?= zł| do )/g, "\u0001$&");
  let out = html;
  for (const [pattern, value] of HTML[file] ?? [])
    out = replaceStrict(out, pattern, () => keep(value()), file);
  return out
    .replace(
      /(data-rate-fixed="([\w-]+)" data-rate-default=")[\d.]+(">)[\d.,]+/g,
      (_, head, key, mid) => `${head}${demoPrice(key)}${mid}${pln(key)}`
    )
    .replace(/(?<![\d,\u0001])(\d+(?:,\d{1,2})?)\s?zł/g, (text, amount) =>
      Number(amount.replace(",", ".")) === 0 ? text : "—"
    )
    .replaceAll("\u0001", "");
}

/** Kwoty awaryjne wpisane w kodzie źródłowym. */
const CODE = {
  "categories/plakaty.ts": (code) =>
    code.replace(
      /id: "([\w-]+)",\s+name: "[^"]+",\s+tiers: \[([\s\S]*?)\]/g,
      (block, variant, tiers) =>
        block.replace(tiers, () =>
          tiers.replace(
            /qty: (\d+), price: [\d.]+/g,
            (_, qty) => `qty: ${qty}, price: ${demoPrice(`plakaty-duzy-canon-${variant}-${qty}`)}`
          )
        )
    ),
  "categories/canvas.ts": [
    [/customPricePerM2 \?\? 180/g, () => `customPricePerM2 ?? ${demoPrice("canvas-m2-unframed")}`],
  ],
  "views/canvas-fixed.ts": [
    [/pricePerM2 \?\? 180/g, () => `pricePerM2 ?? ${demoPrice("canvas-m2-unframed")}`],
    [
      /customPricePerCmBorder \?\? 0\.22/g,
      () => `customPricePerCmBorder ?? ${demoPrice("canvas-framed-custom-border")}`,
    ],
  ],
  "views/roll-up.ts": [
    [/labor \?\? 50/g, () => `labor ?? ${demoPrice("rollup-wymiana-labor")}`],
    [/print_per_m2 \?\? 80/g, () => `print_per_m2 ?? ${demoPrice("rollup-wymiana-m2")}`],
  ],
  "categories/druk-a4-a3-skan.ts": [
    [
      /label_sticker_cost \?\? 1\.6/g,
      () => `label_sticker_cost ?? ${demoPrice("druk-label-sticker")}`,
    ],
    [/\(\+1\.00 zł\)/g, () => `(+${pln("druk-email")} zł)`],
  ],
  "views/druk-a4-a3-skan-view.ts": [
    [/email_price \?\? 1\b/g, () => `email_price ?? ${demoPrice("druk-email")}`],
    [
      /label_sticker_cost \?\? 1\.6/g,
      () => `label_sticker_cost ?? ${demoPrice("druk-label-sticker")}`,
    ],
    [/sleeve_price \?\? 0\.8/g, () => `sleeve_price ?? ${demoPrice("druk-koszulka")}`],
    [/naklejka A6: \+1,60 zł/g, () => `naklejka A6: +${pln("druk-label-sticker")} zł`],
  ],
  "categories/druk-cad.ts": [[/\b1[24]\.[05]0 zł/g, () => "— zł"]],
  "core/compat.ts": [
    [
      /getWfScanPricePerCm\(\) \|\| 0\.08/g,
      () => `getWfScanPricePerCm() || ${demoPrice("cad-skanowanie")}`,
    ],
  ],
  "views/laminowanie.ts": [
    [
      /const BINDOWANIE_FALLBACK = \{[\s\S]*?\n\} as const;/,
      (block) =>
        block.replace(
          /"([\d-]+)": \{ (.*) \}/g,
          (_, volume, body, at) =>
            `"${volume}": { ${bindingFallback(at < block.indexOf("metal:") ? "plastik" : "metal", volume, body)} }`
        ),
    ],
    [
      /"(laminowanie-oprawa-[\w-]+)",(\s*Number\([^)]*?\?\? )[\d.]+/g,
      (_, key, head) => `"${key}",${head}${demoPrice(key)}`,
    ],
    [
      /"artykuly-plyty-dvd", 3\.2/g,
      () => `"artykuly-plyty-dvd", ${demoPrice("artykuly-plyty-cd")}`,
    ],
    [/\? 0 : 3\.2;/g, () => `? 0 : ${demoPrice("artykuly-plyty-cd")};`],
  ],
  "views/plakaty-a4-a3.ts": trimmerRates(),
  "views/plakaty-wf.ts": trimmerRates(),
  "views/ustawienia.ts": [
    [
      /\(25–40 zł\)/g,
      () => `(${whole("laminowanie-oprawa-twarda-rozszycie")}–${whole("demo-twarda-max")} zł)`,
    ],
  ],
};

function trimmerRates() {
  return [
    [/surcharge \+= qty \* 1;/g, () => `surcharge += qty * ${demoPrice("demo-trymer-2")};`],
    [/surcharge \+= qty \* 2;/g, () => `surcharge += qty * ${demoPrice("demo-trymer-4")};`],
  ];
}

function bindingFallback(kind, volume, body) {
  const at = (rest) => demoPrice(`laminowanie-bindowanie-${kind}-${volume}-${rest}`);
  return body
    .replace(/(listwa|spirala): [\d.]+/g, (_, type) => `${type}: ${at(`do20-${type}`)}`)
    .replace(/(do\d+): [\d.]+/g, (_, limit) => `${limit}: ${at(limit)}`)
    .replace(/"21-100": [\d.]+/, () => `"21-100": ${at("21-100")}`)
    .replace(/"100\+": [\d.]+/, () => `"100+": ${at("100plus")}`);
}

export function demoCode(path, source) {
  const file = path.split(/[\\/]/).slice(-2).join("/");
  const rules = CODE[file];
  let code = source;
  if (typeof rules === "function") code = rules(code);
  else for (const [pattern, value] of rules ?? []) code = replaceStrict(code, pattern, value, file);
  // resolveOptionalRate("klucz", 4.0) i podobne: druga wartość to cena awaryjna.
  return code.replace(/\b(\w+\(\s*"([\w-]+)",\s*)(\d+(?:\.\d+)?)(?=\s*\))/g, (whole, head, key) => {
    const price = NOT_A_PRICE.test(key) ? null : demoPrice(key);
    return price === null ? whole : `${head}${price}`;
  });
}

export function demoPricesPlugin() {
  return {
    name: "demo-prices",
    setup(build) {
      build.onLoad(
        { filter: /[\\/](prices|categories|normalized[\\/][^\\/]+)\.json$/ },
        (args) => ({
          contents: JSON.stringify(readDemoJson(args.path)),
          loader: "json",
        })
      );
      build.onLoad({ filter: /[\\/]core[\\/]external-links\.ts$/ }, () => ({
        contents: 'export const VIPERPRINT_URL = "#/";',
        loader: "ts",
      }));
      build.onLoad(
        { filter: /[\\/]src[\\/](categories|core|ui[\\/]views)[\\/][^\\/]+\.ts$/ },
        (args) => ({ contents: demoCode(args.path, readFileSync(args.path, "utf8")), loader: "ts" })
      );
      build.onEnd(() => {
        if (missingDemoPrices.size > 0)
          console.warn(
            `demo: brak wymyślonej ceny, w demo będzie „—”:\n${[...missingDemoPrices].join("\n")}`
          );
      });
    },
  };
}
