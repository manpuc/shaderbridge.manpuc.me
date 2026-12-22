import { describe, it, expect } from 'vitest';
import { LANGUAGE_PAIRS, getPair, outputZipName } from './pairs';

describe('language pairs', () => {
  it('enables only en->ja in V1', () => {
    expect(LANGUAGE_PAIRS).toHaveLength(1);
    expect(LANGUAGE_PAIRS[0]).toMatchObject({ source: 'en', target: 'ja', enabled: true });
  });

  it('derives file names and output suffix from the pair', () => {
    const pair = getPair('en', 'ja')!;
    expect(pair.sourceFile).toBe('en_US.lang');
    expect(pair.targetFile).toBe('ja_JP.lang');
    expect(pair.outputSuffix).toBe('_ja');
    expect(pair.sourcePath).toBe('shaders/lang/en_US.lang');
    expect(pair.targetPath).toBe('shaders/lang/ja_JP.lang');
  });

  it('returns undefined for an unknown pair', () => {
    expect(getPair('en', 'ko')).toBeUndefined();
  });

  it('builds the output zip name from the pair suffix', () => {
    const pair = getPair('en', 'ja')!;
    expect(outputZipName('BSL_v10.zip', pair)).toBe('BSL_v10_ja.zip');
    expect(outputZipName('pack', pair)).toBe('pack_ja.zip');
    expect(outputZipName('BSL.ZIP', pair)).toBe('BSL_ja.zip');
    expect(outputZipName('my.zip.pack.zip', pair)).toBe('my.zip.pack_ja.zip');
  });
});
