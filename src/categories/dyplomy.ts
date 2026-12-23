import { CategoryModule } from "../ui/router";
import { getPrice } from "../services/priceService";
import {
  extractQuantityFromText,
  getDefaultPricesMap,
  getInterpolatedPrice,
  resolveStoredPrice,
  tombstonedQuantities,
} from "../core/compat";
import { applySurcharges } from "../core/dynamicSurcharges";
import {
  getCombinedMaterials,
  type DynamicMaterialCategoryId,
  type MaterialTier,
} from "../core/dynamicMaterials";
import {
  getDyplomySubgroupPaperTables,
  type DyplomyPaperFormat,
  type DyplomyPaperPoint,
} from "../core/dyplomyPaperTables";

type DyplomyTier = { qty: number; price: number };

function parseDyplomyQtyKey(key: string): number | null {
  const m = key.match(/^dyplomy-qty-(\d+)$/);
  return m ? Number.parseInt(m[1], 10) : null;
}

export function getResolvedDyplomyTiers(): DyplomyTier[] {
  const baseTiers = (getPrice("dyplomy") as DyplomyTier[] | undefined) ?? [];
  // Trwałe usunięcie (D-xxx, generalizacja z Zaproszeń/Ulotek): próg znacznikowany
  // __deleted__ wycinamy PRZED zbudowaniem tablicy — ani fabryczny punkt, ani
  // jego nadpisanie z defaultPrices nie wracają.
  const removedQuantities = tombstonedQuantities("dyplomy-qty-", parseDyplomyQtyKey);
  const tiersByQty = new Map<number, DyplomyTier>();

  for (const tier of baseTiers) {
    if (removedQuantities.has(tier.qty)) continue;
    tiersByQty.set(tier.qty, {
      qty: tier.qty,
      price: resolveStoredPrice(`dyplomy-qty-${tier.qty}`, tier.price),
    });
  }

  const storedPrices = getDefaultPricesMap();
  for (const [key, priceValue] of Object.entries(storedPrices)) {
    if (typeof priceValue !== "number" || !key.startsWith("dyplomy-qty-")) continue;

    // W-1/D-223: ilość progu tylko z klucza — etykieta jest wyłącznie nazwą
    // (lokalna, różna na stanowiskach) i nie może zmieniać ceny.
    const quantity = extractQuantityFromText(key);
    if (!quantity || removedQuantities.has(quantity)) continue;

    tiersByQty.set(quantity, { qty: quantity, price: priceValue });
  }

  return [...tiersByQty.values()].sort((a, b) => a.qty - b.qty);
}

function getSelectedDyplomyTier(qty: number, tiers: DyplomyTier[]): DyplomyTier {
  let selectedTier = tiers[0];

  for (const tier of tiers) {
    if (qty >= tier.qty) {
      selectedTier = tier;
    } else {
      break;
    }
  }

  return selectedTier;
}

function getPriceForQuantity(qty: number): number | null {
  const tiers = getResolvedDyplomyTiers();
  // D-110: powyżej najwyższego punktu ekstrapolacja per sztuka (nie flat),
  // ciągła na granicy, zaczepiona o najwyższy istniejący punkt. D-102: null,
  // gdy drabina nie ma ani jednego dodatniego punktu (np. wszystkie progi
  // trwale usunięte).
  return getInterpolatedPrice(tiers, qty, "per-unit");
}

function dyplomyMaterialCategoryId(format: "A4" | "A5"): DynamicMaterialCategoryId {
  return format === "A4" ? "dyplomyA4" : "dyplomyA5";
}

function tierPriceForQty(tiers: MaterialTier[], qty: number): number | null {
  const matching = tiers.filter((t) => qty >= t.min && (t.max === null || qty <= t.max));
  if (matching.length === 0) return null;
  return matching[matching.length - 1].price;
}

/**
 * Cena każdej wycenionej gramatury kredy dla danego formatu przy danej
 * ilości, z OBU źródeł panelu:
 * - tabele-podkategorie (kreator "Dodaj wariant", punkty ilości) — cena
 *   interpolowana liniowo między punktami, powyżej ostatniego punktu
 *   ekstrapolowana per sztuka (D-110);
 * - "Dodaj materiał" (kreda-{g}, progi zakresowe) — cena progu, w którym
 *   mieści się ilość; przy tej samej gramaturze w obu źródłach wygrywa
 *   materiał (docelowy mechanizm — pozwala płynnie przemigrować tabelę).
 */
