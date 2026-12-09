/**
 * Rozpoznanie materiału (papieru) Vouchera z klucza/kontekstu podgrupy —
 * wyłącznie do GRUPOWANIA w panelu Ustawień (nagłówki). Nie wpływa na cenę
 * (D-207: cena bazowa czyta tylko klucze `vouchery-{qty}-{jed|dwu}`, patrz
 * getResolvedBaseTiers w categories/vouchery.ts) ani na zapisane
 * klucze/etykiety.
 *
 * Słownik tokenów materiału = papiery kalkulatora (docs/categories/vouchery.html):
 * kreda/satyna w gramaturach 130/170/200/250/300/350, oraz Modigliani
 * (bez gramatury). Klientka wpisuje materiał jako wolny tekst (pole
 * "Materiał" przy tworzeniu podgrupy) albo jako część nazwy podgrupy/prefiksu
 * — dopasowanie jest tekstowe (tokeny, nie dokładny string), żeby złapać
 * "Satyna 300g", "satyna-300g", "SATYNA_300" jednocześnie.
 */
const GRAMATURY = ["130", "170", "200", "250", "300", "350"] as const;

function stripDiacritics(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * Exported for reuse by Dyplomy's panel grouping (ustawienia.ts) — same
 * token dictionary (kreda/satyna z gramaturą, Modigliani), inny konsument.
 * Zachowanie Voucherów bez zmian (patrz tests/ustawienia-vouchery-material-groups.test.ts).
 */
export function detectMaterialToken(rawText: string): string | null {
  const text = stripDiacritics(rawText).toLowerCase();

  if (/modigliani/.test(text)) return "MODIGLIANI";

  const withGramatura = text.match(new RegExp(`(kreda|satyna)[^a-z0-9]*(${GRAMATURY.join("|")})`));
  if (withGramatura) return `${withGramatura[1].toUpperCase()} ${withGramatura[2]}G`;

  const plain = text.match(/(?:^|[^a-z])(kreda|satyna)(?:[^a-z]|$)/);
  if (plain) return plain[1].toUpperCase();

  return null;
}

/** Klucz bazowy Vouchera: `vouchery-{ilość}-{jed|dwu}` — zawsze kreda. */
export function isVoucheryBaseKey(key: string): boolean {
  return /^vouchery-\d+-(jed|dwu)$/.test(key);
}

export interface VoucheryMaterialContext {
  /** Wolny tekst z pola "Materiał" zapisanego na wariancie (materialSizeOptions[0].material). */
  materialSizeOptionText?: string;
  /** Prefiks podkategorii (np. "vouchery-satyna-300g-jednostronna-"). */
  subcategoryPrefix?: string;
  /** Etykieta podgrupy wpisana przez admina (np. "Satyna 300g jednostronna"). */
  subgroupLabel?: string;
}

/**
 * Rozpoznaje materiał Vouchera. Kolejność źródeł: (1) wolny tekst materiału
 * zapisany na wariancie, (2) prefiks podkategorii, (3) etykieta podgrupy,
 * (4) klucz bazowy → "KREDA", (5) nic nie pasuje → "INNE MATERIAŁY".
 */
export function getVoucheryMaterial(key: string, context: VoucheryMaterialContext = {}): string {
  if (context.materialSizeOptionText) {
    const fromMaterial = detectMaterialToken(context.materialSizeOptionText);
    if (fromMaterial) return fromMaterial;
  }
  if (context.subcategoryPrefix) {
    const fromPrefix = detectMaterialToken(context.subcategoryPrefix);
    if (fromPrefix) return fromPrefix;
  }
  if (context.subgroupLabel) {
    const fromLabel = detectMaterialToken(context.subgroupLabel);
    if (fromLabel) return fromLabel;
  }
  if (isVoucheryBaseKey(key)) return "KREDA";
  return "INNE MATERIAŁY";
}
