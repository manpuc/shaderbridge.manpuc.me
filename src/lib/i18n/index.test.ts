import { describe, it, expect } from 'vitest';
import {
  LANG_NAMES,
  SUPPORTED_LANGUAGES,
  formatMessage,
  getTranslation,
  translations,
  type Language,
} from './index';

describe('i18n helpers', () => {
  it('returns ja translations, falls back for unknown languages, and ensures non-empty dictionary values', () => {
    const ja = getTranslation('ja');
    expect(ja).toBe(translations.ja);
    expect(getTranslation('unknown' as Language)).toBe(ja);

    for (const lang of SUPPORTED_LANGUAGES) {
      expect(translations[lang]).toBeDefined();
      expect(LANG_NAMES[lang]).toBeTruthy();
    }

    for (const [key, value] of Object.entries(ja)) {
      expect(typeof value, key).toBe('string');
      expect(value.trim().length, key).toBeGreaterThan(0);
    }
  });

  it('substitutes single, multiple, repeated, falsy, and $-containing placeholder values literally', () => {
    expect(formatMessage('{count} 件', { count: 0 })).toBe('0 件');
    expect(formatMessage('[{label}]', { label: '' })).toBe('[]');
    expect(formatMessage('{done} / {total} ({done})', { done: 3, total: 10 })).toBe('3 / 10 (3)');
    expect(formatMessage('値: {val}', { val: '$1 and $&' })).toBe('値: $1 and $&');
  });

  it('leaves unknown placeholders untouched and ignores prototype keys', () => {
    expect(formatMessage('{known} {unknown}', { known: 'OK' })).toBe('OK {unknown}');
    expect(formatMessage('{toString} {constructor}', {})).toBe('{toString} {constructor}');
  });
});
