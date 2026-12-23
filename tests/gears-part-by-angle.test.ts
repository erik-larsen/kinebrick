// The 9395 Pick-Up Tow Truck's side gear (p542), with its lever (p612) set for the boom, turns the boom by a
// worm. What parts two gears in mesh was measured in LDU and told from rounding as if in radians: from the sixth
// step on, rounding chose how the loops close, the boom's steps were uneven, and it came back 0.35 LDU out.
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { catchShifts, findCatches, findSliders, sliderMovedTo } from '../src/shift.ts';
import type { Kinematics } from '../src/kinematics.ts';

const FILE = 'omr/9395-1 Pick-Up Tow Truck.mpd'; // not packed with the site: skipped where omr/ is not there

it.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))("the 9395's boom goes evenly by its worm, and comes back", async () => {
  const model = await loadModel(FILE, true);
  const { table, slides, parts: built } = model;
  const drag = (kin: Kinematics, body: number, by: number, steps: number, each: () => void = () => {}) => {
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let turned = 0;
    for (let i = 0; i < steps; i++) {
      turned += kin.turnJoint(joint, by, () => kin.atLimit() === null);
      each();
    }
    kin.letGoAfterDrag();
    return turned;
  };
  // The lever set for the boom: its catch slides the clutch's ring, and the mechanism is worked out afresh there.
  drag(model.kin, model.mech.bodyOf[612], -0.3, 1);
  const poses = model.kin.unsettledPoses();
  const now = built.map((p, i) => ({ ...p, matrix: poses[model.mech.bodyOf[i]].clone().multiply(p.matrix) }));
  const sliders = findSliders(built, model.mech, table, slides);
  const shifts = catchShifts(now, table, findCatches(built, sliders, model.mech.roles, []));
  expect(shifts.size).toBe(1);
  for (const [ring, to] of shifts) {
    const slider = sliders.find((s) => s.part === ring)!;
    const by = sliderMovedTo(now, table, slider, to).multiply(now[ring].matrix.clone().invert());
    for (const i of slider.riders ?? [ring]) now[i] = { ...now[i], matrix: by.clone().multiply(now[i].matrix) };
  }
  const { parts, mech, kin } = model.read(now);

  const boom = () => new Vector3().setFromMatrixPosition(parts[581].matrix).applyMatrix4(kin.poses[mech.bodyOf[581]]);
  const start = boom();
  let last = start;
  const went: number[] = [];
  expect(drag(kin, mech.bodyOf[542], -0.05, 30, () => {
    went.push(boom().distanceTo(last));
    last = boom();
  })).toBeCloseTo(-1.5, 6);
  expect(Math.min(...went)).toBeGreaterThan(0.02);
  expect(Math.max(...went) / Math.min(...went)).toBeLessThan(1.1);
  expect(drag(kin, mech.bodyOf[542], 0.05, 30)).toBeCloseTo(1.5, 6);
  expect(boom().distanceTo(start)).toBeLessThan(0.01);
}, 120_000);
