// A measure for the speed work: what a drag of a simple hinge (a lid, a bonnet, an armrest) costs
// in the solver, without a browser. Each drag is a curated function's first control, worked as the
// viewer's turn drag works it (turnOwed in src/interaction.ts): the drag's holds chosen once, then
// steps of STEP radians each way, with the limit test and the collision test after each. It prints
// a Markdown table: the grab (choosing the holds), the median and slowest step, and of the steps
// after the first, the time in the collision test, in finding the motion and in closing the loops.
//
//   npx tsx scripts/perf/hinge.ts                    the drags below
//   npx tsx scripts/perf/hinge.ts 8448-1:9 956-1:7   a set's function, by its number from 1
//   npx tsx scripts/perf/hinge.ts --steps 60         how many steps each way (default STEPS)
//
// Kinebrick's own models (models/), whose packed files give the parts' shapes, and sets from the OMR
// (omr/), which need omr/ and ldraw/. A control held by friction pins has no joint as built, and is said so:
// the viewer's pin search, which frees it, is not timed here. Nothing is drawn, so the drawing's
// time is not in it (scripts/perf/frames.ts measures that). On a busy machine its times are slower.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadModel, readParts } from '../load-model.ts';
import { partShapes } from '../part-shapes.ts';
import { Collisions, connectedPairs } from '../../src/collisions.ts';
import { Kinematics } from '../../src/kinematics.ts';

// The drags: a set, and its function's number. One joint each, in models of three sizes.
const DRAGS = ['956-1:7', '8862-1:11', '8448-1:9'];
const STEPS = 30;
// A step as big as the viewer's turn drags take (TURN_STEP in src/interaction.ts).
const STEP = 0.035;

const args = process.argv.slice(2);
const stepsAt = args.indexOf('--steps');
const steps = stepsAt >= 0 ? Number(args[stepsAt + 1]) : STEPS;
const asked = args.filter((a, i) => /^[\w-]+:\d+$/.test(a) && (stepsAt < 0 || i !== stepsAt + 1));
const drags = (asked.length ? asked : DRAGS).map((d) => ({ set: d.split(':')[0], fn: Number(d.split(':')[1]) }));

// The time inside each of these, summed over a step (reset before it).
const inside: Record<string, number> = {};
function time(proto: any, name: string) {
  const original = proto[name];
  if (typeof original !== 'function') return console.error(`hinge: no method ${name}`);
  proto[name] = function (this: unknown, ...a: unknown[]) {
    const started = performance.now();
    try {
      return original.apply(this, a);
    } finally {
      inside[name] = (inside[name] ?? 0) + performance.now() - started;
    }
  };
}
time(Collisions.prototype, 'check');
time(Kinematics.prototype, 'jointMotion');
time(Kinematics.prototype, 'closeLoops');

const show = (ms: number) => (ms < 10 ? ms.toFixed(2) : ms.toFixed(0));
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

const models = new Map<string, { loaded: Awaited<ReturnType<typeof loadModel>>; collisions: Collisions; load: number }>();
console.log(`| Drag | Parts | Bodies | Joints | Load (s) | Grab (ms) | Median step (ms) | Slowest step (ms) | Collision test | Finding the motion | Closing loops | Turned (rad) |`);
console.log(`|---|---|---|---|---|---|---|---|---|---|---|---|`);
for (const { set, fn } of drags) {
  const data = JSON.parse(readFileSync(join('data', 'sets', `${set}.json`), 'utf-8'));
  const f = data.curated.functions[fn - 1];
  const model: string = f?.model ?? data.curated.model;
  const omr = model.startsWith('omr/');
  if (!f || (!model.startsWith('models/') && !omr)) {
    console.log(`| ${set} f${fn} | ${f ? 'not one of models/ or omr/' : 'no such function'} |`);
    continue;
  }
  if (!models.has(model)) {
    const started = performance.now();
    const loaded = await loadModel(model, omr);
    const shapes = await partShapes(model, readParts(model, omr).text, loaded.parts);
    // The collision test as the viewer builds it: parts connected aren't tested, nor two parts
    // that turn face to face on one joint, and a loose part never stops a motion.
    const built = loaded.parts.map((p) => p.matrix);
    const connected = connectedPairs(loaded.mech);
    const collisions = new Collisions(loaded.parts.map((p, i) => (p.path ? [] : shapes[i].shape)), loaded.mech.bodyOf, connected, built);
    for (const key of collisions.faceToFace(loaded.mech, built).keys()) connected.add(key);
    collisions.watch(loaded.mech.bodyOf, connected, built);
    collisions.ignored = new Set(loaded.mech.loose);
    models.set(model, { loaded, collisions, load: (performance.now() - started) / 1000 });
  }
  const { loaded, collisions, load } = models.get(model)!;
  const { mech, kin, parts } = loaded;
  const placed = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  const body = mech.bodyOf[Number(/^p(\d+)/.exec([f.control].flat()[0])![1])];
  const link = kin.parentLink(body);
  if (!link) {
    console.log(`| ${set} f${fn} | ${parts.length} | ${mech.bodies.length} | ${mech.joints.length} | ${load.toFixed(1)} | no joint as built (held by friction pins) |`);
    continue;
  }
  const start = kin.snapshot();
  for (const way of [1, -1]) {
    let t = performance.now();
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
    const grab = performance.now() - t;
    const times: number[] = [];
    const split: Record<string, number[]> = { check: [], jointMotion: [], closeLoops: [] };
    let turned = 0;
    for (let i = 0; i < steps; i++) {
      for (const k in inside) inside[k] = 0;
      t = performance.now();
      const step = kin.turnJoint(link.joint, way * STEP, () => kin.atLimit() === null && collisions.check(placed()) === null);
      times.push(performance.now() - t);
      for (const k in split) split[k].push(inside[k] ?? 0);
      turned += step;
      if (Math.abs(step) < STEP - 1e-9) break;
    }
    kin.letGoAfterDrag();
    kin.restore(start);
    // The first step makes the drag's working set, and is left out of the split.
    const later = sum(times.slice(1));
    const share = (k: string) => (later > 0 ? `${Math.round((sum(split[k].slice(1)) / later) * 100)}%` : '');
    console.log(`| ${set} f${fn} ${way > 0 ? '+' : '−'} | ${parts.length} | ${mech.bodies.length} | ${mech.joints.length} | ${load.toFixed(1)} | ${show(grab)} | ${show(median(times))} | ${show(Math.max(...times))} | ${share('check')} | ${share('jointMotion')} | ${share('closeLoops')} | ${turned.toFixed(2)} |`);
  }
}
