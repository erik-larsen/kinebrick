import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics } from '../src/kinematics.ts';
import type { Joint, Mechanism } from '../src/mechanism.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// A push's step that closing the loops takes back is closed again with the pushed body kept (closeKeepingPush in
// src/kinematics.ts). A turn's closing keeps the turned joint; a push's kept nothing, and the cars of the train 4565,
// whose couplings stand a few thousandths of an LDU open on a curve, rolled back 1 to 2.4 LDU for each LDU pushed.

const slide = (bodyA: number, bodyB: number, y: number): Joint => ({ kind: 'slide', bodyA, bodyB, from: new Vector3(0, y, 0), to: new Vector3(10, y, 0), stiff: false, sliding: [bodyA, bodyB] }) as Joint;
const pin = (bodyA: number, bodyB: number, x: number, y: number): Joint => ({ kind: 'revolute', bodyA, bodyB, from: new Vector3(x, y, 3), to: new Vector3(x, y, -3), stiff: false });

function mechanism(bodies: number, joints: Joint[]): Mechanism {
  const all = Array.from({ length: bodies }, (_, i) => i);
  return { roles: all.map(() => 'structure'), bodyOf: all, bodies: all.map((i) => ({ name: `body ${i}`, parts: [i] })), joints, connections: [], treads: [], gears: [], meshes: [], loose: [], couplings: [], loops: [], strings: [], screws: [], rests: [] };
}

const open = (kin: Kinematics) => Math.max(kin.loopOpening().most, kin.firmOpening());
const along = (kin: Kinematics, body: number) => new Vector3().applyMatrix4(kin.poses[body]).x;
function pusher(kin: Kinematics, body: number, way: number) {
  const dir = new Vector3(way, 0, 0);
  holdForPush(kin, body, new Vector3());
  return () => pushStep(kin, body, new Vector3(), dir, 1, () => kin.atLimit() === null);
}

describe("a push's step that closing the loops takes back", () => {
  // Two cars (1 and 2) on rails 100 LDU apart, and the bar (3) between them, all but square to the rails; three more bodies
  // ride on the second car. The bar stands 0.009 rad from where it closes, so 0.013 LDU open: closed by the least motion,
  // the first car rolls 0.6 LDU.
  const cars = (keepPushed: boolean) => {
    const joints = [slide(0, 1, 0), slide(0, 2, 100), pin(1, 3, -1, 0), pin(2, 3, 0, 100), ...[4, 5, 6].map((b) => pin(2, b, 10 * b, 100))];
    joints[1].range = [-5.5, 5.5];
    const kin = new Kinematics(mechanism(7, joints), { keepPushed });
    const built = kin.snapshot();
    kin.restore({ ...built, jointAngles: built.jointAngles.map((a, j) => (j === 2 || j === 3 ? 0.009 : a)) });
    expect(open(kin)).toBeCloseTo(0.013, 3);
    return kin;
  };

  it('goes the way it is pushed', () => {
    const kin = cars(true);
    const push = pusher(kin, 1, -1);
    for (let i = 1; i <= 4; i++) {
      expect(push()).toBe('moved');
      expect(along(kin, 1)).toBeCloseTo(-i, 3);
      expect(open(kin)).toBeLessThan(1e-3);
    }
  });

  it('went less than half of it without', () => {
    const kin = cars(false);
    expect(pusher(kin, 1, -1)()).toBe('moved');
    expect(along(kin, 1)).toBeGreaterThan(-0.5);
  });

  it('stays at a true end, pushed on 1,000 times, and opens no loop', () => {
    const kin = cars(true);
    const push = pusher(kin, 1, -1);
    for (let i = 0; i < 20; i++) push();
    const [at, gap] = [along(kin, 1), open(kin)];
    expect(at).toBeLessThan(-4);
    for (let i = 0; i < 1000; i++) push();
    expect(Math.abs(along(kin, 1) - at)).toBeLessThan(1e-9);
    expect(open(kin)).toBeLessThanOrEqual(gap + 1e-12);
  });
});
