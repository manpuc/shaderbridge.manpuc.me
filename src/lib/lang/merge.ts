import { parseLang, serializeLang, langEntries, type LangDocument } from './parse';

export function missingKeys(source: LangDocument, existing: LangDocument | null): string[] {
  const existingEntries = existing ? langEntries(existing) : new Map<string, string>();
  return [...langEntries(source).keys()].filter((key) => !existingEntries.has(key));
}

// Existing translations always win, new translations fill the next slot,
// and anything still untranslated falls back to the source text so the
// output key set always equals the source key set.
export function mergeTranslations(
  source: LangDocument,
  existing: LangDocument | null,
  newTranslations: Map<string, string>,
): Map<string, string> {
  const sourceEntries = langEntries(source);
  const existingEntries = existing ? langEntries(existing) : new Map<string, string>();
  const merged = new Map<string, string>();
  for (const [key, sourceValue] of sourceEntries) {
    if (existingEntries.has(key)) merged.set(key, existingEntries.get(key)!);
    else if (newTranslations.has(key)) merged.set(key, newTranslations.get(key)!);
    else merged.set(key, sourceValue);
  }
  return merged;
}

export function mergeLangContent(
  sourceContent: string,
  existingContent: string | null,
  newTranslations: Map<string, string>,
): string {
  const source = parseLang(sourceContent);
  const existing = existingContent === null ? null : parseLang(existingContent);
  return serializeLang(source, mergeTranslations(source, existing, newTranslations));
}
