// The 8466 4 X 4 Off-Roader's rear arm p1057 is dragged on play, 14 LDU of its shock absorber out. Let go, no step
// of the springs went from there, and it stayed out; it now goes home by the poses its drag kept.
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { loadPinsAsDrawn } from './pins-as-drawn.ts';

const drag = (kin: Kinematics, body: number, step: number, turns: number) => {
  const { joint } = kin.parentLink(body)!;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  let turned = 0;
  for (let i = 0; i < turns; i++) turned += kin.turnJoint(joint, step, () => kin.atLimit() === null);
  kin.letGoAfterDrag();
  return turned;
};

const offRoader = 'omr/8466-1 4 X 4 Off-Roader.mpd';
it.skipIf(!existsSync(offRoader) || !existsSync('ldraw/parts')).each([[0.02], [-0.02]])("the 8466's rear arm, let go after steps of %d radian, comes home", async (step) => {
  const { mech, parts } = await loadModel(offRoader, true);
  const kin = new Kinematics(mech, { lifted: true });
  const places = () => parts.map((p, i) => new Vector3().setFromMatrixPosition(p.matrix).applyMatrix4(kin.poses[mech.bodyOf[i]]).applyMatrix4(kin.poses[0].clone().invert()));
  const springs = mech.joints.flatMap((j, i) => (j.spring ? [i] : []));
  const out = () => Math.max(...springs.map((i) => Math.abs(kin.slideOffset(i) - mech.joints[i].spring!.rest)));
  const start = places();
  expect(Math.abs(drag(kin, mech.bodyOf[1057], step, 9))).toBeCloseTo(0.18, 3);
  let was = out();
  expect(was).toBeGreaterThan(8);
  // Every step brings the springs nearer to rest: home, not to and fro.
  for (let i = 0; i < 120 && kin.springTargets(1 / 30).length && kin.settleStep(1 / 30, () => kin.atLimit() === null) > 0; i++) {
    expect(out()).toBeLessThan(was);
    was = out();
  }
  expect(out()).toBeLessThan(0.011);
  expect(kin.springsHomeKept).toBeGreaterThan(8);
  expect(Math.max(...places().map((v, i) => v.distanceTo(start[i])))).toBeLessThan(0.1);
}, 120_000);

// Home by the poses its drag kept, one pose is left of them. Dragged the other way from there, the arm was to go back from
// that one to the pose before it, which there is none of: the step threw, the page never worked the pointer's move off,
// and the arm stood still, held even once it was let go (the 42039's, 42115's and 8880's too).
it.skipIf(!existsSync(offRoader) || !existsSync('ldraw/parts')).each([[0.02], [-0.02]])("the 8466's rear arm, come home after steps of %d radian, is dragged the other way", async (step) => {
  const { mech } = await loadModel(offRoader, true);
  const kin = new Kinematics(mech, { lifted: true });
  drag(kin, mech.bodyOf[1057], step, 9);
  for (let i = 0; i < 120 && kin.springTargets(1 / 30).length && kin.settleStep(1 / 30, () => kin.atLimit() === null) > 0; i++);
  expect(kin.springsOut()).toBeLessThan(0.011);
  expect(drag(kin, mech.bodyOf[1057], -step, 9) / -step).toBeCloseTo(9, 1);
}, 120_000);

it.skipIf(!existsSync(offRoader) || !existsSync('ldraw/parts'))("the check tells its way home through kept poses from the solver's own, and leaves all as it was", async () => {
  const { mech } = await loadModel(offRoader, true);
  const kin = new Kinematics(mech, { lifted: true });
  const body = mech.bodyOf[1057];
  const { joint } = kin.parentLink(body)!;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  for (let i = 0; i < 9; i++) kin.turnJoint(joint, 0.02, () => kin.atLimit() === null);
  const out = kin.springsOut();
  const { drag } = kin;
  const before = JSON.stringify(kin.poses);
  const { left, opened, own } = kin.springsHomeAsLetGo(300, () => kin.atLimit() === null)!;
  expect(left).toBeLessThan(0.011);
  expect(opened).toBeLessThan(0.05);
  expect(own).toBeGreaterThan(5);
  expect([JSON.stringify(kin.poses) === before, kin.springsOut(), kin.drag === drag, kin.keepsPoses]).toEqual([true, out, true, true]);
}, 120_000);

const unimog = 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd';
it.skipIf(!existsSync(unimog) || !existsSync('ldraw/parts'))("the 8110's axle arm p1146 goes in steps of 0.02 radian", async () => {
  const { mech } = await loadPinsAsDrawn(unimog);
  const kin = new Kinematics(mech, { lifted: true });
  expect(drag(kin, mech.bodyOf[1146], 0.02, 2)).toBeGreaterThan(0.035);
}, 120_000);

it.skipIf(!existsSync(unimog) || !existsSync('ldraw/parts'))("the 8110's axle arm p1094, let go with its tyres left crosswise off the ground, comes home", async () => {
  const { mech, kin: loaded } = await loadPinsAsDrawn(unimog);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  // (Three steps: after one, each gone by the motion halfway through it, its tyres still stand straight.)
  expect(drag(kin, mech.bodyOf[1094], 0.02, 3)).toBeGreaterThan(0.04);
  expect(kin.standsOnItsTyres(1)).toBe(false);
  for (let i = 0; i < 120 && kin.settleStep(1 / 30, () => kin.atLimit() === null) > 0; i++);
  expect(kin.springsOut()).toBeLessThan(0.011);
  expect(kin.standsOnItsTyres(0.05)).toBe(true);
}, 120_000);

// Part of the way between two kept poses, what a gear or a crank turned far doesn't go straight from one to the
// other: the loops stood 9 LDU open on the 42124's way home and 0.49 at its end, and the 8865's steering stayed 17
// degrees off. And where the springs' own way stops after a step (p983 dragged back), the kept poses go on from there.
const buggy = 'omr/42124-1 Off-Road Buggy.mpd';
const testCar = 'models/8865-Test Car.mpd';
it.skipIf(!existsSync(buggy) || !existsSync(testCar) || !existsSync('ldraw/parts')).each([
  [buggy, 983, 1],
  [buggy, 983, -1],
  [testCar, 912, 1],
])('%s: the arm p%d dragged %d comes all the way home with its loops closed', async (file, part, way) => {
  const { mech, kin: loaded } = await loadModel(file, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const start = [...kin.jointAngles];
  drag(kin, mech.bodyOf[part], way * 0.02, 10);
  expect(kin.springsOut()).toBeGreaterThan(0.1);
  for (let i = 0; i < 120 && kin.settleStep(1 / 30, () => kin.atLimit() === null) > 0; i++) expect(kin.loopOpening().most).toBeLessThan(0.05);
  expect(kin.springsOut()).toBeLessThan(0.011);
  expect(Math.max(...kin.jointAngles.map((x, j) => Math.abs(x - start[j])))).toBeLessThan(0.001);
}, 120_000);
