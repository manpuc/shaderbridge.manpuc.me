import { outputZipName, type ResolvedPair } from '../lang/pairs';
import { langEntries, parseLang, serializeLang, type LangDocument } from '../lang/parse';
import {
  protectValue,
  restoreValue,
  validateTranslation,
  type TranslationWarning,
} from '../lang/protect';
import { mergeTranslations, missingKeys } from '../lang/merge';
import { readPack, writePack, type ShaderPack } from '../pack/zip';
import {
  isTranslationErrorCode,
  type TranslationEngine,
  type TranslationErrorCode,
} from './engine';

export type { TranslationErrorCode };

export interface LoadedPack {
  fileName: string;
  pair: ResolvedPair;
  pack: ShaderPack;
  sourceDoc: LangDocument;
  existingDoc: LangDocument | null;
  totalCount: number;
  existingCount: number;
  missingCount: number;
}

export type ReviewEntryStatus = 'existing' | 'translated' | 'untranslated';

export interface ReviewEntry {
  key: string;
  source: string;
  translation: string;
  status: ReviewEntryStatus;
  warnings: TranslationWarning[];
  missingTokens: string[];
}

export type TranslationFlowStatus = 'completed' | 'cancelled' | 'partial-error';

export interface TranslationFlowResult {
  loaded: LoadedPack;
  entries: ReviewEntry[];
  status: TranslationFlowStatus;
  translatedCount: number;
  untranslatedCount: number;
  /** Diagnostic message for logging/tests; UI must render localized text via errorCode. */
  errorMessage?: string;
  errorCode?: TranslationErrorCode;
}

export interface TranslateFlowOptions {
  signal?: AbortSignal;
  batchSize?: number;
  onProgress?: (done: number, total: number) => void;
  onDownloadProgress?: (ratio: number) => void;
}

const DEFAULT_BATCH_SIZE = 20;
const PLACEHOLDER_ONLY_PATTERN = /^(\s*\[\[PROTECT_[A-Z]+\]\]\s*)*$/;

// Author-credit subkeys (option.ABOUT.comment, value.ABOUT.0) hold proper
// nouns like "by Capt Tatsu" that MT mangles ("タツ大尉による", BSL v10.1.9),
// so they pass through untranslated. The option.ABOUT label itself has no
// trailing segment and still gets translated.
const CREDIT_KEY_PATTERN = /(^|\.)ABOUT\./;

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function findMissingProtectedTokens(source: string, translated: string): string[] {
  const expected = protectValue(source).tokens;
  if (expected.length === 0) return [];
  const actual = [...protectValue(translated).tokens];
  const missing: string[] = [];
  for (const token of expected) {
    const idx = actual.indexOf(token);
    if (idx === -1) {
      missing.push(token);
    } else {
      actual.splice(idx, 1);
    }
  }
  return missing;
}

export function loadPackForTranslation(
  data: Uint8Array,
  fileName: string,
  pair: ResolvedPair,
): LoadedPack {
  const pack = readPack(data, pair);
  const sourceDoc = parseLang(pack.sourceContent);
  const existingDoc = pack.existingTarget === null ? null : parseLang(pack.existingTarget);
  const totalCount = langEntries(sourceDoc).size;
  const missingCount = missingKeys(sourceDoc, existingDoc).length;
  const existingCount = totalCount - missingCount;

  return {
    fileName,
    pair,
    pack,
    sourceDoc,
    existingDoc,
    totalCount,
    existingCount,
    missingCount,
  };
}

interface TranslatedItem {
  translation: string;
  warnings: TranslationWarning[];
  missingTokens: string[];
}

