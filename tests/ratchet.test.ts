// What npm run ratchet counts as worse where a function keeps its result (see lost in
// scripts/ratchet.ts).
import { describe, expect, it } from 'vitest';
import { type Checked, homeByKeptPoses, lost, notBackOwn, tornHome } from '../scripts/ratchet.ts';

// The 8466 4x4 Off-Roader's function 3, pushed along the ground, as its records had it on 22 December
// 2026: before, and with the car tipped onto its two front wheels. The rear wheel p655 stopped.
const STILL = ['p676 22969', 'p1017 6573', 'p634 6573', 'p802 6573', 'p944 3737', 'p421 2854', 'p398 2851'];
const rolled: Checked = { result: 'partly', turned: [[1.5, -1.5]], still: STILL, back: [[[0, 0], [0, 0]]] };
const tipped: Checked = { ...rolled, still: ['p655 22969', ...STILL] };

const turned = (...ways: [number, number][]): Checked => ({ result: 'works', turned: ways });

describe('what a function loses with the same result', () => {
  it('is a part that moved and now stands still: the 8466, function 3', () => {
    expect(lost(rolled, tipped)).toEqual(['p655 22969 moved and now stands still']);
    expect(lost(tipped, rolled)).toEqual([]);
    expect(lost(rolled, rolled)).toEqual([]);
  });

  it('is a way that goes less than half as far, or has no travel left', () => {
    expect(lost(turned([1.5, -1.5]), turned([1.5, -0.7]))).toEqual(['the control goes 0.7 one way, went 1.5']);
    expect(lost(turned([1.5, -1.5]), turned([1.5, -0.75]))).toEqual([]);
    // The 42125's function 4: further one way, and no travel the other.
    expect(lost(turned([0.1, -0.3], [0.1, -0.3]), turned([0, -0.47], [0.1, -0.47]))).toEqual(['control 1 has no travel one way, had 0.1']);
  });

  it('is nothing where only the names of the two ways changed, or the travel was a hair', () => {
    expect(lost(turned([0.03, -0.63]), turned([0.63, -0.03]))).toEqual([]);
    expect(lost(turned([0.01, -1.5]), turned([0, -1.5]))).toEqual([]);
  });

  it('is left to the result where that changed, and to the ruling where a function came to be held', () => {
    expect(lost({ ...rolled, result: 'no' }, tipped)).toEqual([]);
    expect(lost(rolled, { result: 'partly', hold: { reason: 'a ruling' }, found: tipped })).toEqual([]);
    // Held both times, what was found is compared.
    const held = (found: Checked): Checked => ({ result: 'partly', hold: {}, found });
    expect(lost(held(rolled), held(tipped))).toEqual(['p655 22969 moved and now stands still']);
  });
});

// The 42100's function 7, its bucket motor on play: 50.83 LDU out by the solver's own way back, until a drag
// turned back went through the poses it had kept.
describe('a way back through kept poses', () => {
  const alone: Checked = { result: 'works', back: [[[5.36, 31.73], [50.83, 141.58]]] };
  const kept: Checked = { result: 'works', back: [[[0, 0], [0, 0]]], ownBack: [[[5.36, 31.73], [50.83, 141.58]]] };
  const cured: Checked = { ...kept, ownBack: [[[0.1, 0.2], [0, 0]]] };

  it('counts by the way the solver finds without them, before that was measured and after', () => {
    expect([alone, kept, cured].map(notBackOwn)).toEqual([2, 2, 0]);
    // One way through kept poses, the other not: each by its own figure.
    expect(notBackOwn({ result: 'works', back: [[[0, 0], [0.7, 0]]], ownBack: [[[3, 0], null]] })).toBe(2);
  });

  it('is told from one that comes home by itself', () => {
    expect([alone, kept, cured].map(homeByKeptPoses)).toEqual([false, true, false]);
  });
});

// The 42124's arm p983 dragged back: its springs came home while its loops stood 230 LDU open.
it("counts the ways whose loops open as the springs go home, not those that weren't measured", () => {
  expect(tornHome({ result: 'works', homeOpen: [[230, 0.01], [null, 0.06]] })).toBe(2);
  expect(tornHome({ result: 'works' })).toBe(0);
});
