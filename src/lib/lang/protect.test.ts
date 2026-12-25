import { describe, it, expect } from 'vitest';
import { protectValue, restoreValue, validateTranslation } from './protect';

const SOURCE = '§aHello World§r See https://example.com/docs for 16 chunks\\nSecond line';

describe('value protection', () => {
  it('round-trips format codes, URLs and literal \\n through a dummy translation', () => {
    const { text, tokens } = protectValue(SOURCE);
    expect(text).not.toContain('§');
    expect(text).not.toContain('https://');
    const dummyTranslated = text.replace('Hello World', 'こんにちは世界');
    const restored = restoreValue(dummyTranslated, tokens);
    expect(restored.ok).toBe(true);
    expect(restored.text).toBe('§aこんにちは世界§r See https://example.com/docs for 16 chunks\\nSecond line');
  });

  it('restores placeholders whose case Chrome Translator rewrote', () => {
    // Real output from BSL v10.1.9 (2026-12-13): [[PROTECT_A]] came back as
    // [[Protect_A]] / [[protect_a]], mixed within a single string.
    const { tokens } = protectValue('§cOff §e[*] §rOn');
    const translated = '[[protect_a]]オフ [[Protect_B]][*][[protect_c]]オン';
    const restored = restoreValue(translated, tokens);
    expect(restored.ok).toBe(true);
    expect(restored.text).toBe('§cオフ §e[*]§rオン');
  });

  it('restores placeholders with stray spaces inside the brackets', () => {
    const { tokens } = protectValue('§cOff');
    const restored = restoreValue('[[ PROTECT_A ]]オフ', tokens);
    expect(restored.ok).toBe(true);
    expect(restored.text).toBe('§cオフ');
  });

  it('reports failure when a placeholder is dropped by the translator', () => {
    const { text, tokens } = protectValue(SOURCE);
    const broken = text.slice(0, 4);
    const restored = restoreValue(broken, tokens);
    expect(restored.ok).toBe(false);
    expect(restored.missing.length).toBeGreaterThan(0);
  });

  it('warns on dropped numbers but not on a faithful translation', () => {
    expect(validateTranslation('Render distance 16 chunks', '描画距離 16 チャンク', true)).toEqual([]);
    expect(validateTranslation('Render distance 16 chunks', '描画距離 チャンク', true)).toContain('missing-number');
  });

  it('warns on empty translations and failed restores', () => {
    expect(validateTranslation('Bloom', '', true)).toContain('empty-translation');
    expect(validateTranslation('Bloom', 'ブルーム', false)).toContain('restore-failed');
  });

  it('handles empty and whitespace-only values without false warnings', () => {
    expect(protectValue('')).toEqual({ text: '', tokens: [] });
    expect(protectValue('   ')).toEqual({ text: '   ', tokens: [] });
    expect(restoreValue('', [])).toEqual({ text: '', ok: true, missing: [] });
    expect(validateTranslation('', '', true)).toEqual([]);
    expect(validateTranslation('   ', '   ', true)).toEqual([]);
    expect(validateTranslation('Bloom', '   \t ', true)).toEqual(['empty-translation']);
  });

  it('round-trips more than 26 protected tokens using multi-letter base-26 suffixes', () => {
    const codes = Array.from({ length: 28 }, (_, i) => `§${(i % 10).toString()}`);
    const source = codes.map((code, i) => `${code}Item${i}`).join(' ');
    const { text, tokens } = protectValue(source);
    expect(tokens).toHaveLength(28);
    expect(text).toContain('[[PROTECT_Z]]');
    expect(text).toContain('[[PROTECT_AA]]');
    expect(text).toContain('[[PROTECT_AB]]');

    const restored = restoreValue(text, tokens);
    expect(restored.ok).toBe(true);
    expect(restored.missing).toEqual([]);
    expect(restored.text).toBe(source);
  });

  it('round-trips emoji, multiple literal \\n, and URL with query and $1 replacement chars', () => {
    const source = '§a✨ Sun ☀\\nSee https://example.com/?a=1&b=$1 \\nEnd';
    const { text, tokens } = protectValue(source);
    const dummyTranslated = text.replace('Sun', '太陽').replace('See', '参照').replace('End', '終了');
    const restored = restoreValue(dummyTranslated, tokens);
    expect(restored.ok).toBe(true);
    expect(restored.text).toBe('§a✨ 太陽 ☀\\n参照 https://example.com/?a=1&b=$1 \\n終了');
    expect(validateTranslation(source, restored.text, restored.ok)).toEqual([]);
  });

  it('keeps unknown out-of-range placeholders literal and marks original token missing', () => {
    const { tokens } = protectValue('§cOff');
    const restored = restoreValue('[[PROTECT_Z]]オフ', tokens);
    expect(restored.ok).toBe(false);
    expect(restored.text).toBe('[[PROTECT_Z]]オフ');
    expect(restored.missing).toEqual(['§c']);
  });

  it('validates duplicate counts and decimal numbers accurately', () => {
    expect(validateTranslation('16x16', '16', true)).toContain('missing-number');
    expect(validateTranslation('16x16', '16×16', true)).toEqual([]);
    expect(validateTranslation('0.5 to 1.25', '0.5 から 1.25', true)).toEqual([]);
    expect(validateTranslation('0.5 to 1.25', '0.5 から 1.2', true)).toContain('missing-number');
  });

  it('ignores digits inside protected format codes and URLs when checking missing numbers', () => {
    expect(validateTranslation('§4Warning: 4 blocks', '§4警告: ブロック', true)).toContain(
      'missing-number',
    );
    expect(
      validateTranslation(
        'See https://example.com/v2 for 2 options',
        'オプションは https://example.com/v2 を参照',
        true,
      ),
    ).toContain('missing-number');
    expect(validateTranslation('§4Warning: 4 blocks', '§4警告: 4 ブロック', true)).toEqual([]);
  });

  it('restores reordered/duplicated placeholders, protects http:// URLs, and leaves dangling § literal', () => {
    const httpSource = '§aFirst §bSecond http://example.com/path trailing §';
    const { text, tokens } = protectValue(httpSource);
    expect(text).not.toContain('http://');
    expect(text.endsWith('trailing §')).toBe(true);
    expect(tokens).toEqual(['§a', '§b', 'http://example.com/path']);

    const reordered = '[[PROTECT_B]]二番目 [[PROTECT_A]]最初 [[PROTECT_A]]再表示 [[PROTECT_C]] 末尾 §';
    const restored = restoreValue(reordered, tokens);
    expect(restored.ok).toBe(true);
    expect(restored.missing).toEqual([]);
    expect(restored.text).toBe('§b二番目 §a最初 §a再表示 http://example.com/path 末尾 §');
  });

  it('reports restore-failed, empty-translation, and missing-number simultaneously', () => {
    expect(validateTranslation('§aLevel 10', '', false)).toEqual([
      'restore-failed',
      'empty-translation',
      'missing-number',
    ]);
  });

  it('accepts reordered numbers and extra numbers introduced in translations', () => {
    expect(validateTranslation('16 to 32 chunks', '32 から 16 チャンク（推奨 24）', true)).toEqual(
      [],
    );
  });
});
