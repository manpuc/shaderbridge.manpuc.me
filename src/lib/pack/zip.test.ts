import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { getPair } from '../lang/pairs';
import { readPack, writePack } from './zip';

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
    expect(() => readPack(new Uint8Array([1, 2, 3]), pair)).toThrow();
  });
});
