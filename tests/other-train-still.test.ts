// On a track, a train that is turned by its wheel moves no train or car that no joint links to it
// (Kinematics.otherTrainRolls). It reads the LDraw parts library, which GitHub's small run doesn't have.
import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { trainCars, uncoupled } from '../src/track.ts';

const layout = 'models/trains/Test-Switch and crossing.mpd';
it.skipIf(!existsSync(layout) || !existsSync('ldraw/parts'))("the test layout's train, uncoupled, comes round to the cars it left without moving them", async () => {
  const { parts, mech, kin } = await loadModel(layout, true);
  // Its first coupling (p69 to p170) opened, and its wheel (p74) turned away from the cars left.
  const [near, far, wheel] = [mech.bodyOf[69], mech.bodyOf[170], mech.bodyOf[74]];
  const open = uncoupled(mech, mech.joints.findIndex((j) => j.kind === 'ball' && [j.bodyA, j.bodyB].includes(near) && [j.bodyA, j.bodyB].includes(far)));
  const joint = open.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === wheel || j.bodyB === wheel));
  const car = trainCars(open);
  const left = open.riders!.map((r) => r.body).filter((b) => car(b) === car(far)).map((b) => mech.bodyOf.indexOf(b));
  expect(left.length).toBeGreaterThan(0);
  // Turned `steps` steps of `turn`, it goes the whole way, and the cars it left stand where they stood.
  const goes = (steps: number, turn: number) => {
    const k = new Kinematics(open);
    k.scrub = kin.scrub;
    k.holdWhatTheDragDoesntNeed(wheel, () => k.jointMotion(joint) !== null, joint);
    const at = (part: number) => new Vector3().setFromMatrixPosition(new Matrix4().multiplyMatrices(k.poses[mech.bodyOf[part]], parts[part].matrix));
    const before = left.map(at);
    let turned = 0;
    Kinematics.othersKeptStill = 0;
    for (let i = 0; i < steps; i++) turned += k.turnJoint(joint, turn);
    expect(turned).toBeCloseTo(steps * turn, 6);
    left.forEach((part, i) => expect(at(part).distanceTo(before[i])).toBeLessThan(0.1));
  };
  // Round to the cars it left. (While one of a coupling's two holders was fixed, it nearly jammed on its
  // own rails about 6,390 LDU on, where a curve ends: there its left cars once slid 54 LDU in one step,
  // and it stopped 40 LDU later, about 200 short of them. With both free it doesn't come so near a jam.)
  goes(1180, -0.25);
  // The other way (nothing here stops it at the cars), about 1,430 LDU on, the train loses its exact motion for a
  // step. A coarser cut finds one that leaves the cars alone (see motionPastLock). Without it a motion that rolls
  // them is found, and another chosen: the count, for the check's records, says the rule still acts.
  // That was where all of the drag was taken again from its start: from a place on its way (see beginLater) the train comes
  // by with no such motion, and stands where it did. So the last turn here takes all of it again, as before.
  goes(330, 0.25);
  const pastLock = vi.spyOn(Kinematics.prototype as unknown as { motionPastLock: () => null }, 'motionPastLock').mockReturnValue(null);
  const beginLater = vi.spyOn(Kinematics.prototype as unknown as { beginLater: () => void }, 'beginLater').mockImplementation(() => {});
  try {
    goes(330, 0.25);
    expect(pastLock).toHaveBeenCalled();
    expect(Kinematics.othersKeptStill).toBeGreaterThan(0);
  } finally {
    pastLock.mockRestore();
    beginLater.mockRestore();
  }
}, 300_000);
