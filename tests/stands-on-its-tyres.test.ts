// A model set down with a wheel it stands on raised off the ground does not stand: the 851 Tractor's
// harrow has two small wheels of its own, which its hitch raises. The solver still counts them as on
// the ground, and the first step after would tip the whole tractor to bring them down.
import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const FILE = 'omr/851-1 Tractor.mpd'; // not packed with the site: skipped where omr/ is not there
const LEVER = 232; // beside the seat: raises the hitch

test.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))('the 851 does not stand once its harrow is raised', async () => {
  const { mech } = await loadModel(FILE, true);
  const asBuilt = new Kinematics(mech);
  expect(asBuilt.standsOnItsTyres(4)).toBe(true);
  const inHand = new Kinematics(mech, { lifted: true });
  const lever = inHand.parentLink(mech.bodyOf[LEVER])!;
  for (let i = 0; i < 40; i++) inHand.turnJoint(lever.joint, 0.01, () => true);
  const setDown = new Kinematics(mech);
  setDown.poseAs(inHand.poses, inHand.jointAngles);
  expect(Math.abs(inHand.jointAngles[lever.joint])).toBeGreaterThan(0.3);
  expect(setDown.standsOnItsTyres(4)).toBe(false);
  // The step that showed it: the wheel turned 0.02, and the frame's nose came up.
  const before = setDown.poses[0].elements[6];
  setDown.turnJoint(0, 0.02, () => true);
  expect(Math.abs(setDown.poses[0].elements[6] - before)).toBeGreaterThan(0.05);
});
