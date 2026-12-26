// A train that takes a curve on play turns no track under it (see Kinematics.motionPastLock). It reads
// the LDraw parts library, which GitHub's small run doesn't have.
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const layout = 'models/trains/7740-Inter-City Passenger Train.mpd';
it.skipIf(!existsSync(layout) || !existsSync('ldraw/parts'))("the 7740's track stands still as its train is turned by a wheel into a curve", async () => {
  const { mech, kin } = await loadModel(layout, true);
  const wheel = mech.bodyOf[757];
  const joint = kin.parentLink(wheel)!.joint;
  const before = kin.poses[0].clone();
  kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
  // After 23 steps one goes on play where those before it were exact. With the coarser cut taken there, the track had
  // turned by 71 steps.
  let turned = 0;
  for (let i = 0; i < 120; i++) turned += kin.turnJoint(joint, 0.25);
  expect(turned).toBeCloseTo(30, 6);
  kin.poses[0].elements.forEach((x, k) => expect(x).toBeCloseTo(before.elements[k], 9));
}, 60_000);
