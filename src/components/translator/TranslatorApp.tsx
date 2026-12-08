import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Languages, Play, X } from 'lucide-react';
import { formatMessage, type Translation } from '@/lib/i18n';
import { LANGUAGE_PAIRS, outputZipName, type ResolvedPair } from '@/lib/lang/pairs';
import { PackReadError, type PackErrorCode } from '@/lib/pack/zip';
import { createChromeTranslatorEngine } from '@/lib/translate/chrome';
import {
  createUnavailableTransformersEngine,
  isTranslationErrorCode,
  type EngineId,
  type TranslationEngine,
} from '@/lib/translate/engine';
import {
  buildOutputPack,
  loadPackForTranslation,
  translateLoadedPack,
  updateReviewEntry,
  type LoadedPack,
  type ReviewEntry,
  type TranslationFlowResult,
} from '@/lib/translate/flow';
import DropZone from './DropZone';
import EnginePicker, { type EngineState } from './EnginePicker';
import ReviewTable from './ReviewTable';

type AppPhase = 'setup' | 'translating' | 'review';

const INITIAL_ENGINE_STATE: EngineState = {
  availability: 'checking',
  reason: null,
  preparing: false,
  downloadProgress: null,
  prepareError: null,
};

function packErrorText(code: PackErrorCode, pair: ResolvedPair, t: Translation): string {
  switch (code) {
    case 'invalid-zip':
      return t.errorInvalidZip;
    case 'missing-source-lang':
      return formatMessage(t.errorMissingSourceLang, { file: pair.sourceFile });
  }
}

function prepareErrorText(err: unknown, t: Translation): string {
  const rawCode =
    err && typeof err === 'object' && 'code' in err
      ? (err as { code?: unknown }).code
      : undefined;
  if (!isTranslationErrorCode(rawCode)) return t.enginePrepareError;
  switch (rawCode) {
    case 'browser-unsupported':
      return t.engineReasonBrowserUnsupported;
    case 'pair-unsupported':
      return t.engineReasonPairUnsupported;
    default:
      return t.enginePrepareError;
  }
}

interface TranslatorAppProps {
  t: Translation;
}

