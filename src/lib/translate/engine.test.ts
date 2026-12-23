import { describe, it, expect } from 'vitest';
import { getPair } from '../lang/pairs';
import {
  createUnavailableTransformersEngine,
  isTranslationErrorCode,
  TranslationEngineError,
  type TranslationErrorCode,
} from './engine';

const pair = getPair('en', 'ja')!;

describe('translation engine helpers', () => {
  it('recognizes all valid translation error codes and rejects invalid values', () => {
    const validCodes: TranslationErrorCode[] = [
      'browser-unsupported',
      'pair-unsupported',
      'not-implemented',
      'download-failed',
      'incomplete-results',
      'translation-failed',
    ];
    for (const code of validCodes) {
      expect(isTranslationErrorCode(code)).toBe(true);
    }

    for (const invalid of ['aborted', 'unknown', '', null, undefined, 123, {}]) {
      expect(isTranslationErrorCode(invalid)).toBe(false);
    }
  });

  it('creates an unavailable Transformers.js stub engine with structured error', async () => {
    const engine = createUnavailableTransformersEngine();

    expect(engine.id).toBe('transformers-opus');
    await expect(engine.availability(pair)).resolves.toBe('unavailable');
    await expect(engine.unavailableReason?.(pair)).resolves.toBe('not-implemented');
    await expect(engine.translate(['Hello'], pair, () => {})).rejects.toMatchObject({
      name: 'TranslationEngineError',
      code: 'not-implemented',
    } satisfies Partial<TranslationEngineError>);
  });
});
