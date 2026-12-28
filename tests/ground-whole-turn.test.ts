// What turns with a wheel meets the ground by the lowest it comes over a whole turn (Collisions.belowGround):
// the 8218 Trike's front axle p64 reaches the ground as the fork is steered to its end, and by the parts as
// they stood the end moved with the wheel, and the wheel, rolled on, brought the axle's corner down and stopped
// the trike.
import { existsSync, readFileSync } from 'node:fs';
import type { Matrix4 } from 'three';
import { expect, test } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, pairNumber } from '../src/collisions.ts';
import { neverStops, turnsWithAWheel } from '../src/mechanism.ts';

const MODEL = 'omr/8218-1 Trike Tourer.mpd';
const FORK = 60; // the handlebar the row turns, freed at its pin p45
const PIN = 45;
const WHEEL = 66;

// The OMR's files and the LDraw library are not in the repository.
test.skipIf(!existsSync(MODEL) || !existsSync('ldraw/parts'))("the 8218's fork ends at the same place however its front wheel stands, and the wheel rolls on from there", async () => {
  const model = JSON.parse(readFileSync('data/sets/8218-1.json', 'utf-8')).curated.model as string;
  expect(model).toBe(MODEL);
  const loaded = await loadModel(MODEL, true);
  const shapes = await partShapes(MODEL);
  const near = JSON.parse(readFileSync(`data/collisions/${MODEL.replace(/^omr\//, '').replace(/\.mpd$/, '')}.json`, 'utf-8')).near as [number, number][];
  // The fork turned one way to its end with the wheel rolled `by` first, and how far the wheel then rolls of 10 radians.
  const steered = (by: number) => {
    const { parts, mech, kin } = loaded.read(loaded.parts, new Set([PIN]));
    const built = parts.map((p) => p.matrix);
    const connected = connectedPairs(mech);
    const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true);
    for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
    collisions.ignored = neverStops(mech);
    collisions.turning = turnsWithAWheel(mech, built);
    collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
    const placed = (): Matrix4[] => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const stood = placed();
    let met: unknown = null;
    const allowed = () => {
      const now = placed();
      met = collisions.check(now) ?? kin.atLimit() ?? collisions.belowGround(now, (i) => kin.groundOf(mech.bodyOf[i]), stood);
      return met === null;
    };
    const turn = (part: number, angle: number, step: number) => {
      const body = mech.bodyOf[part];
      const joint = kin.parentLink(body)!.joint;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      let went = 0;
      while (went < angle - 1e-9) {
        const by = kin.turnJoint(joint, Math.min(step, angle - went), allowed);
        if (Math.abs(by) < 1e-9) break;
        went += by;
      }
      kin.letGoAfterDrag();
      return went;
    };
    if (by) turn(WHEEL, by, 0.05);
    const end = turn(FORK, 3, 0.005);
    const at = met;
    return { end, at, rolled: turn(WHEEL, 10, 0.05) };
  };
  const ends = [0, 0.2, 0.4, 0.6].map(steered);
  for (const { at, end, rolled } of ends) {
    expect(at).toEqual([64, 64]);
    expect(Math.abs(end - ends[0].end)).toBeLessThan(1e-3);
    expect(end).toBeGreaterThan(0.8);
    expect(rolled).toBeCloseTo(10, 6);
  }
}, 60_000);
