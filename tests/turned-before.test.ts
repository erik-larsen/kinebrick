import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { stepOffset } from '../src/first-steps.ts';
import { type Mechanism, meshesChanged, neverStops } from '../src/mechanism.ts';
import { turnedBefore } from '../src/turned-before.ts';

// The 952 Tractor's hitch lever p235, which its harrow row (function 5) lowers first: the harrow's
// gear then meets the power take-off, the mechanism is read afresh from where the parts stand, and
// the lever's angle starts at 0 there. The Mechanisms card took it for back as loaded, and left the
// harrow down for the row played next (22 December 2026). Read afresh here as the viewer does (see
// readWhereItIs in src/main.ts). Needs the OMR files and the library in ldraw/.
const file = 'omr/952-1 Tractor.mpd';
const ready = existsSync(file) && existsSync('ldraw/parts');
const LEVER = 235;

it.skipIf(!ready)("the 952's hitch lever is counted from its place as loaded, also once the mechanism is read afresh from where it stands", async () => {
  const model = await loadModel(file, true);
  let { mech, kin, parts } = model;
  let before: number[] = [];
  const offset = () => stepOffset({ mech, kin, setup: {}, turnsBefore: (joint: number) => before[joint] ?? 0 }, LEVER);
  const turnLever = (by: number) => {
    const body = mech.bodyOf[LEVER];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    for (let i = 0; i < 28; i++) kin.turnJoint(joint, by / 28, () => true);
    kin.letGoAfterDrag();
  };
  const readWhereItIs = () => {
    const back = kin.poses[0].clone().invert();
    const places = kin.poses.map((pose) => back.clone().multiply(pose));
    const [was, turns] = [mech, kin.jointAngles.map((a, j) => a + (before[j] ?? 0))];
    ({ mech, kin, parts } = model.read(parts.map((p, i) => ({ ...p, matrix: places[mech.bodyOf[i]].clone().multiply(p.matrix) }))));
    before = turnedBefore(mech, was, turns, (body) => places[body]);
  };

  turnLever(-1.39);
  expect(meshesChanged(mech, kin.poses)).toBe(true);
  readWhereItIs();
  expect(kin.jointAngles[kin.parentLink(mech.bodyOf[LEVER])!.joint]).toBe(0);
  expect(offset()).toBeCloseTo(-1.39, 6);

  // Read afresh as built, as a ring shifted, a part slid or a pin freed reads it: still counted.
  const [was, wasBefore] = [mech, before];
  const [poses, angles] = [kin.poses, kin.jointAngles];
  ({ mech, kin, parts } = model.read(parts));
  kin.poseAs(poses, angles);
  before = turnedBefore(mech, was, wasBefore);
  expect(offset()).toBeCloseTo(-1.39, 6);

  // Back up, out of mesh, and read afresh once more.
  turnLever(1.39);
  readWhereItIs();
  expect(offset()).toBeCloseTo(0, 6);
}, 120_000);

// The same row as the page plays it, each step stopped by the collision test: the harrow turned 0.7
// radians by p251, and the lever turned back up. Its pin p233 was then read on the lever and no longer
// on the frame, until parts were measured where the file's turns made exact put them (exactPoints.ts).
// It goes all the way, though its brick p234 then touches the pin p231, as built.
it.skipIf(!ready)("the 952's hitch lever goes back to its place as loaded, once its harrow has been turned", async () => {
  const model = await loadModel(file, true);
  let { mech, kin, parts } = model;
  let before: number[] = [];
  const built = parts.map((p) => p.matrix);
  const shapes = await partShapes(file, undefined, parts);
  const collisions = new Collisions(shapes.map((s, i) => (parts[i].path || mech.roles[i] === 'air hose' ? [] : s.shape)), mech.bodyOf, connectedPairs(mech), built);
  collisions.ignored = neverStops(mech);
  const placed = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  const lever = () => kin.parentLink(mech.bodyOf[LEVER])!.joint;
  const offset = () => stepOffset({ mech, kin, setup: {}, turnsBefore: (joint: number) => before[joint] ?? 0 }, LEVER);
  const turn = (part: number, by: number) => {
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    for (let left = by; Math.abs(left) > 1e-9; ) {
      const turned = kin.turnJoint(joint, Math.sign(left) * Math.min(0.05, Math.abs(left)), () => collisions.check(placed()) === null);
      if (Math.abs(turned) < 1e-9) break;
      left -= turned;
    }
    kin.letGoAfterDrag();
    if (!meshesChanged(mech, kin.poses)) return;
    const places = kin.poses.map((pose) => kin.poses[0].clone().invert().multiply(pose));
    const [was, turns] = [mech, kin.jointAngles.map((a, j) => a + (before[j] ?? 0))];
    ({ mech, kin, parts } = model.read(parts.map((p, i) => ({ ...p, matrix: places[mech.bodyOf[i]].clone().multiply(p.matrix) }))));
    before = turnedBefore(mech, was, turns, (b) => places[b]);
    collisions.keepNearAsLoaded = true;
    collisions.watch(mech.bodyOf, connectedPairs(mech), parts.map((p) => p.matrix));
  };
  turn(LEVER, -1.39);
  turn(251, 0.7);
  expect(kin.jointAngles[lever()]).toBeCloseTo(0, 3); // read afresh with the lever down
  expect(offset()).toBeCloseTo(-1.39, 3);
  turn(LEVER, -offset());
  expect(offset()).toBeCloseTo(0, 6);
}, 120_000);

