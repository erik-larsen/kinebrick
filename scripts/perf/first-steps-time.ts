// Where the time of a Mechanisms card row's first steps goes (src/first-steps.ts), on the whole model
// in Node: npx tsx scripts/perf/first-steps-time.ts <set> <function>. Each step's time, split into its
// fresh readings, the collision test and the rest (the solver), and a digest of where every part ends
// (the places themselves to the file OUT names, for comparing two trees). It does what main.ts does around
// the steps (readAsBuilt, afterSlide, meshAfresh), without the drawing.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { loadModel } from '../load-model.ts';
import { partShapes } from '../part-shapes.ts';
import { Collisions, connectedPairs, pairNumber } from '../../src/collisions.ts';
import { shiftOrTurnFirstSteps, slideFirstSteps, uprightSteps } from '../../src/first-steps.ts';
import { jointLeftOpen, meshesChanged, neverStops } from '../../src/mechanism.ts';
import { turnInPieces } from '../../src/pieces.ts';
import { placements } from '../../src/placed.ts';
import { pointDirections, pushStep } from '../../src/push.ts';
import { catchShifts, findCatches, findSliders, sliderMovedTo, sliderPosition } from '../../src/shift.ts';
import { turnedBefore } from '../../src/turned-before.ts';

// This thread's own processor time, in ms: other work on the machine does not count.
const clock = () => (process as any).threadCpuUsage().user / 1000 + (process as any).threadCpuUsage().system / 1000;
const [set, fn] = [process.argv[2], Number(process.argv[3])];
const record = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
const file = record.curated.model;
const steps = record.curated.functions[fn - 1].first.map((f: any) => ({ ...f, part: Number(/^p(\d+)/.exec(f.control)![1]) }));
const controls = [record.curated.functions[fn - 1].control].flat().map((c: string) => Number(/^p(\d+)/.exec(c)![1]));

