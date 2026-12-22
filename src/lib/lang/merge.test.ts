import { describe, it, expect } from 'vitest';
import { parseLang, langEntries } from './parse';
import { missingKeys, mergeTranslations, mergeLangContent } from './merge';

const SOURCE = ['option.A=Alpha', 'option.B=Beta', 'option.C=Gamma', ''].join('\n');
const EXISTING = ['option.B=ベータ', ''].join('\n');

describe('existing-translation merge', () => {
  it('lists only keys without an existing translation', () => {
    const source = parseLang(SOURCE);
    const existing = parseLang(EXISTING);
    expect(missingKeys(source, existing)).toEqual(['option.A', 'option.C']);
    expect(missingKeys(source, null)).toEqual(['option.A', 'option.B', 'option.C']);
  });

  it('keeps existing, applies new, and falls back to source so no key is lost', () => {
    const merged = mergeTranslations(
      parseLang(SOURCE),
      parseLang(EXISTING),
      new Map([['option.A', 'アルファ']]),
    );
    expect(merged.get('option.A')).toBe('アルファ');
    expect(merged.get('option.B')).toBe('ベータ');
    expect(merged.get('option.C')).toBe('Gamma');
    expect([...merged.keys()].sort()).toEqual(
      [...langEntries(parseLang(SOURCE)).keys()].sort(),
    );
  });

  it('produces merged lang content with the source structure intact', () => {
    const out = mergeLangContent(SOURCE, EXISTING, new Map([['option.A', 'アルファ']]));
    expect(out).toBe(['option.A=アルファ', 'option.B=ベータ', 'option.C=Gamma', ''].join('\n'));
  });

  it('ignores translations for keys not in the source', () => {
    const merged = mergeTranslations(parseLang(SOURCE), null, new Map([['option.Z', 'ゼータ']]));
    expect(merged.has('option.Z')).toBe(false);
  });

  it('ignores extra keys in existing translations so output matches source keys', () => {
    const existingWithExtra = ['option.B=ベータ', 'option.EXTRA=余分', ''].join('\n');
    const source = parseLang(SOURCE);
    const existing = parseLang(existingWithExtra);

    expect(missingKeys(source, existing)).toEqual(['option.A', 'option.C']);
    const merged = mergeTranslations(source, existing, new Map([['option.A', 'アルファ']]));
    expect(merged.has('option.EXTRA')).toBe(false);
    expect([...merged.keys()]).toEqual(['option.A', 'option.B', 'option.C']);
  });

  it('handles empty source and preserves empty-string existing translations', () => {
    const emptySource = parseLang('');
    const existing = parseLang(EXISTING);
    expect(missingKeys(emptySource, existing)).toEqual([]);
    expect(mergeTranslations(emptySource, existing, new Map([['option.A', 'アルファ']])).size).toBe(
      0,
    );

    const existingEmpty = parseLang('option.B=\n');
    const source = parseLang(SOURCE);
    expect(missingKeys(source, existingEmpty)).toEqual(['option.A', 'option.C']);
    const merged = mergeTranslations(
      source,
      existingEmpty,
      new Map([['option.B', '上書きされない']]),
    );
    expect(merged.get('option.B')).toBe('');
  });
});
