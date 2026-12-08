import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import type { ResolvedPair } from '../lang/pairs';

export interface ShaderPack {
  files: Record<string, Uint8Array>;
  /** '' or a single top-level folder prefix like 'MyPack/' */
  prefix: string;
  sourcePath: string;
  targetPath: string;
  existingTarget: string | null;
}

function findSourcePath(names: string[], pair: ResolvedPair): string | null {
  const suffix = pair.sourcePath.toLowerCase();
  return names.find((name) => name.replace(/^\.\//, '').toLowerCase().endsWith(suffix)) ?? null;
}

export function readPack(data: Uint8Array, pair: ResolvedPair): ShaderPack {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new Error('zipファイルとして読み込めませんでした');
  }
  const found = findSourcePath(Object.keys(files), pair);
  if (!found) {
    throw new Error(`翻訳元の英語ファイル（${pair.sourceFile}）が見つかりません`);
  }
  const sourcePath = found.replace(/^\.\//, '');
  const prefix = sourcePath.slice(0, sourcePath.length - pair.sourcePath.length);
  const targetPath = prefix + pair.targetPath;
  const existing = files[targetPath];
  return {
    files,
    prefix,
    sourcePath,
    targetPath,
    existingTarget: existing ? strFromU8(existing) : null,
  };
}

export function writePack(pack: ShaderPack, targetContent: string): Uint8Array {
  const out: Record<string, Uint8Array> = { ...pack.files };
  out[pack.targetPath] = strToU8(targetContent);
  return zipSync(out);
}
