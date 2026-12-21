import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { keptFileName } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { unreadFrictionJoints, weigh, weightStop } from '../src/weigh.ts';

// Stage 2 of dynamics (decision 755): named parts settle under their weight (Kinematics.weightStep),
// every other body held, friction holding, the collision test and the pairs that touch as built
// stopping them (weightStop). Needs the library in ldraw/ and the models in omr/.
const ready = existsSync('ldraw/parts');
const setUp = async (set: string, bodies: number[]) => {
  const model: string = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf8')).curated.model;
  const read = readParts(model, true);
  const shapes = await partShapes(model, read.text, read.parts);
  const { mech, parts } = await loadModel(model, true, undefined, shapes);
  const kin = new Kinematics(mech, { lifted: false });
  const meshes = parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape));
  const w = weigh(parts, meshes);
  parts.forEach((_, p) => {
    if (bodies.includes(mech.bodyOf[p])) kin.weights.set(p, { weight: w[p].weight, at: w[p].at.clone().applyMatrix4(kin.poses[mech.bodyOf[p]].clone().invert()) });
  });
  kin.weightFriction = unreadFrictionJoints(mech, parts.map((p) => p.name));
  const kept = JSON.parse(readFileSync(`data/collisions/${keptFileName(model)}.json`, 'utf8'));
  const placed = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  const stop = weightStop(mech, parts, meshes, placed(), kept.near, new Set(mech.loose));
  const hanging = [...kin.weightBodies()].flatMap((b) => mech.bodies[b].parts);
  const settle = (most: number) => {
    let steps = 0;
    let quiet = 0;
    const from = kin.weightDepth();
    while (steps < most) {
      const d = kin.weightStep(() => stop(placed(), hanging) === null);
      steps++;
      quiet = d < 0.01 ? quiet + 1 : 0;
      if (d === 0 || quiet >= 3) break;
    }
    return { steps, drop: kin.weightDepth() - from };
  };
  return { kin, mech, parts, settle };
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
  it.skipIf(!ready)('friction holds against weight: the 42088 bucket alone, on its two upright friction pins, cannot move under its weight', async () => {
    const { kin } = await setUp('42088-1', [24, 23]);
    expect(kin.weightFriction.length).toBeGreaterThan(0);
    expect(kin.weightCanMove()).toBe(false);
    expect(kin.weightStep()).toBe(0);
  }, 120_000);
});
