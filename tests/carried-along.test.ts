import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { AirPlay } from '../src/airPlay.ts';
import { carriedAlong } from '../src/carriedAlong.ts';
import { Collisions, connectedPairs, keptFileName, pairNumber } from '../src/collisions.ts';
import { freePushStep, handStands, takePushStep } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { neverStops } from '../src/mechanism.ts';
import { placements } from '../src/placed.ts';
import { pushDirections, rollsAlong, rollsStraight } from '../src/push.ts';

// Whether a set's model can be read here: an OMR file and the LDraw library are not in the repository, one of our
// own models is, packed with its parts.
const modelOf = (set: string): string => JSON.parse(readFileSync(`data/sets/${set}-1.json`, 'utf-8')).curated.model;
const ready = (set: string) => existsSync(modelOf(set)) && (modelOf(set).startsWith('models/') || existsSync('ldraw/parts'));

// A model pushed by hand along the ground, by a part of the body it stands on, as the locomotion test pushes it:
// with the viewer's holds and its collision test, in steps of 1 LDU.
async function rolled(set: string, part: number) {
  const file = modelOf(set);
  const { mech, parts } = await loadModel(file, true);
  const read = readParts(file, true);
  const shapes = await partShapes(file, read.text, read.parts);
  const built = parts.map((p) => p.matrix);
  const connected = connectedPairs(mech);
  const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true);
  for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
  collisions.ignored = neverStops(mech);
  const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${keptFileName(file)}.json`, 'utf-8')).near;
  collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
  const body = mech.bodyOf[part];
  const grab = new Vector3().setFromMatrixPosition(parts[part].matrix);

  // Pushed one way (1) or the other (-1), at most `most` steps; with `carried`, by the rule. How many steps it went.
  // `air`: with the air held in its cylinders, as the page holds it.
  return (way: number, most: number, carried: boolean, air = false) => {
    const kin = new Kinematics(mech);
    if (air) new AirPlay(mech, parts).set(kin);
    const place = placements();
    const allowed = () => {
      const met = collisions.check(place(kin.poses, mech.bodyOf, built), kin.movedBy);
      kin.met = () => met;
      return met === null && kin.atLimit() === null;
    };
    const forward = new Vector3(0, 1, 0).cross(mech.treads[kin.contactTreads[0]].axis).normalize();
    const at = () => grab.clone().applyMatrix4(kin.poses[body]);
    expect(pushDirections(kin, body, grab)).toBeGreaterThan(0);
    expect(rollsAlong(kin, body, grab, forward)).toBe(true);
    const goesOn = rollsStraight(kin, body, grab, forward) ? rollsStraight : rollsAlong;
    kin.holdWhatTheDragDoesntNeed(body, () => goesOn(kin, body, at(), forward));
    const pull = forward.clone().multiplyScalar(way);
    let steps = 0;
    for (; steps < most; steps++) {
      const before = kin.snapshot();
      const take = (): boolean => {
        const stands = handStands(kin, body, pull.toArray(), allowed);
        const free = kin.freeMotions();
        const own = kin.ownMotions(free, body, at());
        const motions = own.length ? own : free;
        const step = takePushStep(kin, body, at, (whole) => {
          const found = freePushStep(kin, body, at(), motions, pull.clone(), (v) => v, [], 'try', 1, whole, pull.clone());
          return found && carried ? { ...found, motion: carriedAlong(kin, body, found.motion, motions) } : found;
        });
        if (step && stands(false)) return true;
        kin.restore(before);
        return false;
      };
      if (!kin.pushStepHoldingEnds(body, take, allowed, (stood) => stood)) break;
    }
    return { steps, went: at().sub(grab).dot(pull) };
  };
}

describe('a model pushed along the ground', () => {
  // How far each went before the rule, forward and back (the locomotion test of 2026-12-26).
  for (const [set, part, why, stops] of [
    ['8815', 58, "its engine's cylinder, on two hinges in a row", [32, null]],
    // Without the rule it stops after 14 steps and 24; with the bodies that have no joint left out of the rule, after 1 and 2.
    ['42078', 0, 'the crosses of its universal joints, which have no joint of their own', [null, null]],
    ['42099', 1149, 'its rear tie rod, on two ball joints', [11, 12]],
    ['42054', 989, 'its steering links', [46, 47]],
    // Built as its file has it, it stopped after 37 and 56 steps; with its errata of 26 December it rolls on without the rule too.
    ['8845', 123, "the cross of its universal joint, which has no joint of its own", [null, null]],
  ] as const) {
    it.skipIf(!ready(set))(`carries what hangs loosely along: the ${set}, ${why}`, async () => {
      const push = await rolled(set, part);
      for (const [i, way] of [1, -1].entries()) {
        const stop = stops[i];
        if (stop !== null) expect(push(way, 100, false).steps).toBe(stop);
        const { steps, went } = push(way, 100, true);
        expect(steps).toBe(100);
        expect(went).toBeGreaterThan(98);
      }
    }, 120000);
  }

  // With its air held, a false motion (see apart in kinematics.ts) made its front hub look able to stand still: the bar
  // p270 on the hub was held to it, went round with it, and met p105 after 11 LDU, and p99 after 103 the other way.
  it.skipIf(!ready('42080'))('rolls the 42080 with the bar at its front axle standing', async () => {
    const push = await rolled('42080', 295);
    for (const way of [1, -1]) expect(push(way, 120, true, true).steps).toBe(120);
  }, 120000);

  it.skipIf(!ready('8815'))('leaves alone what the roll drives, and a motion with nothing loose in it', async () => {
    const { mech, parts } = await loadModel('omr/8815-1 Speedway Bandit.mpd', true);
    const kin = new Kinematics(mech);
    const body = kin.standingBody(0);
    // Held as a push of the frame holds it: the steering stands.
    const grab = new Vector3().setFromMatrixPosition(parts[58].matrix);
    const forward = new Vector3(0, 1, 0).cross(mech.treads[kin.contactTreads[0]].axis).normalize();
    kin.holdWhatTheDragDoesntNeed(body, () => rollsStraight(kin, body, grab, forward));
    const free = kin.freeMotions();
    const roll = free.reduce((sum, m) => sum.map((x, i) => x + m[i]), new Array(free[0].length).fill(0));
    const carried = carriedAlong(kin, body, roll, free);
    // The model goes as it went, and each wheel on the ground turns on its axle as it did: it rolls.
    for (const b of new Set([0, body])) for (let k = 0; k < 6; k++) expect(carried[6 * b + k]).toBeCloseTo(roll[6 * b + k], 6);
    const spin = (m: number[], tread: (typeof mech.treads)[number]) => [0, 1, 2].reduce((sum, k) => sum + m[6 * tread.body + k] * tread.axis.getComponent(k), 0);
    for (const i of kin.contactTreads) expect(spin(carried, mech.treads[i])).toBeCloseTo(spin(roll, mech.treads[i]), 6);
    expect(carriedAlong(kin, body, roll, [roll])).toEqual(roll);
  });
});
