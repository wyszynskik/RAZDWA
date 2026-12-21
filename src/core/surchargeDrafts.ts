/**
 * Trwały magazyn NIEZSYNCHRONIZOWANYCH dopłat globalnych („Dopłaty globalne").
 *
 * Problem, który rozwiązuje: definicja dopłaty dodana w Ustawieniach żyła
 * wyłącznie w pamięci karty (_draftVariantDefs) do czasu UDANEGO catalog.save.
 * Każde przeładowanie przed udanym zapisem — a także ręczne „Pobierz ceny z
 * arkusza", które podmienia rejestr wariantów na zdalny — gubiło ją po cichu,
 * zostawiając osieroconą stawkę modifier-dyn-*.
 *
 * Ten magazyn jest JEDYNYM źródłem prawdy o dopłatach, które jeszcze nie
 * dotarły do arkusza. Reguła niezmiennicza: trzyma WYŁĄCZNIE pozycje nigdy
 * nie zsynchronizowane z arkuszem — czyszczony tylko po udanym zapisie
 * (clearSurchargeDrafts) albo przy jawnym usunięciu/odrzuceniu zmian. Dzięki
 * temu applyCatalogState może bezpiecznie zachować lokalną niezapisaną dopłatę
 * przy scaleniu (preserwacja per klucz), a dopłata usunięta na innym
 * stanowisku — której TU nie ma — nadal poprawnie znika (propagacja usunięć,
 * D-214).
 *
 * Pure, poza odczytem/zapisem localStorage. Czytać świeżo (nie cache'ować).
 */
import type { VariantDefinition } from "../services/priceService";

export const SURCHARGE_DRAFTS_KEY = "razdwa_surcharge_drafts";

export interface SurchargeDraft {
  /** Surowy id dopłaty (bez prefiksu), np. "dwustronne". */
  id: string;
  /**
   * Żywa wartość klucza modifier-dyn-{id}: dla typu % ułamek (0.40 = +40%), dla
   * typu zł × ilość (D-234) kwota w zł za 1 szt. Typ czytamy z `variant.legend`
   * (decodeSurchargeLegend) — nazwa pola zostaje bez zmian, więc stare drafty
   * w localStorage nie wymagają migracji.
   */
  percent: number;
  /** Pełna definicja wariantu (klucz __surcharge__{id}, appliesToCategoryIds, …). */
  variant: VariantDefinition;
}

function isDraft(value: unknown): value is SurchargeDraft {
  if (!value || typeof value !== "object") return false;
  const d = value as Record<string, unknown>;
  return (
    typeof d.id === "string" &&
    d.id.length > 0 &&
    typeof d.percent === "number" &&
    Number.isFinite(d.percent) &&
    !!d.variant &&
    typeof d.variant === "object" &&
    typeof (d.variant as VariantDefinition).key === "string"
  );
}

export function getSurchargeDrafts(): SurchargeDraft[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(SURCHARGE_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isDraft);
  } catch {
    return [];
  }
}

function write(list: SurchargeDraft[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(SURCHARGE_DRAFTS_KEY, JSON.stringify(list));
  } catch {
    /* localStorage niedostępny/pełny — draft zostaje tylko w pamięci karty */
  }
}

/** Dodaje/zastępuje draft (dedup po id). */
export function upsertSurchargeDraft(draft: SurchargeDraft): void {
  const next = getSurchargeDrafts().filter((d) => d.id !== draft.id);
  next.push(draft);
  write(next);
}

export function removeSurchargeDraftById(id: string): void {
  write(getSurchargeDrafts().filter((d) => d.id !== id));
}

export function clearSurchargeDrafts(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(SURCHARGE_DRAFTS_KEY);
  } catch {
    /* ignore */
  }
}