export async function translateLoadedPack(
  loaded: LoadedPack,
  engine: TranslationEngine,
  options?: TranslateFlowOptions,
): Promise<TranslationFlowResult> {
  const sourceEntries = langEntries(loaded.sourceDoc);
  const existingEntries = loaded.existingDoc
    ? langEntries(loaded.existingDoc)
    : new Map<string, string>();
  const keysToTranslate = missingKeys(loaded.sourceDoc, loaded.existingDoc);
  const totalToTranslate = keysToTranslate.length;

  const translatedMap = new Map<string, TranslatedItem>();
  let status: TranslationFlowStatus = 'completed';
  let errorMessage: string | undefined;
  let errorCode: TranslationErrorCode | undefined;

  if (totalToTranslate > 0) {
    if (options?.signal?.aborted) {
      status = 'cancelled';
    } else {
      const pending: Array<{
        key: string;
        source: string;
        protectedText: string;
        tokens: string[];
      }> = [];

      for (const key of keysToTranslate) {
        const source = sourceEntries.get(key) ?? '';
        const prot = protectValue(source);
        // Pure format-code / URL / empty values have no natural language to translate;
        // skipping MT avoids stripping or corrupting literal tokens. Author
        // credits are skipped for the same reason (see CREDIT_KEY_PATTERN).
        if (
          source.trim() === '' ||
          PLACEHOLDER_ONLY_PATTERN.test(prot.text) ||
          CREDIT_KEY_PATTERN.test(key)
        ) {
          const restored = restoreValue(prot.text, prot.tokens);
          translatedMap.set(key, {
            translation: restored.text,
            warnings: validateTranslation(source, restored.text, restored.ok),
            missingTokens: restored.missing,
          });
        } else {
          pending.push({
            key,
            source,
            protectedText: prot.text,
            tokens: prot.tokens,
          });
        }
      }

      let completedBase = translatedMap.size;
      if (completedBase > 0 && pending.length === 0) {
        options?.onProgress?.(completedBase, totalToTranslate);
      }

      const batchSize = Math.max(1, options?.batchSize ?? DEFAULT_BATCH_SIZE);
      for (let offset = 0; offset < pending.length; offset += batchSize) {
        if (options?.signal?.aborted) {
          status = 'cancelled';
          break;
        }

        const batch = pending.slice(offset, offset + batchSize);
        const batchInputs = batch.map((item) => item.protectedText);
        const recordedInBatch = new Set<number>();

        const applyBatchItem = (idx: number, raw: string) => {
          const item = batch[idx];
          if (!item || recordedInBatch.has(idx)) return;
          recordedInBatch.add(idx);
          const restored = restoreValue(raw, item.tokens);
          translatedMap.set(item.key, {
            translation: restored.text,
            warnings: validateTranslation(item.source, restored.text, restored.ok),
            missingTokens: restored.missing,
          });
        };

        try {
          const batchOut = await engine.translate(
            batchInputs,
            loaded.pair,
            (done) => {
              options?.onProgress?.(
                Math.min(totalToTranslate, completedBase + done),
                totalToTranslate,
              );
            },
            {
              signal: options?.signal,
              onDownloadProgress: options?.onDownloadProgress,
              onItem: applyBatchItem,
            },
          );

          for (let i = 0; i < batchOut.length; i++) {
            const translated = batchOut[i];
            if (translated !== undefined) {
              applyBatchItem(i, translated);
            }
          }
          completedBase += recordedInBatch.size;

          if (batchOut.length < batch.length) {
            status = 'partial-error';
            errorCode = 'incomplete-results';
            errorMessage = 'Translation engine returned incomplete results';
            break;
          }
        } catch (err) {
          if (options?.signal?.aborted || isAbortError(err)) {
            status = 'cancelled';
          } else {
            status = 'partial-error';
            errorMessage = err instanceof Error ? err.message : String(err);
            const rawCode =
              err && typeof err === 'object' && 'code' in err
                ? (err as { code?: unknown }).code
                : undefined;
            errorCode = isTranslationErrorCode(rawCode) ? rawCode : 'translation-failed';
          }
          break;
        }
      }
    }
  }

  const entries: ReviewEntry[] = [];
  let translatedCount = 0;
  let untranslatedCount = 0;

  for (const [key, source] of sourceEntries) {
    const existingValue = existingEntries.get(key);
    if (existingValue !== undefined) {
      const missingTokens = findMissingProtectedTokens(source, existingValue);
      entries.push({
        key,
        source,
        translation: existingValue,
        status: 'existing',
        warnings: validateTranslation(source, existingValue, missingTokens.length === 0),
        missingTokens,
      });
    } else {
      const item = translatedMap.get(key);
      if (item !== undefined) {
        entries.push({
          key,
          source,
          translation: item.translation,
          status: 'translated',
          warnings: item.warnings,
          missingTokens: item.missingTokens,
        });
        translatedCount++;
      } else {
        // Untranslated keys always fall back to source text so no key is ever dropped.
        entries.push({
          key,
          source,
          translation: source,
          status: 'untranslated',
          warnings: [],
          missingTokens: [],
        });
        untranslatedCount++;
      }
    }
  }

  return {
    loaded,
    entries,
    status,
    translatedCount,
    untranslatedCount,
    errorMessage,
    errorCode,
  };
}

export async function runTranslationFlow(
  data: Uint8Array,
  fileName: string,
  pair: ResolvedPair,
  engine: TranslationEngine,
  options?: TranslateFlowOptions,
): Promise<TranslationFlowResult> {
  const loaded = loadPackForTranslation(data, fileName, pair);
  return translateLoadedPack(loaded, engine, options);
}

export function updateReviewEntry(entry: ReviewEntry, newTranslation: string): ReviewEntry {
  const missingTokens = findMissingProtectedTokens(entry.source, newTranslation);
  const warnings = validateTranslation(
    entry.source,
    newTranslation,
    missingTokens.length === 0,
  );
  return {
    ...entry,
    translation: newTranslation,
    warnings,
    missingTokens,
  };
}

export function buildOutputLang(loaded: LoadedPack, entries: readonly ReviewEntry[]): string {
  const edits = new Map<string, string>();
  for (const entry of entries) {
    edits.set(entry.key, entry.translation);
  }
  // Pass null as existing so manual edits to existing entries are preserved,
  // while mergeTranslations guarantees exact key-set parity with sourceDoc.
  const merged = mergeTranslations(loaded.sourceDoc, null, edits);
  return serializeLang(loaded.sourceDoc, merged);
}

export function buildOutputPack(
  loaded: LoadedPack,
  entries: readonly ReviewEntry[],
): { data: Uint8Array; fileName: string; langContent: string } {
  const langContent = buildOutputLang(loaded, entries);
  const data = writePack(loaded.pack, langContent);
  const fileName = outputZipName(loaded.fileName, loaded.pair);
  return { data, fileName, langContent };
}
