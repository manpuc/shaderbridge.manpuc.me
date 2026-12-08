import { describe, it, expect, afterEach, vi } from 'vitest';
import { getPair } from '../lang/pairs';
import { createChromeTranslatorEngine, ChromeTranslatorError } from './chrome';

const pair = getPair('en', 'ja')!;

function setGlobalTranslator(mock: unknown) {
  (globalThis as Record<string, unknown>).Translator = mock;
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).Translator;
});

describe('ChromeTranslatorEngine', () => {
  it('returns unavailable with browser-unsupported when Translator global is absent', async () => {
    delete (globalThis as Record<string, unknown>).Translator;
    const engine = createChromeTranslatorEngine();

    expect(engine.id).toBe('chrome-translator');
    await expect(engine.availability(pair)).resolves.toBe('unavailable');
    await expect(engine.unavailableReason?.(pair)).resolves.toBe('browser-unsupported');
  });

  it('maps Chrome Translator availability states and pair-unsupported reason', async () => {
    const availability = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('available')
      .mockResolvedValueOnce('downloadable')
      .mockResolvedValueOnce('downloading')
      .mockResolvedValueOnce('unavailable')
      .mockResolvedValueOnce('unavailable');

    setGlobalTranslator({
      availability,
      create: vi.fn(),
    });

    const engine = createChromeTranslatorEngine();
    await expect(engine.availability(pair)).resolves.toBe('available');
    await expect(engine.availability(pair)).resolves.toBe('downloadable');
    await expect(engine.availability(pair)).resolves.toBe('downloadable');
    await expect(engine.availability(pair)).resolves.toBe('unavailable');
    await expect(engine.unavailableReason?.(pair)).resolves.toBe('pair-unsupported');

    expect(availability).toHaveBeenCalledWith({
      sourceLanguage: 'en',
      targetLanguage: 'ja',
    });
  });

  it('creates translator on prepare, reports downloadprogress, and caches instance', async () => {
    const translate = vi.fn(async (text: string) => `訳:${text}`);
    const create = vi.fn(
      async (opts: {
        sourceLanguage: string;
        targetLanguage: string;
        signal?: AbortSignal;
        monitor?: (m: EventTarget) => void;
      }) => {
        const monitor = new EventTarget();
        opts.monitor?.(monitor);
        const ev1 = Object.assign(new Event('downloadprogress'), { loaded: 0.25, total: 1 });
        const ev2 = Object.assign(new Event('downloadprogress'), { loaded: 1, total: 1 });
        monitor.dispatchEvent(ev1);
        monitor.dispatchEvent(ev2);
        return { translate };
      },
    );

    setGlobalTranslator({
      availability: vi.fn(async () => 'downloadable'),
      create,
    });

    const engine = createChromeTranslatorEngine();
    const downloadRatios: number[] = [];
    await engine.prepare?.(pair, (ratio) => downloadRatios.push(ratio));

    expect(downloadRatios).toEqual([0.25, 1]);
    expect(create).toHaveBeenCalledTimes(1);

    const progress: Array<[number, number]> = [];
    const items: Array<[number, string]> = [];
    const out = await engine.translate(
      ['Hello', 'World'],
      pair,
      (done, total) => progress.push([done, total]),
      { onItem: (idx, val) => items.push([idx, val]) },
    );

    expect(out).toEqual(['訳:Hello', '訳:World']);
    expect(progress).toEqual([
      [1, 2],
      [2, 2],
    ]);
    expect(items).toEqual([
      [0, '訳:Hello'],
      [1, '訳:World'],
    ]);
    // Reused cached instance without calling Translator.create again
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('throws ChromeTranslatorError download-failed when Translator.create rejects', async () => {
    setGlobalTranslator({
      availability: vi.fn(async () => 'downloadable'),
      create: vi.fn(async () => {
        throw new Error('network error');
      }),
    });

    const engine = createChromeTranslatorEngine();
    await expect(engine.prepare?.(pair)).rejects.toMatchObject({
      name: 'ChromeTranslatorError',
      code: 'download-failed',
    } satisfies Partial<ChromeTranslatorError>);
    await expect(engine.unavailableReason?.(pair)).resolves.toBe('download-failed');
  });

  it('aborts cleanly mid-translation and evicts cached translator if its creation signal aborts', async () => {
    const controller = new AbortController();
    const translate = vi.fn(async (text: string) => {
      if (text === 'first') {
        controller.abort();
        return '最初';
      }
      if (text === 'second') {
        throw new Error('should not translate after abort');
      }
      return `訳:${text}`;
    });
    const create = vi.fn(async () => ({ translate }));

    setGlobalTranslator({
      availability: vi.fn(async () => 'available'),
      create,
    });

    const engine = createChromeTranslatorEngine();
    await expect(
      engine.translate(['first', 'second'], pair, () => {}, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    // Because the creation signal was aborted, the cached instance should be evicted
    await expect(engine.translate(['after'], pair, () => {})).resolves.toEqual(['訳:after']);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('removes the abort listener on prepare success and still evicts if aborted later', async () => {
    const controller = new AbortController();
    const removeSpy = vi.spyOn(controller.signal, 'removeEventListener');
    const translate = vi.fn(async (text: string) => `訳:${text}`);
    const create = vi.fn(async () => ({ translate }));

    setGlobalTranslator({
      availability: vi.fn(async () => 'downloadable'),
      create,
    });

    const engine = createChromeTranslatorEngine();
    await engine.prepare(pair, undefined, controller.signal);

    expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function));

    // Aborting after prepare() succeeded should still evict the cached instance
    // without relying on a retained event listener.
    controller.abort();
    await expect(engine.translate(['after'], pair, () => {})).resolves.toEqual(['訳:after']);
    expect(create).toHaveBeenCalledTimes(2);
  });
});
