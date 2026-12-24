import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A step on play moves only what it must (see closeQuietly and playMotion). The 9395 Pick-Up Tow
// Truck's gear lever turns only on play. Setting it used to move every other body by up to 0.002 LDU,
// and the winch's gear (p542) then turned or not by the last digits: at 10 of 14 step sizes it stopped
// within 0.6 radians, and at the other four the truck jumped 17 to 50 LDU on its way.
const truck = 'omr/9395-1 Pick-Up Tow Truck.mpd';
describe.skipIf(!existsSync(truck))("the 9395's winch, once its gear lever is set", () => {
  let model: ReturnType<typeof loadModel> | undefined;
  const setUp = async () => {
    const { parts, mech, kin: loaded } = await (model ??= loadModel(truck, true));
    const kin = new Kinematics(mech);
    kin.scrub = loaded.scrub;
    const hold = (part: number) => {
      const body = mech.bodyOf[part];
      const joint = kin.parentLink(body)!.joint;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      return joint;
    };
    const places = () => parts.map((p, i) => new Vector3().setFromMatrixPosition(p.matrix).applyMatrix4(kin.poses[mech.bodyOf[i]]));
    const start = places();
    const lever = hold(612);
    for (let i = 0; i < 6; i++) kin.turnJoint(lever, 0.05);
    kin.letGoAfterDrag();
    return { kin, places, start, winch: hold(542) };
  };
  const moved = (a: Vector3[], b: Vector3[]) => a.map((x, i) => x.distanceTo(b[i]));

  it('the lever moves its own few parts, and no other', async () => {
    const { places, start } = await setUp();
    const far = moved(places(), start);
    expect(Math.max(...far)).toBeGreaterThan(5);
    expect(far.filter((d) => d > 1e-6 && d < 0.5)).toEqual([]);
  }, 300_000);

  for (const [step, steps] of [[0.02, 20], [0.05, 12], [-0.05, 32]]) {
    it(`the winch turns ${steps} steps of ${step} and comes home, the truck still`, async () => {
      const { kin, places, winch } = await setUp();
      const start = places();
      let went = 0;
      for (let i = 0; i < steps; i++) went += kin.turnJoint(winch, step);
      expect(went).toBeCloseTo(steps * step, 6);
      const frame = new Vector3().setFromMatrixPosition(kin.poses[0]);
      expect(frame.length()).toBeLessThan(0.01);
      for (let i = 0; i < steps; i++) went += kin.turnJoint(winch, -step);
      expect(went).toBeCloseTo(0, 6);
      expect(Math.max(...moved(places(), start))).toBeLessThan(0.01);
    }, 300_000);
  }
});

// Only in a motion that is play (see QUIET_PLAY). The 8865 Test Car's rear arm (part p27), pushed up
// past where it goes, has one that opens the loops by 17,470 LDU for each radian: with the still bodies
// left out of it, the next step flipped two springs from 1.7 LDU one way to 3.5 the other, and they stayed.
const testCar = 'omr/8865-1 Test Car.mpd';
it.skipIf(!existsSync(testCar))("the 8865's rear arm, pushed past its end and let go, comes home on its springs", async () => {
  const { mech, kin: loaded } = await loadModel(testCar, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const springs = mech.joints.flatMap((j, i) => (j.spring && j.kind === 'slide' ? [i] : []));
  const lengths = () => springs.map((j) => kin.slideOffset(j));
  const start = lengths();
  const out = () => Math.max(...lengths().map((x, i) => Math.abs(x - start[i])));
  const body = mech.bodyOf[27];
  const joint = kin.parentLink(body)!.joint;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  for (let i = 0; i < 10; i++) if (!kin.turnJoint(joint, 0.02)) break;
  kin.letGoAfterDrag();
  expect(out()).toBeGreaterThan(1);
  for (let n = 0; n < 300; n++) if (!kin.settleStep(1 / 30, () => kin.atLimit() === null)) break;
  expect(out()).toBeLessThan(0.05);
}, 120_000);
