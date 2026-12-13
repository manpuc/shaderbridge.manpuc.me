import React, { useEffect, useRef, useState } from 'react';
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
  const cardRef = useRef<HTMLElement | null>(null);
  const dropzoneRef = useRef<HTMLDivElement | null>(null);
  const slotWrapRef = useRef<HTMLDivElement | null>(null);
  const portalRingRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLDivElement | null>(null);
  const activeCleanupRef = useRef<(() => void) | null>(null);
  const [localDragOver, setLocalDragOver] = useState(false);

  useEffect(() => () => {
    activeCleanupRef.current?.();
  }, []);

  const playDropLandingAndSelect = (file: File, coords?: { x: number; y: number }) => {
    activeCleanupRef.current?.();
    activeCleanupRef.current = null;

    const reducedMotion =
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hasCoords = Boolean(coords && (coords.x !== 0 || coords.y !== 0));
    const slotEl = loadedPack ? badgeRef.current : slotWrapRef.current;
    const recoilEl = loadedPack ? cardRef.current : dropzoneRef.current;
    const ringEl = loadedPack ? null : portalRingRef.current;

    if (reducedMotion || !hasCoords || !coords || !slotEl || !recoilEl || typeof slotEl.animate !== 'function') {
      onFileSelected(file);
      return;
    }

    const slotRect = slotEl.getBoundingClientRect();
    const tx = slotRect.left + slotRect.width / 2;
    const ty = slotRect.top + slotRect.height / 2;

    const size = 44;
    const half = size / 2;
    const sx = coords.x - half;
    const sy = coords.y - half;
    const ex = tx - half;
    const ey = ty - half;

    const dist = Math.hypot(ex - sx, ey - sy);
    const cx = sx + (ex - sx) * 0.48;
    const cy = Math.max(24, Math.min(sy, ey) - Math.min(144, Math.max(96, dist * 0.58)));
    const evalB = (u: number) => {
      const inv = 1 - u;
      const x = inv * inv * sx + 2 * inv * u * cx + u * u * ex;
      const y = inv * inv * sy + 2 * inv * u * cy + u * u * ey;
      const dxdt = 2 * inv * (cx - sx) + 2 * u * (ex - cx);
      const dydt = 2 * inv * (cy - sy) + 2 * u * (ey - cy);
      return { x, y, angle: Math.atan2(dydt, dxdt) * (180 / Math.PI) };
    };

    const tile = document.createElement('div');
    tile.setAttribute('aria-hidden', 'true');
    tile.className = 'drop-flying-tile';
    tile.innerHTML =
      '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/><circle cx="10" cy="14" r="1.5"/></svg>';
    document.body.appendChild(tile);

    const launch = evalB(0);
    const dirSign = tx >= coords.x ? 1 : -1;
    const windEnd = 0.16;
    const frames: Keyframe[] = [
      { transform: `translate(${sx}px, ${sy}px) rotate(${launch.angle}deg) scale(1, 1)`, opacity: 1, offset: 0 },
      { transform: `translate(${sx - dirSign * 9}px, ${sy + 5}px) rotate(${launch.angle}deg) scale(0.88, 1.14)`, opacity: 1, offset: windEnd },
    ];
    const steps = 16;
    const flySpan = 0.82 - windEnd;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const easeU = u * u * (0.4 + 0.6 * u);
      const pt = evalB(easeU);
      const stretch = 1 + Math.sin(u * Math.PI) * 0.22;
      const squash = 1 / Math.sqrt(stretch);
      const shrink = 1 - u * (1 - 0.42);
      frames.push({
        transform: `translate(${pt.x}px, ${pt.y}px) rotate(${pt.angle}deg) scale(${(stretch * shrink).toFixed(3)}, ${(squash * shrink).toFixed(3)})`,
        opacity: u > 0.85 ? 1 - (u - 0.85) / 0.15 : 1,
        offset: windEnd + u * flySpan,
      });
    }
    frames.push({ transform: `translate(${ex}px, ${ey}px) scale(0.32)`, opacity: 0, offset: 1 });

    const anims: Animation[] = [];
    const fly = tile.animate(frames, { duration: 440, easing: 'linear', fill: 'forwards' });
    fly.onfinish = () => tile.remove();
    anims.push(fly);

    anims.push(
      recoilEl.animate(
        [
          { transform: 'translate(0, 0) rotate(0deg) scale(1)' },
          { transform: `translate(${-dirSign * 3}px, 0) rotate(${-dirSign * 1.3}deg) scale(1)`, offset: 0.24 },
          { transform: `translate(${dirSign * 1.8}px, 2.5px) rotate(${dirSign * 0.7}deg) scale(1)`, offset: 0.84 },
          { transform: 'translate(0, 0) rotate(0deg) scale(1)', offset: 1 },
        ],
        { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      ),
    );

    anims.push(
      slotEl.animate(
        [
          { transform: 'scale(1) translateY(0)', offset: 0 },
          { transform: 'scale(1) translateY(0)', offset: 0.54 },
          { transform: 'scale(0.90, 0.88) translateY(2.5px)', offset: 0.64 },
          { transform: 'scale(1.06, 1.04) translateY(-1px)', offset: 0.82 },
          { transform: 'scale(1) translateY(0)', offset: 1 },
        ],
        { duration: 580, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
      ),
    );

    if (ringEl) {
      anims.push(
        ringEl.animate(
          [
            { transform: 'scale(0.92)', opacity: 0, offset: 0.62 },
            { transform: 'scale(1.12)', opacity: 0.5, offset: 0.75 },
            { transform: 'scale(1.42)', opacity: 0, offset: 1 },
          ],
          { duration: 580, easing: 'ease-out' },
        ),
      );
    }

    const commitTimer = window.setTimeout(() => {
      activeCleanupRef.current = null;
      onFileSelected(file);
    }, loadedPack ? 360 : 440);

    activeCleanupRef.current = () => {
      window.clearTimeout(commitTimer);
      anims.forEach((a) => {
        try {
          a.cancel();
        } catch {}
      });
      tile.remove();
    };
  };

  const { isDragging } = useFileDrop({
    onDrop: (files, coords) => {
      if (disabled) return;
      const file = files[0];
      if (file) playDropLandingAndSelect(file, coords);
    },
    onEmptyDrop: () => {
      if (disabled) return;
      onEmptyDrop();
    },
  });

  const isDragActive = !disabled && (isDragging || localDragOver);

  const openPicker = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file && !disabled) {
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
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
      playDropLandingAndSelect(files[0], { x: e.clientX, y: e.clientY });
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
    <section
      ref={cardRef}
      className={`card${loadedPack && isDragActive ? ' pack-card-dragover' : ''}`}
      aria-label={t.dropzoneAriaLabel}
    >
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
                <div ref={badgeRef} className="pack-file-badge" aria-hidden="true">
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
                onClick={() => {
                  activeCleanupRef.current?.();
                  activeCleanupRef.current = null;
                  onReset();
                }}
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
                <div className="pack-metric-value">
                  {formatMessage(t.packStatCountUnit, { count: loadedPack.missingCount })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="dropzone-wrapper">
            <div
              ref={dropzoneRef}
              role="button"
              tabIndex={disabled ? -1 : 0}
              aria-label={t.dropzoneAriaLabel}
              className={`dropzone${isDragActive ? ' dragover' : ''}${error ? ' has-error animate-shake' : ''}`}
              onClick={openPicker}
              onKeyDown={handleKeyDown}
              onDragOver={(e) => {
                e.preventDefault();
                if (!disabled) setLocalDragOver(true);
              }}
              onDragLeave={() => setLocalDragOver(false)}
              onDrop={handleZoneDrop}
            >
              <div ref={slotWrapRef} className="dropzone-slot-wrap">
                <div ref={portalRingRef} className="dropzone-portal-ring" aria-hidden="true" />
                <div className="dropzone-icon-container" aria-hidden="true">
                  <Upload className="dropzone-icon" />
                </div>
              </div>

              <div className="dropzone-copy">
                <p className="dropzone-title">
                  {isDragActive ? (
                    t.dropzoneOverlayTitle
                  ) : (
                    <>
                      <span className="dropzone-title-desktop">{t.dropzoneTitleDesktop}</span>
                      <span className="dropzone-title-mobile">{t.dropzoneTitleMobile}</span>
                    </>
                  )}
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
  );
}
