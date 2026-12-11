// The motor's steps (motorSteps in src/interaction.ts): a frame turns as far as fits in its 30 ms
// budget at the time a radian has taken, or in 1.5 times the least time of a small turn where that
// is longer, in steps of up to 15 degrees (decision 738).

import { describe, expect, it } from 'vitest';
import { costWith, motorSteps, type MotorCost } from '../src/interaction.ts';

const deg = (d: number) => (d * Math.PI) / 180;
// Frames of these turns (degrees) and times (ms).
const frames = (...f: [number, number][]) => f.reduce<MotorCost | null>((c, [d, ms]) => costWith(c, deg(d), ms), null)!;
// A motor whose frames take `fixed` ms and `perDegree` ms a degree, run `n` frames from a turn of `from` degrees.
const settle = (fixed: number, perDegree: number, from: number, n = 60) => {
  let cost: MotorCost | null = null;
  let turn = deg(from);
  for (let i = 0; i < n; i++) {
    cost = costWith(cost, turn, fixed + (perDegree * turn) / deg(1));
    turn = motorSteps(deg(36), cost).angle;
  }
  return turn / deg(1);
};

describe('motor steps', () => {
  it('turns all it was asked in 15 degree steps before any frame is timed, and while it fits', () => {
    expect(motorSteps(deg(40), null)).toEqual({ angle: deg(40), maxStep: deg(15) });
    expect(motorSteps(deg(10), frames([20, 10])).angle).toBeCloseTo(deg(10), 12);
  });

  it("turns only as far as fits: the 9392's steering, 10 ms a degree, 3 degrees a frame", () => {
    const { angle, maxStep } = motorSteps(-deg(36), frames([25, 250]));
    expect(angle).toBeCloseTo(-deg(3), 6);
    expect(maxStep).toBeCloseTo(deg(15), 12);
  });

  it('comes to the turn whose frame takes the budget, fixed part and all', () => {
    expect(settle(3, 1.1, 36)).toBeCloseTo((30 - 3) / 1.1, 3);
    expect(settle(20, 5, 36, 120)).toBeCloseTo(2, 2);
  });

  it("gives a frame whose fixed part is over the budget its turn half as long again: the 8258's boom, 33 ms and 2 ms a degree", () => {
    // The least time is a small turn's, a little over the fixed part (33 + 2 × its turn): 8 to 12 degrees a frame.
    const turn = settle(33, 2, 36);
    expect(turn).toBeGreaterThan(8);
    expect(turn).toBeLessThan(12.5);
  });

  it('never takes larger steps on a slow model, and turns at least half a degree a frame', () => {
    expect(motorSteps(deg(36), frames([20, 50])).maxStep).toBeCloseTo(deg(15), 12);
    expect(motorSteps(deg(36), frames([5, 1000])).angle).toBeCloseTo(deg(0.5), 12);
    expect(motorSteps(deg(0.2), frames([5, 1000])).angle).toBeCloseTo(deg(0.2), 12);
  });
});
