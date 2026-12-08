import type { LanguagePair } from '../lang/pairs';

export type { LanguagePair };

export type EngineId = 'chrome-translator' | 'transformers-opus';
export type EngineAvailability = 'available' | 'downloadable' | 'unavailable';
export type EngineUnavailableReason =
  | 'browser-unsupported'
  | 'pair-unsupported'
  | 'not-implemented'
  | 'download-failed';

export type TranslationErrorCode =
  | 'browser-unsupported'
  | 'pair-unsupported'
  | 'not-implemented'
  | 'download-failed'
  | 'incomplete-results'
  | 'translation-failed';

const KNOWN_TRANSLATION_ERROR_CODES: ReadonlySet<string> = new Set<TranslationErrorCode>([
  'browser-unsupported',
  'pair-unsupported',
  'not-implemented',
  'download-failed',
  'incomplete-results',
  'translation-failed',
]);

export function isTranslationErrorCode(value: unknown): value is TranslationErrorCode {
  return typeof value === 'string' && KNOWN_TRANSLATION_ERROR_CODES.has(value);
}

export class TranslationEngineError extends Error {
  readonly code: TranslationErrorCode;

  constructor(code: TranslationErrorCode, message: string) {
    super(message);
    this.name = 'TranslationEngineError';
    this.code = code;
  }
}

export interface TranslateOptions {
  signal?: AbortSignal;
  onDownloadProgress?: (ratio: number) => void;
  onItem?: (index: number, translated: string) => void;
}

export interface TranslationEngine {
  readonly id: EngineId;
  availability(pair: LanguagePair): Promise<EngineAvailability>;
  unavailableReason?(pair: LanguagePair): Promise<EngineUnavailableReason | null>;
  prepare?(
    pair: LanguagePair,
    onDownloadProgress?: (ratio: number) => void,
    signal?: AbortSignal,
  ): Promise<void>;
  translate(
    texts: string[],
    pair: LanguagePair,
    onProgress: (done: number, total: number) => void,
    options?: TranslateOptions,
  ): Promise<string[]>;
}

// Phase 5 stub: keeps the UI decoupled from Transformers.js until model selection
// is finalized, while allowing availability and manual fallback guidance to work.
export function createUnavailableTransformersEngine(): TranslationEngine {
  return {
    id: 'transformers-opus',
    async availability(): Promise<EngineAvailability> {
      return 'unavailable';
    },
    async unavailableReason(): Promise<EngineUnavailableReason | null> {
      return 'not-implemented';
    },
    async translate(): Promise<string[]> {
      throw new TranslationEngineError(
        'not-implemented',
        'Transformers.js engine is not yet implemented',
      );
    },
  };
}
