/**
 * Stabilne grupowanie po tytule sekcji dla tabel panelu Ustawień.
 *
 * Kategoryjne funkcje sortujące (np. sortWizytowkiCategoryKeys) liczą rangę
 * grupy z regexów na kluczu — błąd w jednym regexie (np. literówka myślnik
 * vs podkreślnik) potrafi dać dwóm różnym grupom tę samą rangę, co przeplata
 * je w finalnej liście i powoduje powtarzające się nagłówki w renderTable
 * (nagłówek wstawiany tylko przy ZMIANIE tytułu względem poprzedniego
 * wiersza). groupContiguousBy to dodatkowa, generyczna warstwa bezpieczeństwa
 * nałożona NA WYNIK sortu: niezależnie od tego, jak kategoryjny sort
 * poukładał klucze, każdy unikalny tytuł trafia do jednego, nieprzerwanego
 * bloku — więc żaden nagłówek nie może się powtórzyć.
 *
 * Kolejność bloków = kolejność PIERWSZEGO wystąpienia tytułu w wejściu.
 * Kolejność WEWNĄTRZ bloku = kolejność wejścia (stabilna) — istniejący,
 * poprawny porządek "w grupie po ilości" przechodzi bez zmian, zmienia się
 * tylko to, że bloki się nie przeplatają.
 */
export function groupContiguousBy<T>(items: readonly T[], titleOf: (item: T) => string): T[] {
  const buckets = new Map<string, T[]>();
  const order: string[] = [];

  for (const item of items) {
    const title = titleOf(item);
    let bucket = buckets.get(title);
    if (!bucket) {
      bucket = [];
      buckets.set(title, bucket);
      order.push(title);
    }
    bucket.push(item);
  }

  const result: T[] = [];
  for (const title of order) {
    const bucket = buckets.get(title);
    if (bucket) result.push(...bucket);
  }
  return result;
}
