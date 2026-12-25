import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A fork whose axle also turns freely in the frame is held in a roll as other steering is (see
// Kinematics.steeringOnShafts). Its bars steered 20 degrees with the bike lifted, then set down, the 8838 Shock
// Cycle swung them to 175 degrees in one turn of its rear wheel, and the 8810 Cafe Racer to 177. A trailer on
// its king pin turns on a shaft so too, but must follow. Needs ldraw/ and omr/.
const deg = Math.PI / 180;
const bikes = [
  { name: 'the 8838 Shock Cycle', file: 'omr/8838-1 Shock Cycle.mpd', bars: 109, wheels: [171, 220] },
  { name: 'the 8810 Cafe Racer', file: 'omr/8810-1 Cafe Racer.mpd', bars: 51, wheels: [26, 53] },
  { name: 'the 8826 ATX Sport Cycle', file: 'omr/8826-1 ATX Sport Cycle.mpd', bars: 76, wheels: [87, 85] },
];
const trailer = 'omr/42078-1 Mack Anthem.mpd';

const turn = (kin: Kinematics, part: number, by: number, step: number) => {
  const body = kin.whole(kin.mech.bodyOf[part]);
  const { joint } = kin.parentLink(body)!;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  let went = 0;
  while (Math.abs(went) < Math.abs(by) - 1e-9) {
    const ask = Math.sign(by) * Math.min(step, Math.abs(by) - Math.abs(went));
    const got = kin.turnJoint(joint, ask);
    went += got;
    if (Math.abs(got - ask) > 1e-9) break;
  }
  kin.letGoAfterDrag();
  return went;
};

describe('a roll holds a fork on a loose shaft', () => {
  for (const { name, file, bars, wheels } of bikes) {
    it.skipIf(!existsSync('ldraw/parts') || !existsSync(file))(`${name}, steered 20 degrees, keeps its bars there as either wheel turns, and they still steer it on the ground`, async () => {
      const { mech } = await loadModel(file, true);
      const angle = (kin: Kinematics) => {
        const m = kin.poses[0].clone().invert().multiply(kin.poses[mech.bodyOf[bars]]).elements;
        return Math.acos(Math.max(-1, Math.min(1, (m[0] + m[5] + m[10] - 1) / 2))) / deg;
      };
      const up = new Kinematics(mech, { lifted: true });
      turn(up, bars, 20 * deg, 0.05);
      expect(angle(up)).toBeCloseTo(20, 3);
      const setDown = () => {
        const kin = new Kinematics(mech, { lifted: false });
        kin.poseAs(up.poses, up.jointAngles);
        return kin;
      };
      expect(setDown().steeringOnShafts()).toEqual([mech.bodyOf[bars]]);
      for (const wheel of wheels)
        for (const way of [1, -1]) {
          const kin = setDown();
          expect(turn(kin, wheel, way * 2 * Math.PI, 0.1)).toBeCloseTo(way * 2 * Math.PI, 6);
          expect(angle(kin)).toBeCloseTo(20, 3);
          expect(kin.loopOpening().most).toBeLessThan(1e-6);
        }
      const kin = setDown();
      turn(kin, bars, -10 * deg, 0.05);
      expect(angle(kin)).toBeCloseTo(10, 3);
    });
  }

  it.skipIf(!existsSync('ldraw/parts') || !existsSync(trailer))("the 42078 Mack Anthem's trailer is no fork, and stays free to follow", async () => {
    const { mech } = await loadModel(trailer, true);
    expect(new Kinematics(mech, { lifted: false }).steeringOnShafts()).toEqual([]);
  });
});
