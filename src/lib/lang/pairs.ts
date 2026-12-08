export interface LanguagePair {
  source: string;
  target: string;
  sourceFile: string;
  targetFile: string;
  outputSuffix: string;
  enabled: boolean;
}

export interface ResolvedPair extends LanguagePair {
  sourcePath: string;
  targetPath: string;
}

// The pair table is the single place a translation language is added:
// file names, zip paths and the output suffix all derive from it.
const PAIRS: LanguagePair[] = [
  {
    source: 'en',
    target: 'ja',
    sourceFile: 'en_US.lang',
    targetFile: 'ja_JP.lang',
    outputSuffix: '_ja',
    enabled: true,
  },
];

export const LANGUAGE_PAIRS: readonly ResolvedPair[] = PAIRS.filter((p) => p.enabled).map(
  (p) => ({
    ...p,
    sourcePath: `shaders/lang/${p.sourceFile}`,
    targetPath: `shaders/lang/${p.targetFile}`,
  }),
);

export function getPair(source: string, target: string): ResolvedPair | undefined {
  return LANGUAGE_PAIRS.find((p) => p.source === source && p.target === target);
}

export function outputZipName(originalName: string, pair: LanguagePair): string {
  const base = originalName.replace(/\.zip$/i, '');
  return `${base}${pair.outputSuffix}.zip`;
}
