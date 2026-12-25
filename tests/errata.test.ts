import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyErrata, type Errata, setOfFile } from '../src/errata.ts';
import { parseModel } from '../src/ldr.ts';
import { readErrata, readParts } from '../scripts/load-model.ts';
import { PAGE, pageWithSection } from '../scripts/errata.ts';

// A small model: a main model placing a submodel and a part.
const MODEL = ['0 FILE main.ldr', '1 16 0 0 0 1 0 0 0 1 0 0 0 1 sub.ldr', '1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3001.dat', '', '0 FILE sub.ldr', '1 1 0 0 0 1 0 0 0 1 0 0 0 1 3003.dat', '1 2 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', ''].join('\n');
const names = (text: string) => parseModel(text).parts.map((p) => p.name);
const at = (text: string, n: number) => parseModel(text).parts[n].matrix.elements.slice(12, 15);
const errata = (entries: Errata['entries']): Errata => ({ set: 'test', entries });
const signed = { by: 'Erik', date: '2026-11-14' };

describe('errata', () => {
  it('find the set of an OMR model file, and no other', () => {
    expect(setOfFile('omr/42064-1 Ocean Explorer.mpd')).toBe('42064-1');
    expect(setOfFile('models/8880-Super Car.mpd')).toBe(null);
    expect(setOfFile('my-car.mpd')).toBe(null);
  });

  it('move a part, which keeps its number', () => {
    const { text, applied } = applyErrata(MODEL, errata([{ id: 'm', what: 'move', file: 'sub.ldr', line: '1 2 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', part: 'p1 3004', position: [40, 8, 0], evidence: '', signedOff: signed }]), false, (n) => parseModel(MODEL).parts[n]?.name);
    expect(applied).toEqual(['m']);
    expect(names(text)).toEqual(names(MODEL));
    expect(at(text, 1)).toEqual([40, 8, 0]);
  });

  it('put the right part in a line that names the wrong one, which keeps its number and place (the 42022)', () => {
    const { text, applied } = applyErrata(MODEL, errata([{ id: 'r', what: 'move', file: 'sub.ldr', line: '1 2 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', part: 'p1 3004', name: '3010.dat', evidence: '', signedOff: signed }]), false, (n) => parseModel(MODEL).parts[n]?.name);
    expect(applied).toEqual(['r']);
    expect(names(text)).toEqual(['3003.dat', '3010.dat', '3001.dat']);
    expect(at(text, 1)).toEqual(at(MODEL, 1));
  });

  it("move a path's point and cap by their posOri, the rest of the line as it was (decision 524)", () => {
    const point = '0 !LDCAD PATH_POINT [type=bezier] [posOri=0 0 0 1 0 0 0 0 1 0 -1 0] [prevCPDist=25] [nextCPDist=25] [cirR=20]';
    const cap = '0 !LDCAD PATH_CAP [group=start] [color=16] [posOri=0 0 0 1 0 0 0 0 1 0 -1 0] [part=165.dat] [extraLen=8mm]';
    const text = ['0 FILE main.ldr', '1 16 0 0 0 1 0 0 0 1 0 0 0 1 hose.ldr', '', '0 FILE hose.ldr', '0 !LDCAD CONTENT [type=path] [looped=false]', point, cap, ''].join('\n');
    const { text: after, applied } = applyErrata(text, errata([{ id: 'p', what: 'move', file: 'hose.ldr', line: point, position: [-22, 0, 0], evidence: '', signedOff: signed }, { id: 'c', what: 'move', file: 'hose.ldr', line: cap, position: [-22, 0, 0], orientation: [1, 0, 0, 0, 1, 0, 0, 0, 1], evidence: '', signedOff: signed }]), false, null);
    expect(applied).toEqual(['p', 'c']);
    expect(after).toContain('0 !LDCAD PATH_POINT [type=bezier] [posOri=-22 0 0 1 0 0 0 0 1 0 -1 0] [prevCPDist=25] [nextCPDist=25] [cirR=20]');
    expect(after).toContain('0 !LDCAD PATH_CAP [group=start] [color=16] [posOri=-22 0 0 1 0 0 0 1 0 0 0 1] [part=165.dat] [extraLen=8mm]');
  });

  it('add parts after every other part, the pieces numbered after the model included, so no number moves', () => {
    const pieces = (name: string) => (name === '3005.dat' ? ['0 !KINEBRICK PIECES AFTER', '1 16 0 0 0 1 0 0 0 1 0 0 0 1 3006.dat', '1 16 0 8 0 1 0 0 0 1 0 0 0 1 3007.dat'] : null);
    const model = MODEL.replace('1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3001.dat', '1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3001.dat\n1 4 0 -48 0 1 0 0 0 1 0 0 0 1 3005.dat');
    const { text } = applyErrata(model, errata([{ id: 'a', what: 'add', lines: ['1 14 0 -72 0 1 0 0 0 1 0 0 0 1 3010.dat'], evidence: '', signedOff: signed }]), false, null);
    const before = parseModel(model, () => false, pieces).parts.map((p) => p.name);
    const after = parseModel(text, () => false, pieces).parts.map((p) => p.name);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length)).toEqual(['3010.dat']);
  });

  it('add a part to a submodel, moved with it and once for each time it is placed, no number moved', () => {
    // The submodel placed twice, 100 LDU apart, and ended by a NOFILE line; the added line places a
    // submodel that the entry brings with it.
    const model = MODEL.replace('1 4 0 -24 0', '1 16 100 0 0 1 0 0 0 1 0 0 0 1 sub.ldr\n1 4 0 -24 0') + '\n0 NOFILE';
    const add: Errata['entries'][number] = { id: 'a', what: 'add', file: 'Sub.ldr', lines: ['1 15 0 8 0 1 0 0 0 1 0 0 0 1 band.ldr', '0 FILE band.ldr', '1 0 0 0 5 1 0 0 0 1 0 0 0 1 3010.dat'], evidence: '', signedOff: signed };
    // (And one added to the main model, listed after it: its part comes first all the same.)
    const main: Errata['entries'][number] = { id: 'b', what: 'add', lines: ['1 14 0 -72 0 1 0 0 0 1 0 0 0 1 3622.dat'], evidence: '', signedOff: signed };
    const { text, applied, refused } = applyErrata(model, errata([add, main]), false, null);
    expect([applied, refused]).toEqual([['a', 'b'], []]);
    const before = names(model);
    expect(names(text)).toEqual([...before, '3622.dat', '3010.dat', '3010.dat']);
    expect([1, 2].map((k) => at(text, before.length + k))).toEqual([[0, 8, 5], [100, 8, 5]]);
    expect(parseModel(text).parts[before.length + 1].within).toEqual(['sub.ldr', 'band.ldr']);
  });

  it("refuse to add to a submodel the model hasn't got, or to one placement of it", () => {
    const add: Errata['entries'][number] = { id: 'a', what: 'add', file: 'other.ldr', lines: ['1 14 0 0 0 1 0 0 0 1 0 0 0 1 3010.dat'], evidence: '', signedOff: signed };
    const one = { ...add, id: 'o', file: 'sub.ldr', within: { file: '', line: '1 16 0 0 0 1 0 0 0 1 0 0 0 1 sub.ldr' } };
    const { text, applied, refused } = applyErrata(MODEL, errata([add, one]), false, null);
    expect([text, applied, refused.length]).toEqual([MODEL, [], 2]);
  });

  it('remove a part, which keeps its number, marked removed, with no connection points', () => {
    const { text, applied } = applyErrata(MODEL, errata([{ id: 'r', what: 'remove', file: 'sub.ldr', line: '1 1 0 0 0 1 0 0 0 1 0 0 0 1 3003.dat', part: 'p0 3003', evidence: '', signedOff: signed }]), false, (n) => parseModel(MODEL).parts[n]?.name);
    expect(applied).toEqual(['r']);
    const parts = parseModel(text).parts;
    expect(parts.map((p) => p.name)).toEqual(names(MODEL));
    expect(parts.map((p) => !!p.removed)).toEqual([true, false, false]);
  });

  it('remove a rubber band that MLCad drew, all its pieces with it, and refuse a block without an end (the 8844)', () => {
    const piece = '1 0 17 20 152 0 0 1.5 1 0 0 0 1 0 4-4cyli.dat';
    const block = ['0 MLCAD RUBBER_BELT 0 17 10 146 0 0 1 0 1 0 -1 0 0 38 0 12 30 3 16 1', '0 MLCAD SKIP_BEGIN', piece, piece, '0 MLCAD SKIP_END'];
    const last = '1 3 80 0 0 1 0 0 0 1 0 0 0 1 3005.dat';
    const entry = { id: 'b', what: 'remove' as const, file: 'sub.ldr', line: block[0], evidence: '', signedOff: signed };
    const { text, applied, refused } = applyErrata([MODEL, ...block, last].join('\n'), errata([entry]), false, null);
    expect([applied, refused]).toEqual([['b'], []]);
    expect(parseModel(text).parts.filter((p) => !p.removed).map((p) => p.name)).toEqual(names([MODEL, last].join('\n')));
    const open = [MODEL, ...block.slice(0, -1), last].join('\n');
    const not = applyErrata(open, errata([entry]), false, null);
    expect([not.text, not.applied, not.refused.length]).toEqual([open, [], 1]);
  });

  it('move a part in one placement of a submodel placed twice, the other placement and every number unchanged', () => {
    const twice = MODEL.replace('1 16 0 0 0 1 0 0 0 1 0 0 0 1 sub.ldr', '1 16 0 0 0 1 0 0 0 1 0 0 0 1 sub.ldr\n1 16 0 0 100 1 0 0 0 1 0 0 0 1 sub.ldr');
    const entry = { id: 'o', what: 'move' as const, file: 'sub.ldr', within: { file: '', line: '1 16 0 0 100 1 0 0 0 1 0 0 0 1 sub.ldr' }, line: '1 2 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', part: 'p3 3004', position: [40, 8, 0] as [number, number, number], evidence: '', signedOff: signed };
    const { text, applied, refused } = applyErrata(twice, errata([entry]), false, (n) => parseModel(twice).parts[n]?.name);
    expect(refused).toEqual([]);
    expect(applied).toEqual(['o']);
    expect(names(text)).toEqual(names(twice));
    expect(at(text, 1)).toEqual([40, 0, 0]);
    expect(at(text, 3)).toEqual([40, 8, 100]);
    // A placement not found, or one placing another file, is refused.
    const missing = applyErrata(twice, errata([{ ...entry, within: { file: '', line: '1 16 0 0 200 1 0 0 0 1 0 0 0 1 sub.ldr' } }]), false, null);
    expect(missing.refused[0]).toMatch(/placement of sub.ldr is found 0 times/);
    const other = applyErrata(twice, errata([{ ...entry, within: { file: '', line: '1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3001.dat' } }]), false, null);
    expect(other.refused[0]).toMatch(/placing something else/);
  });

  it('refuse an entry whose line is not found once, or whose number names another part', () => {
    const wrongLine = applyErrata(MODEL, errata([{ id: 'w', what: 'move', file: 'sub.ldr', line: '1 2 44 0 0 1 0 0 0 1 0 0 0 1 3004.dat', position: [0, 0, 0], evidence: '', signedOff: signed }]), false, null);
    expect(wrongLine.applied).toEqual([]);
    expect(wrongLine.refused[0]).toMatch(/found 0 times/);
    expect(wrongLine.text).toBe(MODEL);
    const wrongPart = applyErrata(MODEL, errata([{ id: 'n', what: 'move', file: 'sub.ldr', line: '1 2 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', part: 'p0 3004', position: [0, 0, 0], evidence: '', signedOff: signed }]), false, (n) => parseModel(MODEL).parts[n]?.name);
    expect(wrongPart.refused[0]).toMatch(/p0 is 3003.dat/);
  });

  it("check a part's name with spaces, as an embedded copy's is (\"p568 42069 - 32198\")", () => {
    const copyAt = (n: number) => (n === 1 ? 'set - 3004.dat' : parseModel(MODEL).parts[n]?.name);
    const entry = (part: string) => errata([{ id: 'c', what: 'move', file: 'sub.ldr', line: '1 2 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', part, position: [40, 8, 0], evidence: '', signedOff: signed }]);
    expect(applyErrata(MODEL, entry('p1 set - 3004'), false, copyAt).applied).toEqual(['c']);
    expect(applyErrata(MODEL, entry('p1 set - 3004.dat'), false, copyAt).applied).toEqual(['c']);
    expect(applyErrata(MODEL, entry('p1 set'), false, copyAt).refused[0]).toMatch(/p1 is set - 3004.dat, not set$/);
    // Two parts named, each checked.
    expect(applyErrata(MODEL, entry('p1 set - 3004 and p0 3003'), false, copyAt).applied).toEqual(['c']);
    expect(applyErrata(MODEL, entry('p1 set - 3004 and p0 3004'), false, copyAt).refused[0]).toMatch(/p0 is 3003.dat, not 3004$/);
  });

  it('apply an entry not yet signed off only when asked to', () => {
    const entry = errata([{ id: 'p', what: 'move', file: 'sub.ldr', line: '1 1 0 0 0 1 0 0 0 1 0 0 0 1 3003.dat', position: [0, 8, 0], evidence: '', signedOff: null }]);
    expect(applyErrata(MODEL, entry, false, null).applied).toEqual([]);
    expect(applyErrata(MODEL, entry, true, null).applied).toEqual(['p']);
  });

  // The OMR files are not in the repository: a checkout on GitHub has none, and skips this.
  it.skipIf(!existsSync('omr') || !existsSync('ldraw/parts'))("apply each set's entries to its own OMR file: each line found once, each number naming its part", () => {
    for (const name of readdirSync('data/errata')) {
      // The entries are for the OMR's file, also where the set is played on a model of our own.
      const own = (folder: string) => (existsSync(folder) ? readdirSync(folder).find((f) => f.startsWith(name.replace('.json', ' ')) && f.endsWith('.mpd')) : undefined);
      const file = own('omr');
      // A train set's file is in a folder of its own, and its layout is made from it as corrected
      // (scripts/train-layouts.ts), its parts without their numbers. GitHub fetches only the Technic
      // sets' files, so there a train set is passed over.
      if (!file && existsSync(`data/trains/${name}`)) {
        const train = own('omr/trains');
        if (!train) continue;
        const errata: Errata = JSON.parse(readFileSync(`data/errata/${name}`, 'utf-8'));
        const { applied, refused } = applyErrata(readFileSync(`omr/trains/${train}`, 'utf-8'), errata, false, null);
        expect(refused, name).toEqual([]);
        expect(applied.length, name).toBe(errata.entries.filter((e) => e.signedOff).length);
        continue;
      }
      const { applied, refused } = readParts(`omr/${file}`, true).errata;
      expect(refused, name).toEqual([]);
      expect(applied.length, name).toBe(readErrata(`omr/${file}`)!.entries.filter((e) => e.signedOff).length);
    }
  }, 120_000);

  it('are listed on the errata page as the entries have them (npm run errata)', () => {
    const page = readFileSync(PAGE, 'utf-8');
    expect(pageWithSection(page)).toBe(page);
  });
});
