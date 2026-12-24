import { existsSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../../scripts/load-model.ts';
import { Kinematics } from '../../src/kinematics.ts';

// The 42099 4x4 X-treme Off-Roader, from the OMR: checked only where omr/ has been downloaded.
const file = 'omr/42099-1 4x4 X-treme Off-Roader.mpd';

describe.skipIf(!existsSync(file))('42099 4x4 X-treme Off-Roader', () => {
  // Its four drive shafts hang on nothing but a constant velocity joint's ball (52731) at each
  // end, in its differential's socket and its hub's. Tied by their turning only, the shafts
  // turned about the model's origin, 240 LDU away, as the motor drove them. Each is held at its
  // differential's end, and on its hub socket's axis at the other (decision 74).
  it("the front motor turns each front drive shaft with both its balls in their sockets", async () => {
    const { parts, mech, kin } = await loadModel(file, true);
    expect(parts[878].name).toBe('42099 - 18575.dat');
    const joint = kin.parentLink(mech.bodyOf[878])!.joint;
    const hanging = kin.couplings.flatMap((c, i) => (c.hangs ? [i] : []));
    expect(hanging.length).toBe(8);
    expect(hanging.filter((i) => kin.couplings[i].hangs === 'point').length).toBe(4);
    const motion = kin.jointMotion(joint)!;
    expect(motion).not.toBeNull();
    let turning = 0;
    for (const i of hanging) {
      const c = mech.couplings[i];
      const shaft = kin.pointVelocity(motion, c.bodyA, c.center);
      const socket = kin.pointVelocity(motion, c.bodyB, c.center);
      const axis = c.axisB.clone().normalize();
      const off = shaft.clone().sub(socket);
      // Held at its place: no motion against the socket. On the axis: none across it.
      const across = kin.couplings[i].hangs === 'point' ? off.length() : off.clone().addScaledVector(axis, -off.dot(axis)).length();
      expect(across).toBeLessThan(1e-6);
      turning = Math.max(turning, new Vector3(motion[6 * c.bodyA], motion[6 * c.bodyA + 1], motion[6 * c.bodyA + 2]).length());
    }
    expect(turning).toBeGreaterThan(0.1);
  }, 120000);

  // Each front hub's bearing (46490c02) has two balls, above and below its middle, held by the two
  // suspension arms (57515; booklet pages 31 and 32, steps 48 and 51), and two links besides.
  // Without the balls in its data, it hung on the links and its drive shaft alone, and swung.
  it('each front hub turns on its two suspension arms, one above the other', async () => {
    const { parts, mech } = await loadModel(file, true);
    const hubs = parts.flatMap((p, i) => (p.name === '42099 - 46490c02.dat' ? [i] : []));
    expect(hubs.length).toBe(4);
    const front = hubs.filter((i) => parts[i].matrix.elements[14] < 0);
    expect(front.length).toBe(2);
    for (const hub of front) {
      const arms = mech.connections.filter((c) => c.kind === 'ball' && c.male === hub && parts[c.female].name === '57515.dat');
      expect(arms.length).toBe(2);
      expect(Math.abs(Math.abs(arms[0].from.y - arms[1].from.y) - 80)).toBeLessThan(0.1);
      expect(Math.hypot(arms[0].from.x - arms[1].from.x, arms[0].from.z - arms[1].from.z)).toBeLessThan(2);
      const joined = new Set(arms.map((c) => mech.bodyOf[c.female]));
      expect(mech.joints.filter((j) => j.kind === 'ball' && [j.bodyA, j.bodyB].includes(mech.bodyOf[hub]) && (joined.has(j.bodyA) || joined.has(j.bodyB))).length).toBe(2);
    }
  }, 120000);

  // Its body rocks on its front axle's lengthwise hinge, and doesn't steer (see Kinematics.rocks). Counted
  // as steering, it had the rear wheels' shafts held in a roll by a front wheel, which then steered the car.
  it.each([0, 0.25])('rolls by a front wheel both ways, steered %s, and keeps its steering', async (steer) => {
    const { mech, kin: loaded } = await loadModel(file, true);
    for (const way of [1, -1]) {
      const kin = new Kinematics(mech, { lifted: false });
      kin.scrub = loaded.scrub;
      const turn = (part: number, angle: number) => {
        const body = mech.bodyOf[part];
        const joint = kin.parentLink(body)!.joint;
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
        let went = 0;
        while (Math.abs(angle - went) > 1e-9) {
          const step = kin.turnJoint(joint, Math.sign(angle) * Math.min(0.05, Math.abs(angle - went)));
          went += step;
          if (step === 0) break;
        }
        kin.letGoAfterDrag();
        return went;
      };
      const hubs = () => [565, 577].map((p) => {
        const against = new Matrix4().extractRotation(kin.poses[0]).invert().multiply(new Matrix4().extractRotation(kin.poses[mech.bodyOf[p]]));
        const q = new Quaternion().setFromRotationMatrix(against);
        return 2 * Math.atan2(q.y, q.w);
      });
      if (steer) expect(turn(1096, steer)).toBeCloseTo(steer, 6);
      const before = hubs();
      if (steer) expect(Math.abs(before[0])).toBeGreaterThan(0.08);
      expect(Math.abs(turn(1862, 2 * way))).toBeCloseTo(2, 6);
      hubs().forEach((h, i) => expect(Math.abs(h - before[i])).toBeLessThan(1e-3));
    }
  }, 240000);
});
