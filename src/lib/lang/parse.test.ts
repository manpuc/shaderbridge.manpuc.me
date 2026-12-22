import { describe, it, expect } from 'vitest';
import { parseLang, serializeLang, langEntries } from './parse';

const FIXTURE = [
  '# Shader options',
  '',
  'screen.GENERAL=General Settings',
  'option.BLOOM=Bloom',
  'option.BLOOM.comment=Glow effect: a=b ratio stays\t# trailing note',
  'profile.LOW=Low',
  '',
].join('\n');

describe('line-preserving lang parser', () => {
  it('round-trips comments, blank lines, order and values containing =', () => {
    expect(serializeLang(parseLang(FIXTURE))).toBe(FIXTURE);
  });

  it('round-trips a BOM and CRLF line endings', () => {
    const content = '﻿# c\r\n\r\noption.A=A\r\n';
    expect(serializeLang(parseLang(content))).toBe(content);
  });

  it('exposes entries without keys being translated or reordered', () => {
    const entries = langEntries(parseLang(FIXTURE));
    expect([...entries.keys()]).toEqual([
      'screen.GENERAL',
      'option.BLOOM',
      'option.BLOOM.comment',
      'profile.LOW',
    ]);
    expect(entries.get('option.BLOOM.comment')).toBe('Glow effect: a=b ratio stays');
  });

  it('keeps the trailing tab comment when a value is overridden', () => {
    const doc = parseLang(FIXTURE);
    const out = serializeLang(doc, new Map([['option.BLOOM.comment', 'グロー効果']]));
    expect(out).toContain('option.BLOOM.comment=グロー効果\t# trailing note');
    expect(out).toContain('option.BLOOM=Bloom');
    expect(out.startsWith('# Shader options\n\n')).toBe(true);
  });

  it('treats lines without = as raw lines', () => {
    const content = 'not an entry\noption.A=A\n';
    expect(serializeLang(parseLang(content))).toBe(content);
    expect([...langEntries(parseLang(content)).keys()]).toEqual(['option.A']);
  });

  it('handles empty input and whitespace/comment-only content', () => {
    expect(langEntries(parseLang('')).size).toBe(0);
    expect(serializeLang(parseLang(''))).toBe('');

    const commentsOnly = '# header\n   \n  # indented comment\n';
    expect(langEntries(parseLang(commentsOnly)).size).toBe(0);
    expect(serializeLang(parseLang(commentsOnly))).toBe(commentsOnly);
  });

  it('preserves absence of a trailing newline', () => {
    const content = 'option.A=Alpha\noption.B=Beta';
    const doc = parseLang(content);
    expect(doc.trailingNewline).toBe(false);
    expect(serializeLang(doc)).toBe(content);
  });

  it('handles empty/whitespace values and rejects malformed = lines as raw', () => {
    const content = [
      'option.EMPTY=',
      'option.EMPTY_NOTE=\t# note',
      'option.SPACE=   ',
      '=missing-key',
      '   =blank-key',
      '',
    ].join('\n');
    const doc = parseLang(content);
    const entries = langEntries(doc);
    expect([...entries.entries()]).toEqual([
      ['option.EMPTY', ''],
      ['option.EMPTY_NOTE', ''],
      ['option.SPACE', '   '],
    ]);
    expect(serializeLang(doc)).toBe(content);
  });
});
