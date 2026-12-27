import { existsSync } from 'node:fs';
import { Matrix4, Quaternion } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// The 42069's four track frames hang on their drive wheels' shafts, and nothing says how they hang but their
// weight. The two rear ones, lifted, went a third of the way round with their wheels, till they met the
// chassis: a pin in each, read as turning on the shaft, was weighed as going round with it (see
// Kinematics.levelGroups).
const ADVENTURE = 'omr/42069-1 Extreme Adventure.mpd';
const FRAMES = [1799, 1834, 1394, 1414];

describe.skipIf(!existsSync(ADVENTURE) || !existsSync('ldraw/parts'))("a track's frame hangs level as its drive wheel turns (the 42069)", () => {
  let mech: Awaited<ReturnType<typeof loadModel>>['mech'];
  beforeAll(async () => {
    mech = (await loadModel(ADVENTURE, true)).mech;
  }, 120_000);

  for (const lifted of [true, false]) {
    for (const part of [1490, 1492]) {
      it(`${lifted ? 'lifted' : 'on the ground'}, the rear wheel p${part} turned a radian`, () => {
        const kin = new Kinematics(mech, { lifted });
        const wheel = mech.bodyOf[part];
        const { joint } = kin.parentLink(wheel)!;
        kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
        // How far a body has turned against the chassis, in radians.
        const turned = (body: number) => {
          const q = new Quaternion().setFromRotationMatrix(new Matrix4().copy(kin.poses[0]).invert().multiply(kin.poses[body]));
          return 2 * Math.atan2(Math.hypot(q.x, q.y, q.z), Math.abs(q.w));
        };
        let went = 0;
        for (let i = 0; i < 10; i++) went += kin.turnJoint(joint, 0.1);
        expect(went).toBeCloseTo(1, 6);
        expect(turned(wheel)).toBeCloseTo(1, 2);
        for (const frame of FRAMES) expect(turned(mech.bodyOf[frame]), `p${frame}`).toBeLessThan(0.01);
      }, 60_000);
    }
  }
});