function kredaGramaturaPriceMap(format: DyplomyPaperFormat, qty: number): Map<number, number> {
  const prices = new Map<number, number>();

  for (const table of getDyplomySubgroupPaperTables(format)) {
    // Mapa indeksowana GRAMATURĄ (nie ilością) — "czy ta gramatura jest
    // śledzona" musi przetrwać nawet gdy jej cena wyjdzie ≤0/NaN po D-102,
    // inaczej resolveDyplomyKredaPrice/resolveDyplomyKreda350Price (niżej)
    // fałszywie uznałyby ją za "nieśledzoną" i wróciły do starej, płaskiej
    // tabeli (zupełnie inny model cenowy) zamiast pokazać "—" w nowym.
    // 0 jako sentinel "cena do uzupełnienia" jest tu zamierzony — patrz
    // `?? 0` w resolveDyplomyKredaPrice.
    const price = getInterpolatedPrice(table.points, qty, "per-unit") ?? 0;
    prices.set(table.gramatura, price);
  }

  // A3 nie ma kategorii materiałów „Dodaj materiał" (dyplomyA3) — jego cennik
  // pochodzi WYŁĄCZNIE z tabel-podkategorii (size a3), nigdy z „Dodaj materiał".
  // Dlatego dyplomyMaterialCategoryId NIE jest dla A3 wołane (D-219).
  if (format !== "A3") {
    for (const material of getCombinedMaterials(dyplomyMaterialCategoryId(format))) {
      const match = /^kreda-(\d+)$/.exec(material.id);
      if (!match) continue;
      const price = tierPriceForQty(material.tiers, qty);
      if (price !== null) prices.set(Number(match[1]), price);
    }
  }

  return prices;
}

/**
 * Cena kredy dla danej gramatury i ilości — interpolowana między gramaturami
 * faktycznie wycenionymi w panelu (podkategorie-tabele papieru oraz "Dodaj
 * materiał"). Poniżej najniższej wycenionej gramatury → cena tej najniższej
 * (D-201: poniżej 250g liczy się jak 250g); pomiędzy dwiema → liniowo.
 *
 * Zwraca null (sygnał fallbacku na starą tabelę, D-111) w dwóch sytuacjach:
 * - żadna gramatura tego formatu nie jest wyceniona;
 * - żądana gramatura jest POWYŻEJ najwyższej wycenionej — zaniżenie ceny
 *   przez przycięcie w dół byłoby realną stratą (żywy przypadek: A4 ma
 *   wycenioną tylko kredę 250g, a ceny A4 350g wciąż trzyma stara tabela).
 */
export function resolveDyplomyKredaPrice(
  format: DyplomyPaperFormat,
  gramatura: number,
  qty: number
): number | null {
  const points = [...kredaGramaturaPriceMap(format, qty).entries()]
    .map(([g, price]) => ({ qty: g, price }))
    .sort((a, b) => a.qty - b.qty);

  if (points.length === 0) return null;
  if (gramatura > points[points.length - 1].qty) return null;
  // Dopasowanie DOKŁADNE (dominujący przypadek — "paperVal" w UI jest zawsze
  // jedną z predefiniowanych gramatur) zwraca cenę tej gramatury wprost,
  // nawet gdy wynosi 0 ("do uzupełnienia", D-102) — inaczej
  // getInterpolatedPrice odfiltrowałby ten punkt jako nieważny i
  // zinterpolowałby między sąsiednimi gramaturami, wymyślając cenę, którą
  // nikt nie potwierdził, zamiast poprawnie pokazać "—" dla TEJ gramatury.
  const exact = points.find((p) => p.qty === gramatura);
  if (exact) return exact.price;
  return getInterpolatedPrice(points, gramatura, "flat");
}

export interface DyplomyKredaLegendEntry {
  gramatura: number;
  /** Progi zakresowe ze źródła "Dodaj materiał". */
  tiers?: MaterialTier[];
  /** Punkty ilości ze źródła podkategorii-tabel (D-110). */
  points?: DyplomyPaperPoint[];
}

/**
 * Wycenione gramatury kredy dla danego formatu, z pełnymi progami/punktami
 * ilościowymi — źródło danych legendy cennika w widoku klienta. Łączy oba
 * źródła panelu (przy tej samej gramaturze wygrywa materiał, jak w wycenie).
 * Pusta tablica = nowy model nieaktywny (legenda pokazuje stare progi).
 */
