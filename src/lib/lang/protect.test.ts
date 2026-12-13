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
});
