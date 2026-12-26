import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { catchShifts, findCatches, findSliders, sliderMovedTo } from '../src/shift.ts';

// The 8258 Crane Truck's upper boom, raised by its linear actuator. The two L-beams it hangs on side by side,
// read half an LDU apart, tie it by a hair more with each step, until past 7.5 LDU of the actuator's 39.5 no
// motion counted as exact. Taken on play, the boom then went down as the motor drove it up, the lower boom's
// actuator crept to its end and two shafts in the truck came 1 LDU apart.
const crane = 'omr/8258-1 Crane Truck.mpd';
const ready = existsSync(crane) && existsSync('ldraw/parts/62271c01.dat');

describe.skipIf(!ready)("the 8258's upper boom, raised", () => {
  it('goes on past where its two beams tie it by a hair, the lower boom still', async () => {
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
    for (const [ring, to] of catchShifts(now, loaded.table, catches)) {
      const slider = sliders.find((s) => s.part === ring)!;
      const by = sliderMovedTo(now, loaded.table, slider, to).multiply(now[ring].matrix.clone().invert());
      for (const i of slider.riders ?? [ring]) now[i] = { ...now[i], matrix: by.clone().multiply(now[i].matrix) };
    }
    ({ parts, mech, kin } = loaded.read(now));
    const slideOf = (a: number, b: number) => mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[a]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[b]));
    const [upper, lower] = [slideOf(2166, 2167), slideOf(2096, 2097)];
    // The motor's output, a radian at a time, as it runs in the viewer.
    const onPlay = kin.onPlay;
    expect(turn(1140, -60, 1)).toBeCloseTo(-60, 6);
    expect(kin.slideOffset(upper)).toBeGreaterThan(11.5);
    expect(kin.onPlay).toBe(onPlay);
    expect(Math.abs(kin.slideOffset(lower))).toBeLessThan(1e-3);
    expect(kin.loopOpening().most).toBeLessThan(0.05);
  }, 180_000);
});