export function getDyplomyKredaMaterials(format: DyplomyPaperFormat): DyplomyKredaLegendEntry[] {
  const byGramatura = new Map<number, DyplomyKredaLegendEntry>();

  for (const table of getDyplomySubgroupPaperTables(format)) {
    byGramatura.set(table.gramatura, { gramatura: table.gramatura, points: table.points });
  }

  // A3: tylko tabele-podkategorie, bez „Dodaj materiał" (jak w kredaGramaturaPriceMap, D-219).
  if (format !== "A3") {
    for (const material of getCombinedMaterials(dyplomyMaterialCategoryId(format))) {
      const match = /^kreda-(\d+)$/.exec(material.id);
      if (!match) continue;
      const gramatura = Number(match[1]);
      byGramatura.set(gramatura, { gramatura, tiers: material.tiers });
    }
  }

  return [...byGramatura.values()].sort((a, b) => a.gramatura - b.gramatura);
}

/** Cena kredy 350g dla danego formatu i ilości — baza dla Modigliani. Null, gdy nie jest jeszcze wyceniona. */
export function resolveDyplomyKreda350Price(
  format: DyplomyPaperFormat,
  qty: number
): number | null {
  return kredaGramaturaPriceMap(format, qty).get(350) ?? null;
}

export interface DyplomyOptions {
  format?: "A4" | "A5" | "A3";
  qty: number;
  isSatin: boolean;
  isModigliani?: boolean;
  /**
   * Gramatura (g/m²) wybranego papieru kreda/satyna — klucz do nowego
   * mechanizmu cen per-papier (dynamicMaterials, kategorie "dyplomyA4"/
   * "dyplomyA5"). Brak wartości = stary, płaski mechanizm bez zmian.
   */
  gramatura?: number;
  express: boolean;
  /** Ids of admin-defined dopłaty globalne (core/dynamicSurcharges.ts) checked by the customer. */
  checkedSurchargeIds?: string[];
}

export function calculateDyplomy(options: DyplomyOptions) {
  const format = options.format ?? "A4";
  const satinRate = resolveStoredPrice("modifier-satyna", 0.12);
  const modiglianiRate = resolveStoredPrice("modifier-modigliani", 0.2);
  const expressRate = resolveStoredPrice("modifier-express", 0.2);

  const newKredaPrice =
    !options.isModigliani && options.gramatura != null
      ? resolveDyplomyKredaPrice(format, options.gramatura, options.qty)
      : null;
  const newKreda350Price = options.isModigliani
    ? resolveDyplomyKreda350Price(format, options.qty)
    : null;
  const usingNewPaperModel = options.isModigliani
    ? newKreda350Price !== null
    : newKredaPrice !== null;

  // D-219: A3 liczy się WYŁĄCZNIE z tabel papieru A3. Bez wycenionej tabeli
  // (brak cen, gramatura powyżej najwyższej wycenionej, Modigliani bez kredy
  // 350g A3) — brak ceny, NIGDY fallback na starą płaską tabelę dyplomy-qty-*
  // (D-111 dotyczy tylko A4/A5). Widok pokazuje „—" i blokuje koszyk (D-102).
  if (!usingNewPaperModel && format === "A3") {
    return {
      tierPrice: null,
      basePrice: null,
      modifiersTotal: 0,
      totalPrice: null,
      appliedModifiers: [],
      usingNewPaperModel,
    };
  }

  let tierPrice: number | null;
  let basePrice: number | null;
  let materialModifiersTotal = 0;
  const appliedModifiers: string[] = [];

  if (usingNewPaperModel) {
    // Papier jako realny wymiar ceny: Modigliani = cena satyny dla tej
    // gramatury + 20% (D-201), liczone od kredy 350g tego formatu — tak samo
    // jak w płaskiej tabeli (gałąź B); każdy inny papier (kreda/satyna danej
    // gramatury) liczy się od ceny kredy zinterpolowanej po gramaturze,
    // +satyna% gdy wybrana.
    if (options.isModigliani) {
      tierPrice = newKreda350Price as number;
      basePrice = tierPrice;
      const satinModifier = basePrice * satinRate;
      const satinSubtotal = basePrice + satinModifier;
      const modiglianiModifier = satinSubtotal * modiglianiRate;
      materialModifiersTotal = satinModifier + modiglianiModifier;
      appliedModifiers.push("satin");
      appliedModifiers.push("modigliani");
    } else {
      tierPrice = newKredaPrice as number;
      basePrice = tierPrice;
      if (options.isSatin) {
        materialModifiersTotal = basePrice * satinRate;
        appliedModifiers.push("satin");
      }
    }
  } else {
    // Stara płaska tabela (D-111) — bez rabatu -12% od 6 szt (usunięty, D-202)
    // i bez wymiaru zadruku (dwustronne = dopłata globalna, D-203).
    tierPrice = getPriceForQuantity(options.qty);
    basePrice = tierPrice;

    // D-102: drabina bez ani jednego dodatniego progu — brak ceny, nigdy
    // 0 zł. Satyna/Modigliani/dopłaty/EXPRESS nie liczą się na null.
    if (basePrice === null) {
      return {
        tierPrice: null,
        basePrice: null,
        modifiersTotal: 0,
        totalPrice: null,
        appliedModifiers: [],
        usingNewPaperModel,
      };
    }

    if (options.isModigliani) {
      const satinModifier = basePrice * satinRate;
      const satinSubtotal = basePrice + satinModifier;
      const modiglianiModifier = satinSubtotal * modiglianiRate;
      materialModifiersTotal = satinModifier + modiglianiModifier;
      appliedModifiers.push("satin");
      appliedModifiers.push("modigliani");
    } else if (options.isSatin) {
      materialModifiersTotal = basePrice * satinRate;
      appliedModifiers.push("satin");
    }
  }

  // D-113: baza z papierem → satyna/Modigliani → dopłaty globalne →
  // EXPRESS mnożnikiem na końcu, jedno zaokrąglenie (jak finalizeSatynaPrice).
  let price = basePrice + materialModifiersTotal;
  price = applySurcharges("dyplomy", price, options.checkedSurchargeIds ?? []);
  if (options.express) {
    price = price * (1 + expressRate);
    appliedModifiers.push("express");
  }
  const totalPrice = parseFloat(price.toFixed(2));
  const modifiersTotal = parseFloat((totalPrice - basePrice).toFixed(2));

  return {
    tierPrice,
    basePrice,
    modifiersTotal,
    totalPrice,
    appliedModifiers,
    usingNewPaperModel,
  };
}

