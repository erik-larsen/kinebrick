import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ConnectionTable, libraryConnections } from '../src/connections.ts';
import { modelFiles } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';
import { packModel, drawnDirectly } from '../src/pack.ts';
import { packedFileName } from '../src/collisions.ts';
import { applyErrata } from '../src/errata.ts';
import { loadModel, readErrata } from '../scripts/load-model.ts';
import { modelName } from '../scripts/green.ts';

// A model opened from your own computer is packed in the browser, its parts fetched from an LDraw
// library online, and connected by the table for the whole library. Opening one of Kinebrick's
// own model files that way must give what its packed copy gives.

const table: ConnectionTable = JSON.parse(readFileSync('data/connections.json', 'utf-8'));
const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const primitives = new Set<string>(JSON.parse(readFileSync('packed/primitives.json', 'utf-8')));
const colours = readFileSync('packed/colours.ldr', 'utf-8').trimEnd();

describe('the table for the whole library', () => {
  it("has every part of Kinebrick's own models, with the same connection points", () => {
    for (const [name, cylinders] of Object.entries(table.parts)) expect(library.parts[name] ?? [], name).toEqual(cylinders);
  });

  it('has the same slides, tracks and grooves, and the stickers too', () => {
    expect(library.slides).toEqual(table.slides);
    expect(library.tracks).toEqual(table.tracks);
    expect(library.grooves).toEqual(table.grooves);
    for (const name of table.stickers ?? []) expect(library.stickers).toContain(name);
  });
});

