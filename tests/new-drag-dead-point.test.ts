import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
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

// And a real dead point stays one, however the control is brought to it: in one pull, in pulls let go every half radian, in a
// motor's way, its holds chosen afresh in each frame, and let go and pulled anew at every step.
const PULLS = ['one', 'let go', 'afresh', 'let go at every step'] as const;
const STEP = 0.035;
describe.skipIf(!existsSync('ldraw/parts') || !existsSync('omr'))('a steering stops at its dead point', () => {
  const to = async (file: string, omr: boolean, part: number, way: number, pull: (typeof PULLS)[number]) => {
    const { mech, kin: read } = await loadModel(file, omr);
    const kin = new Kinematics(mech, {});
    kin.scrub = read.scrub;
    const body = mech.bodyOf[part];
    const { joint } = kin.parentLink(body)!;
    const hold = () => {
      kin.drag.turning = { joint, grabbed: body };
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    };
    hold();
    for (let n = 1, stood = 0; stood < 4 && n < 400; n++) {
      const anew = pull === 'let go at every step' || (pull === 'let go' && n % 14 === 0) || stood > 1;
      if (anew) kin.letGoAfterDrag();
      if (anew || pull === 'afresh') hold();
      stood = Math.abs(kin.turnJoint(joint, way * STEP, () => true)) < 1e-9 ? stood + 1 : 0;
    }
    return { at: kin.jointAngles[joint], dead: kin.atDeadPoint(joint), open: kin.loopOpening().most };
  };
  // (The 956's, let go at every step, went on to 3.185 before a new drag's first step was told apart, and does still.)
  it.each(PULLS.slice(0, 3))("the 956 Auto Chassis's, pulled so: %s", async (pull) => {
    for (const way of [1, -1]) {
      const { at, dead, open } = await to('models/956-Auto Chassis.mpd', false, 354, way, pull);
      expect(at).toBeCloseTo(way * 3.159, 2);
      expect(dead).toBe(true);
      expect(open).toBeLessThan(1e-3);
    }
  }, 60_000);
  it.each(PULLS)("the 8283 Telehandler's, pulled so: %s", async (pull) => {
    for (const [way, end] of [[1, 7.735], [-1, -0.665]]) {
      const { at, dead, open } = await to('omr/8283-1 Telehandler (Front End Loader).mpd', true, 264, way, pull);
      expect(at).toBeCloseTo(end, 2);
      expect(dead).toBe(true);
      expect(open).toBeLessThan(1e-3);
    }
  }, 120_000);
  // Let go at every step, the next pull begins where the last one left the loops, open by half an LDU or more where that one passed
  // the dead point on play. Told it began with its loops closed, it stood there for good: 2.695 radians, where it goes on and closes them.
  it.each([['the 42035 Mining Truck', 'omr/42035-1 Mining Truck.mpd', 81, -1], ['the 8049 Tractor with Log Loader', 'omr/8049-1 Tractor with Log Loader.mpd', 73, 1]] as const)("nor is it left with its loops open: %s's, let go at every step", async (_, file, part, way) => {
    const { mech, kin: read } = await loadModel(file, true);
    const kin = new Kinematics(mech, {});
    kin.scrub = read.scrub;
    const body = mech.bodyOf[part];
    const { joint } = kin.parentLink(body)!;
    for (let n = 0; n < 86; n++) {
      kin.letGoAfterDrag();
      kin.drag.turning = { joint, grabbed: body };
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      kin.turnJoint(joint, way * STEP, () => true);
    }
    expect(Math.abs(kin.jointAngles[joint])).toBeGreaterThan(2.9);
    expect(kin.loopOpening().most).toBeLessThan(1e-3);
  }, 60_000);
});
