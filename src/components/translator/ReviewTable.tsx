import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { formatMessage, type Translation } from '@/lib/i18n';
import type { ResolvedPair } from '@/lib/lang/pairs';
import type { TranslationWarning } from '@/lib/lang/protect';
import type {
  ReviewEntry,
  TranslationErrorCode,
  TranslationFlowStatus,
} from '@/lib/translate/flow';

type FilterKind = 'all' | 'untranslated' | 'warning' | 'existing';

const PAGE_SIZE = 50;

interface ReviewTableProps {
  t: Translation;
  pair: ResolvedPair;
  entries: readonly ReviewEntry[];
  outputFileName: string;
  flowStatus: TranslationFlowStatus;
  errorCode?: TranslationErrorCode;
  translatedCount: number;
  untranslatedCount: number;
  onEdit: (key: string, value: string) => void;
  onDownload: () => void;
  onBackToEngine?: () => void;
  onReset: () => void;
}

function translationErrorText(
  errorCode: TranslationErrorCode | undefined,
  t: Translation,
): string {
  switch (errorCode) {
    case 'browser-unsupported':
      return t.errorTranslationBrowserUnsupported;
    case 'pair-unsupported':
      return t.errorTranslationPairUnsupported;
    case 'not-implemented':
      return t.errorTranslationNotImplemented;
    case 'download-failed':
      return t.errorTranslationDownloadFailed;
    case 'incomplete-results':
      return t.errorTranslationIncomplete;
    case 'translation-failed':
    default:
      return t.errorTranslationFailed;
  }
}

function warningLabel(
  warning: TranslationWarning,
  missingTokens: readonly string[],
  t: Translation,
): string {
  switch (warning) {
    case 'restore-failed':
      return formatMessage(t.reviewWarningRestoreFailed, {
        tokens: missingTokens.join(' '),
      });
    case 'missing-number':
      return t.reviewWarningMissingNumber;
    case 'empty-translation':
      return t.reviewWarningEmpty;
  }
}

