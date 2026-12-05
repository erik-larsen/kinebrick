import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { joinStringRuns } from '../src/ldr.ts';

// A string's LSynth runs joined where they meet end to end (decision 580; see joinStringRuns):
// segments a step of 1.5 LDU apart along x, as LSynth places them.
const along = (from: number, n: number, step = 1.5, y = 0) => Array.from({ length: n }, (_, k) => new Vector3(from + k * step, y, 0));

describe("a string's runs joined end to end", () => {
  it('joins two runs of LS60 that meet, the second turned to follow the first', () => {
    // Run 0: segments 0..9 from x = 0; run 1: segments 10..19 from x = 28.5 back to x = 15 (drawn the other way).
    const pts = [...along(0, 10), ...along(15, 10).reverse()];
    const at = (i: number) => pts[i];
    const joined = joinStringRuns([{ kind: '60', segments: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] }, { kind: '60', segments: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19] }], at);
    expect(joined).toEqual([[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10]]);
  });
  it('leaves runs apart at a branch: three ends meeting at one place', () => {
    const pts = [...along(0, 5), ...along(7.5, 5), ...along(7.5, 5, 1.5, 10).map((p, k) => new Vector3(7.5, 3 + k * 1.5, 0))];
    const at = (i: number) => pts[i];
    const runs = [0, 5, 10].map((s) => ({ kind: '60', segments: [s, s + 1, s + 2, s + 3, s + 4] }));
    expect(joinStringRuns(runs, at)).toEqual(runs.map((r) => r.segments));
  });
  it('leaves runs far apart, and runs of other kinds (a hose), as they are', () => {
    const pts = [...along(0, 5), ...along(100, 5), ...along(7.5, 5)];
    const at = (i: number) => pts[i];
    const runs = [{ kind: '60', segments: [0, 1, 2, 3, 4] }, { kind: '60', segments: [5, 6, 7, 8, 9] }, { kind: '40', segments: [10, 11, 12, 13, 14] }];
    expect(joinStringRuns(runs, at).sort((a, b) => a[0] - b[0])).toEqual([[0, 1, 2, 3, 4], [5, 6, 7, 8, 9], [10, 11, 12, 13, 14]]);
  });
});
