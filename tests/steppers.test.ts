import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { endSteps, holdPawls, stepsWorked } from '../src/steps.ts';

// The 42056 Porsche 911 GT3 RS's paddles (decision 445): each lever carries a knob wheel on a free
// axle (the pawl) past the knob wheel p385 on the selector's shaft; a pull steps that wheel round.
describe("the 42056 Porsche 911 GT3 RS's paddle stepper", () => {
  const porsche = 'omr/42056-1 Porsche 911 GT3 RS.mpd';
  const quarter = Math.PI / 2;

  it.skipIf(!existsSync(porsche))('finds the two pawls p409 and p410 on the wheel p385, four lobes', async () => {
    const { mech } = await loadModel(porsche, true);
    const steppers = (mech.steppers ?? []).map((s) => [s.pawlPart, s.wheelPart, s.lobes]);
    expect(steppers).toEqual([
      [409, 385, 4],
      [410, 385, 4],
    ]);
  });

  it.skipIf(!existsSync(porsche))('steps the wheel by the pawl, nothing else giving; a short pull goes back; a second pull starts from a whole step', async () => {
    const { mech, kin } = await loadModel(porsche, true);
    const lever = mech.bodyOf[399];
    const other = mech.bodyOf[400];
    const wheel = mech.bodyOf[385];
    const angle = (b: number) => kin.jointAngles[kin.parentLink(b)!.joint];
    const pull = (amount: number) => {
      const joint = kin.parentLink(lever)!.joint;
      const steppers = stepsWorked(kin, lever);
      expect(steppers.map((s) => s.pawlPart)).toEqual([409]);
      const from = angle(lever);
      holdPawls(kin, steppers);
      kin.holdWhatTheDragDoesntNeed(lever, () => kin.jointMotion(joint) !== null, joint);
      kin.turnJoint(joint, amount);
      kin.letGoAfterDrag();
      const pulled = { wheel: angle(wheel), other: angle(other), pawl: angle(mech.bodyOf[409]) };
      endSteps(kin, steppers, lever, from);
      return pulled;
    };
    // Pulled 0.3 rad: the wheel turns by the pawl's travel, 0.6 rad, the other lever and the
    // pawl's own joint not at all; short of half a step, it goes back.
    const short = pull(0.3);
    expect(short.wheel).toBeCloseTo(-0.6, 3);
    expect(short.other).toBeCloseTo(0, 6);
    expect(short.pawl).toBeCloseTo(0, 6);
    expect(angle(wheel)).toBeCloseTo(0, 6);
    expect(angle(lever)).toBeCloseTo(0, 6);
    // Pulled 0.5 rad: past half a step, the wheel goes on to a quarter turn.
    pull(0.5);
    expect(angle(wheel)).toBeCloseTo(-quarter, 6);
    expect(angle(lever)).toBeCloseTo(0, 6);
    // And again, from that whole step, to the next.
    pull(0.5);
    expect(angle(wheel)).toBeCloseTo(-2 * quarter, 6);
    expect(angle(other)).toBeCloseTo(0, 6);
  });
});