// One joint between two bodies, or as given, and what the reading before it had turned.
describe('the turns kept over a reading', () => {
  const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const mechOf = (from: Vector3, to: Vector3, bodyA = 0, bodyB = 1, bodies = [[0], [1]], kind = 'revolute') =>
    ({ joints: [{ kind, bodyA, bodyB, from, to }], bodies: bodies.map((parts) => ({ parts })), bodyOf: bodies.flatMap((parts, b) => parts.map(() => b)) }) as unknown as Mechanism;
  const was = mechOf(V(0, 0, 0), V(0, 0, 20));
  const kept = (now: Mechanism) => turnedBefore(now, was, [0.4])[0];
  it('are kept by a part slid along its axle, whose joint is then further on', () => {
    expect(kept(mechOf(V(0, 0, 40), V(0, 0, 60)))).toBeCloseTo(0.4, 9);
  });
  it('are kept while a part is asked to slide, for when it turns again', () => {
    const slide = mechOf(V(0, 0, 0), V(0, 0, 20), 0, 1, [[0], [1]], 'slide');
    expect(turnedBefore(was, slide, turnedBefore(slide, was, [0.4]))[0]).toBeCloseTo(0.4, 9);
  });
  it('turn the other way where the joint is read from its other body, or its other end', () => {
    expect(kept(mechOf(V(0, 0, 0), V(0, 0, 20), 1, 0))).toBeCloseTo(-0.4, 9);
    expect(kept(mechOf(V(0, 0, 20), V(0, 0, 0)))).toBeCloseTo(-0.4, 9);
  });
  it('are none for a joint on another line, or of another kind', () => {
    expect(kept(mechOf(V(0, 20, 0), V(0, 20, 20)))).toBe(0);
    expect(kept(mechOf(V(0, 0, 0), V(0, 0, 20), 0, 1, [[0], [1]], 'ball'))).toBe(0);
  });
  it('are kept where one part of a body is read on the other now', () => {
    const two = mechOf(V(0, 0, 0), V(0, 0, 20), 0, 1, [[0, 1, 2], [3, 4]]);
    expect(turnedBefore(mechOf(V(0, 0, 0), V(0, 0, 20), 0, 1, [[0, 1], [2, 3, 4]]), { ...two }, [0.4])[0]).toBeCloseTo(0.4, 9);
  });
  it('are kept by both halves of a body read as two now, and none between them', () => {
    const one = mechOf(V(0, 0, 0), V(0, 0, 20), 0, 1, [[0], [1, 2]]);
    const now = (bodyA: number, bodyB: number) => mechOf(V(0, 0, 0), V(0, 0, 20), bodyA, bodyB, [[0], [1], [2]]);
    expect([now(0, 1), now(0, 2), now(1, 2)].map((m) => turnedBefore(m, one, [0.4])[0])).toEqual([0.4, 0.4, 0]);
  });
  it('are kept by a body read of two as large now, whichever of them had turned', () => {
    const now = mechOf(V(0, 0, 0), V(0, 0, 20), 0, 1, [[0], [1, 2]]);
    for (const turned of [1, 2]) expect(turnedBefore(now, mechOf(V(0, 0, 0), V(0, 0, 20), 0, turned, [[0], [1], [2]]), [0.4])[0]).toBeCloseTo(0.4, 9);
  });
  it('are none for a pin freed, whose two sides were one body before', () => {
    const one = mechOf(V(0, 0, 0), V(0, 0, 20), 0, 1, [[0, 1], [2]]);
    expect(turnedBefore({ ...mechOf(V(0, 0, 0), V(0, 0, 20)), bodyOf: [0, 1, 2] } as Mechanism, one, [0.4])[0]).toBe(0);
  });
});
