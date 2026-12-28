/**
 * Jednostka ilości kategorii i jej formy do tekstów (D-252 F). Jednostka jest cechą
 * kategorii (opis w src/config/addItemCategories.ts), nie pojedynczego produktu.
 * Kategoria bez opisu używa „szt.”, więc jej teksty zostają bez zmian.
 */
export interface UnitForms {
  /** Jak w opisie kategorii, np. „szt.”. */
  unit: string;
  /** Bez kropki, np. „szt” (pozycja koszyka, pole ilości). */
  bare: string;
  /** „za …”, np. „sztukę”; brak w opisie = „1 {unit}”. */
  perOne: string;
  /** „cena …”, np. „sztuki” (nagłówek ceny jednej sztuki); brak w opisie = „1 {unit}”. */
  oneOf: string;
  /** „ilość …”, np. „sztuk”; brak w opisie = jednostka. */
  many: string;
}

export const DEFAULT_UNIT_FORMS: UnitForms = {
  unit: "szt.",
  bare: "szt",
  perOne: "sztukę",
  oneOf: "sztuki",
  many: "sztuk",
};

export function unitForms(
  unit: string,
  extra: { unitPerOne?: string; unitOneOf?: string; unitMany?: string } = {}
): UnitForms {
  const trimmed = unit.trim() || DEFAULT_UNIT_FORMS.unit;
  return {
    unit: trimmed,
    bare: trimmed.replace(/\.$/, ""),
    perOne: extra.unitPerOne?.trim() || `1 ${trimmed}`,
    oneOf: extra.unitOneOf?.trim() || `1 ${trimmed}`,
    many: extra.unitMany?.trim() || trimmed,
  };
}

/** Teksty karty w kalkulatorze zależne od jednostki. */
export function cardUnitTexts(forms: UnitForms): {
  qtyLabel: string;
  unitPriceLabel: string;
  perUnitSuffix: string;
  tierQty: (qty: number) => string;
  cartHint: (qty: number) => string;
} {
  return {
    qtyLabel: `Ilość (${forms.bare}):`,
    unitPriceLabel: `Cena za ${forms.unit}:`,
    perUnitSuffix: `/ ${forms.unit}`,
    tierQty: (qty) => `${qty} ${forms.unit}`,
    cartHint: (qty) => `${qty} ${forms.bare}`,
  };
}
