import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A dead point is told by the joints' rates growing from one step to the next (DEAD_POINT_RATE in src/kinematics.ts). A drag that
// begins where another ended holds other parts, so its first step is another motion, and is not held against that one's last step.
it.skipIf(!existsSync('ldraw/parts') || !existsSync('omr'))("the 42022 Hot Rod's steering, turned one way and back and let go, turns the other way", async () => {
  const { mech, kin: read } = await loadModel('omr/42022-1 Hot Rod.mpd', true);
  const kin = new Kinematics(mech, {});
  kin.scrub = read.scrub;
  const body = mech.bodyOf[177];
  const { joint } = kin.parentLink(body)!;
  const pull = (...steps: number[]) => {
    kin.letGoAfterDrag();
    kin.drag.turning = { joint, grabbed: body };
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    return steps.map((step) => kin.turnJoint(joint, step, () => true));
  };
  pull(0.0267, 0.0133, -0.0267, -0.0133);
  expect(pull(-0.0267, -0.0267).map((went) => went.toFixed(4))).toEqual(['-0.0267', '-0.0267']);
}, 60_000);
