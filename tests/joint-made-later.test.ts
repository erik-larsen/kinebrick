import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics } from '../src/kinematics.ts';
import type { Joint, Mechanism } from '../src/mechanism.ts';

// A ball joint made later, between two bodies that met away from where they were built (two train
// cars' magnets): it holds a point of each, not one point as built (see Joint.onB).

const at = (x: number, y = 0, z = 0) => new Vector3(x, y, z);
const upright = (bodyA: number, bodyB: number, x: number): Joint => ({ kind: 'revolute', bodyA, bodyB, from: at(x, -3), to: at(x, 3), stiff: false });

function mechanism(bodies: number, joints: Joint[]): Mechanism {
  return {
    roles: Array.from({ length: bodies }, () => 'structure'),
    bodyOf: Array.from({ length: bodies }, (_, i) => i),
    bodies: Array.from({ length: bodies }, (_, i) => ({ name: i === 0 ? 'frame' : `body ${i}`, parts: [i] })),
    joints,
    connections: [],
    treads: [],
    gears: [],
    meshes: [],
    loose: [],
    couplings: [],
    loops: [],
    strings: [],
    screws: [],
    rests: [],
  };
}

describe('a joint made later', () => {
  // On the frame (body 0), a crank (1) on an upright pin at x = 0, a rod (2) 35 LDU long pinned to
  // it at x = 10, and a lever (3) on a pin at x = 40, 30 LDU long. As built, the rod's free end is
  // at (10, 0, 35) and the lever's at (70, 0, 0); swung to each other, they meet.
  const joints = [upright(0, 1, 0), upright(1, 2, 10), upright(0, 3, 40)];
  const [rodEnd, leverEnd] = [at(10, 0, 35), at(70)];
  const met = (() => {
    const x = (35 * 35 - 30 * 30 + 30 * 30) / 60; // from the rod's pin, along to the lever's
    return at(10 + x, 0, Math.sqrt(35 * 35 - x * x));
  })();
  // Each turned about its pin, from where its end was built to where the two meet.
  const swung = (pin: number, end: Vector3) => {
    const [was, is] = [end.clone().sub(at(pin)), met.clone().sub(at(pin))];
    const turn = Math.atan2(is.x, is.z) - Math.atan2(was.x, was.z);
    return new Matrix4().makeTranslation(pin, 0, 0).multiply(new Matrix4().makeRotationY(turn)).multiply(new Matrix4().makeTranslation(-pin, 0, 0));
  };
  const poses = [new Matrix4(), new Matrix4(), swung(10, rodEnd), swung(40, leverEnd)];
  const linked = (onB?: Vector3) => {
    const kin = new Kinematics(mechanism(4, [...joints, { kind: 'ball', bodyA: 2, bodyB: 3, from: rodEnd, to: rodEnd.clone(), ...(onB ? { onB } : {}), stiff: false }]));
    kin.poseAs(poses);
    return kin;
  };

  it('holds the two points that met, and carries the one body with the other', () => {
    const kin = linked(leverEnd);
    const before = kin.poses[3].clone();
    let turned = 0;
    for (let i = 0; i < 10; i++) turned += kin.turnJoint(0, 0.05);
    expect(turned).toBeCloseTo(0.5, 6);
    expect(rodEnd.clone().applyMatrix4(kin.poses[2]).distanceTo(leverEnd.clone().applyMatrix4(kin.poses[3]))).toBeLessThan(1e-3);
    expect(leverEnd.clone().applyMatrix4(kin.poses[3]).distanceTo(leverEnd.clone().applyMatrix4(before))).toBeGreaterThan(1);
  });

  it('would hold nothing there with one point for both, as a joint as read has', () => {
    expect(linked().turnJoint(0, 0.05)).toBe(0);
  });

  it('draws nothing together where its bodies were built, as a train is set on the rails', () => {
    // Two bodies, each a wheelset of a train, built 1,000 LDU apart.
    const riders = [1, 2].map((body) => ({ body, center: at(1000 * (body - 1)), axis: at(0, 0, 1), rolls: true }));
    const joint: Joint = { kind: 'ball', bodyA: 1, bodyB: 2, from: at(10), to: at(10), onB: at(990), stiff: false };
    const kin = new Kinematics({ ...mechanism(3, [joint]), riders } as Mechanism);
    for (const body of [1, 2]) expect(kin.poses[body].equals(new Matrix4())).toBe(true);
  });
});
