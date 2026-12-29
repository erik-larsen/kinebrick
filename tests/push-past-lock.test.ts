import { existsSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { NotFinite } from '../src/linalg.ts';
import { Joint, Mechanism } from '../src/mechanism.ts';
import { aimJoint, holdForPush, pointDirections, pushDirections, pushStep, wayOnJoint } from '../src/push.ts';
import { loadPinsAsDrawn } from './pins-as-drawn.ts';

// A push of a point that no motion moves is asked again with a coarser cut (see pushDirections in
// src/push.ts and Kinematics.passLock): links doubled and drawn a hair off true move so, and links that
// are truly wrong stand still.

const pin = (bodyA: number, bodyB: number, x: number, y: number): Joint => ({ kind: 'revolute', bodyA, bodyB, from: new Vector3(x, y, 3), to: new Vector3(x, y, -3), stiff: false });

// The frame (body 0) and a bar (4) on three upright links (1, 2, 3), 40 LDU long and 20 apart: one link
// too many, which leaves the bar its swing only where all three are true. The third link's upper pin is
// `off` LDU out of place along the bar. A door (5) hangs on the frame by itself.
function threeLinks(off: number): Mechanism {
  return {
    roles: [0, 1, 2, 3, 4, 5].map(() => 'structure' as const),
    bodyOf: [0, 1, 2, 3, 4, 5],
    bodies: [0, 1, 2, 3, 4, 5].map((i) => ({ name: i === 0 ? 'frame' : `body ${i}`, parts: [i] })),
    joints: [pin(0, 1, 0, 0), pin(0, 2, 20, 0), pin(0, 3, 40, 0), pin(1, 4, 0, 40), pin(2, 4, 20, 40), pin(3, 4, 40 + off, 40), pin(0, 5, 100, 0)],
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

const BAR = 4;
const DOOR = 5;
const grab = new Vector3(10, 45, 0);

// Pushes the bar along itself, 1 LDU a step, and says how far it went.
function pushBar(kin: Kinematics, steps: number, way: number): number {
  const start = grab.clone().applyMatrix4(kin.poses[BAR]);
  const dir = new Vector3(way, 0, 0);
  for (let i = 0; i < steps; i++) if (pushStep(kin, BAR, grab, dir, 1) !== 'moved') break;
  return grab.clone().applyMatrix4(kin.poses[BAR]).sub(start).x;
}

describe('a push past a lock', () => {
  it('moves links drawn a hair off true, there and back, with the loops closed as ever', () => {
    const kin = new Kinematics(threeLinks(0.002));
    expect(pointDirections(kin, BAR, grab)).toBe(0);
    expect(holdForPush(kin, BAR, grab)).toBe(1);
    expect(kin.drag.pushCut).toBe(true); // kept through the choice of the holds
    expect(pushBar(kin, 5, 1)).toBeCloseTo(5, 1);
    expect(kin.loopOpening().most).toBeLessThanOrEqual(0.001);
    expect(pushBar(kin, 5, -1)).toBeCloseTo(-5, 1);
    expect(kin.loopOpening().most).toBeLessThanOrEqual(0.001);
    kin.letGoAfterDrag();
    expect(kin.drag.pushCut).toBe(false);
    expect(pointDirections(kin, BAR, grab)).toBe(0); // the next question starts at the usual cut
  });

  it('leaves links alone that need no coarser cut', () => {
    const kin = new Kinematics(threeLinks(0));
    expect(holdForPush(kin, BAR, grab)).toBe(1);
    expect(kin.drag.pushCut).toBe(false);
    expect(pushBar(kin, 5, 1)).toBeCloseTo(5, 1);
  });

  it('stands still where a link is a whole LDU out', () => {
    const kin = new Kinematics(threeLinks(1));
    expect(holdForPush(kin, BAR, grab)).toBe(0);
    expect(kin.drag.pushCut).toBe(false);
    for (const way of [1, -1]) expect(Math.abs(pushBar(kin, 5, way))).toBeLessThan(1e-6);
    // Even with the coarser cut forced on it, no step leaves its loops open.
    [kin.drag.cut, kin.drag.pushCut] = [0.1, true];
    pushBar(kin, 5, 1);
    expect(kin.loopOpening().most).toBeLessThanOrEqual(0.001);
  });

  it('leaves the next drag as it was, where the push stays locked', () => {
    const drag = (locked: boolean) => {
      const kin = new Kinematics(threeLinks(1));
      if (locked) {
        expect(pushDirections(kin, BAR, grab)).toBe(0);
        expect(kin.drag.cut).toBeUndefined();
      }
      const { joint } = kin.parentLink(DOOR)!;
      kin.holdWhatTheDragDoesntNeed(DOOR, () => kin.jointMotion(joint) !== null, joint);
      const motion = kin.jointMotion(joint);
      const turned = kin.turnJoint(joint, 0.05);
      return { motion, turned, held: [...kin.drag.held], angles: [...kin.jointAngles] };
    };
    expect(drag(true)).toEqual(drag(false));
  });

  // The holds chosen can tip a rank that lies at the cut, and leave the push no way to go (the 7745 train's car
  // on a curve, 219 LDU on): it is asked again then. Here the third link's pin comes to lie off as they are chosen.
  it('goes on where the holds chosen leave it no way but by a coarser cut', () => {
    const kin = new Kinematics(threeLinks(0));
    const grab = new Vector3(20, 40, 0);
    const choose = kin.holdWhatTheDragDoesntNeed.bind(kin);
    kin.holdWhatTheDragDoesntNeed = (...asked) => {
      const held = choose(...asked);
      for (const p of [kin.mech.joints[5].from, kin.mech.joints[5].to]) p.x += 0.002;
      return held;
    };
    // The step that tries the coarser cut's way holds what the push holds, as copies: a way that goes only
    // without them is none.
    const tried: [number[], number[], boolean][] = [];
    const past = kin.openPastLock.bind(kin);
    kin.openPastLock = () => {
      tried.push([[...kin.drag.held], [...kin.drag.heldToFrame], kin.drag.held === held]);
      return past();
    };
    let held = new Set<number>();
    const chosen = kin.holdWhatTheDragDoesntNeed.bind(kin);
    kin.holdWhatTheDragDoesntNeed = (...asked) => {
      const locked = chosen(...asked);
      kin.drag.held.add(0); // the frame, that a hold of changes nothing here
      held = kin.drag.held;
      return locked;
    };
    expect(holdForPush(kin, 4, grab)).toBe(1);
    expect(kin.drag.pushCut).toBe(true);
    expect(pointDirections(kin, 4, grab)).toBe(1);
    expect(tried.length).toBeGreaterThan(0);
    expect(tried.at(-1)).toEqual([[...held], [...kin.drag.heldToFrame], false]);
    expect(held.has(0)).toBe(true);
  });

  // Ways that only a coarser cut finds and that are none: a drive that closing the loops takes back, and one
  // that opens them. The first has its black pins loose, as its file draws them (see pins-as-drawn.ts): read as holding,
  // they leave the arm no way for a coarser cut to find.
  it.skipIf(!existsSync('ldraw')).each([
    ["8464 Pneumatic Front End Loader's arm", 'omr/8464-1 Pneumatic Front End Loader.mpd', 204, true],
    ["8844 Helicopter's landing gear", 'models/8844-Helicopter.mpd', 85, true],
  ] as [string, string, number, boolean][])('does not start for the %s', async (_, file, part, lifted) => {
    if (!existsSync(file)) return;
    const { mech, parts } = await loadPinsAsDrawn(file);
    const kin = new Kinematics(mech, lifted ? { lifted } : {});
    const body = mech.bodyOf[part];
    const point = new Vector3().setFromMatrixPosition(parts[part].matrix).add(new Vector3(7, 5, 6)); // off its axle
    const found: number[] = [];
    kin.passLock(() => (found.push(pointDirections(kin, body, point)), false));
    expect(Math.max(...found)).toBeGreaterThan(0); // a coarser cut finds a way
    expect(pushDirections(kin, body, point)).toBe(0);
    expect(kin.drag.pushCut).toBe(false);
  }, 120_000);

  // What is kept still, a frame or a part the user froze, no motion moves, however coarse the cut (see
  // freeMotionsOf in src/kinematics.ts): asked by a push, a turn or a spring alike.
  it.skipIf(!existsSync('ldraw')).each([1e-5, 1e-4, 1e-3])("moves neither the 10001 Metroliner's frame nor a frozen part of it, with a cut of %s", async (cut) => {
    const { mech, parts } = await loadModel('models/10001-Metroliner.mpd', true);
    const kin = new Kinematics(mech);
    const FROZEN = 16;
    kin.frozen.add(FROZEN);
    [kin.drag.cut, kin.drag.pushCut] = [cut, true];
    const { joint } = kin.parentLink(FROZEN)!;
    const motions = kin.freeMotions();
    expect(motions.length).toBeGreaterThan(0);
    for (const m of motions) {
      expect(Math.hypot(...m.slice(0, 6))).toBeLessThan(1e-9);
      expect(Math.abs(kin.jointRate(m, joint))).toBeLessThan(1e-9);
    }
    const point = new Vector3().setFromMatrixPosition(parts[0].matrix).add(new Vector3(7, 5, 6));
    expect(pointDirections(kin, 0, point)).toBe(0);
    for (const dir of [new Vector3(1, 0, 0), new Vector3(0, 0, 1)]) expect(pushStep(kin, 0, point, dir, 1)).toBe('stuck');
    expect(point.clone().applyMatrix4(kin.poses[0]).distanceTo(point)).toBeLessThan(1e-6);
  }, 120_000);

  it.skipIf(!existsSync('ldraw'))("turns the 10001 Metroliner's parts with a coarser cut and leaves its frame where it is", async () => {
    const { mech } = await loadModel('models/10001-Metroliner.mpd', true);
    let turned = 0;
    for (const joint of mech.joints.keys()) {
      if (mech.joints[joint].kind !== 'revolute') continue;
      const kin = new Kinematics(mech);
      kin.drag.cut = 1e-4;
      const was = kin.poses[0].elements.slice();
      turned += Math.abs(kin.turnJoint(joint, 0.2));
      expect(Math.max(...was.map((x, i) => Math.abs(x - kin.poses[0].elements[i])))).toBeLessThan(1e-6);
    }
    expect(turned).toBeGreaterThan(1);
  }, 120_000);

  it('puts the model and the drag back where the trial step meets a value that is not finite', () => {
    const kin = new Kinematics(threeLinks(0.002));
    const { drag } = kin;
    const poses = kin.poses.map((p) => p.elements.join());
    const real = kin.pushStepByTiers.bind(kin);
    let tried = 0;
    kin.pushStepByTiers = (...args) => {
      real(...args); // moved, and then
      tried++;
      throw new NotFinite('a trial');
    };
    expect(pushDirections(kin, BAR, grab)).toBe(0);
    expect(tried).toBeGreaterThan(0);
    expect(kin.drag).toBe(drag);
    expect(kin.poses.map((p) => p.elements.join())).toEqual(poses);
  });

  const TEST_CAR = 'omr/8865-1 Test Car.mpd';
  it.skipIf(!existsSync('ldraw') || !existsSync(TEST_CAR))('swings the front arms of the 8865 Test Car', async () => {
    const { mech, parts } = await loadModel(TEST_CAR, true);
    for (const control of [37, 38]) {
      const kin = new Kinematics(mech, { lifted: true }); // as its function 5 is checked
      const body = mech.bodyOf[control];
      const point = new Vector3().setFromMatrixPosition(parts[control].matrix);
      expect(pointDirections(kin, body, point)).toBe(0);
      expect(pushDirections(kin, body, point)).toBeGreaterThan(0);
      const aim = aimJoint(kin, body, point);
      expect(aim).toBeGreaterThanOrEqual(0);
      const dir = wayOnJoint(kin, body, point, aim)!;
      holdForPush(kin, body, point);
      for (let i = 0; i < 3; i++) expect(pushStep(kin, body, point, dir, 1)).toBe('moved');
      // The arm itself, against the frame: it may turn on its axle or with it.
      expect(new Quaternion().setFromRotationMatrix(kin.poses[body]).angleTo(new Quaternion())).toBeGreaterThan(0.05);
      expect(kin.loopOpening().most).toBeLessThanOrEqual(0.001);
    }
  }, 120_000);

  // Let go, the springs bring the arm home by the poses it went through (see Kinematics.notePush), also
  // where the hand turned round, or passed home to the other side, or took a step back it had tried.
  it.skipIf(!existsSync('ldraw') || !existsSync(TEST_CAR)).each([
    ['12 LDU out', [12]],
    ['12 out and 3 back', [12, -3]],
    ['12 out and 14 back', [12, -14]],
    ['8 out, one tried and taken back, and one more', [8, 0, 1]],
  ] as [string, number[]][])("the 8865's springs bring its front arm home from %s", async (_, pushes) => {
    const { mech, parts } = await loadModel(TEST_CAR, true);
    const kin = new Kinematics(mech, { lifted: true });
    const body = mech.bodyOf[37];
    const point = new Vector3().setFromMatrixPosition(parts[37].matrix);
    pushDirections(kin, body, point);
    const dir = wayOnJoint(kin, body, point, aimJoint(kin, body, point))!;
    holdForPush(kin, body, point);
    for (const push of pushes) {
      if (push === 0) {
        const [before, way] = [kin.snapshot(), dir.clone()];
        expect(pushStep(kin, body, point, dir, 1)).toBe('moved');
        kin.restore(before);
        dir.copy(way);
      }
      if (push < 0) dir.negate();
      for (let i = 0; i < Math.abs(push); i++) expect(pushStep(kin, body, point, dir, 1)).toBe('moved');
      if (push < 0) dir.negate();
    }
    expect(kin.springsOut()).toBeGreaterThan(0.5);
    kin.letGoAfterDrag();
    let steps = 0;
    while (steps < 300 && kin.springTargets(1 / 30).length && kin.settleStep(1 / 30) > 0) steps++;
    expect(kin.springsOut()).toBeLessThan(0.02);
  }, 120_000);
});
