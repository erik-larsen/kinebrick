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

  it('lets no motion of the part back in where the part is all but one of the whole', () => {
    // As at the 42080 Forest Machine's push: the roll in terms of ten motions, both lists clean to the last digits.
    const amounts = [4.6e-4, 1, 1.7e-6, -5.1e-6, -1.8e-5, -4.5e-6, -1.7e-5, 1.5e-11, -3.1e-6, 7e-12];
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    const ten = orthonormalize(orthonormalize(amounts.map(() => Array.from({ length: 40 }, random))));
    const roll = orthonormalize([ten[0].map((_, k) => amounts.reduce((sum, a, i) => sum + a * ten[i][k], 0))]);
    // Taken out plainly, ten are left, and not nine.
    expect(orthonormalize(ten.map((m) => without(m, roll)), 1e-6).length).toBe(10);
    const left = apart(ten, roll);
    expect(left.length).toBe(9);
    const dot = (u: number[], v: number[]) => u.reduce((sum, x, k) => sum + x * v[k], 0);
    left.forEach((m, i) => {
      expect(Math.abs(dot(m, roll[0]))).toBeLessThan(1e-12);
      expect(Math.hypot(...without(m, ten))).toBeLessThan(1e-12);
      left.forEach((other, k) => expect(dot(m, other)).toBeCloseTo(i === k ? 1 : 0, 12));
    });
  });

  it('leaves the rest as it was, to the last digit', () => {
    const exact = [unit(0), unit(1)];
    expect(apart(whole, exact)).toEqual(orthonormalize(whole.map((m) => without(m, exact)), 1e-6));
    // A part that truly is not one of whole's motions is no matter of rounding.
    const other = [unit(6)];
    expect(apart(whole, other)).toEqual(whole);
  });
});
