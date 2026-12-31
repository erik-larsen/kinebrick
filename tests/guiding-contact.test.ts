import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import type { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, keptFileName, pairNumber } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { likeParts, neverStops, turnsWithAWheel } from '../src/mechanism.ts';

// Steering on the floor, by hand, with the parts' contacts and the ground as the page has them. A loose part of each rocks along
// with the control until it meets something: the contact keeps it where it is, and the control goes on (guidesPast in
// src/kinematics.ts). Before, the control stopped there.
const rows = [
  { name: "the 9392 Quad Bike's handlebars", set: '9392-1', stopped: 0.005, goes: 0.22 },
  { name: "the 42022 Hot Rod's steering", set: '42022-1', stopped: 0.05, goes: 0.25 },
  { name: "the 42021 Snowmobile's handlebars", set: '42021-1', stopped: 0.057, goes: 0.25 },
];
const STEP = 0.0267; // a frame's turn at 15 turns a minute and 17 ms

async function onTheFloor(set: string) {
  const { model: ofSet, functions } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated;
  const model: string = functions[0].model ?? ofSet;
  const { mech, parts, text, kin: read } = await loadModel(model, true);
  const shapes = await partShapes(model, text, parts);
  const kin = new Kinematics(mech, {});
  kin.scrub = read.scrub;
  const matrices = parts.map((p) => p.matrix);
  const placed = (poses = kin.poses): Matrix4[] => matrices.map((m, i) => poses[mech.bodyOf[i]].clone().multiply(m));
  const built = placed();
  const connected = connectedPairs(mech);
  const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true, new Map());
  collisions.like = likeParts(mech, parts.map((p, i) => ({ name: p.name, matrix: built[i] })));
  for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
  collisions.ignored = neverStops(mech);
  collisions.turning = turnsWithAWheel(mech, matrices);
  const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${keptFileName(model)}.json`, 'utf-8')).near;
  collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
  collisions.prepare(1e9);
  const blocked = (): boolean => {
    const at = placed();
    const pair = collisions.check(at, kin.movedBy);
    const limit = pair ? null : kin.atLimit();
    const met = pair ?? (limit || kin.groundY === null ? null : collisions.belowGround(at, (i) => kin.groundOf(mech.bodyOf[i]), placed(kin.startPoses)));
    kin.met = () => met;
    kin.grazes ??= { ...collisions.grazes(placed, () => kin.movedBy), stands: () => !blocked() };
    return met !== null || limit !== null;
  };
  const body = mech.bodyOf[Number(/^p(\d+)/.exec([functions[0].control].flat()[0])![1])];
  const { joint } = kin.parentLink(body)!;
  return {
    kin,
    take: () => {
      kin.letGoAfterDrag();
      kin.drag.turning = { joint, grabbed: body };
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    },
    // As a hand asks: a step a frame, until one gives nothing.
    to: (goal: number) => {
      const way = Math.sign(goal - kin.jointAngles[joint]);
      for (let i = 0; i < 60; i++) {
        const left = way * (goal - kin.jointAngles[joint]);
        if (left < 1e-9 || Math.abs(kin.turnJoint(joint, way * Math.min(STEP, left), () => !blocked())) < 1e-9) break;
      }
      return kin.jointAngles[joint];
    },
    off: () => Math.max(...placed().map((m, i) => Math.hypot(...[12, 13, 14].map((c) => m.elements[c] - built[i].elements[c])))),
  };
}

describe.each(rows)('$name, on the floor', ({ set, stopped, goes }) => {
  it.skipIf(!existsSync('ldraw/parts') || !existsSync('omr'))('steer out and back and out again, either way, and come home', async () => {
    const { kin, take, to, off } = await onTheFloor(set);
    for (const way of [1, -1]) {
      take();
      for (let again = 0; again < 2; again++) {
        expect(way * to(way * 0.25)).toBeGreaterThan(goes - 0.005);
        expect(to(0)).toBeCloseTo(0, 6);
      }
    }
    expect(kin.guided.length).toBeGreaterThan(0);
    expect(Math.min(...kin.guided.map((g) => Math.abs(g.at)))).toBeLessThan(stopped + 0.005);
    expect(kin.loopOpening().most).toBeLessThan(0.001);
    expect(off()).toBeLessThan(0.05);
  }, 120_000);
});

// What a contact may do to a control, by the function check: a loose part that something meets goes along with what carries it, and
// comes home with it (it stayed where it had been taken, 245 LDU off on the 8257 Cyber Strikers' purple seat, while its joint was let go as the
// control turned back); and where the control would have to move something else instead, the contact stops it as before.
describe.skipIf(!existsSync('ldraw/parts') || !existsSync('omr'))('a contact met in the function check', () => {
  const check = (set: string, only: number) => {
    const out = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/check-functions.ts', '--one', `data/sets/${set}.json`, '--only', String(only)], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
    return JSON.parse(out).functions[only];
  };
  it.each([
    { name: "the 42079 Heavy Duty Forklift's mast", set: '42079-1', only: 1, goes: 1.5, guided: true },
    { name: "the 8257 Cyber Strikers' teal seat", set: '8257-1', only: 6, goes: -1.4, guided: true },
    { name: "the 8001 Battle Droid's head, which would take its torso along", set: '8001-1', only: 3, goes: 0.82, guided: false },
    { name: "the 8837 Pneumatic Excavator's steering, which would slew it", set: '8837-1', only: 3, goes: 1.05, guided: false },
  ])('$name', ({ set, only, goes, guided }) => {
    const found = check(set, only);
    expect(found.turned[0][goes > 0 ? 0 : 1]).toBeCloseTo(goes, 1);
    expect(Boolean(found.guided)).toBe(guided);
    for (const [far, turned] of found.back.flat()) {
      expect(far).toBeLessThan(0.2);
      expect(turned).toBeLessThan(0.2);
    }
  }, 120_000);
});
