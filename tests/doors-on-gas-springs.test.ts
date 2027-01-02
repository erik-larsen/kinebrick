import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { applyErrata, type Errata } from '../src/errata.ts';
import { Kinematics } from '../src/kinematics.ts';
import { orthonormalize, without } from '../src/linalg.ts';

// The 8466's steering column and right front hub as its booklet has them: the seven moves of its
// erratum, applied here so that the test does not wait for the erratum's own file. The model is read
// from a copy outside omr/, which takes no errata of its own, so they are never made twice.
const MOVES = [
  { id: "steering-shaft-upper", what: 'move', file: "8466 - 8466x1.ldr", line: "1 0 -94.137 -160.431 -82.586 0.572 0.61 0.549 -0.729 0.684 0 -0.375 -0.4 0.836 8466 - 8466x3.ldr", part: "p1139 4519", position: [-98.085, -160.438, -80], orientation: [0.5625, 0.6188, 0.549, -0.7403, 0.6729, 0, -0.3691, -0.4061, 0.836], evidence: 'trial', signedOff: null },
  { id: "steering-shaft-lower", what: 'move', file: "8466 - 8466x1.ldr", line: "1 0 -220 0 0 0.572 0.61 0.549 -0.729 0.684 0 -0.375 -0.4 0.836 8466 - 8466x4.ldr", part: "p1142 3706", position: [-219.989, 0, 0], orientation: [0.5625, 0.6188, 0.549, -0.7403, 0.6729, 0, -0.3691, -0.4061, 0.836], evidence: 'trial', signedOff: null },
  { id: "steering-cross-upper", what: 'move', file: "8466 - 8466x1.ldr", line: "1 7 -94.137 -160.431 -82.586 -0.549 0.306 0.778 0 0.93 -0.366 -0.836 -0.201 -0.51 3326b.dat", part: "p1145 3326b", position: [-98.085, -160.438, -80], orientation: [-0.549, 0.4121, 0.7277, 0, 0.8705, -0.493, -0.836, -0.2705, -0.4775], evidence: 'trial', signedOff: null },
  { id: "steering-wheel-turned", what: 'move', file: "8466 - 8466m2.ldr", line: "1 0 88 -40 -20 0 -1 0 0 0 -1 1 0 0 2741.dat", part: "p979 2741", position: [88, -40, -20], orientation: [0, -1, 0, 0.2705, 0, -0.9627, 0.9627, 0, 0.2704], evidence: 'trial', signedOff: null },
  { id: "steering-axle-turned", what: 'move', file: "8466 - 8466m2.ldr", line: "1 0 60 -40 -20 1 0 0 0 0 -1 0 1 0 4519.dat", part: "p980 4519", position: [60, -40, -20], orientation: [1, 0, 0, 0, 0.2705, -0.9627, 0, 0.9627, 0.2704], evidence: 'trial', signedOff: null },
  { id: "steering-joint-turned", what: 'move', file: "8466 - 8466m2.ldr", line: "1 7 40 -40 -20 0 0 1 1 0 0 0 1 0 3712.dat", part: "p981 3712", position: [40, -40, -20], orientation: [0, 0, 1, 0.9627, 0.2705, 0, -0.2704, 0.9627, 0], evidence: 'trial', signedOff: null },
  { id: "front-hub-right-turned", what: 'move', file: "8466 - 8466b.ldr", line: "1 0 -20 -20 160 -0.5 0.866 0 0.866 0.5 0 0 0 -1 32496.dat", part: "p674 32496", position: [-20, -20, 160], orientation: [0.5, -0.866, 0, -0.866, -0.5, 0, 0, 0, -1], evidence: 'trial', signedOff: null },
];

const NAME = '8466-1 4 X 4 Off-Roader.mpd';
const has = existsSync('ldraw/parts') && existsSync(`omr/${NAME}`);

// The 8466 with the seven moves made.
async function offRoader() {
  const { text, applied, refused } = applyErrata(readFileSync(`omr/${NAME}`, 'utf-8'), { set: '8466-1', entries: MOVES } as unknown as Errata, true, null);
  expect(refused).toEqual([]);
  expect(applied).toHaveLength(7);
  const file = join(mkdtempSync(join(tmpdir(), 'kinebrick-')), NAME);
  writeFileSync(file, text);
  return loadModel(file, true);
}

