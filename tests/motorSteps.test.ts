// The motor's steps (motorSteps in src/interaction.ts): every 16 frames one turns only half a degree,
// which measures what a frame costs at any turn (the fixed part); the others turn as far as fits in
// 30 ms, or in 1.5 times the fixed part where that is longer, at what each degree beyond the fixed
// part has cost, in one step, of 15 to 45 degrees (decisions 738 and 739).

import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { costWith, motorSteps, type MotorCost } from '../src/interaction.ts';

const deg = (d: number) => (d * Math.PI) / 180;
// Frames of these turns (degrees) and times (ms).
const frames = (...f: [number, number][]) => f.reduce<MotorCost | null>((c, [d, ms]) => costWith(c, deg(d), ms), null)!;
// A motor whose frames take `fixed` ms (or `fixed(i)` for the i-th frame) and `perDegree` ms a
// degree, asked for 36 degrees a frame, from a turn of `from` degrees: the turn of its last
// `n`-th frame that is no half-degree measure, and its frames' times.
const settle = (fixed: number | ((i: number) => number), perDegree: number, from: number, n = 60) => {
  let cost: MotorCost | null = null;
  let turn = deg(from);
  let last = 0;
  for (let i = 0; i < n; i++) {
    cost = costWith(cost, turn, (typeof fixed === 'number' ? fixed : fixed(i)) + (perDegree * turn) / deg(1));
    turn = motorSteps(deg(36), cost).angle;
    if (turn > deg(0.5) + 1e-12) last = turn;
  }
  return last / deg(1);
};

describe('motor steps', () => {
  it('turns all it was asked in 15 degree steps before any frame is timed', () => {
    expect(motorSteps(deg(40), null)).toEqual({ angle: deg(40), maxStep: deg(15) });
  });

  it('turns only half a degree on the frames that measure the fixed part: the second, then every 16th', () => {
    expect(motorSteps(deg(10), frames([20, 10])).angle).toBeCloseTo(deg(0.5), 12);
    const sixteen = frames(...Array.from({ length: 17 }, () => [5, 20] as [number, number]));
    expect(motorSteps(deg(10), sixteen).angle).toBeCloseTo(deg(0.5), 12);
  });

  it("turns only as far as fits: the 9392's steering, 10 ms a degree, 3 degrees a frame", () => {
    expect(motorSteps(-deg(36), frames([25, 250], [0.5, 0], [3, 30])).angle).toBeCloseTo(-deg(3), 6);
    expect(settle(0, 10, 25)).toBeCloseTo(3, 3);
  });

  it('comes to the turn whose frame takes the budget, fixed part and all', () => {
    expect(settle(3, 1.1, 36)).toBeCloseTo((30 - 3) / 1.1, 1);
  });

  it("gives a frame whose fixed part is over the budget half as long again: the 8258's boom, 33 ms and 2 ms a degree", () => {
    // (1.5 × 33 − 33) / 2 = 8.25 degrees, a little more for the half degree in the measured fixed part.
    const turn = settle(33, 2, 36, 120);
    expect(turn).toBeGreaterThan(8);
    expect(turn).toBeLessThan(9.5);
  });

  it("turns all it was asked where a frame costs the same at any turn: the 42054's boom, 20 or 45 ms", () => {
    expect(settle((i) => [20, 45, 45][i % 3], 0, 36, 200)).toBeCloseTo(36, 6);
    expect(settle(45, 0, 36)).toBeCloseTo(36, 6);
  });

  it("turns one step of 45 degrees at most where a step alone is over the budget: the 42082's outriggers, 126 ms, asked 120 degrees at 200 rpm", () => {
    expect(motorSteps(deg(120), frames([20, 130], [0.5, 126], [40, 126])).angle).toBeCloseTo(deg(45), 6);
    // Two steps where two fit in 30 ms, and all of it where a step costs next to nothing.
    expect(motorSteps(deg(120), frames([20, 14], [0.5, 14], [40, 14])).angle).toBeCloseTo(deg(90), 6);
    expect(motorSteps(deg(120), frames([20, 1], [0.5, 1], [40, 1])).angle).toBeCloseTo(deg(120), 6);
    // Before any frame is timed too.
    expect(motorSteps(deg(120), null).angle).toBeCloseTo(deg(45), 6);
  });

  it("turns a linear actuator's screw in steps of 9 degrees at most, as many a frame as fit (see SCREW_STEP)", () => {
    const nine = deg(9);
    expect(motorSteps(deg(120), null, nine).maxStep).toBeCloseTo(nine, 6);
    // One where a step alone is over the 30 ms, three where three fit.
    expect(motorSteps(deg(80), frames([9, 65], [0.5, 65], [9, 65]), nine)).toMatchObject({ angle: expect.closeTo(nine, 6), maxStep: expect.closeTo(nine, 6) });
    expect(motorSteps(deg(80), frames([9, 9], [0.5, 9], [9, 9]), nine)).toMatchObject({ angle: expect.closeTo(deg(27), 6), maxStep: expect.closeTo(nine, 6) });
  });

  const loader = 'omr/42081-1 Volvo Concept Wheel Loader ZEUX.mpd';
  it.skipIf(!existsSync(loader) || !existsSync('ldraw'))("knows which of the 42081's controls turn a screw: its bucket's and its arm's, not its fan's", async () => {
    const { kin, mech } = await loadModel(loader, true);
    const turns = (part: number) => kin.turnsAScrew(kin.jointMotion(kin.parentLink(mech.bodyOf[part])!.joint)!);
    expect([turns(553), turns(460), turns(694)]).toEqual([true, true, false]);
  });

  it('turns a timed frame in one step, of at least 15 and at most 45 degrees, and at least half a degree a frame', () => {
    expect(motorSteps(deg(36), frames([25, 250], [0.5, 0], [3, 30])).maxStep).toBeCloseTo(deg(15), 6);
    expect(motorSteps(deg(36), frames([20, 1], [0.5, 1], [20, 1])).maxStep).toBeCloseTo(deg(36), 6);
    expect(motorSteps(deg(90), frames([20, 1], [0.5, 1], [20, 1])).maxStep).toBeCloseTo(deg(45), 6);
    expect(motorSteps(deg(36), frames([5, 1000], [0.5, 2], [5, 1000])).angle).toBeCloseTo(deg(0.5), 12);
  });
});
