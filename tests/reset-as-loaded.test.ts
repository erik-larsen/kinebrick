import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A reset is as from loading: nothing a drag left with the solver changes the next one. The 42063's front
// wheel (function 3), turned 1.5 radians, took the free parts' choice its last turn had left (see
// lastFreeChoice) and put the motorcycle 0.40 LDU from where the first turn had.
const bike = 'omr/42063-1 BMW R 1200 GS Adventure.mpd';
it.skipIf(!existsSync(bike))("the 42063's front wheel, turned after a reset, goes where it went first", async () => {
  const { mech, parts, kin: loaded } = await loadModel(bike, true);
  const kin = new Kinematics(mech);
  kin.scrub = loaded.scrub;
  const body = kin.whole(mech.bodyOf[386]);
  const joint = kin.parentLink(body)!.joint;
  const turned = () => {
    kin.reset();
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    const step = Math.PI / 90;
    for (let went = 0; went < 1.5 - 1e-9; went += step) {
      const by = Math.min(step, 1.5 - went);
      expect(kin.turnJoint(joint, by, undefined, step + 1e-9)).toBeCloseTo(by, 9);
    }
    kin.letGoAfterDrag();
    return parts.map((p, i) => new Vector3().setFromMatrixPosition(p.matrix).applyMatrix4(kin.poses[mech.bodyOf[i]]));
  };
  const first = turned();
  for (let k = 0; k < 2; k++) {
    const again = turned();
    expect(Math.max(...again.map((at, i) => at.distanceTo(first[i])))).toBeLessThan(1e-6);
  }
}, 300_000);
