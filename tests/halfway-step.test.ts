import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A step of a turn goes by the motion halfway through it (motionHalfway in src/kinematics.ts), so that a stroke out and the
// stroke back are each other's mirror. Gone by the motion at each step's start, what the loops don't hold crept on with every
// stroke, by more the longer the frames: an arm of the 42022's steering by 0.23 degrees a round at 17 ms a frame.
const DEGREES = 180 / Math.PI;
const rows = [
  { name: "the 42022 Hot Rod's steering", set: '42022-1', fn: 1, swing: 0.2 },
  { name: "the 42000 Grand Prix Racer's front arms", set: '42000-1', fn: 6, swing: 0.1 },
];

// The function's control, on the ground or lifted as its row is, turned `rounds` times up and down by `swing` radians, with no contacts: how far the joint that is
// furthest from where it stood a round before is from there, in degrees, for each round; and the searches made for a step.
async function strokes(set: string, fn: number, swing: number, step: number, rounds: number) {
  const { model, functions } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated;
  const row = functions[fn - 1];
  const part = Number(/^p(\d+)/.exec([row.control].flat()[0])![1]);
  const { mech, kin: built } = await loadModel(row.model ?? model, true);
  const kin = new Kinematics(mech, { lifted: !!row.lifted });
  kin.scrub = built.scrub;
  const body = mech.bodyOf[part];
  const { joint } = kin.parentLink(body)!;
  kin.drag.turning = { joint, grabbed: body };
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const search = kin.jointMotion.bind(kin);
  let searches = 0;
  kin.jointMotion = (...args) => (searches++, search(...args));
  const n = Math.round(swing / step);
  const crept: number[] = [];
  for (let round = 0; round < rounds; round++) {
    const was = kin.jointAngles.slice();
    for (const way of [1, -1, -1, 1]) for (let i = 0; i < n; i++) expect(Math.abs(kin.turnJoint(joint, way * step, () => true))).toBeCloseTo(step, 9);
    crept.push(Math.max(...kin.jointAngles.map((a, k) => (mech.joints[k].kind === 'revolute' ? Math.abs(a - was[k]) * DEGREES : 0))));
  }
  return { crept, searches: searches / (4 * n * rounds) };
}

describe.each(rows)('strokes there and back of $name', ({ set, fn, swing }) => {
  const missing = !existsSync('ldraw/parts') || !existsSync('omr');
  // The first round may settle what stood a little apart as built. What is left after it goes with the cube of the step: 0.002
  // degrees for the 42000 at 0.027 radian, 0.011 at 0.05, two steps to a side. By the motion at each step's start it was 0.024 to 0.097.
  it.skipIf(missing).each([0.007, 0.027, 0.05])('bring every joint back, in steps of %d radian', async (step) => {
    const { crept } = await strokes(set, fn, swing, step, 4);
    expect(Math.max(...crept.slice(1))).toBeLessThan(0.015);
  }, 120_000);

  it.skipIf(missing)('foretell the motion halfway from the last step: a search more only where a stroke begins', async () => {
    const { searches } = await strokes(set, fn, swing, 0.01, 2);
    expect(searches).toBeLessThan(1.4);
  }, 120_000);
});

// The 42122 Jeep Wrangler's steering linkage fits exactly only as built: halfway through its first step there is an exact motion
// still, but another one, that swings a part 4 LDU off and leaves the gear at a dead point a step on.
const jeep = '42122-1';
it.skipIf(!existsSync('ldraw/parts') || !existsSync('omr')).each([0.01, 0.0267, 0.035])("the 42122 Jeep Wrangler's steering goes on past its first step, in steps of %d radian", async (step) => {
  const { model, functions } = JSON.parse(readFileSync(`data/sets/${jeep}.json`, 'utf-8')).curated;
  const { mech, kin: built } = await loadModel(functions[0].model ?? model, true);
  for (const way of [1, -1]) {
    const kin = new Kinematics(mech, { lifted: !!functions[0].lifted });
    kin.scrub = built.scrub;
    const body = mech.bodyOf[85];
    const { joint } = kin.parentLink(body)!;
    kin.drag.turning = { joint, grabbed: body };
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let turned = 0;
    for (let i = 0; i < Math.round(0.21 / step); i++) turned += kin.turnJoint(joint, way * step, () => kin.atLimit() === null);
    expect(Math.abs(turned)).toBeGreaterThan(0.17);
  }
}, 120_000);

// Near straight ahead, how a steered wheel rolls on the ground changes fast, by 2.6 radians a radian within the 42081 Volvo Concept
// Wheel Loader's first step. That is no other motion, and gone by the motion at its own start instead, the first step out and the last one back left
// its wheels 5 degrees round.
const loader = 'omr/42081-1 Volvo Concept Wheel Loader ZEUX.mpd';
it.skipIf(!existsSync('ldraw/parts') || !existsSync(loader))("the 42081's wheels, steered a little and back, stand as they stood", async () => {
  const { mech, kin: built } = await loadModel(loader, true);
  const kin = new Kinematics(mech, { lifted: false, freeParts: 'wheels' });
  kin.scrub = built.scrub;
  const body = mech.bodyOf[559];
  const { joint } = kin.parentLink(body)!;
  kin.drag.turning = { joint, grabbed: body };
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const was = kin.jointAngles.slice();
  const round = () => Math.max(...kin.jointAngles.map((a, k) => (mech.joints[k].kind === 'revolute' ? Math.abs(a - was[k]) * DEGREES : 0)));
  for (let i = 0; i < 3; i++) kin.turnJoint(joint, 0.1);
  expect(round()).toBeGreaterThan(20);
  for (let i = 0; i < 3; i++) kin.turnJoint(joint, -0.1);
  expect(round()).toBeLessThan(0.05);
}, 120_000);

// A model that drives in a curve comes back to where it began. Each call moves the model near the origin and tells its motion
// there: compared as they were told, the motions of two calls differed, and the 8257 Cyber Strikers ended 0.51 LDU off, the 8275 Motorized
// Bulldozer 0.11.
it.skipIf(!existsSync('ldraw/parts') || !existsSync('omr')).each([['8257-1', 1, 381], ['8275-1', 1, 569]])('the %s driven in a curve (function %i, p%i) comes back to where it began', async (set, fn, part) => {
  const { model, functions } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated;
  const { mech, kin: built } = await loadModel(functions[fn - 1].model ?? model, true);
  const kin = new Kinematics(mech, { lifted: !!functions[fn - 1].lifted });
  kin.scrub = built.scrub;
  const body = mech.bodyOf[part];
  const { joint } = kin.parentLink(body)!;
  kin.drag.turning = { joint, grabbed: body };
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const points = mech.joints.map((j) => j.from.clone().applyMatrix4(kin.poses[j.bodyA]));
  const off = () => Math.max(...mech.joints.map((j, k) => j.from.clone().applyMatrix4(kin.poses[j.bodyA]).distanceTo(points[k])));
  for (let i = 0; i < 50; i++) kin.turnJoint(joint, 0.03);
  expect(off()).toBeGreaterThan(5);
  for (let i = 0; i < 50; i++) kin.turnJoint(joint, -0.03);
  expect(off()).toBeLessThan(0.02);
}, 120_000);
