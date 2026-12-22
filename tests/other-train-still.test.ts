// On a track, a train that is turned by its wheel moves no train or car that no joint links to it
// (Kinematics.otherTrainRolls). It reads the LDraw parts library, which GitHub's small run doesn't have.
import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { trainCars, uncoupled } from '../src/track.ts';

const layout = 'models/trains/Test-Switch and crossing.mpd';
it.skipIf(!existsSync(layout) || !existsSync('ldraw/parts'))("the test layout's train, uncoupled, comes round to the cars it left without moving them", async () => {
  const { parts, mech, kin } = await loadModel(layout, true);
  // Its first coupling (p69 to p170) opened, and its wheel (p74) turned away from the cars left.
  const [near, far, wheel] = [mech.bodyOf[69], mech.bodyOf[170], mech.bodyOf[74]];
  const open = uncoupled(mech, mech.joints.findIndex((j) => j.kind === 'ball' && [j.bodyA, j.bodyB].includes(near) && [j.bodyA, j.bodyB].includes(far)));
  const k = new Kinematics(open);
  k.scrub = kin.scrub;
  const joint = open.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === wheel || j.bodyB === wheel));
  k.holdWhatTheDragDoesntNeed(wheel, () => k.jointMotion(joint) !== null, joint);
  const at = (part: number) => new Vector3().setFromMatrixPosition(new Matrix4().multiplyMatrices(k.poses[mech.bodyOf[part]], parts[part].matrix));
  const car = trainCars(open);
  const left = open.riders!.map((r) => r.body).filter((b) => car(b) === car(far)).map((b) => mech.bodyOf.indexOf(b));
  expect(left.length).toBeGreaterThan(0);
  const before = left.map(at);
  // About 6,390 LDU on, where a curve ends, it nearly jams on its own rails: there its left cars once
  // slid 54 LDU in one step, and it stopped 40 LDU later, about 200 short of them.
  let turned = 0;
  Kinematics.othersKeptStill = 0;
  for (let i = 0; i < 1180; i++) turned += k.turnJoint(joint, -0.25);
  expect(turned).toBeCloseTo(-295, 6);
  expect(Kinematics.othersKeptStill).toBeGreaterThan(0); // counted, for the check's records
  left.forEach((part, i) => expect(at(part).distanceTo(before[i])).toBeLessThan(0.1));
}, 300_000);
