import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readErrata } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { applyErrata } from '../src/errata.ts';
import { drawnDirectly, packModel, plainPart } from '../src/pack.ts';

// A printed or stickered part that neither the library nor the model file has is drawn as its plain part.

const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const primitives = new Set<string>(JSON.parse(readFileSync('packed/primitives.json', 'utf-8')));
const library = async (name: string) => {
  for (const dir of ['ldraw/parts/', 'ldraw/p/']) if (existsSync(dir + name)) return readFileSync(dir + name, 'utf-8');
  return null;
};
const pack = (text: string, read = library) => packModel('model', text, '', read, (name) => drawnDirectly(name, primitives), roles);
const placing = (name: string) => `0 FILE model.ldr\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 ${name}\n`;

describe("a part's plain part, by LDraw's naming", () => {
  it('is found for a printed part (p and 2 or 3 letters or digits, or 4 digits)', () => {
    expect(['3068bp01.dat', '973p19.dat', '21019bpde1.dat', '11938pde4.dat', '973p0001.dat', '60672c03p01.dat', 'u9025p01.dat'].map(plainPart)).toEqual(['3068b.dat', '973.dat', '21019b.dat', '11938.dat', '973.dat', '60672c03.dat', 'u9025.dat']);
  });
  it('is found for a stickered part (d and 2 letters or digits, or 4 digits)', () => {
    expect(['3068bd0s.dat', '3068bd0t.dat', '3001d0001.dat'].map(plainPart)).toEqual(['3068b.dat', '3068b.dat', '3001.dat']);
  });
  it('is asked for no other name', () => {
    const others = ['3068b.dat', '30367d.dat', '3324dc01.dat', '4629down.dat', '973p01c01.dat', '004845a.dat', '6142275adc01.dat', '973pb0042.dat', '973pr0001.dat', '42116 - 3068bd01.dat', 's/3068bp01s01.dat', '4-4disc.dat'];
    expect(others.filter((name) => plainPart(name) !== null)).toEqual([]);
  });
});

describe('a printed part that is nowhere to be found', () => {
  // The LDraw library is not in the repository, nor are the OMR's files.
  it.skipIf(!existsSync('ldraw/parts/3068b.dat'))('is drawn as its plain part, under its own name', async () => {
    const packed = await pack(placing('3068bdzz.dat'));
    expect([packed.unprinted, packed.missing]).toEqual([['3068bdzz.dat'], []]);
    expect(packed.parts.map((p) => p.name)).toEqual(['3068bdzz.dat']);
    expect(packed.text).toContain(`0 FILE 3068bdzz.dat\n${(await library('3068b.dat'))!.slice(0, 40)}`);
  });
  it('stays undrawn where its plain part is missing too', async () => {
    const packed = await pack(placing('99999p01.dat'));
    expect([packed.unprinted, packed.missing]).toEqual([[], ['99999p01.dat']]);
  });
  it("is the model file's own, or the library's, where either has it", async () => {
    const own = await pack(`${placing('3068bdzz.dat')}0 FILE 3068bdzz.dat\n0 Tile with a print\n0 !LDRAW_ORG Unofficial_Part\n3 16 0 0 0 1 0 0 0 0 1\n`);
    expect([own.unprinted, own.missing, own.text.includes('Tile with a print')]).toEqual([[], [], true]);
    expect((await pack(placing('3068bd01.dat'))).unprinted).toEqual([]);
  });

  // Another model that comes to have one is named here, to be looked at.
  it.skipIf(!existsSync('omr') || !existsSync('ldraw/parts'))("is drawn so in every model file we have in the 8094 alone: its two printed tiles", async () => {
    const cache = new Map<string, Promise<string | null>>();
    const read = (name: string) => cache.get(name) ?? cache.set(name, library(name)).get(name)!;
    const found: string[] = [];
    let files = 0;
    for (const dir of ['omr', 'models']) {
      for (const file of readdirSync(dir).filter((f) => /\.(ldr|mpd)$/.test(f)).sort()) {
        const text = readFileSync(`${dir}/${file}`, 'utf-8');
        const packed = await pack(dir === 'omr' ? applyErrata(text, readErrata(`omr/${file}`), false, null).text : text, read);
        for (const name of packed.unprinted) found.push(`${file}: ${name}`);
        for (const name of packed.missing) found.push(`${file}: ${name} missing`);
        files++;
      }
    }
    expect(files).toBeGreaterThan(200);
    expect(found.sort()).toEqual(['8094-1 Control Center.mpd: 3068bd0s.dat', '8094-1 Control Center.mpd: 3068bd0t.dat']);
  }, 600000);

  it.skipIf(!existsSync('omr') || !existsSync('ldraw/parts'))("has a shape for the check's collisions too", async () => {
    const shapes = await partShapes('omr/8094-1 Control Center.mpd');
    const of = (name: string) => shapes.filter((s) => s.name === name).map((s) => s.shape.length > 0);
    expect([of('3068bd0s.dat'), of('3068bd0t.dat')]).toEqual([[true], [true]]);
  });
});
