// Taking some of a null space's motions out of it (see apart): what is left has as many motions as the count says,
// and each of them is one the rows allow.
import { describe, expect, it } from 'vitest';
import { apart } from '../src/kinematics';
import { orthonormalize, without } from '../src/linalg';

const unit = (i: number, more: [number, number][] = []) => {
  const m = new Array(8).fill(0);
  m[i] = 1;
  for (const [k, x] of more) m[k] = x;
  return m;
};
const whole = [unit(0), unit(1), unit(2), unit(3)];
const outside = (motions: number[][]) => Math.max(...motions.map((m) => Math.hypot(...without(m, whole))));

describe('apart', () => {
  // As at the 9397 Logging Truck's plough: the part lies 1.4e-6 off, over the cut-off of 1e-6, along coordinate 6.
  const part = orthonormalize([unit(0, [[6, 1.4e-6]]), unit(1)]);

  it('makes no motion of what rounding leaves', () => {
    // Taken out plainly, a third motion is left, scaled up from 1.4e-6: one along coordinate 6, which `whole` has not.
    const plain = orthonormalize(whole.map((m) => without(m, part)), 1e-6);
    expect(plain.length).toBe(3);
    expect(outside(plain)).toBeGreaterThan(0.9);
    const left = apart(whole, part);
    expect(left.length).toBe(2);
    expect(outside(left)).toBeLessThan(1e-12);
  });

  // As far off as the 42115 Lamborghini Sián's lay (1.08e-4) and the 42114 Volvo hauler's (0.0097), and far beyond.
  it.each([1.08e-4, 0.0097, 0.3])('makes none of it however far off the part lies (%s)', (off) => {
    const left = apart(whole, orthonormalize([unit(0, [[6, off]]), unit(1)]));
    expect(left.length).toBe(2);
    expect(outside(left)).toBeLessThan(1e-12);
  });

  // Of the first of these motions next to nothing is left without the part, of the next next to nothing without the
  // first, and so on, as in the 42080 Forest Machine's function 3, all of it in whole's span to the last digit.
  it('makes none of it where next to nothing is left of one motion after another', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
    const some = (n: number, long: number) => orthonormalize(Array.from({ length: n }, () => Array.from({ length: long }, random)));
    const own = 4;
    const n = 9;
    // The share of each motion in the four that are not the part's: a staircase, each step 1e-4 wide.
    const shares = Array.from({ length: own }, (_, c) => Array.from({ length: n }, (_, r) => (r === c ? 1e-4 : r === c + 1 ? 1 : r > c + 1 ? random() : 0)));
    const columns = orthonormalize([...shares.reverse(), ...some(n, n)]).slice(0, n);
    const space = some(n, 40);
    const inSpace = (weights: number[]) => space[0].map((_, i) => weights.reduce((sum, w, k) => sum + w * space[k][i], 0));
    const all = Array.from({ length: n }, (_, r) => inSpace(columns.map((c) => c[r])));
    const taken = space.slice(own);
    expect(orthonormalize(all.map((m) => without(m, taken)), 1e-6).length).toBeGreaterThan(own);
    const left = apart(all, taken);
    expect(left.length).toBe(own);
    // They are the four that are not the part's.
    for (const m of space.slice(0, own)) expect(Math.hypot(...without(m, left))).toBeLessThan(1e-9);
  });

  it('leaves the rest as it was, to the last digit', () => {
    const exact = [unit(0), unit(1)];
    expect(apart(whole, exact)).toEqual(orthonormalize(whole.map((m) => without(m, exact)), 1e-6));
    // A part that truly is not one of whole's motions is no matter of rounding.
    const other = [unit(6)];
    expect(apart(whole, other)).toEqual(whole);
    // Nor is the hair of it that rounding leaves in whole's span: no motion of whole's is taken out for it.
    expect(apart(whole, orthonormalize([unit(6, [[0, 1e-7]])]))).toEqual(whole);
  });
});
