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

  it('treats malformed Translator global as browser-unsupported', async () => {
    setGlobalTranslator({ availability: vi.fn(async () => 'available') });
    const engine = createChromeTranslatorEngine();

    await expect(engine.availability(pair)).resolves.toBe('unavailable');
    await expect(engine.unavailableReason?.(pair)).resolves.toBe('browser-unsupported');
    await expect(engine.prepare?.(pair)).rejects.toMatchObject({
      name: 'ChromeTranslatorError',
      code: 'browser-unsupported',
    } satisfies Partial<ChromeTranslatorError>);
    await expect(engine.translate(['Hello'], pair, () => {})).rejects.toMatchObject({
      name: 'ChromeTranslatorError',
      code: 'browser-unsupported',
    } satisfies Partial<ChromeTranslatorError>);
  });

  it('handles availability rejections, unknown status, and clears download-failed when available', async () => {
    const availability = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('mystery-status')
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce('available');
    const create = vi.fn(async () => {
      throw new Error('network error');
    });

    setGlobalTranslator({ availability, create });
    const engine = createChromeTranslatorEngine();

    await expect(engine.availability(pair)).resolves.toBe('unavailable');
    await expect(engine.availability(pair)).resolves.toBe('unavailable');
    await expect(engine.unavailableReason?.(pair)).resolves.toBe('browser-unsupported');

    await expect(engine.prepare?.(pair)).rejects.toMatchObject({ code: 'download-failed' });
    await expect(engine.unavailableReason?.(pair)).resolves.toBe('download-failed');
    // Once availability resolves 'available', download-failed is cleared
    await expect(engine.unavailableReason?.(pair)).resolves.toBeNull();
  });

  it('returns empty results without creating translator and rejects pre-aborted signals', async () => {
    delete (globalThis as Record<string, unknown>).Translator;
    const engine = createChromeTranslatorEngine();

    const progress: Array<[number, number]> = [];
    await expect(engine.translate([], pair, (d, t) => progress.push([d, t]))).resolves.toEqual([]);
    expect(progress).toEqual([[0, 0]]);

    const create = vi.fn();
    setGlobalTranslator({ availability: vi.fn(async () => 'available'), create });
    const controller = new AbortController();
    controller.abort();

    await expect(
      engine.translate(['Hello'], pair, () => {}, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(create).not.toHaveBeenCalled();
  });

  it('isolates cached translators per language pair', async () => {
    const frPair = {
      source: 'en',
      target: 'fr',
      sourceFile: 'en_US.lang',
      targetFile: 'fr_FR.lang',
      outputSuffix: '_fr',
      enabled: true,
    };
    const create = vi.fn(async (opts: { targetLanguage: string }) => ({
      translate: async (text: string) => `${opts.targetLanguage}:${text}`,
    }));
    setGlobalTranslator({ availability: vi.fn(async () => 'available'), create });

    const engine = createChromeTranslatorEngine();
    await expect(engine.translate(['Hi'], pair, () => {})).resolves.toEqual(['ja:Hi']);
    await expect(engine.translate(['Hi'], frPair, () => {})).resolves.toEqual(['fr:Hi']);
    await expect(engine.translate(['Again'], pair, () => {})).resolves.toEqual(['ja:Again']);
    await expect(engine.translate(['Again'], frPair, () => {})).resolves.toEqual(['fr:Again']);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('computes and clamps downloadprogress ratio when total is omitted or zero', async () => {
    const create = vi.fn(
      async (opts: { monitor?: (m: EventTarget) => void }) => {
        const monitor = new EventTarget();
        opts.monitor?.(monitor);
        monitor.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded: 0.5 }));
        monitor.dispatchEvent(
          Object.assign(new Event('downloadprogress'), { loaded: 0.5, total: 0 }),
        );
        monitor.dispatchEvent(
          Object.assign(new Event('downloadprogress'), { loaded: 1.5, total: 1 }),
        );
        monitor.dispatchEvent(
          Object.assign(new Event('downloadprogress'), { loaded: -0.2, total: 1 }),
        );
        return { translate: async (t: string) => t };
      },
    );
    setGlobalTranslator({ availability: vi.fn(async () => 'downloadable'), create });

    const engine = createChromeTranslatorEngine();
    const ratios: number[] = [];
    await engine.prepare?.(pair, (ratio) => ratios.push(ratio));
    expect(ratios).toEqual([0.5, 0.5, 1, 0]);
  });

  it('destroys instance and skips download-failed when aborted during create()', async () => {
    const controller = new AbortController();
    const destroy = vi.fn();
    const create = vi.fn(async () => {
      controller.abort();
      return { translate: async (t: string) => t, destroy };
    });
    setGlobalTranslator({ availability: vi.fn(async () => 'downloadable'), create });

    const engine = createChromeTranslatorEngine();
    await expect(engine.prepare?.(pair, undefined, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(destroy).toHaveBeenCalledTimes(1);
    await expect(engine.unavailableReason?.(pair)).resolves.toBeNull();
  });

  it('keeps cached translator on non-creation abort or non-abort translate error', async () => {
    let shouldFail = false;
    const translate = vi.fn(async (text: string) => {
      if (shouldFail) throw new Error('transient failure');
      return `訳:${text}`;
    });
    const create = vi.fn(async () => ({ translate }));
    setGlobalTranslator({ availability: vi.fn(async () => 'available'), create });

    const engine = createChromeTranslatorEngine();
    await engine.prepare?.(pair);

    // Abort during translate() with a different signal must not evict cached instance.
    const controller = new AbortController();
    translate.mockImplementationOnce(async () => {
      controller.abort();
      return 'ignored';
    });
    await expect(
      engine.translate(['One'], pair, () => {}, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    // Non-abort error from translate() propagates without evicting cache.
    shouldFail = true;
    await expect(engine.translate(['Two'], pair, () => {})).rejects.toThrow('transient failure');

    // Subsequent call reuses the same cached translator instance.
    shouldFail = false;
    await expect(engine.translate(['Three'], pair, () => {})).resolves.toEqual(['訳:Three']);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('clears download-failed when availability returns available and reports null reason for downloadable/downloading', async () => {
    const availability = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('downloadable')
      .mockResolvedValueOnce('downloading')
      .mockResolvedValueOnce('available')
      .mockResolvedValueOnce('downloadable');
    const create = vi.fn(async () => {
      throw new Error('network error');
    });

    setGlobalTranslator({ availability, create });
    const engine = createChromeTranslatorEngine();

    await expect(engine.unavailableReason?.(pair)).resolves.toBeNull();
    await expect(engine.unavailableReason?.(pair)).resolves.toBeNull();

    await expect(engine.prepare?.(pair)).rejects.toMatchObject({ code: 'download-failed' });
    await expect(engine.availability(pair)).resolves.toBe('available');
    await expect(engine.unavailableReason?.(pair)).resolves.toBeNull();
  });

  it('rejects pre-aborted prepare without create, wraps non-Error create failures, and skips download-failed on AbortError', async () => {
    const controller = new AbortController();
    controller.abort();
    const create = vi.fn();
    setGlobalTranslator({ availability: vi.fn(async () => 'downloadable'), create });

    const engine = createChromeTranslatorEngine();
    await expect(engine.prepare?.(pair, undefined, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(create).not.toHaveBeenCalled();

    create.mockRejectedValueOnce(
      Object.assign(new Error('cancelled by browser'), { name: 'AbortError' }),
    );
    await expect(engine.prepare?.(pair)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(engine.unavailableReason?.(pair)).resolves.toBeNull();

    create.mockRejectedValueOnce('raw create error');
    await expect(engine.prepare?.(pair)).rejects.toMatchObject({
      name: 'ChromeTranslatorError',
      code: 'download-failed',
      message: 'raw create error',
    });
    await expect(engine.unavailableReason?.(pair)).resolves.toBe('download-failed');
  });

  it('forwards signal only when provided, defaults non-numeric downloadprogress fields to 0, and evicts on thrown AbortError under creation signal', async () => {
    const translate = vi.fn(async (text: string) => `訳:${text}`);
    const create = vi.fn(async (opts: { monitor?: (m: EventTarget) => void }) => {
      const monitor = new EventTarget();
      opts.monitor?.(monitor);
      monitor.dispatchEvent(new Event('downloadprogress'));
      monitor.dispatchEvent(
        Object.assign(new Event('downloadprogress'), { loaded: 'bad', total: 'bad' }),
      );
      return { translate };
    });
    setGlobalTranslator({ availability: vi.fn(async () => 'downloadable'), create });

    const engine = createChromeTranslatorEngine();
    const ratios: number[] = [];
    const creationController = new AbortController();

    await engine.translate(['First'], pair, () => {}, {
      signal: creationController.signal,
      onDownloadProgress: (ratio) => ratios.push(ratio),
    });
    expect(ratios).toEqual([0, 0]);
    expect(translate).toHaveBeenLastCalledWith('First', { signal: creationController.signal });

    await engine.translate(['Second'], pair, () => {});
    expect(translate).toHaveBeenLastCalledWith('Second', undefined);

    translate.mockRejectedValueOnce(
      Object.assign(new Error('aborted internally'), { name: 'AbortError' }),
    );
    await expect(
      engine.translate(['Third'], pair, () => {}, { signal: creationController.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    await expect(engine.translate(['Fourth'], pair, () => {})).resolves.toEqual(['訳:Fourth']);
    expect(create).toHaveBeenCalledTimes(2);
  });
});
