import { unzipSync, zipSync, strToU8 } from 'fflate';
import type { ResolvedPair } from '../lang/pairs';

// Preserve leading UTF-8 BOM so parseLang() can round-trip it (fflate's strFromU8 strips BOM).
const utf8Decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export type PackErrorCode = 'invalid-zip' | 'missing-source-lang';

export class PackReadError extends Error {
  readonly code: PackErrorCode;

  constructor(code: PackErrorCode, message: string) {
    super(message);
    this.name = 'PackReadError';
    this.code = code;
  }
}

export interface ShaderPack {
  files: Record<string, Uint8Array>;
  /** '' or a single top-level folder prefix like 'MyPack/' */
  prefix: string;
  sourcePath: string;
  targetPath: string;
  sourceContent: string;
  existingTarget: string | null;
}

function normalizeZipPath(name: string): string | null {
  if (!name || name.startsWith('/') || name.startsWith('\\') || name.endsWith('/')) {
    return null;
  }
  let normalized = name;
  while (normalized.startsWith('./')) {
    normalized = normalized.slice(2);
  }
  if (!normalized) return null;
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    return null;
  }
  if (segments[0].toLowerCase() === '__macosx') {
    return null;
  }
  return normalized;
}

interface SourceMatch {
  rawKey: string;
  normalized: string;
  rank: number;
}

function findSourcePath(names: string[], pair: ResolvedPair): SourceMatch | null {
  const suffix = pair.sourcePath.toLowerCase();
  const boundarySuffix = `/${suffix}`;
  let best: SourceMatch | null = null;

  for (const rawKey of names) {
    const normalized = normalizeZipPath(rawKey);
    if (!normalized) continue;
    const lower = normalized.toLowerCase();
    if (lower !== suffix && !lower.endsWith(boundarySuffix)) continue;

    const prefix = normalized.slice(0, normalized.length - pair.sourcePath.length);
    const depth = prefix.split('/').filter(Boolean).length;
    const rank = prefix === '' ? 0 : depth === 1 ? 1 : 2;
    if (!best || rank < best.rank) {
      best = { rawKey, normalized, rank };
      if (rank === 0) break;
    }
  }

  return best;
}

function findTargetKey(files: Record<string, Uint8Array>, targetPath: string): string | null {
  if (Object.prototype.hasOwnProperty.call(files, targetPath)) {
    return targetPath;
  }
  const targetLower = targetPath.toLowerCase();
  for (const key of Object.keys(files)) {
    const normalized = normalizeZipPath(key);
    if (normalized && normalized.toLowerCase() === targetLower) {
      return key;
    }
  }
  return null;
}

export function readPack(data: Uint8Array, pair: ResolvedPair): ShaderPack {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new PackReadError('invalid-zip', 'zipファイルとして読み込めませんでした');
  }
  const found = findSourcePath(Object.keys(files), pair);
  if (!found) {
    throw new PackReadError(
      'missing-source-lang',
      `翻訳元の英語ファイル（${pair.sourceFile}）が見つかりません`,
    );
  }
  const sourcePath = found.normalized;
  const prefix = sourcePath.slice(0, sourcePath.length - pair.sourcePath.length);
  const targetPath = prefix + pair.targetPath;
  const existingKey = findTargetKey(files, targetPath);
  const existing = existingKey ? files[existingKey] : undefined;
  return {
    files,
    prefix,
    sourcePath,
    targetPath,
    sourceContent: utf8Decoder.decode(files[found.rawKey]),
    existingTarget: existing ? utf8Decoder.decode(existing) : null,
  };
}

export function writePack(pack: ShaderPack, targetContent: string): Uint8Array {
  const out: Record<string, Uint8Array> = { ...pack.files };
  const targetLower = pack.targetPath.toLowerCase();
  for (const key of Object.keys(out)) {
    const normalized = normalizeZipPath(key);
    if (normalized && normalized.toLowerCase() === targetLower && key !== pack.targetPath) {
      delete out[key];
    }
  }
  out[pack.targetPath] = strToU8(targetContent);
  return zipSync(out);
}
