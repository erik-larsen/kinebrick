import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics, type Options } from '../src/kinematics.ts';
import { loneJoints } from '../src/lone.ts';
import type { Coupling, Joint, Mechanism } from '../src/mechanism.ts';

// A lone hinge beside a geared pair (decision 632: the speed-and-feel plan's stage 2). The frame
// (body 0) carries a door (body 1) on a hinge along z at x = 60, and two shafts (bodies 2 and 3) on
// the z axis at x = 0 and x = 30 that a coupling turns together, as two gears would. The door's hinge
// is lone: its far side is the door alone, which ties to nothing else. The shafts' joints are not: the
// coupling ties each to the other. A drag of the door goes on its lone set from the grab, one column
// and no holds chosen, and ends where the same drag as before ends; a drag of a shaft takes the path
// as before, its set made from its first full steps.
const along = (x: number) => [new Vector3(x, 0, 3), new Vector3(x, 0, -3)] as const;
const revolute = (bodyA: number, bodyB: number, [from, to]: readonly [Vector3, Vector3]): Joint => ({ kind: 'revolute', bodyA, bodyB, from, to, stiff: false });

function model(): Mechanism {
  const axis = new Vector3(0, 0, 1);
  const pair: Coupling = { bodyA: 2, bodyB: 3, center: new Vector3(15, 0, 0), axisA: axis, axisB: axis, atA: new Vector3(0, 0, 0), atB: new Vector3(30, 0, 0), turningOnly: true };
  return {
    roles: ['structure', 'structure', 'structure', 'structure'],
    bodyOf: [0, 1, 2, 3],
    bodies: [0, 1, 2, 3].map((i) => ({ name: i === 0 ? 'frame' : `body ${i}`, parts: [i] })),
    joints: [revolute(0, 1, along(60)), revolute(0, 2, along(0)), revolute(0, 3, along(30))],
    connections: [],
    treads: [],
    gears: [],
    meshes: [],
    loose: [],
    couplings: [pair],
    loops: [],
    strings: [],
    screws: [],
    rests: [],
  };
}

// A drag of `joint` (the body it carries grabbed), 0.5 radians in the viewer's steps.
function drag(joint: number, options: Partial<Options> = {}) {
  const kin = new Kinematics(model(), options);
  const body = kin.mech.joints[joint].bodyB;
  const stats = Kinematics.wsShared;
  const [lone, small] = [stats.lone, stats.small];
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const set = kin.ws;
  let turned = 0;
  for (let k = 0; k < 10; k++) turned += kin.turnJoint(joint, 0.05);
  return { kin, turned, lone: stats.lone - lone, small: stats.small - small, set, poses: kin.poses.flatMap((m) => [...m.elements]) };
}

const apart = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));

describe('a lone hinge beside a geared pair', () => {
  it('finds the hinge lone, with the door as its far side, and neither shaft', () => {
    const lone = loneJoints(model(), [0], []);
    expect([...lone.keys()]).toEqual([0]);
    expect(lone.get(0)).toEqual([1]);
  });

  it('drags the hinge on its lone set from the grab, ending where it ends as before', () => {
    const fast = drag(0);
    expect(fast.lone).toBe(1);
    expect(fast.set?.lone).toBeDefined();
    expect(fast.set!.columns.size).toBe(1);
    expect(fast.set!.ring.size).toBe(0);
    expect(fast.set!.drag.held.size).toBe(0);
    expect(fast.small).toBe(10);
    expect(fast.turned).toBeCloseTo(0.5, 12);
    const before = drag(0, { loneSet: false });
    expect(before.lone).toBe(0);
    expect(before.turned).toBeCloseTo(0.5, 12);
    expect(apart(fast.poses, before.poses)).toBeLessThan(1e-12);
  });

  it('drags a geared shaft as before: no lone set, and the other shaft turns with it', () => {
    const shaft = drag(1);
    expect(shaft.lone).toBe(0);
    expect(shaft.set?.lone).toBeUndefined();
    expect(shaft.turned).toBeCloseTo(0.5, 12);
    expect(Math.abs(shaft.kin.jointAngles[2])).toBeCloseTo(0.5, 9);
    const before = drag(1, { loneSet: false });
    expect(apart(shaft.poses, before.poses)).toBeLessThan(1e-12);
  });
});
