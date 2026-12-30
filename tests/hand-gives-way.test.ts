import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, pairNumber } from '../src/collisions.ts';
import { noteNoWay, noWayHere } from '../src/givesWay.ts';
import { heldBack, type HeldPair, stepHoldingBack } from '../src/heldBack.ts';
import { freePushStep, handStands, takePushStep } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { neverStops } from '../src/mechanism.ts';
import { placements } from '../src/placed.ts';
import { holdForPush } from '../src/push.ts';

// Whether a set's model can be read here: the OMR's files and the LDraw library are not in the repository.
const modelOf = (set: string): string => JSON.parse(readFileSync(`data/sets/${set}-1.json`, 'utf-8')).curated.model;
const ready = (set: string) => existsSync(modelOf(set)) && existsSync('ldraw/parts');

// A hand's push as the viewer makes it, step by step (freePushStep, takePushStep, handStands), with its
// collision test: a part that only hangs gives way to it as it does to a turn and to the check's push.
async function handOn(set: string, part: number) {
  const file = modelOf(set);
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

  // Pushed one way (1) or the other (-1), at most `most` steps of 1 LDU; with `hangs` false, no part is known to hang,
  // and with `holds`, what only swings into the push is held back.
  return (way: number, most: number, hangs = true, holds = false) => {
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
    const held: HeldPair[] = [];
    const step = (long = false) => {
      const [was, before, pull] = [at(), kin.snapshot(), dir.toArray()];
      let met: [number, number] | null = null;
      const take = (parts: number[], must: boolean) => {
        const stands = handStands(kin, body, pull, () => {
          const stood = allowed();
          met ??= kin.met!();
          return stood;
        });
        met = null;
        const free = motions();
        const stepOf = (whole: boolean) => {
          const found = freePushStep(kin, body, at(), free, dir.clone(), (v) => v, [], 'try', 1, whole, dir.clone());
          if (!found || !parts.length) return found;
          const motion = heldBack(kin, body, found.motion, free, parts);
          return motion ? { ...found, motion } : must ? null : found;
        };
        if (!takePushStep(kin, body, at, stepOf)) return 'none';
        if (stands(long)) return 'moved';
        kin.restore(before);
        return 'blocked';
      };
      const how = holds ? stepHoldingBack(kin, body, at, held, take, () => met, !long && !noWayHere(kin, body, pull)) : take([], false);
      if (how === 'blocked' && !long) noteNoWay(kin, body, pull);
      if (how !== 'moved') return false;
      dir = at().sub(was).normalize();
      return true;
    };
    let steps = 0;
    while (steps < most && step()) steps++;
    // How far the part itself stands turned: not its joint's angle, as the pins it hangs on may turn with it (see src/loosePins.ts).
    const turned = () => {
      const e = kin.poses[0].clone().invert().multiply(kin.poses[body]).elements;
      return (Math.acos(Math.min(1, (e[0] + e[5] + e[10] - 1) / 2)) * 180) / Math.PI;
    };
    const turn = () => (dir = dir.clone().negate());
    return { kin, step, turn, held, steps, degrees: turned(), tests: () => tests };
  };
}

describe('a hand that pushes a part', () => {
  it.skipIf(!ready('8285'))("tilts the 8285's bonnet over the engine, its hanging grille giving way", async () => {
    const push = await handOn('8285', 1069);
    // Without the rule: against its own grille, as in the viewer before 26 December 2026.
    expect(push(1, 200, false).degrees).toBeLessThan(10);
    const tilted = push(1, 90);
    expect(tilted.degrees).toBeGreaterThan(75);
    // The grille p1074 stands far aside; besides it only loose pins of the bonnet may, by a hair (p1140 and p1149, 0.02 rad).
    const { kin } = tilted;
    const { bodyOf, loosePins } = kin.mech;
    const grille = kin.hangingParts().get(bodyOf[1074])!;
    expect(Math.abs(kin.aside.turns.get(grille)!)).toBeGreaterThan(1);
    const pins = new Set(loosePins!.map((b) => kin.hangingParts().get(b)));
    for (const [joint, turn] of kin.aside.turns) {
      if (joint === grille) continue;
      expect(pins.has(joint)).toBe(true);
      expect(Math.abs(turn)).toBeLessThan(0.03);
    }
  });

  it.skipIf(!ready('42065'))("tilts the 42065's body up, its hanging rear panel giving way to the receiver it meets", async () => {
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

  it.skipIf(!ready('42065'))("tilts the 42065's body on past where its receiver swung into the frame, and all comes home", async () => {
    const push = await handOn('42065', 567);
    const { kin, step, turn, held, steps, degrees } = push(-1, 200, true, true);
    expect(degrees).toBeGreaterThan(35);
    expect(held.length).toBeGreaterThan(0);
    turn();
    let home = 0;
    while (home < steps && step()) home++;
    expect(home).toBe(steps);
    for (const angle of kin.jointAngles) expect(Math.abs(angle)).toBeLessThan(0.01);
    expect(held).toHaveLength(0);
  });

  it.skipIf(!ready('42065'))("keeps the way the 42065's rear panel gave way by, where the axle its body hangs on turns with it", async () => {
    const push = await handOn('42065', 567);
    const { kin, step, turn } = push(-1, 0);
    // The axle p546, held to the beams that tilt with the body.
    const own = kin.parentLink(kin.mech.bodyOf[567])!;
    expect(own.parent).toBe(kin.mech.bodyOf[546]);
    kin.drag.heldJoints.add(kin.parentLink(own.parent)!.joint);
    let steps = 0;
    while (steps < 200 && step()) steps++;
    expect(steps).toBeGreaterThan(80);
    expect(Math.abs(kin.jointAngles.at(own.joint)!)).toBeLessThan(1e-9);
    const kept = kin.aside.way.length;
    turn();
    // Nearly every step home takes a step of the way off it.
    for (let i = 0; i < 40; i++) expect(step()).toBe(true);
    expect(kept - kin.aside.way.length).toBeGreaterThan(35);
  });

  it.skipIf(!ready('42065'))('puts nothing aside for a longer trial step', async () => {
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
