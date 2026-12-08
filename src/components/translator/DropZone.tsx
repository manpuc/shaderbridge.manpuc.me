import React, { useRef, useState } from 'react';
import { FileArchive, RotateCcw, Upload } from 'lucide-react';
import { formatMessage, type Translation } from '@/lib/i18n';
import type { ResolvedPair } from '@/lib/lang/pairs';
import type { LoadedPack } from '@/lib/translate/flow';
import { useFileDrop } from '@/hooks/useFileDrop';

interface DropZoneProps {
  t: Translation;
  pair: ResolvedPair;
  loadedPack: LoadedPack | null;
  error: string | null;
  disabled?: boolean;
  onFileSelected: (file: File) => void;
  onEmptyDrop: () => void;
  onReset: () => void;
}

export default function DropZone({
  t,
  pair,
  loadedPack,
  error,
  disabled = false,
  onFileSelected,
  onEmptyDrop,
  onReset,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [localDragOver, setLocalDragOver] = useState(false);

  const { isDragging } = useFileDrop({
    onDrop: (files) => {
      if (disabled) return;
      const file = files[0];
      if (file) onFileSelected(file);
    },
    onEmptyDrop: () => {
      if (disabled) return;
      onEmptyDrop();
    },
  });

  const openPicker = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file && !disabled) {
      onFileSelected(file);
    }
  };

  const handleZoneDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.nativeEvent as unknown as { _pbHandled?: boolean })._pbHandled = true;
    setLocalDragOver(false);
    if (disabled) return;
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      onFileSelected(files[0]);
    } else {
      onEmptyDrop();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  };

  return (
    <>
      {isDragging && !disabled && (
        <div className="drag-overlay" aria-hidden="true">
          <div className="drag-content">
            <div className="drag-icon-wrapper">
              <FileArchive className="drag-icon" />
            </div>
            <p className="drag-overlay-title">{t.dropzoneOverlayTitle}</p>
          </div>
        </div>
      )}

      <section className="card" aria-label={t.dropzoneAriaLabel}>
        <input
          ref={inputRef}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={handleInputChange}
          disabled={disabled}
        />

        {loadedPack ? (
          <div className="pack-summary">
            <div className="pack-summary-header">
              <div className="pack-file-info">
                <div className="pack-file-badge" aria-hidden="true">
                  <FileArchive size={20} />
                </div>
                <div className="pack-file-meta">
                  <div className="pack-file-name">{loadedPack.fileName}</div>
                  <div className="pack-file-path">
                    {formatMessage(t.dropzoneDetectedPath, {
                      path: loadedPack.pack.sourcePath,
                    })}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="secondary report-small dropzone-reset-btn"
                onClick={onReset}
                disabled={disabled}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>{t.dropzoneResetButton}</span>
              </button>
            </div>

            <div className="pack-metrics-grid">
              <div className="summary-card-metric">
                <div className="pack-metric-label">{t.packStatTotal}</div>
                <div className="pack-metric-value">
                  {formatMessage(t.packStatCountUnit, { count: loadedPack.totalCount })}
                </div>
              </div>
              <div className="summary-card-metric">
                <div className="pack-metric-label">{t.packStatExisting}</div>
                <div className="pack-metric-value">
                  {formatMessage(t.packStatCountUnit, { count: loadedPack.existingCount })}
                </div>
              </div>
              <div className="summary-card-metric">
                <div className="pack-metric-label">{t.packStatMissing}</div>
                <div className="pack-metric-value is-accent">
                  {formatMessage(t.packStatCountUnit, { count: loadedPack.missingCount })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="dropzone-wrapper">
            <div
              role="button"
              tabIndex={disabled ? -1 : 0}
              aria-label={t.dropzoneAriaLabel}
              className={`dropzone${localDragOver ? ' dragover' : ''}${error ? ' has-error animate-shake' : ''}`}
              onClick={openPicker}
              onKeyDown={handleKeyDown}
              onDragOver={(e) => {
                e.preventDefault();
                if (!disabled) setLocalDragOver(true);
              }}
              onDragLeave={() => setLocalDragOver(false)}
              onDrop={handleZoneDrop}
            >
              <div className="dropzone-slot-wrap">
                <div className="dropzone-portal-ring" aria-hidden="true" />
                <div className="dropzone-icon-container" aria-hidden="true">
                  <Upload className="dropzone-icon" />
                </div>
              </div>

              <div className="dropzone-copy">
                <p className="dropzone-title">
                  <span className="dropzone-title-desktop">{t.dropzoneTitleDesktop}</span>
                  <span className="dropzone-title-mobile">{t.dropzoneTitleMobile}</span>
                </p>
                <p className="dropzone-hint">
                  {formatMessage(t.dropzoneHint, { file: pair.sourcePath })}
                </p>
              </div>

              <button
                type="button"
                className="primary dropzone-select-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  openPicker();
                }}
                disabled={disabled}
              >
                {t.dropzoneSelectButton}
              </button>
            </div>

            {error && (
              <p className="report-error dropzone-error" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </section>
    </>
  );
}