export interface DyplomyLegendRow {
  qty: number;
  /** Cena efektywna wybranego papieru przy tej ilości; null = niewycenialna (D-102). */
  price: number | null;
}

/**
 * Progi cenowe legendy dla WYBRANEGO papieru (kreda/satyna/Modigliani) danego
 * formatu. Każdy wiersz liczy się tą samą ścieżką co wycena — przez
 * calculateDyplomy — więc legenda jest grosz w grosz zgodna z koszykiem bez
 * duplikowania formuł satyny/Modigliani.
 *
 * Cena wiersza = totalPrice przy express:false i pustej liście dopłat — czysta
 * drabina papieru, nie suma koszyka. applySurcharges z pustą listą jest no-op,
 * a EXPRESS pomijamy, więc zostaje sama baza + satyna/Modigliani (D-201).
 *
 * D-102: cena niewycenialna (≤0, nieliczbowa, pusta tabela bazowa) → null;
 * renderowana jako "—", nigdy 0,00. Gramatura powyżej najwyższej wycenionej
 * spada na starą płaską tabelę wewnątrz calculateDyplomy (D-111) — legenda
 * pokazuje realnie liczoną cenę, nie "—".
 */
export function getDyplomyLegendRows(
  format: DyplomyPaperFormat,
  paperVal: string
): DyplomyLegendRow[] {
  const isSatin = paperVal.startsWith("satyna");
  const isModigliani = paperVal === "modigliani";
  const gramaturaMatch = /_(\d+)$/.exec(paperVal);
  const gramatura = gramaturaMatch ? Number(gramaturaMatch[1]) : undefined;

  const materials = getDyplomyKredaMaterials(format);
  if (materials.length === 0) return [];

  const baseGramatura = isModigliani ? 350 : gramatura;
  const ownEntry = materials.find((m) => m.gramatura === baseGramatura);

  const thresholds = new Set<number>();
  const collect = (entry: DyplomyKredaLegendEntry): void => {
    (entry.points ?? []).forEach((p) => thresholds.add(p.qty));
    (entry.tiers ?? []).forEach((t) => thresholds.add(t.min));
  };
  if (ownEntry) {
    collect(ownEntry);
  } else {
    materials.forEach(collect);
  }

  return [...thresholds]
    .sort((a, b) => a - b)
    .map((qty) => {
      let price: number | null = null;
      try {
        const result = calculateDyplomy({
          format,
          qty,
          isSatin,
          isModigliani,
          gramatura,
          express: false,
          checkedSurchargeIds: [],
        });
        const paperPrice = result.totalPrice;
        price =
          paperPrice !== null && Number.isFinite(paperPrice) && paperPrice > 0 ? paperPrice : null;
      } catch {
        price = null;
      }
      return { qty, price };
    });
}

