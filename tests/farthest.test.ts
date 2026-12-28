import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { farthestOf, TYRE_BAND } from '../scripts/farthest.ts';

describe('the part named as the farthest', () => {
  it('is the lowest-numbered of those that tie, whatever the last digits say', () => {
    // The 42021's ski tips, p173 and p182, as two chips had them.
    expect(farthestOf([[173, 6.60790000001], [182, 6.6079], [9, 5.7955]]).named).toBe(173);
    expect(farthestOf([[182, 6.60790000001], [173, 6.6079], [9, 5.7955]]).named).toBe(173);
    // And no part that is not as far.
    expect(farthestOf([[9, 0.4325], [336, 0.5143]])).toEqual({ named: 336, band: [] });
  });
  it('tells of a part just beyond the tie', () => {
    expect(farthestOf([[5, 1], [3, 0.995], [2, 0.9995], [1, 0.98]])).toEqual({ named: 2, band: [3] });
    // The 8840's front tyres, 0.0023 apart: no tie, and none nearly.
    expect(farthestOf([[207, 1.88137], [209, 1.88367]], TYRE_BAND)).toEqual({ named: 209, band: [] });
    expect(farthestOf([[207, 1.88217], [209, 1.88367]], TYRE_BAND)).toEqual({ named: 209, band: [207] });
  });
  // The limit rests on nothing lying in that band (see farthest.ts): where this fails, the limit is to be looked at.
  it('is told from the rest by a clear gap, in every set', () => {
    const near = readdirSync('data/sets').filter((f) => /^\d.*\.json$/.test(f)).flatMap((f) => {
      const functions: { nearTie?: string[] }[] = JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).generated?.functions ?? [];
      return functions.flatMap((x, i) => (x.nearTie ? [`${f.slice(0, -5)} fn ${i + 1}: ${x.nearTie.join(', ')}`] : []));
    });
    expect(near).toEqual([]);
  });
});
