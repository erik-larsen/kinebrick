import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseModel } from '../src/ldr.ts';
import { readParts } from '../scripts/load-model.ts';

// A line a drawing program hides ("0 MLCAD HIDE 1 …") places its part as any other line does, its
// parts numbered after every other part; LSynth's constraint parts, a SYNTH block's input and
// doubles stay out (decision 600; see HIDDEN in src/ldr.ts).
const at = (x: number, name: string, prefix = '') => `${prefix}1 4 ${x} 0 0 1 0 0 0 1 0 0 0 1 ${name}`;
const names = (text: string) => parseModel(text).parts.map((p) => `${p.name}@${p.matrix.elements[12]}`);

describe('hidden lines', () => {
  it('places a hidden part, numbered after the parts shown', () => {
    expect(names([at(0, '3001.dat'), at(40, '3002.dat', '0 MLCAD HIDE '), at(80, '3003.dat')].join('\n'))).toEqual(['3001.dat@0', '3003.dat@80', '3002.dat@40']);
  });
  it('places one behind "0 GHOST 0" too, and a hidden submodel whole', () => {
    const text = ['0 FILE main.ldr', at(0, '3001.dat'), at(100, 'sub.ldr', '0 GHOST 0 MLCAD HIDE '), '0 FILE sub.ldr', at(0, '3002.dat'), at(20, '3003.dat')].join('\n');
    expect(names(text)).toEqual(['3001.dat@0', '3002.dat@100', '3003.dat@120']);
  });
  it("leaves out LSynth's constraint parts, and keeps its segments", () => {
    expect(names([at(0, '3001.dat'), at(10, 'ls04.dat', '0 MLCAD HIDE '), at(20, '8258 - LS06.dat', '0 GHOST 0 MLCAD HIDE '), at(30, 'ls101.dat', '0 MLCAD HIDE '), at(40, 'ls60.dat', '0 MLCAD HIDE ')].join('\n'))).toEqual(['3001.dat@0', 'ls60.dat@40']);
  });
  it('leaves out a hidden line inside a SYNTH block (the parts LSynth draws a band round)', () => {
    const text = [at(0, '3001.dat'), '0 SYNTH BEGIN RUBBER_BAND_SQUARE 0', at(10, '3713.dat', '0 MLCAD HIDE '), '0 SYNTH SHOW', '0 SYNTH SYNTHESIZED BEGIN', '0 SYNTH SYNTHESIZED END', '0 SYNTH END', at(20, '2736.dat', '0 MLCAD HIDE ')].join('\n');
    expect(names(text)).toEqual(['3001.dat@0', '2736.dat@20']);
  });
  it('leaves out a double: a hidden part where the same part is shown, turned the same way', () => {
    expect(names([at(0, '32007.dat'), at(0, '32007.dat', '0 MLCAD HIDE '), at(60, '32007.dat', '0 MLCAD HIDE ')].join('\n'))).toEqual(['32007.dat@0', '32007.dat@60']);
  });
});

// The 8258 Crane Truck hides its wheels and twelve assemblies, the hook's and its string among
// them, and places them nowhere else: read whole, its 2,198 parts keep their numbers and 1,911
// more follow (its 133 LSynth markers left out). Read from the OMR file, which a checkout on
// GitHub does not have.
const FILE = 'omr/8258-1 Crane Truck.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('packed/models.json'))("the 8258's hidden parts", () => {
  it('reads its wheels, its string and its assemblies after the parts it shows', () => {
    const { parts } = readParts(FILE, true);
    expect(parts.length).toBe(4109);
    const count = (re: RegExp, from = 0) => parts.slice(from).filter((p) => re.test(p.name)).length;
    expect(count(/(^|[ /])86652\.dat$/)).toBe(8);
    expect(count(/(^|[ /])32019\.dat$/)).toBe(8);
    expect(count(/ls60\.dat$/, 2198)).toBe(1695);
    expect(count(/ls(0\d|1\d\d)\.dat$/)).toBe(0);
    expect(readFileSync(FILE, 'utf-8').match(/^0 MLCAD HIDE 1 /gm)!.length).toBe(179);
  });
});