export default function ReviewTable({
  t,
  pair,
  entries,
  outputFileName,
  flowStatus,
  errorCode,
  translatedCount,
  untranslatedCount,
  onEdit,
  onDownload,
  onBackToEngine,
  onReset,
}: ReviewTableProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [page, setPage] = useState(1);

  const counts = useMemo(() => {
    let untranslated = 0;
    let warning = 0;
    let existing = 0;
    for (const entry of entries) {
      if (entry.status === 'untranslated') untranslated++;
      if (entry.warnings.length > 0) warning++;
      if (entry.status === 'existing') existing++;
    }
    return {
      all: entries.length,
      untranslated,
      warning,
      existing,
    };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter === 'untranslated' && entry.status !== 'untranslated') return false;
      if (filter === 'warning' && entry.warnings.length === 0) return false;
      if (filter === 'existing' && entry.status !== 'existing') return false;
      if (!query) return true;
      return (
        entry.key.toLowerCase().includes(query) ||
        entry.source.toLowerCase().includes(query) ||
        entry.translation.toLowerCase().includes(query)
      );
    });
  }, [entries, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageEntries = filteredEntries.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const handleFilterChange = (next: FilterKind) => {
    setFilter(next);
    setPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const banner = useMemo(() => {
    if (flowStatus === 'cancelled') {
      return {
        className: 'review-banner is-warning',
        text: formatMessage(t.reviewStatusCancelled, {
          translated: translatedCount,
          untranslated: untranslatedCount,
        }),
      };
    }
    if (flowStatus === 'partial-error') {
      return {
        className: 'review-banner is-error',
        text: formatMessage(t.reviewStatusPartialError, {
          error: translationErrorText(errorCode, t),
          translated: translatedCount,
          untranslated: untranslatedCount,
        }),
      };
    }
    return {
      className: 'review-banner is-success',
      text: t.reviewStatusCompleted,
    };
  }, [errorCode, flowStatus, t, translatedCount, untranslatedCount]);

  return (
    <section className="card review-card">
      <div className="review-header">
        <h2 className="section-title">{t.reviewTitle}</h2>

        <div className={banner.className} role="status">
          {banner.text}
        </div>

        <div className="review-download-bar">
          {counts.warning > 0 && (
            <div className="review-warning-summary" role="status">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                {formatMessage(t.reviewWarningCountNotice, { count: counts.warning })}
              </span>
            </div>
          )}

          <div className="report-actions">
            <button
              type="button"
              className="report-download-btn"
              onClick={onDownload}
            >
              <Download size={18} className="report-btn-icon" aria-hidden="true" />
              <span>{formatMessage(t.reviewDownloadButton, { file: outputFileName })}</span>
            </button>

            <button type="button" className="report-reset-btn" onClick={onReset}>
              <RotateCcw size={16} className="report-btn-icon" aria-hidden="true" />
              <span>{t.reviewResetButton}</span>
            </button>
          </div>

          {onBackToEngine && (
            <button
              type="button"
              className="secondary report-small review-back-btn"
              onClick={onBackToEngine}
            >
              {t.reviewBackToEngineButton}
            </button>
          )}
        </div>
      </div>

      <div className="report-controls">
        <div className="report-search-box">
          <Search size={15} className="report-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="report-search-input"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder={t.reviewSearchPlaceholder}
            aria-label={t.reviewSearchAriaLabel}
          />
          {search && (
            <button
              type="button"
              className="icon-btn review-search-clear"
              aria-label={t.reviewSearchClearLabel}
              onClick={() => handleSearchChange('')}
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="report-filter-bar">
          <div className="report-filter-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`report-filter-btn${filter === 'all' ? ' active' : ''}`}
              onClick={() => handleFilterChange('all')}
            >
              {formatMessage(t.reviewFilterAll, { count: counts.all })}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'untranslated'}
              className={`report-filter-btn${filter === 'untranslated' ? ' active' : ''}`}
              onClick={() => handleFilterChange('untranslated')}
            >
              {formatMessage(t.reviewFilterUntranslated, { count: counts.untranslated })}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'warning'}
              className={`report-filter-btn${filter === 'warning' ? ' active' : ''}`}
              onClick={() => handleFilterChange('warning')}
            >
              {formatMessage(t.reviewFilterWarning, { count: counts.warning })}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'existing'}
              className={`report-filter-btn${filter === 'existing' ? ' active' : ''}`}
              onClick={() => handleFilterChange('existing')}
            >
              {formatMessage(t.reviewFilterExisting, { count: counts.existing })}
            </button>
          </div>
        </div>
      </div>

      {pageEntries.length === 0 ? (
        <p className="review-empty">{t.reviewEmptyResults}</p>
      ) : (
        <ul className="report-list review-list">
          {pageEntries.map((entry) => {
            const statusBadge =
              entry.status === 'existing'
                ? { label: t.reviewBadgeExisting, cls: 'status-badge status-neutral' }
                : entry.status === 'translated'
                  ? { label: t.reviewBadgeTranslated, cls: 'status-badge status-success' }
                  : { label: t.reviewBadgeUntranslated, cls: 'status-badge status-warning' };

            return (
              <li
                key={entry.key}
                className={`review-entry${entry.warnings.length > 0 ? ' has-warning' : ''}`}
              >
                <div className="review-entry-head">
                  <code className="review-entry-key">{entry.key}</code>
                  <span className={statusBadge.cls}>{statusBadge.label}</span>
                </div>

                {entry.warnings.length > 0 && (
                  <div className="review-warnings" role="status">
                    {entry.warnings.map((w) => (
                      <span key={w} className="review-warning-pill">
                        <AlertTriangle size={12} aria-hidden="true" />
                        <span>{warningLabel(w, entry.missingTokens, t)}</span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="review-pair-grid">
                  <div className="review-col">
                    <span className="review-col-label">{t.reviewSourceLabel}</span>
                    <p className="review-source-text" lang={pair.source}>
                      {entry.source}
                    </p>
                  </div>
                  <div className="review-col">
                    <label className="review-col-label" htmlFor={`edit-${entry.key}`}>
                      {t.reviewTranslationLabel}
                    </label>
                    <textarea
                      id={`edit-${entry.key}`}
                      rows={entry.source.length > 80 ? 3 : 2}
                      className={`report-input review-textarea${entry.warnings.length > 0 ? ' invalid' : ''}`}
                      lang={pair.target}
                      aria-label={formatMessage(t.reviewEditAriaLabel, { key: entry.key })}
                      value={entry.translation}
                      onChange={(e) =>
                        onEdit(entry.key, e.target.value.replace(/\r\n|\r|\n/g, '\\n'))
                      }
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="report-pagination">
          <button
            type="button"
            className="report-page-btn"
            disabled={currentPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft size={14} aria-hidden="true" />
            <span>{t.reviewPagePrev}</span>
          </button>
          <span>
            {formatMessage(t.reviewPageInfo, {
              current: currentPage,
              total: totalPages,
              count: filteredEntries.length,
            })}
          </span>
          <button
            type="button"
            className="report-page-btn"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            <span>{t.reviewPageNext}</span>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
