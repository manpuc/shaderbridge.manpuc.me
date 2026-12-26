import {
  type EngineAvailability,
  type EngineUnavailableReason,
  type LanguagePair,
  type TranslateOptions,
  type TranslationEngine,
} from './engine';

interface DownloadProgressEvent extends Event {
  loaded?: number;
  total?: number;
}

interface ChromeCreateMonitor extends EventTarget {
  addEventListener(
    type: 'downloadprogress' | string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void;
}

interface ChromeTranslatorInstance {
  translate(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy?: () => void;
}

interface ChromeTranslatorStatic {
  availability(options: {
    sourceLanguage: string;
    targetLanguage: string;
  }): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable' | string>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    signal?: AbortSignal;
    monitor?: (monitor: ChromeCreateMonitor) => void;
  }): Promise<ChromeTranslatorInstance>;
}

export type ChromeTranslatorErrorCode =
  | 'browser-unsupported'
  | 'pair-unsupported'
  | 'download-failed'
  | 'aborted';

export class ChromeTranslatorError extends Error {
  readonly code: ChromeTranslatorErrorCode;

  constructor(code: ChromeTranslatorErrorCode, message: string) {
    super(message);
    this.name = 'ChromeTranslatorError';
    this.code = code;
  }
}

function getTranslatorApi(): ChromeTranslatorStatic | null {
  if (typeof globalThis === 'undefined') return null;
  const candidate = (globalThis as Record<string, unknown>)['Translator'] as
    | Partial<ChromeTranslatorStatic>
    | undefined;
  if (
    !candidate ||
    typeof candidate.availability !== 'function' ||
    typeof candidate.create !== 'function'
  ) {
    return null;
  }
  return candidate as ChromeTranslatorStatic;
}

function pairKey(pair: LanguagePair): string {
  return `${pair.source}->${pair.target}`;
}

function createAbortError(): Error {
  const err = new Error('Translation aborted');
  err.name = 'AbortError';
  return err;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

interface CachedTranslator {
  instance: ChromeTranslatorInstance;
  creationSignal?: AbortSignal;
}

export class ChromeTranslatorEngine implements TranslationEngine {
  readonly id = 'chrome-translator' as const;
  private cache = new Map<string, CachedTranslator>();
  private lastFailure = new Map<string, EngineUnavailableReason>();

  async availability(pair: LanguagePair): Promise<EngineAvailability> {
    const api = getTranslatorApi();
    if (!api) return 'unavailable';

    try {
      const status = await api.availability({
        sourceLanguage: pair.source,
        targetLanguage: pair.target,
      });
      if (status === 'available') {
        this.lastFailure.delete(pairKey(pair));
        return 'available';
      }
      if (status === 'downloadable' || status === 'downloading') {
        return 'downloadable';
      }
      return 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  async unavailableReason(pair: LanguagePair): Promise<EngineUnavailableReason | null> {
    const api = getTranslatorApi();
    if (!api) return 'browser-unsupported';

    const key = pairKey(pair);
    try {
      const status = await api.availability({
        sourceLanguage: pair.source,
        targetLanguage: pair.target,
      });
      if (status === 'unavailable') return 'pair-unsupported';
      if (status === 'available') {
        this.lastFailure.delete(key);
        return null;
      }
      return this.lastFailure.get(key) ?? null;
    } catch {
      return this.lastFailure.get(key) ?? 'browser-unsupported';
    }
  }

  prepare(
    pair: LanguagePair,
    onDownloadProgress?: (ratio: number) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    // Do not await availability before calling create() so transient user
    // activation from the button click stays intact.
    return this.getOrCreate(pair, onDownloadProgress, signal).then(() => undefined);
  }

  async translate(
    texts: string[],
    pair: LanguagePair,
    onProgress: (done: number, total: number) => void,
    options?: TranslateOptions,
  ): Promise<string[]> {
    if (texts.length === 0) {
      onProgress(0, 0);
      return [];
    }
    if (options?.signal?.aborted) {
      throw createAbortError();
    }

    const key = pairKey(pair);
    const translator = await this.getOrCreate(
      pair,
      options?.onDownloadProgress,
      options?.signal,
    );

    const evictIfSameSignal = () => {
      if (options?.signal && this.cache.get(key)?.creationSignal === options.signal) {
        this.cache.delete(key);
      }
    };

    const results: string[] = [];
    for (let i = 0; i < texts.length; i++) {
      if (options?.signal?.aborted) {
        evictIfSameSignal();
        throw createAbortError();
      }
      try {
        const input = texts[i] ?? '';
        const translated = await translator.translate(
          input,
          options?.signal ? { signal: options.signal } : undefined,
        );
        if (options?.signal?.aborted) {
          evictIfSameSignal();
          throw createAbortError();
        }
        results.push(translated);
        options?.onItem?.(i, translated);
        onProgress(i + 1, texts.length);
      } catch (err) {
        if (options?.signal?.aborted || isAbortError(err)) {
          evictIfSameSignal();
        }
        throw err;
      }
    }
    return results;
  }

  private getOrCreate(
    pair: LanguagePair,
    onDownloadProgress?: (ratio: number) => void,
    signal?: AbortSignal,
  ): Promise<ChromeTranslatorInstance> {
    const api = getTranslatorApi();
    if (!api) {
      return Promise.reject(
        new ChromeTranslatorError('browser-unsupported', 'Chrome Translator API is not supported'),
      );
    }
    if (signal?.aborted) {
      return Promise.reject(createAbortError());
    }

    const key = pairKey(pair);
    const cached = this.cache.get(key);
    if (cached) {
      if (!cached.creationSignal?.aborted) {
        return Promise.resolve(cached.instance);
      }
      this.cache.delete(key);
    }

    // Aborting the signal passed to Translator.create destroys the resulting
    // instance per Web API spec. Evict during create() via listener and check
    // creationSignal.aborted on later cache reads so the listener can be removed.
    let abortListener: (() => void) | undefined;
    if (signal) {
      abortListener = () => {
        this.cache.delete(key);
      };
      signal.addEventListener('abort', abortListener, { once: true });
    }

    return api
      .create({
        sourceLanguage: pair.source,
        targetLanguage: pair.target,
        signal,
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (event) => {
            const progressEvent = event as DownloadProgressEvent;
            const loaded = typeof progressEvent.loaded === 'number' ? progressEvent.loaded : 0;
            const total = typeof progressEvent.total === 'number' ? progressEvent.total : 0;
            const ratio = total > 0 ? loaded / total : loaded;
            onDownloadProgress?.(Math.max(0, Math.min(1, ratio)));
          });
        },
      })
      .then((instance) => {
        if (signal?.aborted) {
          this.cache.delete(key);
          instance.destroy?.();
          throw createAbortError();
        }
        this.lastFailure.delete(key);
        this.cache.set(key, { instance, creationSignal: signal });
        return instance;
      })
      .catch((err) => {
        if (signal?.aborted || isAbortError(err)) {
          this.cache.delete(key);
          throw isAbortError(err) ? err : createAbortError();
        }
        this.lastFailure.set(key, 'download-failed');
        const message = err instanceof Error ? err.message : String(err);
        throw new ChromeTranslatorError('download-failed', message);
      })
      .finally(() => {
        if (abortListener && signal) {
          signal.removeEventListener('abort', abortListener);
        }
      });
  }
}

export function createChromeTranslatorEngine(): ChromeTranslatorEngine {
  return new ChromeTranslatorEngine();
}
