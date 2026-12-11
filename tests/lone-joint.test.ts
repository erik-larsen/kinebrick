import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics, type Options } from '../src/kinematics.ts';
import { loneJoints } from '../src/lone.ts';
import { pointDirections } from '../src/push.ts';
import type { Coupling, Joint, Mechanism } from '../src/mechanism.ts';

// A lone hinge beside a geared pair (decision 632: the speed-and-feel plan's stage 2). The frame
// (body 0) carries a door (body 1) on a hinge along z at x = 60, and two shafts (bodies 2 and 3) on
// the z axis at x = 0 and x = 30 that a coupling turns together, as two gears would. A flap (body 4)
// hangs free on the door, on a hinge along z at x = 90. The door's hinge is lone: its far side is
// the door and the flap, which tie to nothing else; the flap's is lone too. The shafts' joints are not: the
// coupling ties each to the other. A drag of the door goes on its lone set from the grab, one column
// and no holds chosen, and ends where the same drag as before ends; a drag of a shaft takes the path
// as before, its set made from its first full steps.
const along = (x: number) => [new Vector3(x, 0, 3), new Vector3(x, 0, -3)] as const;
const revolute = (bodyA: number, bodyB: number, [from, to]: readonly [Vector3, Vector3]): Joint => ({ kind: 'revolute', bodyA, bodyB, from, to, stiff: false });

