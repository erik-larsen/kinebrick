import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// Two wheels worked together across one differential are turned by their drive (Kinematics.togetherAcross,
// casingRate): the 8448 Super Car's rear wheels, turned at one rate, steered it back in a corner (90
// degrees of steering to 45.4); by the differential's drive, the car rolls on as steered and comes back.
// Needs the library in ldraw/.
const car = 'models/8448-Super Car.mpd';
const ready = existsSync('ldraw/parts') && existsSync(car);
const deg = Math.PI / 180;

describe('wheels together across a differential', () => {
  it.skipIf(!ready)("the 8448's rear wheels are turned by their differential's drive: straight ahead each turns the amount asked", async () => {
    const { mech } = await loadModel(car, false);
    const kin = new Kinematics(mech, { lifted: true });
    const [w1, w2] = [mech.bodyOf[478], mech.bodyOf[481]];
    const drive = kin.togetherAcross(w1, [w1, w2])!;
    expect(drive).toBe(mech.bodyOf[31]);
    const r = kin.casingRate(w1, w2, drive)!;
    expect(Math.abs(r)).toBeCloseTo(1.5, 3);
    // Not with one of them held still: their sum would turn at half the rate, dragging the held wheel
    // (the 42000's function 2, whose list once held the other rear wheel).
    kin.toggleFreeze(w2);
    expect(kin.togetherAcross(w1, [w1, w2])).toBeNull();
    kin.toggleFreeze(w2);
    const joint = kin.parentLink(drive)!.joint;
    const wheel = kin.parentLink(w1)!.joint;
    const before = kin.jointAngles[wheel];
    kin.drag.turning = { grabbed: drive, joint };
    kin.holdWhatTheDragDoesntNeed(drive, () => kin.jointMotion(joint) !== null, joint);
    for (let k = 0; k < 10; k++) kin.turnJoint(joint, 0.1 * r);
    kin.letGoAfterDrag();
    expect(kin.jointAngles[wheel] - before).toBeCloseTo(1, 3);
  }, 120_000);
  it.skipIf(!ready).each([90, 150, 196])('the 8448 steered %s degrees, rolled out and back by its rear differential, keeps its steering', async (steered) => {
    const { mech, parts } = await loadModel(car, false);
    const kin = new Kinematics(mech, { lifted: false });
    const sb = mech.bodyOf[436];
    const sj = kin.parentLink(sb)!.joint;
    kin.drag.turning = { grabbed: sb, joint: sj };
    kin.holdWhatTheDragDoesntNeed(sb, () => kin.jointMotion(sj) !== null, sj);
    for (let a = 0; a < steered - 1e-9; a += 6) kin.turnJoint(sj, Math.min(6, steered - a) * deg, () => true);
    kin.letGoAfterDrag();
    const set = kin.jointAngles[sj];
    const [w1, w2] = [mech.bodyOf[478], mech.bodyOf[481]];
    const drive = kin.togetherAcross(w1, [w1, w2])!;
    const joint = kin.parentLink(drive)!.joint;
    const where = () => new Vector3().setFromMatrixPosition(parts[0].matrix.clone().premultiply(kin.poses[mech.bodyOf[0]]));
    const start = where();
    let out = 0;
    for (const way of [1, -1]) {
      const hold = () => {
        kin.drag.turning = { grabbed: drive, joint };
        kin.holdWhatTheDragDoesntNeed(drive, () => kin.jointMotion(joint) !== null, joint);
      };
      hold();
      let went = 0;
      for (let f = 0; f < 40; f++) {
        let t = kin.turnJoint(joint, way * 6 * deg, () => true);
        if (Math.abs(t) < 6 * deg - 1e-9) {
          hold();
          t += kin.turnJoint(joint, way * 6 * deg - t, () => true);
        }
        went += Math.abs(t);
      }
      kin.letGoAfterDrag();
      expect(went).toBeCloseTo(240 * deg, 6);
      if (way === 1) out = where().distanceTo(start);
    }
    expect(out).toBeGreaterThan(250);
    expect(where().distanceTo(start)).toBeLessThan(0.5);
    expect(Math.abs(kin.jointAngles[sj] - set)).toBeLessThan(0.01);
  }, 300_000);
});