export type DyplomyEkoFormat = "A5" | "A4" | "A3";

export interface DyplomyEkoOptions {
  format: DyplomyEkoFormat;
  qty: number;
  isSatin: boolean;
  express: boolean;
  /** Ids of admin-defined dopłaty globalne (core/dynamicSurcharges.ts) checked by the customer. */
  checkedSurchargeIds?: string[];
}

export function getResolvedDyplomyEkoTiers(format: DyplomyEkoFormat): DyplomyTier[] {
  const ekoData = getPrice("dyplomy-eko") as Record<string, DyplomyTier[]> | undefined;
  const baseTiers = ekoData?.[format] ?? [];
  const keyPrefix = `dyplomy-eko-${format}-qty-`;
  // Trwałe usunięcie (patrz getResolvedDyplomyTiers powyżej) — ten sam mechanizm,
  // osobny prefiks per format (A5/A4/A3 mają niezależne drabiny progów).
  const removedQuantities = tombstonedQuantities(keyPrefix, (key) => {
    const m = key.match(/^dyplomy-eko-[A-Za-z0-9]+-qty-(\d+)$/);
    return m ? Number.parseInt(m[1], 10) : null;
  });
  const tiersByQty = new Map<number, DyplomyTier>();

  for (const tier of baseTiers) {
    if (removedQuantities.has(tier.qty)) continue;
    tiersByQty.set(tier.qty, {
      qty: tier.qty,
      price: resolveStoredPrice(`${keyPrefix}${tier.qty}`, tier.price),
    });
  }

  const storedPrices = getDefaultPricesMap();
  for (const [key, priceValue] of Object.entries(storedPrices)) {
    if (typeof priceValue !== "number" || !key.startsWith(keyPrefix)) continue;

    // W-1/D-223: ilość progu tylko z klucza — etykieta jest wyłącznie nazwą
    // (lokalna, różna na stanowiskach) i nie może zmieniać ceny.
    const quantity = extractQuantityFromText(key);
    if (!quantity || removedQuantities.has(quantity)) continue;

    tiersByQty.set(quantity, { qty: quantity, price: priceValue });
  }

  return [...tiersByQty.values()].sort((a, b) => a.qty - b.qty);
}

export function calculateDyplomyEko(options: DyplomyEkoOptions) {
  const tiers = getResolvedDyplomyEkoTiers(options.format);
  // D-110: powyżej najwyższego punktu per sztuka (jak główna drabina Dyplomów).
  const basePrice = getInterpolatedPrice(tiers, options.qty, "per-unit");
  const satinRate = resolveStoredPrice("modifier-satyna-eko", 0.07);
  const expressRate = resolveStoredPrice("modifier-express", 0.2);

  const appliedModifiers: string[] = [];

  // D-102: drabina bez ani jednego dodatniego progu (pusta tabela albo
  // wszystkie progi ≤0/NaN) — brak ceny, nigdy 0 zł. Satyna/dopłaty/EXPRESS
  // nie liczą się na null.
  if (basePrice === null) {
    return { basePrice: null, modifiersTotal: 0, totalPrice: null, appliedModifiers: [] };
  }

  // D-113: baza → satyna → dopłaty globalne → EXPRESS mnożnikiem na końcu,
  // jedno zaokrąglenie (jak finalizeSatynaPrice).
  let price = basePrice;
  if (options.isSatin) {
    price = price * (1 + satinRate);
    appliedModifiers.push("satin");
  }
  price = applySurcharges("dyplomy-eko", price, options.checkedSurchargeIds ?? []);
  if (options.express) {
    price = price * (1 + expressRate);
    appliedModifiers.push("express");
  }
  const totalPrice = parseFloat(price.toFixed(2));
  const modifiersTotal = parseFloat((totalPrice - basePrice).toFixed(2));

  return {
    basePrice,
    modifiersTotal,
    totalPrice,
    appliedModifiers,
  };
}

