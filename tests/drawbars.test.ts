import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { WorldCylinder } from '../src/inference/shared.ts';
import { magnetCouplings } from '../src/inference/trains.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import type { Connection, Joint, Mechanism } from '../src/mechanism.ts';
import { drawbarsOf } from '../src/track.ts';

// Two cars end to end along x, each with a magnet on a holder: parts 0 and 5 the cars' beams, 1 and 4
// the holders, 2 and 3 the magnets, which meet at x = 0. The holders' hinges are 30 LDU from there.
const up = (x: number, z = 0): [Vector3, Vector3] => [new Vector3(x, -50, z), new Vector3(x, -40, z)];

describe("two magnets' holders", () => {
  const roles = ['', 'coupling', 'magnet', 'magnet', 'coupling', ''];
  const parts = [-60, -20, -10, 10, 20, 60].map((x) => ({ name: 'x.dat', matrix: new Matrix4().makeTranslation(x, -45, 0) })) as unknown as PlacedPart[];
  const magnet = (part: number, x: number) => ({ part, gender: 'M', dir: new Vector3(1, 0, 0), start: new Vector3(x, -45, 0), secs: [{ shape: 'A', radius: 10, length: 10 }] }) as unknown as WorldCylinder;
  const cyls = [magnet(2, -10), magnet(3, 0)];
  const hinge = (male: number, female: number, x: number, way?: Vector3): Connection => {
    const [from, to] = up(x);
    return { male, female, kind: 'revolute', from, to: way ? from.clone().add(way) : to };
  };
  const swivels = (connections: Connection[]) => {
    magnetCouplings(parts, roles, cyls, connections);
    return connections.map((c) => c.kind);
  };

  it('both stay free where both swing', () => {
    expect(swivels([hinge(1, 0, -30), hinge(4, 5, 30)])).toEqual(['revolute', 'revolute']);
  });
  it('are as before where only one swings: the first is fixed, the second is left', () => {
    expect(swivels([hinge(1, 0, -30)])).toEqual(['rigid']);
    expect(swivels([hinge(4, 5, 30)])).toEqual(['revolute']);
    expect(swivels([hinge(1, 0, -30), hinge(4, 5, 30, new Vector3(0, 0, 10))])).toEqual(['rigid', 'revolute']);
  });
});

describe('a coupling whose holders both swing', () => {
  // Bodies: 0 the ground, 1 a car sliding along x, 2 and 3 the holders, 4 a car sliding along x, 40 LDU to the side.
  const turn = (bodyA: number, bodyB: number, x: number, z: number): Joint => ({ kind: 'revolute', bodyA, bodyB, from: up(x, z)[0], to: up(x, z)[1], stiff: false });
  const slide = (body: number, z: number): Joint => ({ kind: 'slide', bodyA: 0, bodyB: body, from: new Vector3(0, -45, z), to: new Vector3(100, -45, z), stiff: false });
  const meet = new Vector3(0, -45, 0);
  const joints = [slide(1, 0), slide(4, 40), turn(1, 2, -30, 0), turn(4, 3, 30, 40), { kind: 'ball', bodyA: 2, bodyB: 3, from: meet, to: meet.clone(), stiff: false } as Joint];
  const roles = ['', '', 'magnet', 'magnet', ''];
  const mech = { roles, bodyOf: [0, 1, 2, 3, 4], bodies: roles.map((_, i) => ({ name: i ? `body ${i}` : 'frame', parts: [i] })), joints, connections: [], treads: [], gears: [], meshes: [], loose: [], couplings: [], loops: [], strings: [], screws: [], rests: [] } as Mechanism;

  it('is a drawbar, and not where one holder hangs on more than its hinge', () => {
    expect(drawbarsOf(mech)).toEqual([{ joint: 4, hinges: [2, 3] }]);
    expect(drawbarsOf({ ...mech, joints: [...joints, turn(0, 3, 50, 40)] })).toEqual([]);
    expect(drawbarsOf({ ...mech, roles: ['', '', 'magnet', '', ''] })).toEqual([]);
  });
  it('keeps the magnets on the line between the hinges, the cars its whole length apart, and one pulls the other', () => {
    const kin = new Kinematics(mech);
    for (let i = 0; i < 20; i++) (kin as unknown as { closeLoops(way: number): number }).closeLoops(-1);
    const at = (p: Vector3, body: number) => p.clone().applyMatrix4(kin.poses[body]).setY(0);
    const apart = () => at(joints[2].from, 2).distanceTo(at(joints[3].from, 3));
    const whole = 30 + Math.hypot(30, 40); // the holders' lengths, from hinge to magnet
    expect(apart()).toBeCloseTo(whole, 6);
    expect(kin.freeMotions()).toHaveLength(1); // the two cars together, and nothing to fold
  });
});
