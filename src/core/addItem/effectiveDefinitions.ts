/**
 * Zapisane definicje wariantów + niezapisane szkice kreatora. Szkic ma
 * pierwszeństwo przed zapisaną wersją o tym samym kluczu (D-246 A2), bo to on
 * niesie najnowszy materiał, rozmiar i sposób liczenia podgrupy.
 */
export function mergeEffectiveDefinitions<T extends { key: string }>(
  saved: readonly T[],
  drafts: readonly T[]
): T[] {
  const draftKeys = new Set(drafts.map((d) => d.key));
  return [...saved.filter((v) => !draftKeys.has(v.key)), ...drafts];
}
