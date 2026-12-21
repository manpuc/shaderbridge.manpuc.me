import React from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Download, X } from 'lucide-react';
import { formatMessage, type Translation } from '@/lib/i18n';
import type {
  EngineAvailability,
  EngineId,
  EngineUnavailableReason,
} from '@/lib/translate/engine';

export interface EngineState {
  availability: EngineAvailability | 'checking';
  reason: EngineUnavailableReason | null;
  preparing: boolean;
  downloadProgress: number | null;
  prepareError: string | null;
}

interface EnginePickerProps {
  t: Translation;
  selectedEngine: EngineId;
  engines: Record<EngineId, EngineState>;
  disabled?: boolean;
  onSelectEngine: (id: EngineId) => void;
  onPrepareEngine: (id: EngineId) => void;
  onCancelPrepare: (id: EngineId) => void;
}

const ENGINE_ORDER: readonly EngineId[] = ['chrome-translator', 'transformers-opus'];

function statusBadge(
  availability: EngineAvailability | 'checking',
  t: Translation,
): { label: string; className: string } {
  switch (availability) {
    case 'available':
      return { label: t.engineStatusAvailable, className: 'status-badge status-success' };
    case 'downloadable':
      return { label: t.engineStatusDownloadable, className: 'status-badge status-warning' };
    case 'unavailable':
      return { label: t.engineStatusUnavailable, className: 'status-badge status-error' };
    default:
      return { label: t.engineStatusChecking, className: 'status-badge status-neutral' };
  }
}

function reasonText(reason: EngineUnavailableReason | null, t: Translation): string | null {
  switch (reason) {
    case 'browser-unsupported':
      return t.engineReasonBrowserUnsupported;
    case 'pair-unsupported':
      return t.engineReasonPairUnsupported;
    case 'not-implemented':
      return t.engineReasonNotImplemented;
    case 'download-failed':
      return t.engineReasonDownloadFailed;
    default:
      return null;
  }
}

export default function EnginePicker({
  t,
  selectedEngine,
  engines,
  disabled = false,
  onSelectEngine,
  onPrepareEngine,
  onCancelPrepare,
}: EnginePickerProps) {
  const bothUnavailable =
    engines['chrome-translator'].availability === 'unavailable' &&
    engines['transformers-opus'].availability === 'unavailable';

  return (
    <section className="card engine-section">
      <h2 className="section-title">{t.engineSectionTitle}</h2>

      <div className="engine-list" role="radiogroup" aria-label={t.engineGroupAriaLabel}>
        {ENGINE_ORDER.map((id) => {
          const state = engines[id];
          const selected = selectedEngine === id;
          const badge = statusBadge(state.availability, t);
          const name = id === 'chrome-translator' ? t.engineChromeName : t.engineTransformersName;
          const desc = id === 'chrome-translator' ? t.engineChromeDesc : t.engineTransformersDesc;
          const reason =
            state.availability === 'unavailable' ? reasonText(state.reason, t) : null;
          const percent =
            state.downloadProgress === null
              ? 0
              : Math.round(Math.max(0, Math.min(1, state.downloadProgress)) * 100);

          return (
            <div
              key={id}
              className={`engine-option${selected ? ' is-selected' : ''}${state.availability === 'unavailable' ? ' is-unavailable' : ''}`}
            >
              <label className="engine-option-header">
                <input
                  type="radio"
                  name="translation-engine"
                  value={id}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => onSelectEngine(id)}
                  className="engine-radio"
                />
                <div className="engine-option-main">
                  <div className="engine-option-top">
                    <span className="engine-option-name">{name}</span>
                    <span className={badge.className}>{badge.label}</span>
                  </div>
                  <p className="engine-option-desc">{desc}</p>
                </div>
              </label>

              {id === 'chrome-translator' && state.availability === 'downloadable' && (
                <div className="engine-action-row">
                  {state.preparing ? (
                    <div className="engine-prepare-progress">
                      <div className="engine-prepare-status">
                        <span>
                          {formatMessage(t.enginePreparingLabel, { percent })}
                        </span>
                        <button
                          type="button"
                          className="secondary report-small"
                          onClick={() => onCancelPrepare(id)}
                        >
                          <X size={14} aria-hidden="true" />
                          <span>{t.enginePrepareCancelButton}</span>
                        </button>
                      </div>
                      <div
                        className="dropzone-progress-bar"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={state.downloadProgress === null ? undefined : percent}
                        aria-label={formatMessage(t.enginePreparingLabel, { percent })}
                      >
                        {state.downloadProgress === null ? (
                          <div className="dropzone-progress-indeterminate" />
                        ) : (
                          <div
                            className="dropzone-progress-indicator"
                            style={{ width: `${percent}%` }}
                          />
                        )}
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="secondary report-small"
                      disabled={disabled}
                      onClick={() => onPrepareEngine(id)}
                    >
                      <Download size={14} aria-hidden="true" />
                      <span>{t.enginePrepareButton}</span>
                    </button>
                  )}

                  {state.prepareError && (
                    <p className="report-error" role="alert">
                      {state.prepareError}
                    </p>
                  )}
                </div>
              )}

              {state.availability === 'available' && selected && (
                <div className="engine-ready-note">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>{t.engineStatusAvailable}</span>
                </div>
              )}

              {reason && (
                <p className="engine-reason" role="status">
                  {reason}
                </p>
              )}

              {id === 'chrome-translator' && state.availability === 'unavailable' && (
                <div className="engine-guidance">
                  <p className="engine-guidance-text">{t.engineGuidanceToTransformers}</p>
                  {selectedEngine !== 'transformers-opus' && (
                    <button
                      type="button"
                      className="secondary report-small"
                      disabled={disabled}
                      onClick={() => onSelectEngine('transformers-opus')}
                    >
                      <span>{t.engineSwitchToTransformers}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {bothUnavailable && (
        <div className="engine-both-unavailable" role="alert">
          <div className="engine-both-unavailable-title">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{t.engineBothUnavailableTitle}</span>
          </div>
          <p className="engine-both-unavailable-body">{t.engineBothUnavailableBody}</p>
        </div>
      )}
    </section>
  );
}
