import { readdirSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, pairNumber } from '../src/collisions.ts';
import { noteNoWay } from '../src/givesWay.ts';
import { freePushStep, handStands, takePushStep } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { neverStops } from '../src/mechanism.ts';
import { placements } from '../src/placed.ts';
import { holdForPush } from '../src/push.ts';

// A hand's push as the viewer makes it, step by step (freePushStep, takePushStep, handStands), with its
// collision test: a part that only hangs gives way to it as it does to a turn and to the check's push.
async function handOn(set: string, part: number) {
  const file: string = JSON.parse(readFileSync(`data/sets/${set}-1.json`, 'utf-8')).curated.model;
  const { mech, parts } = await loadModel(file, true);
  const shapes = await partShapes(file);
  const built = parts.map((p) => p.matrix);
  const connected = connectedPairs(mech);
  const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true);
  for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
  collisions.ignored = neverStops(mech);
  const kept = readdirSync('data/collisions').find((f) => f.startsWith(`${set}-1 `))!;
  const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${kept}`, 'utf-8')).near;
  collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
  const body = mech.bodyOf[part];
  const grab = new Vector3().setFromMatrixPosition(parts[part].matrix);

  // Pushed one way (1) or the other (-1), at most `most` steps of 1 LDU; with `hangs` false, no part is known to hang.
  return (way: number, most: number, hangs = true) => {
    const kin = new Kinematics(mech);
    if (!hangs) kin.hangingParts = () => new Map();
    const place = placements();
    let tests = 0;
    const allowed = () => {
      tests++;
      const met = collisions.check(place(kin.poses, mech.bodyOf, built), kin.movedBy);
      kin.met = () => met;
      return met === null && kin.atLimit() === null;
    };
    holdForPush(kin, body, grab);
    const at = () => grab.clone().applyMatrix4(kin.poses[body]);
    const motions = () => {
      const free = kin.freeMotions();
      const own = kin.ownMotions(free, body, at());
      return own.length ? own : free;
    };
    let dir = new Vector3();
    for (const m of motions()) {
      const v = kin.pointVelocity(m, body, at());
      if (v.length() > dir.length()) dir = v;
    }
    dir.normalize().multiplyScalar(way);
    const step = (long = false) => {
      const [was, before, pull] = [at(), kin.snapshot(), dir.toArray()];
      const stands = handStands(kin, body, pull, allowed);
      if (!takePushStep(kin, body, at, (whole) => freePushStep(kin, body, at(), motions(), dir.clone(), (v) => v, [], 'try', 1, whole, dir.clone()))) return false;
      if (!stands(long)) {
        kin.restore(before);
        if (!long) noteNoWay(kin, body, pull);
        return false;
      }
      dir = at().sub(was).normalize();
      return true;
    };
    let steps = 0;
    while (steps < most && step()) steps++;
    const joint = kin.parentLink(body)!.joint;
    return { kin, step, steps, degrees: Math.abs((kin.jointAngles[joint] * 180) / Math.PI), tests: () => tests };
  };
}

describe('a hand that pushes a part', () => {
  it("tilts the 8285's bonnet over the engine, its hanging grille giving way", async () => {
    const push = await handOn('8285', 1069);
    // Without the rule: against its own grille, as in the viewer before 26 December 2026.
    expect(push(1, 200, false).degrees).toBeLessThan(10);
    const tilted = push(1, 90);
    expect(tilted.degrees).toBeGreaterThan(75);
    expect(tilted.kin.aside.turns.size).toBe(1);
  });

  it("tilts the 42065's body up, its hanging rear panel giving way to the receiver it meets", async () => {
    const push = await handOn('42065', 567);
    expect(push(-1, 200, false).degrees).toBeLessThan(2);
    expect(push(-1, 200).degrees).toBeGreaterThan(20);
    // Down it rests on the battery box, which gives way to nothing: held there, the next try is one test.
    const down = push(1, 200);
    expect(down.degrees).toBeLessThan(2);
    const before = down.tests();
    expect(down.step()).toBe(false);
    expect(down.tests() - before).toBe(1);
  });

  it('puts nothing aside for a longer trial step', async () => {
    const push = await handOn('42065', 567);
    const near = push(-1, 200, false).steps;
    const { kin, step } = push(-1, near);
    const stood = kin.jointAngles.slice();
    expect(step(true)).toBe(false);
    expect(kin.aside.turns.size).toBe(0);
    expect(kin.jointAngles).toEqual(stood);
    expect(step()).toBe(true);
    expect(kin.aside.turns.size).toBe(1);
  });
});
