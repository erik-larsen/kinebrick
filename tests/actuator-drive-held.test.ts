// An actuator that locks is held where its drive ends, where its housing swings round the gear that drives
// it. The 42100's bucket actuators swing on the boom as the stick goes, each round its bevel gear: held in
// their housings, their inputs kept the stick on play, its own rods 0.4 LDU off their threads for each
// radian of its motor, till it stuck at 3.4; simply let go, the bucket's drive spun 5.5 radians for one.
import { existsSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { threadOpening } from '../src/constraints/screws.ts';
import { Kinematics } from '../src/kinematics.ts';
import { catchShifts, findCatches, findSliders, sliderMovedTo } from '../src/shift.ts';

const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42100-1')) : undefined;

it.skipIf(!file || !existsSync('ldraw/parts'))("the 42100's stick goes by its own screws, the bucket's drive standing still", async () => {
  const { mech, kin } = await loadModel(`omr/${file}`, true);
  const motor = mech.bodyOf[2982];
  const { joint } = kin.parentLink(motor)!;
  kin.holdWhatTheDragDoesntNeed(motor, () => kin.jointMotion(joint) !== null, joint);
  const slideOf = (rod: number) => mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[rod]));
  const step = Math.PI / 36;
  for (let n = 0; n < 24; n++) expect(kin.turnJoint(joint, step, undefined, step)).toBeCloseTo(step, 6);
  for (const rod of [3845, 3851]) {
    expect(Math.abs(kin.slideOffset(slideOf(rod)))).toBeGreaterThan(1.2);
    expect(Math.abs(threadOpening(kin, slideOf(rod)))).toBeLessThan(1e-3);
  }
  // The bucket's own rods and the bevel gears that drive them.
  for (const rod of [3784, 3801]) expect(Math.abs(kin.slideOffset(slideOf(rod)))).toBeLessThan(0.02);
  for (const gear of [3795, 3812]) expect(Math.abs(kin.jointAngles[kin.parentLink(mech.bodyOf[gear])!.joint])).toBeLessThan(0.02);
}, 180_000);

// A worm that turns in the frame stays held: only a mount that can move swings round its drive. The 42131's
// boarding ladder hangs on such a worm. Let go, with the gear on the lift's own shaft held in its place, the
// ladder moved as the blade rose, and stopped the lift after 1.66 radians of its motor.
const dozer = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42131-1')) : undefined;

it.skipIf(!dozer || !existsSync('ldraw/parts'))("the 42131's boarding ladder stands still as its blade rises", async () => {
  const loaded = await loadModel(`omr/${dozer}`, true);
  // The orange catch turned a quarter turn sets the gearbox to blade lift; the rings then go where its forks stand.
  const catchShaft = loaded.kin.parentLink(loaded.mech.bodyOf[3168])!.joint;
  loaded.kin.turnJoint(catchShaft, 1.57, () => true);
  const now = loaded.parts.map((p, i) => ({ ...p, matrix: loaded.kin.poses[loaded.mech.bodyOf[i]].clone().multiply(p.matrix) }));
  const table = loaded.table;
  const sliders = findSliders(loaded.parts, loaded.mech, table, loaded.slides);
  const shifted = [...loaded.parts];
  for (const [ring, to] of catchShifts(now, table, findCatches(loaded.parts, sliders, loaded.mech.roles))) {
    const slider = sliders.find((s) => s.part === ring || s.riders?.includes(ring))!;
    const move = sliderMovedTo(now, table, slider, to).multiply(now[ring].matrix.clone().invert());
    for (const part of [slider.part, ...(slider.riders ?? [])]) shifted[part] = { ...shifted[part], matrix: move.clone().multiply(now[part].matrix) };
  }
  const { mech } = loaded.read(shifted);
  const kin = new Kinematics(mech);
  const motor = mech.bodyOf[3167];
  const { joint } = kin.parentLink(motor)!;
  kin.holdWhatTheDragDoesntNeed(motor, () => kin.jointMotion(joint) !== null, joint);
  for (let n = 0; n < 4; n++) expect(kin.turnJoint(joint, 0.4)).toBeCloseTo(0.4, 5);
  const lift = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[4122]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[4121]));
  expect(Math.abs(kin.slideOffset(lift))).toBeGreaterThan(0.2);
  for (const part of [3420, 5087]) expect(Math.abs(kin.jointAngles[kin.parentLink(mech.bodyOf[part])!.joint])).toBeLessThan(1e-6); // the worm, the ladder
}, 180_000);
