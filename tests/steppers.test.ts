import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { endSteps, endStrike, holdPawls, stepsWorked } from '../src/steps.ts';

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

// The 42083 Bugatti Chiron's and the 42115 Lamborghini Sián's paddles (decision 448): a pawl struck
// against a pin of the 24 tooth gear steps it; an arm geared to the first catch's shaft kicks the
// second catch's knob wheel a step once a turn.
describe('the pin wheels and the intermittent drives of the 42083 and the 42115', () => {
  const bugatti = 'omr/42083-1 Bugatti Chiron.mpd';
  const sian = 'omr/42115-1 Lamborghini Sián (Sian) FKP 37.mpd';

  it.skipIf(!existsSync(bugatti) || !existsSync(sian))('finds one pin wheel of four pins and one kicker in each, and nothing else', async () => {
    for (const [file, wheel, knob] of [
      [bugatti, 1345, 501],
      [sian, 570, 441],
    ] as const) {
      const { mech } = await loadModel(file, true);
      expect((mech.pinWheels ?? []).map((w) => [w.wheelPart, w.lobes])).toEqual([[wheel, 4]]);
      expect((mech.kickers ?? []).map((k) => k.wheelPart)).toEqual([knob]);
      expect(mech.steppers ?? []).toEqual([]);
    }
  });

  it.skipIf(!existsSync(bugatti))("steps the 42083's knob wheel once for each pass of the kicker, and back again", async () => {
    const { mech, kin } = await loadModel(bugatti, true);
    const wheel = mech.pinWheels![0];
    const knob = mech.kickers![0].wheel;
    const rocker = mech.bodyOf[1366];
    const angle = (b: number) => kin.jointAngles[kin.parentLink(b)!.joint];
    const strike = (sense: number) => endStrike(kin, { wheel, sense }, rocker, angle(rocker));
    // Four steps one way turn the kicker's arm a whole turn: one pass, on the fourth.
    const seen: number[] = [];
    for (let k = 0; k < 4; k++) {
      strike(1);
      seen.push(Math.round(Math.abs(angle(knob)) / (Math.PI / 2)));
    }
    expect(seen).toEqual([0, 0, 0, 1]);
    expect(angle(rocker)).toBeCloseTo(0, 6);
    // Back the same four steps: the pass undone, the knob wheel where it started.
    for (let k = 0; k < 4; k++) strike(-1);
    expect(angle(knob)).toBeCloseTo(0, 6);
    expect(angle(wheel.wheel)).toBeCloseTo(0, 6);
  });
});
