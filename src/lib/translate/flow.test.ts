import { describe, it, expect, vi } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { getPair } from '../lang/pairs';
import { parseLang, langEntries } from '../lang/parse';
import { PackReadError } from '../pack/zip';
import { createUnavailableTransformersEngine, type TranslationEngine } from './engine';
import { ChromeTranslatorError } from './chrome';
import {
  loadPackForTranslation,
  translateLoadedPack,
  runTranslationFlow,
  updateReviewEntry,
  buildOutputLang,
  buildOutputPack,
} from './flow';

const pair = getPair('en', 'ja')!;
const GLSL = new Uint8Array([0, 1, 2, 250, 251, 13, 10]);

function makeZip(files: Record<string, Uint8Array | string>): Uint8Array {
  const data: Record<string, Uint8Array> = {};
  for (const [name, value] of Object.entries(files)) {
    data[name] = typeof value === 'string' ? strToU8(value) : value;
  }
  return zipSync(data);
}

describe('translation flow control', () => {
  it('detects en_US.lang, keeps existing ja_JP.lang, protects tokens, and builds _ja.zip byte-identically', async () => {
    const enLang = [
      '# Header comment',
      '',
      'option.EXISTING=Existing Setting',
      'option.FORMAT=§aBright§r 16 chunks\\nSee https://example.com/guide',
      'option.RATIO=Contrast a=b\t# keep trailing note',
      '',
    ].join('\n');
    const jaLang = ['option.EXISTING=既存の設定', ''].join('\n');

    const inputZip = makeZip({
      'shaders/lang/en_US.lang': enLang,
      'shaders/lang/ja_JP.lang': jaLang,
      'shaders/program/final.glsl': GLSL,
    });

    const receivedTexts: string[] = [];
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts, _pair, onProgress, options) {
        receivedTexts.push(...texts);
        const out: string[] = [];
        for (let i = 0; i < texts.length; i++) {
          const translated = texts[i]
            .replace('Bright', '明るい')
            .replace('chunks', 'チャンク')
            .replace('See', '参照:')
            .replace('Contrast a=b', 'コントラスト a=b');
          out.push(translated);
          options?.onItem?.(i, translated);
          onProgress(i + 1, texts.length);
        }
        return out;
      },
    };

    const result = await runTranslationFlow(inputZip, 'BSL_v10.zip', pair, engine);

    expect(result.status).toBe('completed');
    expect(result.loaded.totalCount).toBe(3);
    expect(result.loaded.existingCount).toBe(1);
    expect(result.loaded.missingCount).toBe(2);
    expect(result.translatedCount).toBe(2);
    expect(result.untranslatedCount).toBe(0);

    // Existing key must NOT be sent to the translation engine.
    expect(receivedTexts).toHaveLength(2);
    expect(receivedTexts.join('\n')).not.toContain('Existing Setting');
    // Protected tokens must be masked before calling the engine.
    expect(receivedTexts[0]).not.toContain('§');
    expect(receivedTexts[0]).not.toContain('https://');
    expect(receivedTexts[0]).not.toContain('\\n');
    expect(receivedTexts[0]).toContain('[[PROTECT_');

    expect(result.entries).toHaveLength(3);
    expect(result.entries[0]).toMatchObject({
      key: 'option.EXISTING',
      status: 'existing',
      translation: '既存の設定',
      warnings: [],
    });
    expect(result.entries[1]).toMatchObject({
      key: 'option.FORMAT',
      status: 'translated',
      translation: '§a明るい§r 16 チャンク\\n参照: https://example.com/guide',
      warnings: [],
    });
    expect(result.entries[2]).toMatchObject({
      key: 'option.RATIO',
      status: 'translated',
      translation: 'コントラスト a=b',
      warnings: [],
    });

    const outPack = buildOutputPack(result.loaded, result.entries);
    expect(outPack.fileName).toBe('BSL_v10_ja.zip');
    expect(outPack.langContent).toBe(
      [
        '# Header comment',
        '',
        'option.EXISTING=既存の設定',
        'option.FORMAT=§a明るい§r 16 チャンク\\n参照: https://example.com/guide',
        'option.RATIO=コントラスト a=b\t# keep trailing note',
        '',
      ].join('\n'),
    );

    const unzipped = unzipSync(outPack.data);
    expect(strFromU8(unzipped['shaders/lang/ja_JP.lang'])).toBe(outPack.langContent);
    expect(unzipped['shaders/program/final.glsl']).toEqual(GLSL);
    expect(unzipped['shaders/lang/en_US.lang']).toEqual(strToU8(enLang));

    const sourceKeys = [...langEntries(parseLang(enLang)).keys()];
    const outputKeys = [...langEntries(parseLang(outPack.langContent)).keys()];
    expect(outputKeys).toEqual(sourceKeys);
  });

  it('updates the Japanese file in a wrapped pack with mixed-case locale names', async () => {
    const sourcePath = 'MyPack/shaders/lang/EN_us.lang';
    const existingPath = 'MyPack/shaders/lang/JA_jp.lang';
    const shaderPath = 'MyPack/shaders/program/final.glsl';
    const enLang = 'option.A=Alpha\noption.B=Beta\n';
    const inputZip = makeZip({
      [sourcePath]: enLang,
      [existingPath]: 'option.A=既存の訳\n',
      [shaderPath]: GLSL,
    });

    const translate = vi.fn(async (_texts: string[]) => ['ベータ']);
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      translate,
    };

    const result = await runTranslationFlow(inputZip, 'MyPack.zip', pair, engine);
    expect(result.status).toBe('completed');
    expect(translate).toHaveBeenCalledTimes(1);
    expect(translate.mock.calls[0]?.[0]).toEqual(['Beta']);

    const output = unzipSync(buildOutputPack(result.loaded, result.entries).data);
    const targetPath = 'MyPack/shaders/lang/ja_JP.lang';
    expect(Object.keys(output).sort()).toEqual([sourcePath, targetPath, shaderPath].sort());
    expect(strFromU8(output[targetPath])).toBe('option.A=既存の訳\noption.B=ベータ\n');
    expect(output[sourcePath]).toEqual(strToU8(enLang));
    expect(output[shaderPath]).toEqual(GLSL);
  });

  it('falls back to source text on mid-way failure (intra-batch and across batches) without dropping keys', async () => {
    const enLang = [
      'option.EXISTING=Existing',
      'option.ONE=First',
      'option.TWO=Second',
      'option.THREE=Third',
      'option.FOUR=Fourth',
      '',
    ].join('\n');
    const jaLang = 'option.EXISTING=既存訳\n';
    const inputZip = makeZip({
      'shaders/lang/en_US.lang': enLang,
      'shaders/lang/ja_JP.lang': jaLang,
    });

    // Test both intra-batch progress (batchSize=2) and batch-boundary failure.
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts, _pair, onProgress, options) {
        if (texts[0] === 'First') {
          options?.onItem?.(0, '最初');
          onProgress(1, texts.length);
          options?.onItem?.(1, '二番目');
          onProgress(2, texts.length);
          return ['最初', '二番目'];
        }
        // In batch 2, item 0 succeeds via onItem then item 1 throws.
        options?.onItem?.(0, '三番目');
        onProgress(1, texts.length);
        throw new Error('translator crashed');
      },
    };

    const loaded = loadPackForTranslation(inputZip, 'Pack.zip', pair);
    const result = await translateLoadedPack(loaded, engine, { batchSize: 2 });

    expect(result.status).toBe('partial-error');
    expect(result.errorCode).toBe('translation-failed');
    expect(result.errorMessage).toContain('translator crashed');
    expect(result.translatedCount).toBe(3);
    expect(result.untranslatedCount).toBe(1);

    expect(result.entries.map((e) => [e.key, e.status, e.translation])).toEqual([
      ['option.EXISTING', 'existing', '既存訳'],
      ['option.ONE', 'translated', '最初'],
      ['option.TWO', 'translated', '二番目'],
      ['option.THREE', 'translated', '三番目'],
      ['option.FOUR', 'untranslated', 'Fourth'],
    ]);

    const outputLang = buildOutputLang(loaded, result.entries);
    const sourceKeys = [...langEntries(parseLang(enLang)).keys()];
    const outputKeys = [...langEntries(parseLang(outputLang)).keys()];
    expect(outputKeys).toEqual(sourceKeys);
    expect(outputLang).toContain('option.FOUR=Fourth\n');
  });

  it('preserves completed translations and fills cancelled items with source text on abort', async () => {
    const enLang = ['option.A=Alpha', 'option.B=Beta', 'option.C=Gamma', ''].join('\n');
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const controller = new AbortController();

    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts, _pair, onProgress, options) {
        options?.onItem?.(0, 'アルファ');
        onProgress(1, texts.length);
        controller.abort();
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      },
    };

    const progressEvents: Array<[number, number]> = [];
    const loaded = loadPackForTranslation(inputZip, 'Test.zip', pair);
    const result = await translateLoadedPack(loaded, engine, {
      signal: controller.signal,
      onProgress: (done, total) => progressEvents.push([done, total]),
    });

    expect(result.status).toBe('cancelled');
    expect(result.translatedCount).toBe(1);
    expect(result.untranslatedCount).toBe(2);
    expect(progressEvents.length).toBeGreaterThan(0);
    expect(result.entries.map((e) => [e.key, e.status, e.translation])).toEqual([
      ['option.A', 'translated', 'アルファ'],
      ['option.B', 'untranslated', 'Beta'],
      ['option.C', 'untranslated', 'Gamma'],
    ]);

    const outputLang = buildOutputLang(loaded, result.entries);
    expect([...langEntries(parseLang(outputLang)).keys()]).toEqual([
      'option.A',
      'option.B',
      'option.C',
    ]);
  });

  it('handles pre-aborted AbortSignal without invoking engine.translate', async () => {
    const enLang = 'option.A=Alpha\noption.B=Beta\n';
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const controller = new AbortController();
    controller.abort();

    const translateSpy = vi.fn();
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      translate: translateSpy,
    };

    const result = await runTranslationFlow(inputZip, 'PreAborted.zip', pair, engine, {
      signal: controller.signal,
    });

    expect(translateSpy).not.toHaveBeenCalled();
    expect(result.status).toBe('cancelled');
    expect(result.entries.map((e) => e.translation)).toEqual(['Alpha', 'Beta']);
  });

  it('detects protection/number/empty warnings, updates warnings on edit, and preserves edits to existing keys', async () => {
    const enLang = [
      'option.EXISTING=Old Title',
      'option.DROP_TOKEN=§aGlow https://example.com',
      'option.DROP_NUM=Radius 16 px',
      'option.EMPTY=Bloom',
      '',
    ].join('\n');
    const jaLang = 'option.EXISTING=古いタイトル\n';
    const inputZip = makeZip({
      'shaders/lang/en_US.lang': enLang,
      'shaders/lang/ja_JP.lang': jaLang,
    });

    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts) {
        return texts.map((t) => {
          if (t.includes('Glow')) return '発光'; // dropped both placeholders
          if (t.includes('Radius')) return '半径 px'; // dropped 16
          if (t === 'Bloom') return '   '; // empty translation
          return t;
        });
      },
    };

    const result = await runTranslationFlow(inputZip, 'Warn.zip', pair, engine);

    const dropTokenEntry = result.entries.find((e) => e.key === 'option.DROP_TOKEN')!;
    expect(dropTokenEntry.warnings).toContain('restore-failed');
    expect(dropTokenEntry.missingTokens).toEqual(['§a', 'https://example.com']);

    const dropNumEntry = result.entries.find((e) => e.key === 'option.DROP_NUM')!;
    expect(dropNumEntry.warnings).toContain('missing-number');

    const emptyEntry = result.entries.find((e) => e.key === 'option.EMPTY')!;
    expect(emptyEntry.warnings).toContain('empty-translation');

    // Editing fixes warnings
    const fixedToken = updateReviewEntry(dropTokenEntry, '§a発光 https://example.com');
    expect(fixedToken.warnings).toEqual([]);
    expect(fixedToken.missingTokens).toEqual([]);

    // Editing an existing entry must reflect in buildOutputLang
    const existingEntry = result.entries.find((e) => e.key === 'option.EXISTING')!;
    const editedExisting = updateReviewEntry(existingEntry, '新しいタイトル');
    const editedLang = buildOutputLang(
      result.loaded,
      result.entries.map((e) => (e.key === 'option.EXISTING' ? editedExisting : e)),
    );
    expect(editedLang).toContain('option.EXISTING=新しいタイトル\n');
    expect(editedLang).not.toContain('option.EXISTING=古いタイトル');
  });

  it('skips translation engine when all keys already exist', async () => {
    const enLang = 'option.A=Alpha\n';
    const jaLang = 'option.A=アルファ\n';
    const inputZip = makeZip({
      'shaders/lang/en_US.lang': enLang,
      'shaders/lang/ja_JP.lang': jaLang,
    });

    const translateSpy = vi.fn();
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      translate: translateSpy,
    };

    const result = await runTranslationFlow(inputZip, 'Already.zip', pair, engine);

    expect(translateSpy).not.toHaveBeenCalled();
    expect(result.status).toBe('completed');
    expect(result.loaded.missingCount).toBe(0);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].status).toBe('existing');
  });

  it('passes author-credit ABOUT subkeys through untranslated but translates the label', async () => {
    // Real BSL v10.1.9 keys: MT turned "by Capt Tatsu" into "タツ大尉による".
    const enLang = [
      'option.ABOUT=About',
      'option.ABOUT.comment=by Capt Tatsu. capttatsu.com',
      'value.ABOUT.0=by Capt Tatsu',
      '',
    ].join('\n');
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });

    const receivedTexts: string[] = [];
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts) {
        receivedTexts.push(...texts);
        return texts.map((t) => t.replace('About', '概要'));
      },
    };

    const result = await runTranslationFlow(inputZip, 'BSL.zip', pair, engine);

    expect(receivedTexts).toEqual(['About']);
    expect(result.entries.map((e) => [e.key, e.translation, e.warnings])).toEqual([
      ['option.ABOUT', '概要', []],
      ['option.ABOUT.comment', 'by Capt Tatsu. capttatsu.com', []],
      ['value.ABOUT.0', 'by Capt Tatsu', []],
    ]);
    expect(result.untranslatedCount).toBe(0);
  });

  it('handles zip errors and safely normalizes paths (__MACOSX, ./ prefix, traversal)', () => {
    expect(() =>
      loadPackForTranslation(new Uint8Array([1, 2, 3, 4]), 'bad.zip', pair),
    ).toThrowError(PackReadError);
    try {
      loadPackForTranslation(new Uint8Array([1, 2, 3, 4]), 'bad.zip', pair);
    } catch (err) {
      expect((err as PackReadError).code).toBe('invalid-zip');
    }

    const noLangZip = makeZip({ 'shaders/final.glsl': GLSL });
    try {
      loadPackForTranslation(noLangZip, 'nolang.zip', pair);
      expect.unreachable('expected PackReadError');
    } catch (err) {
      expect(err).toBeInstanceOf(PackReadError);
      expect((err as PackReadError).code).toBe('missing-source-lang');
    }

    // Prefer real pack folder over __MACOSX resource fork and ignore traversal paths
    const macZip = makeZip({
      '__MACOSX/MyPack/shaders/lang/en_US.lang': 'option.BAD=Bad\n',
      '../shaders/lang/en_US.lang': 'option.TRAVERSAL=Bad\n',
      'MyPack/shaders/lang/en_US.lang': 'option.GOOD=Good\n',
    });
    const macLoaded = loadPackForTranslation(macZip, 'mac.zip', pair);
    expect(macLoaded.pack.sourcePath).toBe('MyPack/shaders/lang/en_US.lang');
    expect(macLoaded.pack.targetPath).toBe('MyPack/shaders/lang/ja_JP.lang');
    expect([...langEntries(macLoaded.sourceDoc).keys()]).toEqual(['option.GOOD']);

    // Handle ./ prefixed paths
    const dotSlashZip = makeZip({
      './shaders/lang/en_US.lang': 'option.A=Alpha\n',
      './shaders/lang/ja_JP.lang': 'option.A=アルファ\n',
    });
    const dotLoaded = loadPackForTranslation(dotSlashZip, 'dot.zip', pair);
    expect(dotLoaded.pack.sourcePath).toBe('shaders/lang/en_US.lang');
    expect(dotLoaded.existingCount).toBe(1);
  });

  it('sets incomplete-results errorCode and falls back to source when engine returns too few items', async () => {
    const enLang = 'option.A=Alpha\noption.B=Beta\n';
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate() {
        return ['アルファ'];
      },
    };

    const result = await runTranslationFlow(inputZip, 'Short.zip', pair, engine);
    expect(result.status).toBe('partial-error');
    expect(result.errorCode).toBe('incomplete-results');
    expect(result.translatedCount).toBe(1);
    expect(result.untranslatedCount).toBe(1);
    expect(result.entries.map((e) => [e.key, e.status, e.translation])).toEqual([
      ['option.A', 'translated', 'アルファ'],
      ['option.B', 'untranslated', 'Beta'],
    ]);
  });

  it('propagates structured engine error codes (download-failed, not-implemented) into TranslationFlowResult', async () => {
    const enLang = 'option.A=Alpha\n';
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });

    const downloadFailEngine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'downloadable',
      async translate() {
        throw new ChromeTranslatorError('download-failed', 'network down');
      },
    };
    const dlResult = await runTranslationFlow(inputZip, 'DL.zip', pair, downloadFailEngine);
    expect(dlResult.status).toBe('partial-error');
    expect(dlResult.errorCode).toBe('download-failed');
    expect(dlResult.entries[0].translation).toBe('Alpha');

    const stubEngine = createUnavailableTransformersEngine();
    const stubResult = await runTranslationFlow(inputZip, 'Stub.zip', pair, stubEngine);
    expect(stubResult.status).toBe('partial-error');
    expect(stubResult.errorCode).toBe('not-implemented');
    expect(stubResult.entries[0].translation).toBe('Alpha');
  });

  it('skips empty, whitespace-only, and placeholder-only entries without invoking engine', async () => {
    const enLang = [
      'option.EMPTY=',
      'option.SPACE=   ',
      'option.CODES=§a§l',
      'option.URL=  https://example.com  ',
      'option.NL=\\n',
      '',
    ].join('\n');
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const translateSpy = vi.fn();
    const progress: Array<[number, number]> = [];
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      translate: translateSpy,
    };

    const result = await runTranslationFlow(inputZip, 'SkipOnly.zip', pair, engine, {
      onProgress: (done, total) => progress.push([done, total]),
    });

    expect(translateSpy).not.toHaveBeenCalled();
    expect(progress).toEqual([[5, 5]]);
    expect(result.status).toBe('completed');
    expect(result.translatedCount).toBe(5);
    expect(result.untranslatedCount).toBe(0);
    expect(result.entries.map((e) => [e.key, e.translation, e.warnings])).toEqual([
      ['option.EMPTY', '', []],
      ['option.SPACE', '   ', []],
      ['option.CODES', '§a§l', []],
      ['option.URL', '  https://example.com  ', []],
      ['option.NL', '\\n', []],
    ]);
  });

  it('translates across multiple batches with skipped entries and reports cumulative progress', async () => {
    const enLang = [
      'option.EMPTY=',
      'option.ONE=One',
      'option.TWO=Two',
      'option.THREE=Three',
      'option.FOUR=Four',
      'option.FIVE=Five',
      '',
    ].join('\n');
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const batchSizes: number[] = [];
    const progress: Array<[number, number]> = [];
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts, _pair, onProgress, options) {
        batchSizes.push(texts.length);
        const out = texts.map((t) => `訳:${t}`);
        for (let i = 0; i < out.length; i++) {
          options?.onItem?.(i, out[i]);
          onProgress(i + 1, texts.length);
        }
        return out;
      },
    };

    const result = await runTranslationFlow(inputZip, 'MultiBatch.zip', pair, engine, {
      batchSize: 2,
      onProgress: (done, total) => progress.push([done, total]),
    });

    expect(batchSizes).toEqual([2, 2, 1]);
    expect(progress).toEqual([
      [2, 6],
      [3, 6],
      [4, 6],
      [5, 6],
      [6, 6],
    ]);
    expect(result.status).toBe('completed');
    expect(result.translatedCount).toBe(6);
    expect(result.untranslatedCount).toBe(0);
    expect(result.entries.every((e) => e.status === 'translated')).toBe(true);
  });

  it('stops cleanly between batches when AbortSignal fires after batch 1 completes', async () => {
    const enLang = ['option.ONE=One', 'option.TWO=Two', 'option.THREE=Three', ''].join('\n');
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const controller = new AbortController();
    const translate = vi.fn(async (texts: string[]) => {
      controller.abort();
      return texts.map((t) => `訳:${t}`);
    });
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      translate,
    };

    const result = await runTranslationFlow(inputZip, 'InterBatchAbort.zip', pair, engine, {
      batchSize: 2,
      signal: controller.signal,
    });

    expect(translate).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('cancelled');
    expect(result.translatedCount).toBe(2);
    expect(result.untranslatedCount).toBe(1);
    expect(result.entries.map((e) => [e.key, e.status, e.translation])).toEqual([
      ['option.ONE', 'translated', '訳:One'],
      ['option.TWO', 'translated', '訳:Two'],
      ['option.THREE', 'untranslated', 'Three'],
    ]);
  });

  it('detects warnings on existing entries with duplicate missing tokens and recalculates on edit', async () => {
    const enLang = [
      'option.DUP=§aOne §aTwo',
      'option.NUM=§4Warning: 4 blocks',
      'option.EMPTY=Bloom',
      '',
    ].join('\n');
    const jaLang = [
      'option.DUP=§a一つ',
      'option.NUM=§4警告: ブロック',
      'option.EMPTY=',
      '',
    ].join('\n');
    const inputZip = makeZip({
      'shaders/lang/en_US.lang': enLang,
      'shaders/lang/ja_JP.lang': jaLang,
    });
    const translateSpy = vi.fn();
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      translate: translateSpy,
    };

    const result = await runTranslationFlow(inputZip, 'ExistingWarn.zip', pair, engine);
    expect(translateSpy).not.toHaveBeenCalled();

    const dup = result.entries.find((e) => e.key === 'option.DUP')!;
    expect(dup.warnings).toContain('restore-failed');
    expect(dup.missingTokens).toEqual(['§a']);

    const fixedDup = updateReviewEntry(dup, '§a一つ §a二つ');
    expect(fixedDup.warnings).toEqual([]);
    expect(fixedDup.missingTokens).toEqual([]);

    const num = result.entries.find((e) => e.key === 'option.NUM')!;
    expect(num.warnings).toEqual(['missing-number']);

    const empty = result.entries.find((e) => e.key === 'option.EMPTY')!;
    expect(empty.warnings).toEqual(['empty-translation']);
  });

  it('preserves comment-only lang files with zero entries without invoking engine', async () => {
    const enLang = '# Comment only\n\n# Another note\n';
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const translateSpy = vi.fn();
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      translate: translateSpy,
    };

    const result = await runTranslationFlow(inputZip, 'Empty.zip', pair, engine);
    expect(translateSpy).not.toHaveBeenCalled();
    expect(result.status).toBe('completed');
    expect(result.entries).toEqual([]);
    expect(buildOutputLang(result.loaded, result.entries)).toBe(enLang);
  });

  it('normalizes unknown/non-Error rejections, forwards onDownloadProgress, and preserves specific error codes', async () => {
    const enLang = 'option.A=Alpha\n';
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });

    const downloadEvents: number[] = [];
    const rawThrowEngine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'downloadable',
      async translate(_texts, _pair, _onProgress, options) {
        options?.onDownloadProgress?.(0.5);
        throw 'raw error';
      },
    };
    const rawResult = await runTranslationFlow(inputZip, 'Raw.zip', pair, rawThrowEngine, {
      onDownloadProgress: (ratio) => downloadEvents.push(ratio),
    });
    expect(downloadEvents).toEqual([0.5]);
    expect(rawResult.status).toBe('partial-error');
    expect(rawResult.errorCode).toBe('translation-failed');
    expect(rawResult.errorMessage).toBe('raw error');

    const unknownCodeEngine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate() {
        throw Object.assign(new Error('weird'), { code: 'not-a-real-code' });
      },
    };
    const unknownResult = await runTranslationFlow(inputZip, 'Unknown.zip', pair, unknownCodeEngine);
    expect(unknownResult.errorCode).toBe('translation-failed');

    for (const code of ['browser-unsupported', 'pair-unsupported'] as const) {
      const codedEngine: TranslationEngine = {
        id: 'chrome-translator',
        availability: async () => 'unavailable',
        async translate() {
          throw new ChromeTranslatorError(code, code);
        },
      };
      const res = await runTranslationFlow(inputZip, `${code}.zip`, pair, codedEngine);
      expect(res.status).toBe('partial-error');
      expect(res.errorCode).toBe(code);
    }
  });

  it('ignores extra engine items and maps duplicate source strings back to their own keys', async () => {
    const enLang = [
      'option.A=§a✨ Glow\\nLine',
      'option.B=§a✨ Glow\\nLine',
      '',
    ].join('\n');
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const received: string[] = [];
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts) {
        received.push(...texts);
        return [...texts.map((t) => t.replace('Glow', '発光').replace('Line', '行')), 'extra-ignored'];
      },
    };

    const result = await runTranslationFlow(inputZip, 'Dup.zip', pair, engine);
    expect(received).toHaveLength(2);
    expect(result.status).toBe('completed');
    expect(result.translatedCount).toBe(2);
    expect(result.entries.map((e) => [e.key, e.translation, e.warnings])).toEqual([
      ['option.A', '§a✨ 発光\\n行', []],
      ['option.B', '§a✨ 発光\\n行', []],
    ]);
  });

  it('passes top-level ABOUT.* keys through untranslated, translates ABOUT_ME.*, and clamps batchSize <= 0 to 1', async () => {
    const enLang = [
      'ABOUT.author=Capt Tatsu',
      'option.ABOUT_ME.comment=About me',
      'option.SECOND=Second item',
      '',
    ].join('\n');
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const batchSizes: number[] = [];
    const received: string[] = [];
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts) {
        batchSizes.push(texts.length);
        received.push(...texts);
        return texts.map((t) => `訳:${t}`);
      },
    };

    const result = await runTranslationFlow(inputZip, 'About.zip', pair, engine, { batchSize: 0 });
    expect(batchSizes).toEqual([1, 1]);
    expect(received).toEqual(['About me', 'Second item']);
    expect(result.entries.map((e) => [e.key, e.translation])).toEqual([
      ['ABOUT.author', 'Capt Tatsu'],
      ['option.ABOUT_ME.comment', '訳:About me'],
      ['option.SECOND', '訳:Second item'],
    ]);
  });

  it('deduplicates items reported via both onItem and resolved array and treats engine AbortError without signal as cancelled', async () => {
    const enLang = 'option.A=Alpha\noption.B=Beta\n';
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate(texts, _pair, _onProgress, options) {
        options?.onItem?.(0, '最初の訳');
        if (texts.length === 2) {
          options?.onItem?.(0, '無視される重複');
          options?.onItem?.(1, '二番目の訳');
        }
        return ['上書きされない訳', '上書きされない訳2'];
      },
    };

    const dedupResult = await runTranslationFlow(inputZip, 'Dedup.zip', pair, engine);
    expect(dedupResult.status).toBe('completed');
    expect(dedupResult.translatedCount).toBe(2);
    expect(dedupResult.entries.map((e) => e.translation)).toEqual(['最初の訳', '二番目の訳']);

    const abortEngine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate() {
        throw Object.assign(new Error('internal abort'), { name: 'AbortError' });
      },
    };
    const abortResult = await runTranslationFlow(inputZip, 'AbortNoSignal.zip', pair, abortEngine);
    expect(abortResult.status).toBe('cancelled');
    expect(abortResult.errorCode).toBeUndefined();
    expect(abortResult.untranslatedCount).toBe(2);
  });

  it('preserves source BOM, CRLF, and trailing comments in buildOutputPack even when existing ja_JP.lang uses LF', async () => {
    const enLang =
      '\uFEFF# Header\r\noption.EXISTING=Old\t# keep me\r\noption.NEW=New\t# keep new\r\n';
    const jaLang = 'option.EXISTING=既存訳\n';
    const inputZip = makeZip({
      'shaders/lang/en_US.lang': enLang,
      'shaders/lang/ja_JP.lang': jaLang,
    });
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate() {
        return ['新規訳'];
      },
    };

    const result = await runTranslationFlow(inputZip, 'WinPack.zip', pair, engine);
    const outPack = buildOutputPack(result.loaded, result.entries);
    expect(outPack.langContent).toBe(
      '\uFEFF# Header\r\noption.EXISTING=既存訳\t# keep me\r\noption.NEW=新規訳\t# keep new\r\n',
    );
    const unzipped = unzipSync(outPack.data);
    expect(unzipped['shaders/lang/ja_JP.lang']).toEqual(strToU8(outPack.langContent));
  });

  it('keeps updateReviewEntry immutable and falls back to source text in buildOutputLang when entries omit a key', async () => {
    const enLang = 'option.A=§aPower 10\noption.B=Shadow\n';
    const inputZip = makeZip({ 'shaders/lang/en_US.lang': enLang });
    const loaded = loadPackForTranslation(inputZip, 'Edit.zip', pair);
    const engine: TranslationEngine = {
      id: 'chrome-translator',
      availability: async () => 'available',
      async translate() {
        return ['[[PROTECT_A]]パワー 10', '影'];
      },
    };

    const result = await translateLoadedPack(loaded, engine);
    const original = result.entries[0];
    const broken = updateReviewEntry(original, 'パワー');
    expect(broken).not.toBe(original);
    expect(original.translation).toBe('§aパワー 10');
    expect(original.warnings).toEqual([]);
    expect(broken.warnings).toEqual(['restore-failed', 'missing-number']);
    expect(broken.missingTokens).toEqual(['§a']);

    const fixed = updateReviewEntry(broken, '§aパワー 10');
    expect(fixed.warnings).toEqual([]);
    expect(fixed.missingTokens).toEqual([]);

    const partialLang = buildOutputLang(loaded, [fixed]);
    expect(partialLang).toBe('option.A=§aパワー 10\noption.B=Shadow\n');
  });
});
