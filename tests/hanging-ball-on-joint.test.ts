// A drive shaft with a universal joint at one end and, at the other, a grooved ball tied to its socket
// by its turning only: the ball is held on the socket's axis (Kinematics.hangingBalls). Free, the 8880
// Super Car's half shaft stayed behind as its wheel went down, and the suspension ran into it.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { Coupling, Joint, Mechanism } from '../src/mechanism.ts';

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

// Made by hand, all on the x axis: a hub at x -100 and one at 100, each turning in the frame, and one or
// two shafts between them. A ball ties turning only; a universal joint holds its middle.
describe('a shaft between two hubs', () => {
  const at = (x: number) => new Vector3(x, 0, 0);
  const along = at(1);
  const hinge = (body: number, x: number): Joint => ({ kind: 'revolute', bodyA: 0, bodyB: body, from: at(x), to: at(x + 10), stiff: false });
  const end = (bodyA: number, bodyB: number, x: number, turningOnly: boolean, ratio?: number): Coupling => ({ bodyA, bodyB, center: at(x), axisA: along.clone(), axisB: along.clone(), atA: at(x), atB: at(x), ...(turningOnly ? { turningOnly } : {}), ...(ratio ? { ratio } : {}) });
  const made = (bodies: number, joints: Joint[], couplings: Coupling[]) => {
    const mech = { roles: [], bodyOf: Array.from({ length: bodies }, (_, i) => i), bodies: Array.from({ length: bodies }, (_, i) => ({ name: `body ${i}`, parts: [i] })), joints, connections: [], treads: [], gears: [], meshes: [], loops: [], loose: [], couplings } as unknown as Mechanism;
    return new Kinematics(mech, { lifted: true }).couplings.map((c) => c.hangs);
  };
  const hubs = [hinge(1, -110), hinge(2, 100)];

  it('has its loose ball held where its other end is a universal joint on a hub', () => {
    expect(made(4, hubs, [end(3, 1, -100, false), end(3, 2, 100, true)])).toEqual([undefined, 'axis']);
  });

  it('is left alone where it is two shafts, joined to each other and a loose ball at each end: they could slide as one', () => {
    expect(made(5, hubs, [end(3, 1, -100, true), end(3, 4, 0, false), end(4, 2, 100, true)])).toEqual([undefined, undefined, undefined]);
  });

  it('is left alone where a hub\'s reduction is on it as well', () => {
    expect(made(5, [...hubs, hinge(4, 40)], [end(3, 1, -100, false), end(3, 2, 100, true), end(3, 4, 50, true, 5.4)])).toEqual([undefined, undefined, undefined]);
  });
});
