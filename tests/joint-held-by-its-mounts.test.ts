// A universal joint whose shafts turn in two bodies that are hinged to each other at the joint's middle:
// the hinge keeps the shafts' ends together, and the joint ties only their turning (heldByMounts).
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { Coupling, Joint, Mechanism } from '../src/mechanism.ts';

// Made by hand: an axle (body 1) swings in the frame about a line along z, `off` LDU above the joint's
// middle at 0. One shaft turns in the frame and the other in the axle, both along x, joined at 0.
describe('a drive into an axle that swings at its universal joint', () => {
  const at = (x: number, y = 0, z = 0) => new Vector3(x, y, z);
  const made = (off: number, kind: 'revolute' | 'ball' = 'revolute') => {
    const joints: Joint[] = [
      { kind, bodyA: 0, bodyB: 1, from: at(0, off, 0), to: at(0, off, 10), stiff: false },
      { kind: 'revolute', bodyA: 0, bodyB: 2, from: at(-40), to: at(-30), stiff: false },
      { kind: 'revolute', bodyA: 1, bodyB: 3, from: at(30), to: at(40), stiff: false },
    ];
    const coupling: Coupling = { bodyA: 2, bodyB: 3, center: at(0), axisA: at(1), axisB: at(1), atA: at(-10), atB: at(10) };
    const mech = { roles: [], bodyOf: [0, 1, 2, 3], bodies: [0, 1, 2, 3].map((i) => ({ name: `body ${i}`, parts: [i] })), joints, connections: [], treads: [], gears: [], meshes: [], loops: [], loose: [], couplings: [coupling] } as unknown as Mechanism;
    return new Kinematics(mech, { lifted: true });
  };
  // How fast the axle swings about z in the free motions, and whether the two shafts turn as one.
  const swings = (kin: Kinematics) => Math.hypot(...kin.freeMotions().map((m) => m[6 * 1 + 2]));
  const slips = (kin: Kinematics) => Math.max(...kin.freeMotions().map((m) => Math.abs(m[6 * 2] - (m[6 * 3] - m[6 * 1]))));

  it('swings where the hinge is a hair off the middle, and still drives', () => {
    for (const kind of ['revolute', 'ball'] as const) {
      const kin = made(0.02, kind);
      expect(kin.couplings[0].heldByMounts).toBe(true);
      expect(swings(kin)).toBeGreaterThan(0.1);
      expect(slips(kin)).toBeLessThan(1e-6);
    }
  });

  it('keeps the ends together by the joint where the hinge is not at its middle', () => {
    const kin = made(0.2);
    expect(kin.couplings[0].heldByMounts).toBeUndefined();
    expect(swings(kin)).toBeLessThan(1e-6);
  });
});

// The 8275's ripper: its drive runs through a universal joint into the mount that swings with it, the
// joint 0.023 LDU off the line the mount swings on. The motor's gear p1247 stopped after 3 rad.
const BULLDOZER = 'omr/8275-1 Motorized Bulldozer.mpd';
it.skipIf(!existsSync('ldraw/parts') || !existsSync(BULLDOZER))("the 8275's motor swings its ripper, and back", async () => {
  const { mech } = await loadModel(BULLDOZER, true);
  const kin = new Kinematics(mech, { freeParts: 'wheels' });
  const gear = mech.bodyOf[1247];
  const tooth = mech.bodyOf[2983];
  const { joint } = kin.parentLink(gear)!;
  kin.drag.turning = { grabbed: gear, joint };
  kin.holdWhatTheDragDoesntNeed(gear, () => kin.jointMotion(joint) !== null, joint);
  const built = kin.poses[tooth].clone();
  const turn = () => {
    const e = built.clone().invert().multiply(kin.poses[tooth]).elements;
    return Math.acos(Math.min(1, Math.max(-1, (e[0] + e[5] + e[10] - 1) / 2)));
  };
  for (let i = 0; i < 10; i++) kin.turnJoint(joint, 0.5);
  expect(Math.abs(kin.jointAngles[joint])).toBeCloseTo(5, 2);
  expect(turn()).toBeGreaterThan(0.01);
  for (let i = 0; i < 10; i++) kin.turnJoint(joint, -0.5);
  expect(turn()).toBeLessThan(1e-3);
}, 120000);