// The 8466's two doors each hang on a shock absorber used as a gas spring, and leave the car and
// every tyre where they are. Judged as the car's suspension, a door's motion lost a sliver of the
// steering (5e-5 of it), and a drag, which holds the steering, took the other door along (0.12 rad
// for 0.5). Such motions are kept whole (see freeMotionsOf).
it.skipIf(!has)("a drag of one of the 8466's doors leaves the other still", async () => {
  const { mech } = await offRoader();
  for (const [door, other] of [[134, 138], [138, 134]]) {
    const kin = new Kinematics(mech, { freeParts: 'wheels' });
    const jointOf = (part: number) => kin.parentLink(mech.bodyOf[part])!.joint;
    const joint = jointOf(door);
    kin.drag.turning = { grabbed: mech.bodyOf[door], joint };
    kin.holdWhatTheDragDoesntNeed(mech.bodyOf[door], () => kin.jointMotion(joint) !== null, joint);
    let went = 0;
    for (let i = 0; i < 10; i++) went += kin.turnJoint(joint, door === 134 ? -0.05 : 0.05);
    expect(Math.abs(went)).toBeCloseTo(0.5, 3);
    expect(Math.abs(kin.jointAngles[jointOf(other)])).toBeLessThan(1e-4);
    kin.letGoAfterDrag();
  }
}, 120000);

// Steered where it stands, by the knob on its roof (p289) and by its steering wheel (p979), the car
// stays where it is and all of it comes back. Its track rod's roll was dropped from the parked motions
// part of the way (see freeMotionsOf), and the whole car then rolled with the steering: 2.2 LDU, with
// up to 1.9 LDU left once steered back. And as it is steered the slip passes from one tyre to another, and the car goes sideways
// 3 to 10 times as fast from there: judged by where each step began, that lay a step further on the way out than on the way back,
// which left 0.07 LDU in steps of 0.02 (see FORETOLD_ROOT).
it.skipIf(!has)('the 8466 stays where it stands as it is steered, and comes back', async () => {
  const { mech, kin: loaded } = await offRoader();
  for (const [part, way] of [[289, 0.32], [979, 0.18]]) for (const size of [0.01, 0.005, 0.02]) {
    const kin = new Kinematics(mech, { freeParts: 'wheels' });
    kin.scrub = loaded.scrub;
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.drag.turning = { grabbed: body, joint };
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    const before = kin.poses.map((p) => p.clone());
    const off = (b: number) => Math.hypot(...[12, 13, 14].map((k) => kin.poses[b].elements[k] - before[b].elements[k]));
    let car = 0;
    for (const step of [size, -size]) {
      for (let i = 0; i < Math.round(way / size); i++) {
        kin.turnJoint(joint, step);
        car = Math.max(car, off(0));
      }
      if (step > 0) expect(kin.jointAngles[joint]).toBeCloseTo(way, 3);
    }
    expect(kin.jointAngles[joint]).toBeCloseTo(0, 6);
    expect(car).toBeLessThan(0.3);
    expect(Math.max(...before.map((_, b) => off(b)))).toBeLessThan(0.05);
    kin.letGoAfterDrag();
  }
}, 120000);

// With such motions taken out before the judging, the 42122 Jeep Wrangler, which leans on its axles
// with its tyres still, could also slide sideways as a whole: its tyres scrub as far as they go.
const JEEP = 'omr/42122-1 Jeep Wrangler.mpd';
it.skipIf(!existsSync('ldraw/parts') || !existsSync(JEEP))("the 42122 can't slide sideways as a whole on its tyres", async () => {
  const { mech } = await loadModel(JEEP, true);
  const kin = new Kinematics(mech, { freeParts: 'wheels' });
  // The whole car sliding along x, across its tyres, is no mix of its free motions: how much of it
  // they give.
  const free = orthonormalize(kin.freeMotions(), 1e-7);
  const slide = Array.from({ length: 6 * kin.bodyCount }, (_, i) => (i % 6 === 3 ? 1 / Math.sqrt(kin.bodyCount) : 0));
  const left = without(without(slide, free), free);
  expect(Math.hypot(...left)).toBeGreaterThan(0.1);
}, 60000);