const spent: Record<string, number> = { read: 0, collide: 0, watch: 0 };
const count: Record<string, number> = { read: 0, collide: 0, watch: 0 };
const timed = <T>(what: string, f: () => T): T => {
  const t = clock();
  try { return f(); } finally { spent[what] += clock() - t; count[what]++; }
};
const model = await loadModel(file, true);
const { table } = model;
let { mech, kin, parts } = model;
const shapes = await partShapes(file, model.text, parts);
const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${file.replace(/^.*\//, '').replace(/\.mpd$/, '')}.json`, 'utf-8')).near;
let before: number[] = [];
const slid = new Set<number>();
let sliders = findSliders(parts, mech, table, []);
let catches = findCatches(parts, sliders, mech.roles, []);
const built = parts.map((p) => p.matrix);
const joined = () => {
  const connected = connectedPairs(mech);
  for (const c of catches) for (const ring of c.ring.riders ?? [c.ring.part]) connected.add(c.part < ring ? `${c.part},${ring}` : `${ring},${c.part}`);
  return connected;
};
const placeMoved = placements();
const matrices = () => placeMoved(kin.poses, mech.bodyOf, parts.map((p) => p.matrix));
const connected0 = joined();
const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected0, built, true);
for (const key of collisions.faceToFace(mech, built).keys()) connected0.add(key);
collisions.ignored = neverStops(mech);
collisions.setNear(collisions.candidates(mech.bodyOf, connected0, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, matrices());
collisions.prepare(1e9);
const use = (placed: typeof parts) => {
  timed('read', () => ({ mech, kin, parts } = model.read(placed, new Set(), new Set(slid))));
  sliders = findSliders(parts, mech, table, []);
  catches = findCatches(parts, sliders, mech.roles, catches);
  timed('watch', () => {
    const connected = joined();
    collisions.ignored = neverStops(mech);
    for (const key of collisions.faceToFace(mech, matrices()).keys()) connected.add(key);
    collisions.watch(mech.bodyOf, connected, matrices(), mech.bodyOf.map((b) => kin.whole(b)));
  });
};
const partsNow = () => { const back = kin.poses[0].clone().invert(); return parts.map((p, i) => ({ ...p, matrix: back.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(p.matrix) })); };
// As main.ts's readAsBuilt and readWhereItIs (the frame carried back is left out).
const readAsBuilt = (moves: Map<number, Matrix4>, posedAs = new Map<number, number>()) => {
  const back = kin.poses[0].clone().invert();
  const [was, wasKin, wasBefore] = [mech, kin, before];
  use(parts.map((p, i) => {
    if (!moves.has(i)) return p;
    const body = back.clone().multiply(wasKin.poses[was.bodyOf[i]]);
    return { ...p, matrix: body.clone().invert().multiply(moves.get(i)!).multiply(body).multiply(p.matrix) };
  }));
  before = turnedBefore(mech, was, was.joints.map((_, j) => wasBefore[j] ?? 0));
  kin.poseAsRead(was, wasKin.poses, wasKin.jointAngles, posedAs);
};
const readWhereItIs = () => {
  const [was, turns, places] = [mech, kin.jointAngles.map((a, j) => a + (before[j] ?? 0)), kin.poses.map((pose) => kin.poses[0].clone().invert().multiply(pose))];
  collisions.keepNearAsLoaded = true;
  use(partsNow());
  before = turnedBefore(mech, was, turns, (body) => places[body]);
};
// As main.ts's afterSlide.
const afterSlide = (stays: number) => {
  const moves = new Map<number, Matrix4>();
  const posedAs = new Map<number, number>();
  const back = kin.poses[0].clone().invert();
  const sliding = new Set((mech.slid ?? []).map((p) => mech.bodyOf[p]));
  for (const j of mech.joints) {
    if (j.asked) continue;
    for (const [body, next] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) {
      if (sliding.has(body) && mech.joints.some((k) => k.asked && (k.bodyA === next || k.bodyB === next))) sliding.add(next);
    }
  }
  for (const j of mech.joints) {
    if (j.kind !== 'slide' || !j.asked) continue;
    for (const [body, other] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) {
      if (!sliding.has(body) || sliding.has(other)) continue;
      const against = kin.poses[other].clone().invert().multiply(kin.poses[body]);
      if (new Vector3().setFromMatrixPosition(against).length() < 0.5) continue;
      const onFrame = back.clone().multiply(kin.poses[body]);
      for (const i of mech.bodies[body].parts) {
        moves.set(i, onFrame.clone().multiply(against).multiply(onFrame.clone().invert()));
        posedAs.set(i, other);
      }
    }
  }
  if (stays >= 0) slid.delete(stays);
  if (stays >= 0 || moves.size) readAsBuilt(moves, posedAs);
};
const sliderOf = (part: number) => sliders.find((s) => s.part === part || s.riders?.includes(part));
const setup = {
  camera: new PerspectiveCamera(),
  slideOf: (part: number) => { const s = sliderOf(part); return s ? { position: sliderPosition(partsNow(), table, s), positions: s.positions } : null; },
  slideOnAxle: (part: number) => {
    if (!slid.has(part)) { slid.add(part); readAsBuilt(new Map()); }
    return !!mech.slid?.includes(part);
  },
  blockedBy: () => {
    const met = timed('collide', () => collisions.check(matrices()));
    return met ?? kin.atLimit();
  },
  onDragEnded: (firstStep = false, stays = -1) => {
    const now = partsNow();
    const shifts = catchShifts(now, table, catches);
    if (shifts.size) {
      const moves = new Map<number, Matrix4>();
      for (const [ring, to] of shifts) {
        const s = sliderOf(ring)!;
        const by = sliderMovedTo(now, table, s, to).multiply(now[ring].matrix.clone().invert());
        for (const i of s.riders ?? [ring]) moves.set(i, by);
      }
      readAsBuilt(moves);
    }
    if (meshesChanged(mech, kin.poses) || (firstStep && jointLeftOpen(mech, kin.poses))) readWhereItIs();
    if (slid.size) afterSlide(stays);
  },
};
const interaction = {
  *turnPartSteps(part: number, by: number, _from: Vector3, slice: number) {
    const body = kin.whole(mech.bodyOf[part]);
    const { joint } = kin.parentLink(body)!;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    yield* turnInPieces(kin, joint, by, () => setup.blockedBy() === null, slice);
    kin.letGoAfterDrag();
  },
};
const k = { get mech() { return mech; }, get kin() { return kin; }, matrices, setup, interaction, pushStep, pointDirections, turnsBefore: (joint: number) => before[joint] ?? 0 };

let last = { ...spent };
let lastCount = { ...count };
const report = (what: string, from: number, pieces: number[]) => {
  const all = clock() - from;
  const of = (w: string) => `${w} ${((spent[w] - last[w]) / 1000).toFixed(2)} (${count[w] - lastCount[w]})`;
  const rest = all - Object.keys(spent).reduce((sum, w) => sum + spent[w] - last[w], 0);
  console.log(`${what}: ${(all / 1000).toFixed(2)} s; ${of('read')}, ${of('watch')}, ${of('collide')}, rest ${(rest / 1000).toFixed(2)}; ${pieces.length} pieces, longest ${Math.max(0, ...pieces).toFixed(0)} ms`);
  last = { ...spent };
  lastCount = { ...count };
};
const run = (g: Generator<void, unknown>, pieces: number[]) => {
  for (;;) {
    const t = clock();
    const r = g.next();
    pieces.push(clock() - t);
    if (r.done) return r.value;
  }
};
const begin = clock();
for (const f of steps) {
  const t = clock();
  const pieces: number[] = [];
  let what;
  if (f.slide) {
    run(uprightSteps(k, f.part, 0.035), pieces);
    what = run(slideFirstSteps(k, f.part, f.by, controls, true), pieces);
  } else what = run(shiftOrTurnFirstSteps(k, f.part, f.by, f.place ?? null, 0.035), pieces);
  report(`${f.control} ${f.slide ? 'slid' : 'turned'} ${f.by} -> ${JSON.stringify(what)}`, t, pieces);
}
console.log(`all ${((clock() - begin) / 1000).toFixed(2)} s`);
// Where every part ends: a digest of the places to 1e-6, and to 1e-3.
const ends = matrices().map((m) => m.elements);
for (const digits of [6, 3]) console.log(`ends to 1e-${digits}: ${createHash('md5').update(ends.map((e) => e.map((x) => (Math.round(x * 10 ** digits) + 0) || 0).join(' ')).join('\n')).digest('hex').slice(0, 12)}`);
if (process.env.OUT) (await import('node:fs')).writeFileSync(process.env.OUT, JSON.stringify(ends));
