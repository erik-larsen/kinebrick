// A control at its stop is still stopped there once the page has read the mechanism afresh where it stands, as it
// does when a control let go leaves other gears in mesh (see Collisions.watch's `shifted`): the 42076's steering
// gear and the 8416's steering knob, with their own shapes.
import { existsSync, readFileSync } from 'node:fs';
import type { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, keptFileName, pairNumber } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { meshesChanged, neverStops, turnsWithAWheel, type Mechanism } from '../src/mechanism.ts';
import { findCatches, findSliders } from '../src/shift.ts';

const HOVERCRAFT = 'omr/42076-1 Hovercraft.mpd';
const FORKLIFT = 'omr/8416-1 Forklift.mpd';

// How far a part goes on past its stop, once read afresh there, and how far it then goes back.
async function pastItsStop(model: string, part: number, to: number, pair: [number, number]) {
  const loaded = await loadModel(model, true);
  const read = readParts(model, true);
  const shapes = await partShapes(model, read.text, read.parts);
  const n = loaded.parts.length;
  let { mech, parts, kin }: { mech: Mechanism; parts: typeof loaded.parts; kin: Kinematics } = loaded;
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
  let met: [number, number] | null = null;
  const turn = (by: number) => {
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    met = null;
    const went = kin.turnJoint(joint, by, () => !(met = collisions.check(placed(), kin.movedBy)));
    kin.letGoAfterDrag();
    return went;
  };
  const way = () => {
    const joint = mech.joints[kin.parentLink(mech.bodyOf[part])!.joint];
    return joint.to.clone().sub(joint.from);
  };
  expect(turn(to + 0.2)).toBeCloseTo(to, 1);
  expect(turn(0.05)).toBeLessThan(0.005); // up to the stop itself
  expect(met).toEqual(pair);
  expect(meshesChanged(mech, kin.poses)).toBe(true);
  const before = way();
  const back = kin.poses[0].clone().invert();
  ({ mech, parts, kin } = loaded.read(placed().map((matrix, i) => ({ ...parts[i], matrix: back.clone().multiply(matrix) }))));
  collisions.keepNearAsLoaded = true;
  collisions.ignored = neverStops(mech);
  collisions.watch(mech.bodyOf, connected(), placed(), mech.bodyOf.map((body) => kin.whole(body)), null, new Set());
  const same = way().dot(before) < 0 ? -1 : 1;
  const on = Math.abs(turn(same * 0.5));
  const metAgain = met;
  return { on, metAgain, back: Math.abs(turn(-same * 0.3)) };
}

describe('a control at its stop, read afresh there', () => {
  it.skipIf(!existsSync(HOVERCRAFT) || !existsSync('ldraw/parts'))("the 42076's steering gear p374 stays at it, and turns back", async () => {
    const { on, metAgain, back } = await pastItsStop(HOVERCRAFT, 374, 0.36, [177, 189]);
    expect(on).toBeLessThan(0.001);
    expect(metAgain).toEqual([177, 189]);
    expect(back).toBeCloseTo(0.3, 2);
  }, 120_000);
  it.skipIf(!existsSync(FORKLIFT) || !existsSync('ldraw/parts'))("the 8416's steering knob p670 too", async () => {
    const { on, back } = await pastItsStop(FORKLIFT, 670, 1.43, [358, 372]);
    expect(on).toBeLessThan(0.001);
    expect(back).toBeCloseTo(0.3, 2);
  }, 120_000);
});