function model(): Mechanism {
  const axis = new Vector3(0, 0, 1);
  const pair: Coupling = { bodyA: 2, bodyB: 3, center: new Vector3(15, 0, 0), axisA: axis, axisB: axis, atA: new Vector3(0, 0, 0), atB: new Vector3(30, 0, 0), turningOnly: true };
  return {
    roles: ['structure', 'structure', 'structure', 'structure', 'structure'],
    bodyOf: [0, 1, 2, 3, 4],
    bodies: [0, 1, 2, 3, 4].map((i) => ({ name: i === 0 ? 'frame' : `body ${i}`, parts: [i] })),
    joints: [revolute(0, 1, along(60)), revolute(0, 2, along(0)), revolute(0, 3, along(30)), revolute(1, 4, along(90))],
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
  it('finds the hinges lone, the door with the flap as its far side, and neither shaft', () => {
    const lone = loneJoints(model(), [0], []);
    expect([...lone.keys()].sort()).toEqual([0, 3]);
    expect(lone.get(0)!.sort()).toEqual([1, 4]);
    expect(lone.get(3)).toEqual([4]);
  });

  // As before, the flap, free on the door, turns back as the door turns, to keep still (least motion).
  it('drags the hinge on its lone set from the grab, ending where it ends as before', () => {
    const fast = drag(0);
    expect(fast.lone).toBe(1);
    expect(fast.set?.lone).toBeDefined();
    expect(fast.set!.columns.size).toBe(2);
    expect(fast.set!.ring.size).toBe(0);
    expect(fast.set!.drag.held.size).toBe(0);
    expect(fast.small).toBe(10);
    expect(fast.turned).toBeCloseTo(0.5, 12);
    const before = drag(0, { loneSet: false });
    expect(before.lone).toBe(0);
    expect(before.turned).toBeCloseTo(0.5, 12);
    expect(apart(fast.poses, before.poses)).toBeLessThan(1e-12);
    expect(fast.kin.jointAngles[3]).toBeCloseTo(before.kin.jointAngles[3], 12);
  });

  it('drags the flap on a set of its one column', () => {
    const flap = drag(3);
    expect(flap.lone).toBe(1);
    expect(flap.set!.columns.size).toBe(1);
    expect(flap.turned).toBeCloseTo(0.5, 12);
    expect(apart(flap.poses, drag(3, { loneSet: false }).poses)).toBeLessThan(1e-12);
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
  // A lone set and a kept set in one sequence of drags on one solver (decisions 642 and 661): the
  // shaft, then the door on its lone set, then the shaft again, which takes the set its first drag
  // confirmed; each drag ends where it ends with no set kept.
  it('drags the shaft, the door and the shaft again: the lone set, then the kept set', () => {
    const run = (options: Partial<Options>) => {
      const kin = new Kinematics(model(), options);
      const stats = Kinematics.wsShared;
      const [lone, kept] = [stats.lone, stats.kept];
      const turns: number[] = [];
      for (const joint of [1, 0, 1]) {
        kin.holdWhatTheDragDoesntNeed(kin.mech.joints[joint].bodyB, () => kin.jointMotion(joint) !== null, joint);
        let turned = 0;
        for (let k = 0; k < 10; k++) turned += kin.turnJoint(joint, 0.05);
        turns.push(turned);
      }
      return { kin, turns, lone: stats.lone - lone, kept: stats.kept - kept, poses: kin.poses.flatMap((m) => [...m.elements]) };
    };
    const both = run({});
    expect(both.lone).toBe(1);
    expect(both.kept).toBe(1);
    expect(both.kin.ws?.kept).toBe(true);
    for (const t of both.turns) expect(t).toBeCloseTo(0.5, 12);
    const none = run({ keptSets: false });
    expect(none.kept).toBe(0);
    expect(none.lone).toBe(1);
    expect(apart(both.poses, none.poses)).toBeLessThan(1e-12);
    expect(apart(both.kin.jointAngles, none.kin.jointAngles)).toBeLessThan(1e-12);
  });
});

// A body on a slide is a root of the tree (the tree takes no slides), so it has no joint column: a
// far side with one brings the root's six (decision 642, A). Without them the slider stood still on
// the set, the slide's rows held the door, and the drag gave way to the full path at its first step
// (the 42057's fn3 linkage, two of whose bodies slide, could not move at all). Here a slider (body
// 5) rides on the door along x, on a slide of the door's own.
function withSlider(): Mechanism {
  const m = model();
  m.roles.push('structure');
  m.bodyOf.push(5);
  m.bodies.push({ name: 'body 5', parts: [5] });
  m.joints.push({ kind: 'slide', bodyA: 1, bodyB: 5, from: new Vector3(70, 0, 0), to: new Vector3(80, 0, 0), stiff: false });
  return m;
}

describe('a lone hinge whose far side has a body on a slide', () => {
  it("drags the door on its lone set, the slider's six columns in it, as before", () => {
    const run = (options: Partial<Options>) => {
      const kin = new Kinematics(withSlider(), options);
      const stats = Kinematics.wsShared;
      const [lone, left, small] = [stats.lone, stats.loneLeft, stats.small];
      kin.holdWhatTheDragDoesntNeed(1, () => kin.jointMotion(0) !== null, 0);
      const set = kin.ws;
      let turned = 0;
      for (let k = 0; k < 10; k++) turned += kin.turnJoint(0, 0.05);
      return { kin, set, turned, lone: stats.lone - lone, left: stats.loneLeft - left, small: stats.small - small, poses: kin.poses.flatMap((m) => [...m.elements]) };
    };
    const fast = run({});
    expect(fast.lone).toBe(1);
    expect(fast.set!.columns.size).toBe(8);
    expect(fast.left).toBe(0);
    expect(fast.small).toBe(10);
    expect(fast.turned).toBeCloseTo(0.5, 12);
    const before = run({ loneSet: false });
    expect(before.lone).toBe(0);
    expect(apart(fast.poses, before.poses)).toBeLessThan(1e-9);
  });
});

// A hanging block and a kept set in one sequence of drags on one solver (decisions 642 and 661): the
// lone-joint model with a parallelogram hung on the frame besides (bodies 5, 6 and 7 on four hinges
// along z, at x = 100 and 140, y = 0 and 40), a small closed linkage tied to nothing else. The shaft,
// then the parallelogram's crank on its hanging set, then the shaft again on the set its first drag
// confirmed; each drag ends where it ends with no set kept and no hanging set.
function withParallelogram(): Mechanism {
  const m = model();
  const at = (x: number, y: number) => [new Vector3(x, y, 3), new Vector3(x, y, -3)] as const;
  for (const b of [5, 6, 7]) {
    m.roles.push('structure');
    m.bodyOf.push(b);
    m.bodies.push({ name: `body ${b}`, parts: [b] });
  }
  m.joints.push(revolute(0, 5, at(100, 0)), revolute(5, 6, at(100, 40)), revolute(6, 7, at(140, 40)), revolute(0, 7, at(140, 0)));
  return m;
}

describe('a hanging block beside a kept set', () => {
  it('drags the shaft, the crank on its hanging set and the shaft again on its kept set, as before', () => {
    const run = (options: Partial<Options>) => {
      const kin = new Kinematics(withParallelogram(), options);
      const stats = Kinematics.wsShared;
      const [lone, hanging, kept, left] = [stats.lone, stats.hanging, stats.kept, stats.loneLeft];
      const turns: number[] = [];
      for (const joint of [1, 4, 1]) {
        kin.holdWhatTheDragDoesntNeed(kin.mech.joints[joint].bodyB, () => kin.jointMotion(joint) !== null, joint);
        let turned = 0;
        for (let k = 0; k < 10; k++) turned += kin.turnJoint(joint, 0.05);
        turns.push(turned);
      }
      return { kin, turns, lone: stats.lone - lone, hanging: stats.hanging - hanging, kept: stats.kept - kept, left: stats.loneLeft - left, poses: kin.poses.flatMap((m) => [...m.elements]) };
    };
    const both = run({});
    expect(both.hanging).toBe(1);
    expect(both.left).toBe(0);
    expect(both.kept).toBe(1);
    for (const t of both.turns) expect(t).toBeCloseTo(0.5, 12);
    const none = run({ keptSets: false, hangingSet: 'off' });
    expect(none.kept).toBe(0);
    expect(none.hanging).toBe(0);
    expect(apart(both.poses, none.poses)).toBeLessThan(1e-9);
    expect(apart(both.kin.jointAngles, none.kin.jointAngles)).toBeLessThan(1e-9);
  });
});

// A swinging arm held up by a shock absorber, as the 8810's and 8820's rear wheels hang (decision
// 671): the arm (body 5) on a hinge of the frame at x = 100; the shock's cylinder (body 6) on a hinge
// of the frame at (140, 60); its rod (body 7) sliding in it, held by its spring, on a hinge of the
// arm at (140, 0). A small block hanging on the frame: its set is made at the grab, where the
// springs hold the slide still, and on it the arm has no motion. The press's test then leaves the
// set and asks in full, where the spring gives as nothing else can move: the arm moves. Before, the
// press found "no motion".
function withShock(): Mechanism {
  const m = model();
  const at = (x: number, y: number) => [new Vector3(x, y, 3), new Vector3(x, y, -3)] as const;
  for (const b of [5, 6, 7]) {
    m.roles.push('structure');
    m.bodyOf.push(b);
    m.bodies.push({ name: `body ${b}`, parts: [b] });
  }
  m.joints.push(revolute(0, 5, at(100, 0)), revolute(0, 6, at(140, 60)), revolute(5, 7, at(140, 0)));
  m.joints.push({ kind: 'slide', bodyA: 6, bodyB: 7, from: new Vector3(140, 60, 0), to: new Vector3(140, 0, 0), stiff: false, springHeld: true });
  return m;
}

describe('a swinging arm on a shock absorber', () => {
  it('finds a motion for the arm, leaving its hanging set, and turns it as before', () => {
    const run = (options: Partial<Options>) => {
      const kin = new Kinematics(withShock(), options);
      const hanging = Kinematics.wsShared.hanging;
      kin.holdWhatTheDragDoesntNeed(5, () => kin.jointMotion(4) !== null, 4);
      const moves = kin.jointMotion(4, false) !== null;
      let turned = 0;
      for (let k = 0; k < 4; k++) turned += kin.turnJoint(4, 0.05);
      return { moves, turned, hanging: Kinematics.wsShared.hanging - hanging, poses: kin.poses.flatMap((m) => [...m.elements]) };
    };
    const set = run({});
    expect(set.hanging).toBe(1);
    expect(set.moves).toBe(true);
    expect(set.turned).toBeCloseTo(0.2, 12);
    const before = run({ hangingSet: 'off' });
    expect(before.moves).toBe(true);
    expect(apart(set.poses, before.poses)).toBeLessThan(1e-9);
  });  // As the viewer's push holds and tests a press (decision 684): by the ways the grab point can go,
  // not by the joint's motion. The set is left at the grab, so the point can go.
  it("lets the arm's push go, tested as the viewer tests a push", () => {
    const kin = new Kinematics(withShock());
    const at = new Vector3(120, 0, 0);
    const directions = pointDirections(kin, 5, at);
    kin.holdWhatTheDragDoesntNeed(5, () => pointDirections(kin, 5, at) === directions);
    expect(kin.ws?.lone).toBeUndefined();
    expect(pointDirections(kin, 5, at)).toBeGreaterThan(0);
  });
});

