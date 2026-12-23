import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { getPair } from '../lang/pairs';
import { PackReadError, readPack, writePack } from './zip';

const pair = getPair('en', 'ja')!;
const GLSL = new Uint8Array([0, 1, 2, 250, 251, 13, 10]);

function makeZip(files: Record<string, Uint8Array | string>): Uint8Array {
  const data: Record<string, Uint8Array> = {};
  for (const [name, value] of Object.entries(files)) {
    data[name] = typeof value === 'string' ? strToU8(value) : value;
  }
  return zipSync(data);
}

describe('pack zip io', () => {
  it('adds ja_JP.lang and keeps every other file byte-identical', () => {
    const input = makeZip({
      'shaders/lang/en_US.lang': 'option.A=Alpha\n',
      'shaders/program/final.glsl': GLSL,
      'pack.mcmeta': '{"pack":{}}',
    });
    const pack = readPack(input, pair);
    expect(pack.prefix).toBe('');
    expect(pack.sourcePath).toBe('shaders/lang/en_US.lang');

    const out = unzipSync(writePack(pack, 'option.A=アルファ\n'));
    expect(strFromU8(out['shaders/lang/ja_JP.lang'])).toBe('option.A=アルファ\n');
    expect(out['shaders/program/final.glsl']).toEqual(GLSL);
    expect(out['pack.mcmeta']).toEqual(strToU8('{"pack":{}}'));
    expect(out['shaders/lang/en_US.lang']).toEqual(strToU8('option.A=Alpha\n'));
  });

  it('detects a top-level folder and places ja_JP.lang beside en_US.lang', () => {
    const input = makeZip({
      'MyPack/shaders/lang/en_US.lang': 'option.A=Alpha\n',
      'MyPack/shaders/x.glsl': GLSL,
    });
    const pack = readPack(input, pair);
    expect(pack.prefix).toBe('MyPack/');
    expect(pack.targetPath).toBe('MyPack/shaders/lang/ja_JP.lang');

    const out = unzipSync(writePack(pack, 'option.A=アルファ\n'));
    expect(strFromU8(out['MyPack/shaders/lang/ja_JP.lang'])).toBe('option.A=アルファ\n');
    expect(out['MyPack/shaders/x.glsl']).toEqual(GLSL);
  });

  it('replaces an existing ja_JP.lang instead of duplicating it', () => {
    const input = makeZip({
      'shaders/lang/en_US.lang': 'option.A=Alpha\n',
      'shaders/lang/ja_JP.lang': 'option.A=古い訳\n',
    });
    const pack = readPack(input, pair);
    expect(pack.existingTarget).toBe('option.A=古い訳\n');
    const out = unzipSync(writePack(pack, 'option.A=新しい訳\n'));
    expect(strFromU8(out['shaders/lang/ja_JP.lang'])).toBe('option.A=新しい訳\n');
  });

  it('throws when the source lang file is missing', () => {
    const input = makeZip({ 'shaders/x.glsl': GLSL });
    expect(() => readPack(input, pair)).toThrowError(/en_US\.lang/);
  });

  it('throws on data that is not a zip', () => {
    try {
      readPack(new Uint8Array([1, 2, 3]), pair);
      expect.unreachable('expected PackReadError');
    } catch (err) {
      expect(err).toBeInstanceOf(PackReadError);
      expect((err as PackReadError).code).toBe('invalid-zip');
    }
  });

  it('prefers shallower valid source paths (root > depth 1 > depth 2)', () => {
    const withRoot = makeZip({
      'a/b/shaders/lang/en_US.lang': 'option.LVL=2\n',
      'MyPack/shaders/lang/en_US.lang': 'option.LVL=1\n',
      'shaders/lang/en_US.lang': 'option.LVL=0\n',
    });
    const rootPack = readPack(withRoot, pair);
    expect(rootPack.sourcePath).toBe('shaders/lang/en_US.lang');
    expect(rootPack.sourceContent).toBe('option.LVL=0\n');

    const withDepth1 = makeZip({
      'a/b/shaders/lang/en_US.lang': 'option.LVL=2\n',
      'MyPack/shaders/lang/en_US.lang': 'option.LVL=1\n',
    });
    const depth1Pack = readPack(withDepth1, pair);
    expect(depth1Pack.sourcePath).toBe('MyPack/shaders/lang/en_US.lang');
    expect(depth1Pack.sourceContent).toBe('option.LVL=1\n');
  });

  it('rejects partial segment matches, directory entries, leading slashes, and traversal paths', () => {
    const invalidZip = makeZip({
      'myshaders/lang/en_US.lang': 'option.BAD=1\n',
      'shaders/lang/': new Uint8Array(),
      '/shaders/lang/en_US.lang': 'option.BAD=2\n',
      '\\shaders/lang/en_US.lang': 'option.BAD=3\n',
      'a/../shaders/lang/en_US.lang': 'option.BAD=4\n',
    });
    try {
      readPack(invalidZip, pair);
      expect.unreachable('expected PackReadError');
    } catch (err) {
      expect(err).toBeInstanceOf(PackReadError);
      expect((err as PackReadError).code).toBe('missing-source-lang');
    }
  });

  it('replaces a mixed-case existing target with the canonical filename without duplicates', () => {
    const input = makeZip({
      'shaders/lang/en_US.lang': 'option.A=Alpha\n',
      'shaders/lang/JA_jp.lang': 'option.A=旧訳\n',
    });
    const pack = readPack(input, pair);
    expect(pack.existingTarget).toBe('option.A=旧訳\n');
    const out = unzipSync(writePack(pack, 'option.A=新訳\n'));
    expect(Object.keys(out).sort()).toEqual([
      'shaders/lang/en_US.lang',
      'shaders/lang/ja_JP.lang',
    ]);
    expect(strFromU8(out['shaders/lang/ja_JP.lang'])).toBe('option.A=新訳\n');
  });
});