describe('the packed files', () => {
  it("are named as their models, but for signs the site's build can't take", () => {
    expect(packedFileName('42125-1 Ferrari 488 GTE AF CORSE #51')).toBe('42125-1 Ferrari 488 GTE AF CORSE _51');
    expect(packedFileName("8840-1 Rally Shock n' Roll Racer")).toBe("8840-1 Rally Shock n' Roll Racer");
    expect(packedFileName('42106-1 Stunt Show Truck & Bike')).toBe('42106-1 Stunt Show Truck _ Bike');
    for (const model of Object.keys(JSON.parse(readFileSync('packed/models.json', 'utf-8')))) expect(existsSync(`packed/${packedFileName(model)}.mpd`), model).toBe(true);
  });

  // The OMR's files are under CC BY 2.0: the site may hold them with their authors named.
  it("have each OMR set's author in the README's licence table, as the set's file names them", () => {
    const row = readFileSync('README.md', 'utf-8').split('\n').find((line) => line.startsWith('| [LDraw Official Model Repository]') && line.includes('data/packed-omr.json'))!;
    const credits = row.split(/status page[^)]*\): /)[1].split(' | ')[0].split('; ');
    const authorIn = (text: string) => text.match(/^0 Author: *(.*?)\s*$/m)?.[1].replace(/ *[[(].*$/, ''); // less the name on LDraw's site
    const packed = (JSON.parse(readFileSync('data/packed-omr.json', 'utf-8')) as string[]).map(modelName);
    const numbers = packed.map((model) => model.split('-')[0]).sort((a, b) => Number(a) - Number(b));
    expect(credits.map((credit) => credit.split(' ')[0])).toEqual(numbers);
    for (const model of packed) {
      const author = authorIn(readFileSync(`packed/omr/${packedFileName(model)}.mpd`, 'utf-8'));
      expect(author, `${model}'s file names its author`).toBeTruthy();
      expect(credits.find((credit) => credit.startsWith(`${model.split('-')[0]} `)), model).toMatch(new RegExp(` by ${author!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    }
  });
});

describe('packModel', () => {
  // Packs a model, reading the library's files from its packed copy, which holds every file it
  // uses, but for the parts read as their pieces, whose lines packed/models.json has.
  const models: Record<string, { pieces: Record<string, string[]> }> = JSON.parse(readFileSync('packed/models.json', 'utf-8'));
  const repack = (base: string, text: string) => {
    const packed = readFileSync(`packed/${packedFileName(base)}.mpd`, 'utf-8');
    const files = modelFiles(packed);
    const readFile = async (name: string) => (files.get(name) ?? files.get('parts/' + name) ?? files.get('p/' + name) ?? models[base].pieces[name])?.join('\n') ?? null;
    return { packed, result: packModel(base, text, colours, readFile, (name) => drawnDirectly(name, primitives), roles) };
  };

  // The first line where the two texts differ, or null. The library's files end their lines with
  // CR LF, as they come; compared here with LF.
  const firstDifference = (wanted: string, made: string) => {
    const want = wanted.replaceAll('\r\n', '\n').split('\n');
    const got = made.replaceAll('\r\n', '\n').split('\n');
    const line = Array.from({ length: Math.max(want.length, got.length) }).findIndex((_, i) => want[i] !== got[i]);
    return line === -1 ? null : { line: line + 1, want: want[line], got: got[line] };
  };

  for (const file of readdirSync('models').filter((f) => /\.(ldr|mpd)$/.test(f))) {
    it(`packs ${file} as npm run pack did`, async () => {
      const { packed, result } = repack(file.replace(/\.(ldr|mpd)$/, ''), readFileSync(`models/${file}`, 'utf-8'));
      const out = await result;
      expect(out.missing).toEqual([]);
      expect(firstDifference(packed, out.text)).toBe(null);
    });
  }

  // The green sets packed from the OMR's files. An erratum signed after a set was packed left the
  // viewer opening the set uncorrected (the 850 and the 8012, 17 to 22 December 2026). Where one
  // of these fails, run npm run pack -- <the set's number>.
  const omrFiles: string[] = JSON.parse(readFileSync('data/packed-omr.json', 'utf-8'));
  for (const file of omrFiles) {
    const base = modelName(file);
    it.skipIf(!existsSync(file))(`has ${base} packed with the errata signed for it now`, () => {
      const corrected = applyErrata(readFileSync(file, 'utf-8'), readErrata(file), false, null);
      expect(corrected.refused).toEqual([]);
      expect(firstDifference(readFileSync(`packed/omr/${packedFileName(base)}.mpd`, 'utf-8'), corrected.text)).toBe(null);
    });

    it(`packs ${base}, as corrected, as npm run pack did`, async () => {
      const { packed, result } = repack(base, readFileSync(`packed/omr/${packedFileName(base)}.mpd`, 'utf-8'));
      const out = await result;
      expect(out.missing).toEqual([]);
      expect(firstDifference(packed, out.text)).toBe(null);
    });
  }

  it('packs files it can’t find empty, and lists them', async () => {
    const out = await packModel('test', '1 4 0 0 0 1 0 0 0 1 0 0 0 1 nothing.dat', '', async () => null, () => false, {});
    expect(out.missing).toEqual(['nothing.dat']);
    expect(out.text).toContain('0 FILE nothing.dat\n\n');
  });

  it('names subparts with a small s, as the loader needs', async () => {
    const lib: Record<string, string> = { 'tyre.dat': '0 Tyre\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 S\\tyre1.dat', 's/tyre1.dat': '0 Tyre piece' };
    const out = await packModel('test', '1 0 0 0 0 1 0 0 0 1 0 0 0 1 tyre.dat', '', async (name) => lib[name] ?? null, () => false, {});
    expect(out.missing).toEqual([]);
    expect(out.text).toContain('1 16 0 0 0 1 0 0 0 1 0 0 0 1 s\\tyre1.dat');
    expect(out.text).toContain('0 FILE parts/s/tyre1.dat');
    expect(out.titles['tyre.dat']).toBe('Tyre');
  });
});

// The OMR's 42108 Mobile Crane embeds its linear actuator ("42108 - 40918-f1.dat"), a part the
// library reads as its pieces. Opened in the viewer, which packs it as above, and read by the
// scripts (scripts/load-model.ts), it must have the same mechanism: the actuator in pieces both
// ways, its input turning and its screw driving the piston. Needs omr/ and the library in ldraw/.
describe('a model whose file embeds a part read as its pieces', () => {
  const file = 'omr/42108-1 Mobile Crane.mpd';
  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))('has the same mechanism opened in the viewer as the scripts read it', async () => {
    const readFile = async (name: string) => {
      for (const dir of ['ldraw/parts/', 'ldraw/p/', 'ldraw/']) if (existsSync(dir + name)) return readFileSync(dir + name, 'utf-8');
      return null;
    };
    const opened = await packModel('42108', readFileSync(file, 'utf-8'), colours, readFile, (name) => drawnDirectly(name, primitives), roles);
    const viewer = inferMechanism(opened.parts, library, roles, opened.paths);
    const scripts = (await loadModel(file, true)).mech;
    expect(opened.parts.length).toBe((await loadModel(file, true)).parts.length);
    expect(viewer.bodyOf).toEqual(scripts.bodyOf);
    expect(viewer.joints.length).toBe(scripts.joints.length);
    expect(viewer.meshes).toEqual(scripts.meshes);
    expect(viewer.screws.length).toBe(scripts.screws.length);
    expect(viewer.screws.length).toBeGreaterThan(0);
  });
});
