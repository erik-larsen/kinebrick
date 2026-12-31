// What a control does once it is let go at its stop and worked again: the page then reads the mechanism afresh where it
// stands, if its gears mesh otherwise (see meshAfresh in main.ts). The stop is still there (see Collisions.watch's
// `shifted` and `geared`), and what the control worked it works on (see findMeshes' `built`). With the sets' own shapes.
import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, keptFileName, pairNumber } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { meshedOtherwise, meshNames, neverStops, turnsWithAWheel, type Mechanism } from '../src/mechanism.ts';
import { findCatches, findSliders } from '../src/shift.ts';

// A set's model worked as the page works it: a part turned on its joint by a drag, and let go.
async function onThePage(model: string) {
  const loaded = await loadModel(model, true);
  const read = readParts(model, true);
  const shapes = await partShapes(model, read.text, read.parts);
  const n = loaded.parts.length;
  let { mech, parts, kin }: { mech: Mechanism; parts: typeof loaded.parts; kin: Kinematics } = loaded;
  const builtMeshes = meshNames(mech.gears, mech.meshes);
  const built = parts.map((p) => p.matrix);
  const placed = (): Matrix4[] => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connectedPairs(mech), built, true);
  const connected = () => {
    const all = connectedPairs(mech);
    for (const c of findCatches(parts, findSliders(parts, mech, loaded.table), mech.roles)) for (const ring of c.ring.riders ?? [c.ring.part]) all.add(c.part < ring ? `${c.part},${ring}` : `${ring},${c.part}`);
    for (const key of collisions.faceToFace(mech, parts.map((p) => p.matrix)).keys()) all.add(key);
    return all;
  };
  const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${keptFileName(model)}.json`, 'utf-8')).near;
  collisions.ignored = neverStops(mech);
  collisions.turning = turnsWithAWheel(mech, built);
  collisions.setNear(collisions.candidates(mech.bodyOf, connected(), built), new Set(near.map(([a, b]) => pairNumber(a, b, n))), built, built);
  collisions.watch(mech.bodyOf, connected(), built);
  // Which way round a joint's line runs is each reading's own: a turn goes by the line as first read.
  const lineOf = (part: number) => {
    const joint = mech.joints[kin.parentLink(mech.bodyOf[part])!.joint];
    return joint.to.clone().sub(joint.from);
  };
  const lines = new Map<number, Vector3>();
  const turn = (part: number, by: number) => {
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    if (!lines.has(part)) lines.set(part, lineOf(part));
    const way = lineOf(part).dot(lines.get(part)!) < 0 ? -1 : 1;
    let went = 0;
    while (Math.abs(went) < Math.abs(by) - 1e-6) {
      const step = Math.sign(by) * Math.min(0.25, Math.abs(by) - Math.abs(went));
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const got = way * kin.turnJoint(joint, way * step, () => !collisions.check(placed(), kin.movedBy));
      went += got;
      if (Math.abs(got) < Math.abs(step) - 1e-4) break;
    }
    return went;
  };
  // Whether it was read afresh: `anyway`, also where the page has no need to.
  const letGo = (anyway = false) => {
    kin.letGoAfterDrag();
    const lasting = new Set([...builtMeshes, ...meshNames(mech.gears, mech.meshes)]);
    const geared = meshedOtherwise(mech, kin.poses, lasting);
    if (!geared.length && !anyway) return false;
    const back = kin.poses[0].clone().invert();
    ({ mech, parts, kin } = loaded.read(placed().map((matrix, i) => ({ ...parts[i], matrix: back.clone().multiply(matrix) })), new Set(), new Set(), lasting));
    collisions.keepNearAsLoaded = true;
    collisions.ignored = neverStops(mech);
    collisions.watch(mech.bodyOf, connected(), placed(), mech.bodyOf.map((body) => kin.whole(body)), null, new Set(), geared);
    return true;
  };
  // Where a part is, against the frame.
  const frame = mech.bodyOf.indexOf(0);
  const at = (part: number) => {
    const now = placed();
    return new Vector3().setFromMatrixPosition(now[frame].clone().invert().multiply(now[part]));
  };
  return { turn, letGo, at };
}

const FORKLIFT = 'omr/8416-1 Forklift.mpd';
const OFF_ROADER = 'omr/8466-1 4 X 4 Off-Roader.mpd';
const HOVERCRAFT = 'omr/42076-1 Hovercraft.mpd';
const TRACKED = 'omr/42069-1 Extreme Adventure.mpd';
const CHASSIS = 'models/956-Auto Chassis.mpd';
const BUGGY = 'models/8841-Dune Buggy.mpd';
const missing = (model: string) => !existsSync(model) || !existsSync('ldraw/parts');

describe('a control let go at its stop, and worked again', () => {
  // At their locks these two have their rack on another gear than as built, but on an equal one of the same shaft, for which
  // the page reads nothing afresh (see meshedOtherwise). It may for something else.
  it.skipIf(missing(FORKLIFT)).each([false, true])("is stopped there again: the 8416's steering knob p670, read afresh: %s", async (anyway) => {
    const { turn, letGo } = await onThePage(FORKLIFT);
    expect(turn(670, 2)).toBeCloseTo(1.43, 1);
    expect(letGo(anyway)).toBe(anyway);
    expect(turn(670, 0.5)).toBeLessThan(0.005);
    expect(turn(670, -0.3)).toBeCloseTo(-0.3, 2);
  }, 120_000);

  it.skipIf(missing(OFF_ROADER))("is never held fast there: the 8466's steering wheel p979, at one lock and the other", async () => {
    const { turn, letGo } = await onThePage(OFF_ROADER);
    expect(turn(979, 1.5)).toBeCloseTo(0.95, 1);
    expect(letGo()).toBe(true);
    expect(turn(979, -3)).toBeLessThan(-1.8);
    expect(letGo()).toBe(true);
    expect(turn(979, 0.5)).toBeCloseTo(0.5, 2);
  }, 120_000);

  // The rack p646 stops against p670 and p671, and another gear is on its teeth at the lock than as built.
  it.skipIf(missing(BUGGY)).each([false, true])("is stopped where it was as built, on every way: the 8841's steering gear p683, read afresh: %s", async (anyway) => {
    const { turn, letGo } = await onThePage(BUGGY);
    expect(turn(683, 5)).toBeCloseTo(3.215, 2);
    expect(letGo(anyway)).toBe(anyway);
    expect(turn(683, -8)).toBeCloseTo(-6.43, 2);
    letGo(anyway);
    expect(turn(683, 8)).toBeCloseTo(6.43, 2);
  }, 120_000);

  // The control, a part it moves, how far that goes from one end to the other, and how far to turn.
  const works: [string, string, number, number, number, number][] = [
    [TRACKED, "the 42069's knob p639 its front track unit p1780", 639, 1780, 12, 6],
    [HOVERCRAFT, "the 42076's gear p374 its propeller pod p596", 374, 596, 50, 3],
    [CHASSIS, "the 956's gear p168 its right front seat p143", 168, 143, 80, 10],
  ];
  for (const [model, what, control, part, far, by] of works) it.skipIf(missing(model))(`still moves what it moved: ${what}`, async () => {
    const { turn, letGo, at } = await onThePage(model);
    turn(control, by);
    const one = at(part);
    letGo();
    turn(control, -by);
    expect(at(part).distanceTo(one)).toBeGreaterThan(far);
  }, 240_000);
});
