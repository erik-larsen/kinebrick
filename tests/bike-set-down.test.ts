import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A model on two tyres is set back down on both after a step, as one on more is (see Kinematics.settleOnTwo).
// With the 8838 Shock Cycle's bars turned 68.7 degrees while lifted, its raked fork held its front tyre 3.58 LDU
// lower: set down and rolled, the tyre stayed in the ground, and the bike leaned over by up to 3 degrees in two
// turns of its wheel, until its stand touched. Needs ldraw/ and omr/.
const file = 'omr/8838-1 Shock Cycle.mpd';
const [BARS, REAR] = [109, 171];
const deg = Math.PI / 180;

describe('a bike is set down on both its tyres', () => {
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(file))("the 8838's front tyre stands on the ground with its bars far over, and the bike does not lean", async () => {
    const { mech } = await loadModel(file, true);
    const turn = (kin: Kinematics, part: number, by: number, step: number) => {
      const body = kin.whole(mech.bodyOf[part]);
      const { joint } = kin.parentLink(body)!;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      let went = 0;
      while (Math.abs(went) < Math.abs(by) - 1e-9) {
        const got = kin.turnJoint(joint, Math.sign(by) * Math.min(step, Math.abs(by) - Math.abs(went)));
        if (!got) break;
        went += got;
      }
      kin.letGoAfterDrag();
      return went;
    };
    const off = (kin: Kinematics) => Math.max(...kin.contactTreads.map((i) => Math.abs(kin.groundY! - kin.contactPoint(i)!.y)));
    // How far the frame leans to either side: how far its own crosswise axis (the wheels', as built) points up or down.
    const AXIS = Math.abs(mech.treads[0].axis.x) > 0.9 ? 1 : 9;
    const lean = (kin: Kinematics) => Math.abs(Math.asin(kin.poses[0].elements[AXIS])) / deg;
    const stood = new Kinematics(mech, { lifted: false });
    const up = new Kinematics(mech, { lifted: true });
    up.poseAs(stood.poses, stood.jointAngles);
    turn(up, BARS, 68.7 * deg, 0.05);
    for (const way of [1, -1]) {
      const kin = new Kinematics(mech, { lifted: false });
      kin.poseAs(up.poses, up.jointAngles);
      expect(off(kin)).toBeGreaterThan(3);
      expect(turn(kin, REAR, way * 4 * Math.PI, 0.1)).toBeCloseTo(way * 4 * Math.PI, 6);
      expect(off(kin)).toBeLessThan(1e-4);
      expect(lean(kin)).toBeLessThan(0.1);
      expect(kin.loopOpening().most).toBeLessThan(1e-6);
    }
  });
});
