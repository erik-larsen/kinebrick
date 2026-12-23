import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// Each wheel of the 8880 Super Car hangs on two pairs of parallel beams and two shock absorbers. A little
// way into their travel the doubled links, each read a hair off true, tied a wheel altogether, and the car
// came to rest with one spring up to 1.3 LDU out (see LOCKED_CUT in src/kinematics.ts).
const model = 'omr/8880-1 Super Car.mpd';
it.skipIf(!existsSync(model)).each([[105, 0.02], [121, 0.1], [546, -0.02]])("the 8880's suspension arm p%i, moved %f and let go, comes home on its springs", async (part, by) => {
  const { mech, kin: loaded } = await loadModel(model, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const springs = mech.joints.flatMap((j, i) => (j.spring && j.kind === 'slide' ? [i] : []));
  const start = springs.map((j) => kin.slideOffset(j));
  const out = () => Math.max(...springs.map((j, i) => Math.abs(kin.slideOffset(j) - start[i])));
  const body = mech.bodyOf[part];
  const joint = kin.parentLink(body)!.joint;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  for (let went = 0; Math.abs(went) < Math.abs(by) - 1e-9; ) {
    const step = kin.turnJoint(joint, Math.sign(by) * 0.02);
    if (!step) break;
    went += step;
  }
  kin.letGoAfterDrag();
  expect(out()).toBeGreaterThan(1);
  for (let n = 0; n < 60; n++) if (!kin.settleStep(1 / 30, () => kin.atLimit() === null)) break;
  expect(out()).toBeLessThan(0.03);
}, 120_000);
