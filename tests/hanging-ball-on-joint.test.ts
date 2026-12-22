// A drive shaft with a universal joint at one end and, at the other, a grooved ball tied to its socket
// by its turning only: the ball is held on the socket's axis (Kinematics.hangingBalls). Free, the 8880
// Super Car's half shaft stayed behind as its wheel went down, and the suspension ran into it.
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const ARM = 105; // the front left suspension arm
const BALL = 399; // the ball at the wheel's end of the half shaft

describe('the 8880, its front left suspension arm turned', async () => {
  const { mech } = await loadModel('models/8880-Super Car.mpd', true);
  const kin = new Kinematics(mech, { lifted: true });
  const k = mech.couplings.findIndex((c) => c.turningOnly && [c.bodyA, c.bodyB].includes(mech.bodyOf[BALL]));

  it('holds the ball at the free end, on its socket\'s axis', () => {
    expect(kin.couplings[k].hangs).toBe('axis');
  });

  it('takes the ball down with the hub, and back', () => {
    const { bodyA, bodyB, center, axisB } = mech.couplings[k];
    const across = () => {
      const [ball, socket] = [bodyA, bodyB].map((b) => center.clone().applyMatrix4(kin.poses[b]));
      const axis = axisB.clone().transformDirection(kin.poses[bodyB]);
      const d = ball.sub(socket);
      return d.addScaledVector(axis, -d.dot(axis)).length();
    };
    const height = () => center.clone().applyMatrix4(kin.poses[bodyA]).y;
    const built = height();
    const arm = mech.bodyOf[ARM];
    const { joint } = kin.parentLink(arm)!;
    kin.holdWhatTheDragDoesntNeed(arm, () => kin.jointMotion(joint, false) !== null, joint);
    for (let i = 0; i < 10; i++) kin.turnJoint(joint, -0.005, () => true);
    expect(height() - built).toBeGreaterThan(4); // LDraw's y points down
    expect(across()).toBeLessThan(0.01);
    for (let i = 0; i < 10; i++) kin.turnJoint(joint, 0.005, () => true);
    expect(Math.abs(height() - built)).toBeLessThan(0.05);
  });
});

describe('the 8880\'s other joints', () => {
  it('are left as they were: only its four half shafts have such an end', async () => {
    const { mech } = await loadModel('models/8880-Super Car.mpd', true);
    expect(new Kinematics(mech, { lifted: true }).couplings.filter((c) => c.hangs).length).toBe(4);
  });
});
