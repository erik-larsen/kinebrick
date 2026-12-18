import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A drag that rolls the model holds the steering's input still (Kinematics.steeringInput, the
// orchestrator's ruling of 2026-12-18): the 8849 Tractor's front axle rocks on its steering shaft, and
// a roll took the shaft round with the axle, which steered the tractor back. Needs the library in
// ldraw/ and the models in omr/.
const tractor = 'models/8849-Tractor.mpd';
const ready = existsSync('ldraw/parts');

const drag = (kin: Kinematics, part: number, by: number, steps: number) => {
  const body = kin.mech.bodyOf[part];
  const link = kin.parentLink(body)!;
  kin.drag.turning = { grabbed: body, joint: link.joint };
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
  let went = 0;
  for (let k = 0; k < steps; k++) went += kin.turnJoint(link.joint, by, () => true);
  kin.letGoAfterDrag();
  return went;
};

describe('a roll keeps the steering', () => {
  it.skipIf(!ready || !existsSync(tractor))('the 8849 Tractor, steered 1.5 and rolled 150 steps of a rear wheel, keeps its steering', async () => {
    const { mech } = await loadModel(tractor, true);
    const kin = new Kinematics(mech, { lifted: false });
    const steer = kin.parentLink(mech.bodyOf[66])!.joint;
    expect(drag(kin, 66, 0.1, 15)).toBeCloseTo(1.5, 6);
    const set = kin.jointAngles[steer];
    expect(drag(kin, 259, 0.105, 150)).toBeCloseTo(15.75, 3);
    expect(Math.abs(kin.jointAngles[steer] - set)).toBeLessThan(0.01);
  });
});
