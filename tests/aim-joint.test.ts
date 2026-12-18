import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { stillCandidates } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { Joint, Mechanism } from '../src/mechanism.ts';
import { aimJoint, pointDirections, pushStep, wayOnJoint } from '../src/push.ts';

// The aim joint (decision 712): a pushed part whose own joint has no exact motion is pushed the way
// the nearest joint up its chain carries it, of those whose exact motion moves the point it is
// grabbed by.

const revolute = (bodyA: number, bodyB: number, from: Vector3, to: Vector3): Joint => ({ kind: 'revolute', bodyA, bodyB, from, to, stiff: false });

// The frame (body 0); a base (1) turning on it about the y axis; an arm (2) hinged on the base about
// a line along x through (0, 10, 0); a handle (3) pinned to the arm at two points along x, so that
// neither pin can turn. The handle is grabbed at (30, 10, 0), on the arm's hinge line: the arm's
// hinge has a motion, but it doesn't move that point.
function turntable(): Mechanism {
  return {
    roles: ['structure', 'structure', 'structure', 'structure'],
    bodyOf: [0, 1, 2, 3],
    bodies: [0, 1, 2, 3].map((i) => ({ name: i === 0 ? 'frame' : `body ${i}`, parts: [i] })),
    joints: [
      revolute(0, 1, new Vector3(0, 3, 0), new Vector3(0, -3, 0)),
      revolute(1, 2, new Vector3(-3, 10, 0), new Vector3(3, 10, 0)),
      revolute(2, 3, new Vector3(20, 10, 3), new Vector3(20, 10, -3)),
      revolute(2, 3, new Vector3(25, 10, 3), new Vector3(25, 10, -3)),
    ],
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

describe('the aim joint', () => {
  const grab = new Vector3(30, 10, 0);

  it("is the base's turn for the handle: past the arm's hinge, whose line runs through the point", () => {
    const kin = new Kinematics(turntable());
    const own = kin.parentLink(3)!.joint;
    expect([2, 3]).toContain(own);
    expect(kin.jointMotion(own, false)).toBeNull();
    expect(kin.jointMotion(1, false)).not.toBeNull();
    expect(aimJoint(kin, 3, grab)).toBe(0);
  });

  it("gives the way to aim a push on it, where the handle's own joint gives none", () => {
    const kin = new Kinematics(turntable());
    expect(wayOnJoint(kin, 3, grab)).toBeNull();
    const way = wayOnJoint(kin, 3, grab, 0)!;
    // Round the y axis at (30, 10, 0): along z.
    expect(Math.abs(way.z)).toBeCloseTo(1, 6);
  });

  it('is pushed round by the steps aimed on it, the handle against the frame', () => {
    const kin = new Kinematics(turntable());
    const local = grab.clone();
    const dir = wayOnJoint(kin, 3, grab, 0)!;
    for (let i = 0; i < 10; i++) {
      expect(pushStep(kin, 3, local, dir, 1)).toBe('moved');
      const way = wayOnJoint(kin, 3, local.clone().applyMatrix4(kin.poses[3]), 0)!;
      dir.copy(way.dot(dir) >= 0 ? way : way.negate());
    }
    // 10 LDU round a circle of radius 30.
    expect(Math.abs(kin.jointAngles[0])).toBeCloseTo(10 / 30, 1);
    expect(pointDirections(kin, 3, local.clone().applyMatrix4(kin.poses[3]))).toBeGreaterThan(0);
  });

  it('keeps still, in the viewer, the pivots above the aim joint that its motion leaves still', () => {
    const kin = new Kinematics(turntable());
    // The handle's own joint has no motion: no pivots, as before.
    expect(stillCandidates(kin, 3)).toEqual([]);
    // Aimed on the arm's hinge, the base's turn is kept still; aimed on the base's, there is nothing above it.
    expect(stillCandidates(kin, 3, 1)).toEqual([0]);
    expect(stillCandidates(kin, 3, 0)).toEqual([]);
  });

  it('is none where nothing up the chain moves the point', () => {
    // Without the base: the arm hinged on the frame itself, its line through the point.
    const mech = turntable();
    mech.roles = mech.roles.slice(0, 3);
    mech.bodyOf = [0, 1, 2];
    mech.bodies = mech.bodies.slice(0, 3);
    mech.joints = [
      revolute(0, 1, new Vector3(-3, 10, 0), new Vector3(3, 10, 0)),
      revolute(1, 2, new Vector3(20, 10, 3), new Vector3(20, 10, -3)),
      revolute(1, 2, new Vector3(25, 10, 3), new Vector3(25, 10, -3)),
    ];
    const kin = new Kinematics(mech);
    expect(kin.jointMotion(kin.parentLink(2)!.joint, false)).toBeNull();
    expect(kin.jointMotion(0, false)).not.toBeNull();
    expect(aimJoint(kin, 2, grab)).toBe(-1);
  });
});

// On real models (need the library in ldraw/, and omr/ for the 42108).
describe('the aim joint on real models', () => {
  it.skipIf(!existsSync('ldraw/parts'))("the 852 Helicopter's control stick (p37): its cross shaft", async () => {
    const { mech, parts } = await loadModel('models/852-Helicopter.mpd', true);
    const kin = new Kinematics(mech);
    const body = mech.bodyOf[37];
    const g = new Vector3().setFromMatrixPosition(parts[37].matrix);
    expect(kin.jointMotion(kin.parentLink(body)!.joint, false)).toBeNull();
    const aim = aimJoint(kin, body, g);
    expect(aim).toBeGreaterThanOrEqual(0);
    expect(mech.joints[aim].bodyA === 0 || mech.joints[aim].bodyB === 0).toBe(true);
  });

  const crane = 'omr/42108-1 Mobile Crane.mpd';
  it.skipIf(!existsSync(crane) || !existsSync('ldraw/parts'))("the 42108's slewing handle (p483): the turntable, not the crank pin's axle below it", async () => {
    const { mech, parts } = await loadModel(crane, true);
    const kin = new Kinematics(mech);
    const body = mech.bodyOf[483];
    const g = new Vector3().setFromMatrixPosition(parts[483].matrix);
    const link = kin.parentLink(body)!;
    const directions = pointDirections(kin, body, g);
    kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, g) === directions);
    expect(kin.jointMotion(link.joint, false)).toBeNull();
    kin.letGoAfterDrag();
    const aim = aimJoint(kin, body, g);
    const next = kin.parentLink(link.parent)!.joint;
    expect(aim).toBeGreaterThanOrEqual(0);
    expect(aim).not.toBe(next);
  });
});