export const dyplomyCategory: CategoryModule = {
  id: "dyplomy",
  name: "🎓 Dyplomy",
  mount: (container, ctx) => {
    container.innerHTML = `
      <div class="category-form">
        <h2>Dyplomy - Druk Cyfrowy</h2>
        <p style="color: #999; margin-bottom: 20px;">
          Kreda 200-300g. Format DL dwustronny. Cena zależy od ilości.
        </p>

        <div class="form-group">
          <label>Format:</label>
          <select id="format">
            <option value="DL">DL (99×210 mm) - dwustronny</option>
          </select>
        </div>

        <div class="form-group">
          <label>Ilość sztuk:</label>
          <input type="number" id="quantity" value="1" min="1" max="200">
        </div>

        <div class="form-group">
          <label>Papier:</label>
          <select id="paper">
            <option value="standard">Standardowy (kreda)</option>
            <option value="satin">Satynowy</option>
          </select>
        </div>

        <div id="price-tiers" style="background: #1a1a1a; padding: 15px; border-radius: 8px; margin: 20px 0;">
          <h4 style="color: #667eea; margin: 0 0 10px 0;">Przedziały cenowe:</h4>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px; font-size: 13px; color: #ccc;">
            ${getResolvedDyplomyTiers()
              .map((t) => `<div>${t.qty} szt → ${t.price} zł</div>`)
              .join("")}
          </div>
        </div>

        <div style="padding: 15px; background: #2a2a2a; border-radius: 8px; margin: 20px 0;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="color: #999;">Cena całkowita:</span>
            <strong id="total-price" style="font-size: 24px; color: #667eea;">0.00 zł</strong>
          </div>
          <p id="price-breakdown" style="color: #666; font-size: 12px; margin: 10px 0 0 0;"></p>
        </div>

        <div style="display: flex; gap: 10px;">
          <button id="calculate" class="btn-primary" style="flex: 1;">Oblicz cenę</button>
          <button id="addToBasket" class="btn-success" style="flex: 1;">DODAJ DO KOSZYKA</button>
        </div>
      </div>
    `;

    let currentPrice = 0;

    const calculateBtn = container.querySelector("#calculate");
    const addBtn = container.querySelector("#addToBasket");
    const totalDisplay = container.querySelector("#total-price");
    const breakdownDisplay = container.querySelector("#price-breakdown");

    calculateBtn?.addEventListener("click", () => {
      const quantity =
        parseInt((container.querySelector("#quantity") as HTMLInputElement).value) || 1;
      const paper = (container.querySelector("#paper") as HTMLSelectElement).value;

      // `dyplomyCategory` nie jest nigdzie zarejestrowane (realny widok to
      // ui/views/dyplomy.ts) — ta gałąź jest martwym kodem, stąd `?? 0`
      // zamiast pełnej obsługi D-102 jak w aktywnym widoku.
      const basePrice = getPriceForQuantity(quantity) ?? 0;
      const paperMultiplier =
        paper === "satin" ? 1 + resolveStoredPrice("modifier-satyna", 0.12) : 1;
      const expressMultiplier = ctx.expressMode
        ? 1 + resolveStoredPrice("modifier-express", 0.2)
        : 1;

      currentPrice = basePrice * paperMultiplier * expressMultiplier;

      if (totalDisplay) {
        totalDisplay.textContent = `${currentPrice.toFixed(2)} zł`;
      }

      if (breakdownDisplay) {
        const selectedTier = getSelectedDyplomyTier(quantity, getResolvedDyplomyTiers());
        breakdownDisplay.textContent = `${quantity} szt, przedział: ${selectedTier.qty}+ szt → ${basePrice.toFixed(2)} zł${paper === "satin" ? ` × ${paperMultiplier.toFixed(2)} (satyna)` : ""}`;
      }

      ctx.updateLastCalculated(currentPrice, `Dyplomy DL - ${quantity} szt`);
    });

    addBtn?.addEventListener("click", () => {
      if (currentPrice === 0) {
        alert("⚠️ Najpierw oblicz cenę!");
        return;
      }

      const quantity = (container.querySelector("#quantity") as HTMLInputElement).value;
      const paper = (container.querySelector("#paper") as HTMLSelectElement).value;

      // D-242: martwy kod (plik nie jest w routerze) — kontekst ceny tylko dla typecheck.
      ctx.addToBasket(
        {
          category: "Dyplomy",
          price: currentPrice,
          description: `DL dwustronny, ${quantity} szt, ${paper === "satin" ? "satyna" : "standard"}`,
        },
        { categoryId: "dyplomy", servicePrice: currentPrice }
      );

      alert(`✅ Dodano: ${currentPrice.toFixed(2)} zł`);
    });
  },
};
