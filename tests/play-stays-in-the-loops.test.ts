import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { catchShifts, findCatches, findSliders, sliderMovedTo } from '../src/shift.ts';

// The 8258 Crane Truck's upper boom, folded by its linear actuator. The actuator pushes an axle that hangs on
// the lower boom by two L-beams side by side, whose pins lie half an LDU apart as built, so the two can't both
// fit once the boom moves: they stand up to 0.008 LDU open, far within their play. Closing the loops shared that
// out into the hook's string too, which takes no play, and once it stood 0.001 LDU off, every step was refused:
// a dead point 22 degrees into the boom's travel, where by its pins it goes on past 100.
const crane = 'omr/8258-1 Crane Truck.mpd';
const ready = existsSync(crane) && existsSync('ldraw/parts/62271c01.dat');

describe.skipIf(!ready)("the 8258's upper boom", () => {
  it('folds on past where its two beams no longer quite fit', async () => {
    const loaded = await loadModel(crane, true);
    let { parts, mech, kin } = loaded;
    const turn = (part: number, by: number, step?: number) => {
      const body = mech.bodyOf[part];
      const joint = kin.parentLink(body)!.joint;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      return kin.turnJoint(joint, by, () => kin.atLimit() === null, step);
    };
    // The yellow lever that gives the motor to the upper boom, and the model read again with its ring shifted.
    expect(turn(166, -0.4)).toBeCloseTo(-0.4, 6);
    kin.letGoAfterDrag();
    const sliders = findSliders(parts, mech, loaded.table, loaded.slides);
    const catches = findCatches(parts, sliders, mech.roles);
    const now = parts.map((p, i) => ({ ...p, matrix: kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix) }));
    const shifts = catchShifts(now, loaded.table, catches);
    expect(shifts.size).toBe(1);
    for (const [ring, to] of shifts) {
      const slider = sliders.find((s) => s.part === ring)!;
      const by = sliderMovedTo(now, loaded.table, slider, to).multiply(now[ring].matrix.clone().invert());
      for (const i of slider.riders ?? [ring]) now[i] = { ...now[i], matrix: by.clone().multiply(now[i].matrix) };
    }
    ({ parts, mech, kin } = loaded.read(now));
    const actuator = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[2166]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[2167]));
    // The motor's output, a radian at a time, as it runs in the viewer.
    expect(turn(1140, 90, 1)).toBeCloseTo(90, 6);
    expect(kin.slideOffset(actuator)).toBeLessThan(-17);
    // Its loops open no more than the two beams make them, and the string and the gears hold.
    expect(kin.loopOpening().most).toBeLessThan(0.01);
    expect(kin.firmOpening()).toBeLessThan(1e-3);
  }, 180_000);
});
