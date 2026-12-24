import { existsSync, readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { keptFileName } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { hangOn, weightStop } from '../src/weigh.ts';

// Stage 2 of dynamics (decision 755): named parts settle under their weight (Kinematics.weightStep),
// every other body held, friction holding, the collision test and the pairs that touch as built
// stopping them (weightStop). Needs the library in ldraw/ and the models in omr/.
const ready = existsSync('ldraw/parts');
const setUp = async (set: string, bodies: number[] | null, alone = false) => {
  const curated = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf8')).curated;
  const model: string = curated.model;
  const read = readParts(model, true);
  const shapes = await partShapes(model, read.text, read.parts);
  const { mech, parts } = await loadModel(model, true, undefined, shapes);
  const kin = new Kinematics(mech, { lifted: false });
  const meshes = parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape));
  // The bodies given, or with none the parts the set's lists name (their `hangs`).
  const listed: number[] = curated.functions.flatMap((f: { hangs?: string[] }) => (f.hangs ?? []).map((ref) => Number(/^p(\d+)/.exec(ref)![1])));
  hangOn(kin, parts, meshes, bodies ? parts.flatMap((_, p) => (bodies.includes(mech.bodyOf[p]) ? [p] : [])) : listed);
  const kept = JSON.parse(readFileSync(`data/collisions/${keptFileName(model)}.json`, 'utf8'));
  const placed = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  // `alone`: as the viewer settles them at once, the rest taken as one body and no kept file.
  const stop = weightStop(mech, parts, meshes, placed(), alone ? null : kept.near, new Set(mech.loose), alone ? kin.weightBodies() : undefined);
  const hanging = [...kin.weightBodies()].flatMap((b) => mech.bodies[b].parts);
  const settle = (most: number) => kin.weightSettle(most, () => stop(placed(), hanging) === null);
  return { kin, mech, parts, settle, hanging };
};

describe('weight on named parts', () => {
  it.skipIf(!ready)("the 42088 Cherry Picker's bucket, released on its hanger, settles a little to where it hangs and stops", async () => {
    // The hanger b22 on its pin across the boom's tip, b24 and the bucket b23 on its upright friction pins.
    const { kin, settle } = await setUp('42088-1', [22, 24, 23]);
    expect(kin.weightCanMove()).toBe(true);
    const { steps, drop } = settle(300);
    expect(drop).toBeGreaterThan(0.1);
    expect(drop).toBeLessThan(1);
    expect(steps).toBeLessThan(30);
    // At rest: a step more brings it down by no more than rounding.
    expect(kin.weightStep()).toBeLessThan(0.01);
  }, 120_000);
  it.skipIf(!ready)("the 8049 Log Loader's grab, drawn swung out on its two pivots, falls to where it hangs", async () => {
    const { settle } = await setUp('8049-1', [58, 59, 60, 61, 62, 63]);
    const { steps, drop } = settle(300);
    expect(drop).toBeGreaterThan(5);
    expect(steps).toBeLessThan(60);
  }, 120_000);
  it.skipIf(!ready)("the viewer's settling at once, which looks at the hanging parts' pairs alone, brings the 42088's bucket and the 8049's grab where the check's does", async () => {
    for (const [set, bodies] of [['42088-1', [22, 24, 23]], ['8049-1', [58, 59, 60, 61, 62, 63]]] as const) {
      const whole = await setUp(set, [...bodies]);
      const alone = await setUp(set, [...bodies], true);
      const a = whole.settle(300);
      const b = alone.settle(300);
      expect(b).toEqual(a);
      for (const body of bodies) expect(alone.kin.poses[body].elements).toEqual(whole.kin.poses[body].elements);
    }
  }, 240_000);
  it.skipIf(!ready)("the 8273 Truck's fork stays hanging as its jib is turned in one drag, weight steps between the drag's steps, and the drag keeps its holds", async () => {
    const { kin, mech, settle, hanging } = await setUp('8273-1', null);
    settle(300);
    const body = mech.bodyOf[465];
    const joint = kin.parentLink(body)!.joint;
    const tilt = (from: Matrix4) => (Math.acos(Math.min(1, kin.poses[mech.bodyOf[hanging[0]]].clone().multiply(from.clone().invert()).elements[5])) * 180) / Math.PI;
    const start = kin.poses[mech.bodyOf[hanging[0]]].clone();
    const carrier = kin.parentLink([...kin.weightBodies()][0])!.parent;
    const carrierStart = kin.poses[carrier].clone();
    kin.drag.turning = { grabbed: body, joint };
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    const { drag } = kin;
    const held = [...drag.held];
    let most = 0;
    let turned = 0;
    for (let i = 0; i < 100; i++) {
      turned += kin.turnJoint(joint, 0.1);
      settle(10);
      most = Math.max(most, tilt(start));
      expect(kin.drag).toBe(drag);
    }
    expect([...drag.held]).toEqual(held);
    expect(Math.abs(turned)).toBeGreaterThan(9.9);
    // What carries it did turn (its up against where it was), and the fork hangs as it did.
    expect(kin.poses[carrier].clone().multiply(carrierStart.invert()).elements[5]).toBeLessThan(0.9999);
    expect(most).toBeLessThan(1);
  }, 240_000);
  it.skipIf(!ready)('friction holds against weight: the 42088 bucket alone, on its two upright friction pins, cannot move under its weight', async () => {
    const { kin } = await setUp('42088-1', [24, 23]);
    expect(kin.weightFriction.length).toBeGreaterThan(0);
    expect(kin.weightCanMove()).toBe(false);
    expect(kin.weightStep()).toBe(0);
  }, 120_000);
});