export default function TranslatorApp({ t }: TranslatorAppProps) {
  const pair = LANGUAGE_PAIRS[0];

  const engines = useMemo<Record<EngineId, TranslationEngine>>(
    () => ({
      'chrome-translator': createChromeTranslatorEngine(),
      'transformers-opus': createUnavailableTransformersEngine(),
    }),
    [],
  );

  const [phase, setPhase] = useState<AppPhase>('setup');
  const [loadedPack, setLoadedPack] = useState<LoadedPack | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const [selectedEngine, setSelectedEngine] = useState<EngineId>('chrome-translator');
  const [engineStates, setEngineStates] = useState<Record<EngineId, EngineState>>({
    'chrome-translator': { ...INITIAL_ENGINE_STATE },
    'transformers-opus': { ...INITIAL_ENGINE_STATE },
  });
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [modelDownloadProgress, setModelDownloadProgress] = useState<number | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [flowResult, setFlowResult] = useState<TranslationFlowResult | null>(null);
  const [entries, setEntries] = useState<ReviewEntry[]>([]);

  const prepareAbortRef = useRef<Record<EngineId, AbortController | null>>({
    'chrome-translator': null,
    'transformers-opus': null,
  });
  const translateAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const refreshEngineAvailability = useCallback(
    async (ids: readonly EngineId[] = ['chrome-translator', 'transformers-opus']) => {
      await Promise.all(
        ids.map(async (id) => {
          const engine = engines[id];
          const availability = await engine.availability(pair);
          const reason =
            availability === 'unavailable' && engine.unavailableReason
              ? await engine.unavailableReason(pair)
              : null;
          if (!mountedRef.current) return;
          setEngineStates((prev) => ({
            ...prev,
            [id]: {
              ...prev[id],
              availability,
              reason,
            },
          }));
        }),
      );
    },
    [engines, pair],
  );

  useEffect(() => {
    mountedRef.current = true;
    void refreshEngineAvailability();
    return () => {
      mountedRef.current = false;
      prepareAbortRef.current['chrome-translator']?.abort();
      prepareAbortRef.current['transformers-opus']?.abort();
      translateAbortRef.current?.abort();
    };
  }, [refreshEngineAvailability]);

  const handleFileSelected = async (file: File) => {
    setPackError(null);
    try {
      const buffer = await file.arrayBuffer();
      const loaded = loadPackForTranslation(new Uint8Array(buffer), file.name, pair);
      setLoadedPack(loaded);
      setFlowResult(null);
      setEntries([]);
      setPhase('setup');
    } catch (err) {
      setLoadedPack(null);
      setFlowResult(null);
      setEntries([]);
      setPhase('setup');
      if (err instanceof PackReadError) {
        setPackError(packErrorText(err.code, pair, t));
      } else {
        setPackError(t.errorReadFailed);
      }
    }
  };

  const handleEmptyDrop = () => {
    setPackError(t.errorEmptyDrop);
  };

  const handleReset = () => {
    translateAbortRef.current?.abort();
    setLoadedPack(null);
    setPackError(null);
    setFlowResult(null);
    setEntries([]);
    setProgress({ done: 0, total: 0 });
    setModelDownloadProgress(null);
    setCanceling(false);
    setPhase('setup');
  };

  const handlePrepareEngine = (id: EngineId) => {
    const engine = engines[id];
    if (!engine.prepare) return;

    prepareAbortRef.current[id]?.abort();
    const controller = new AbortController();
    prepareAbortRef.current[id] = controller;

    setEngineStates((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        preparing: true,
        downloadProgress: 0,
        prepareError: null,
      },
    }));

    // Invoke prepare() synchronously on click so user gesture activation is preserved.
    engine
      .prepare(
        pair,
        (ratio) => {
          if (!mountedRef.current || controller.signal.aborted) return;
          setEngineStates((prev) => ({
            ...prev,
            [id]: {
              ...prev[id],
              downloadProgress: ratio,
            },
          }));
        },
        controller.signal,
      )
      .then(() => {
        if (!mountedRef.current) return;
        setEngineStates((prev) => ({
          ...prev,
          [id]: {
            ...prev[id],
            preparing: false,
            downloadProgress: 1,
            prepareError: null,
          },
        }));
        void refreshEngineAvailability([id]);
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        const aborted =
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError');
        setEngineStates((prev) => ({
          ...prev,
          [id]: {
            ...prev[id],
            preparing: false,
            downloadProgress: null,
            prepareError: aborted ? null : prepareErrorText(err, t),
          },
        }));
        void refreshEngineAvailability([id]);
      })
      .finally(() => {
        if (prepareAbortRef.current[id] === controller) {
          prepareAbortRef.current[id] = null;
        }
      });
  };

  const handleCancelPrepare = (id: EngineId) => {
    prepareAbortRef.current[id]?.abort();
    setEngineStates((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        preparing: false,
        downloadProgress: null,
      },
    }));
  };

  const handleStartTranslation = () => {
    if (!loadedPack) return;
    const engine = engines[selectedEngine];

    if (loadedPack.missingCount === 0) {
      void translateLoadedPack(loadedPack, engine).then((result) => {
        if (!mountedRef.current) return;
        setFlowResult(result);
        setEntries(result.entries);
        setPhase('review');
      });
      return;
    }

    const controller = new AbortController();
    translateAbortRef.current = controller;
    setCanceling(false);
    setModelDownloadProgress(null);
    setProgress({ done: 0, total: loadedPack.missingCount });
    setPhase('translating');

    // Start translation synchronously from click handler so downloadable models
    // keep the user gesture if prepare was not run beforehand.
    translateLoadedPack(loadedPack, engine, {
      signal: controller.signal,
      onProgress: (done, total) => {
        if (!mountedRef.current) return;
        setProgress({ done, total });
      },
      onDownloadProgress: (ratio) => {
        if (!mountedRef.current) return;
        setModelDownloadProgress(ratio);
      },
    })
      .then((result) => {
        if (!mountedRef.current) return;
        setFlowResult(result);
        setEntries(result.entries);
        setPhase('review');
        void refreshEngineAvailability([selectedEngine]);
      })
      .finally(() => {
        if (translateAbortRef.current === controller) {
          translateAbortRef.current = null;
        }
      });
  };

  const handleCancelTranslation = () => {
    setCanceling(true);
    translateAbortRef.current?.abort();
  };

  const handleEditEntry = (key: string, value: string) => {
    setEntries((prev) =>
      prev.map((entry) => (entry.key === key ? updateReviewEntry(entry, value) : entry)),
    );
  };

  const handleDownload = () => {
    if (!loadedPack) return;
    const { data, fileName } = buildOutputPack(loadedPack, entries);
    const blob = new Blob([new Uint8Array(data)], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const selectedState = engineStates[selectedEngine];
  const canStart =
    loadedPack !== null &&
    !selectedState.preparing &&
    (loadedPack.missingCount === 0 ||
      selectedState.availability === 'available' ||
      selectedState.availability === 'downloadable');

  const progressRatio =
    progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0;
  const outputFileName = loadedPack ? outputZipName(loadedPack.fileName, pair) : '';

  return (
    <div className="converter-root translator-stack">
      {phase !== 'review' && (
        <DropZone
          t={t}
          pair={pair}
          loadedPack={loadedPack}
          error={packError}
          disabled={phase === 'translating'}
          onFileSelected={handleFileSelected}
          onEmptyDrop={handleEmptyDrop}
          onReset={handleReset}
        />
      )}

      {phase === 'setup' && loadedPack && (
        <>
          <EnginePicker
            t={t}
            selectedEngine={selectedEngine}
            engines={engineStates}
            onSelectEngine={setSelectedEngine}
            onPrepareEngine={handlePrepareEngine}
            onCancelPrepare={handleCancelPrepare}
          />

          <div className="translator-start-bar">
            {loadedPack.missingCount === 0 && (
              <p className="translator-all-done-note" role="status">
                {t.allTranslatedNotice}
              </p>
            )}
            <button
              type="button"
              className="primary translator-start-btn"
              disabled={!canStart}
              onClick={handleStartTranslation}
            >
              {loadedPack.missingCount === 0 ? (
                <>
                  <Play size={16} aria-hidden="true" />
                  <span>{t.openReviewOnlyButton}</span>
                </>
              ) : (
                <>
                  <Languages size={18} aria-hidden="true" />
                  <span>
                    {formatMessage(t.startTranslationButton, {
                      count: loadedPack.missingCount,
                    })}
                  </span>
                </>
              )}
            </button>
          </div>
        </>
      )}

      {phase === 'translating' && (
        <section className="card progress-card" aria-label={t.progressAriaLabel}>
          <div className="progress-card-head">
            <h2 className="section-title">{t.progressTitle}</h2>
            <span className="progress-count">
              {formatMessage(t.progressCount, {
                done: progress.done,
                total: progress.total,
              })}
            </span>
          </div>

          {modelDownloadProgress !== null && progress.done === 0 && (
            <p className="progress-substatus">
              {t.progressPreparingModel} ({Math.round(modelDownloadProgress * 100)}%)
            </p>
          )}

          <div
            className="progress-track"
            role="progressbar"
            aria-valuenow={progress.done}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-label={t.progressAriaLabel}
          >
            <div
              className="progress-fill"
              style={{ width: `${Math.round(progressRatio * 100)}%` }}
            />
          </div>

          <div className="progress-actions">
            <button
              type="button"
              className="secondary report-small"
              disabled={canceling}
              onClick={handleCancelTranslation}
            >
              <X size={14} aria-hidden="true" />
              <span>{canceling ? t.progressCanceling : t.progressCancelButton}</span>
            </button>
          </div>
        </section>
      )}

      {phase === 'review' && loadedPack && flowResult && (
        <ReviewTable
          t={t}
          pair={pair}
          entries={entries}
          outputFileName={outputFileName}
          flowStatus={flowResult.status}
          errorCode={flowResult.errorCode}
          translatedCount={flowResult.translatedCount}
          untranslatedCount={flowResult.untranslatedCount}
          onEdit={handleEditEntry}
          onDownload={handleDownload}
          onBackToEngine={
            flowResult.status !== 'completed' ? () => setPhase('setup') : undefined
          }
          onReset={handleReset}
        />
      )}
    </div>
  );
}
