import { describe, expect, it } from 'vitest';
import { ADDED, parseModel } from '../src/ldr.ts';

// The parts an erratum adds are numbered after every other part, a hidden line's included, so
// that no part number a function list, a test or a kept file holds moves when one is added
// (decision 746: added before the pieces numbered last, the 8110's crane shaft and left front
// joint moved its four valve levers, and three of its functions named the wrong parts).
const line = (name: string, x: number) => `1 16 ${x} 0 0 1 0 0 0 1 0 0 0 1 ${name}`;

describe("an erratum's added parts", () => {
  it("come after a hidden line's part", () => {
    const text = ['0 FILE main.ldr', line('3001.dat', 0), `0 MLCAD HIDE ${line('3002.dat', 20)}`, ADDED, line('3003.dat', 40), ''].join('\n');
    expect(parseModel(text).parts.map((p) => p.name.toLowerCase())).toEqual(['3001.dat', '3002.dat', '3003.dat']);
  });
});
