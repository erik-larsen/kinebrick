// The collision test's sides and trees kept across Collisions.watch, against ones built afresh, on
// every set model with collision data (the orchestrator's order of 2026-12-12, after the worker's
// survey): each model as read, its near pairs from data/collisions, everything built (prepare), then
// watched again as loaded (a Reset). Every group kept must be the same as a fresh build's to the
// last bit (its sides' boxes and its tree's arrays), and check must answer the same as a fresh
// Collisions for the model as built and for poses with one body moved. Prints a line a model and a
// sum; exits 1 on any difference.
//   npx tsx scripts/perf/collision-keep-check.ts [set …]
import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { collisionKey, Collisions, connectedPairs, keptFileName, pairNumber } from '../../src/collisions.ts';
import { loadModel } from '../load-model.ts';
import { partShapes } from '../part-shapes.ts';
import { setModels } from '../readings-agree.ts';

const release = JSON.parse(readFileSync('data/collisions/library.json', 'utf-8')).release;
type G = { onA: number[]; onB: number[]; sideA?: { min: Vector3; max: Vector3 }; sideB?: { min: Vector3; max: Vector3 }; tree?: Record<string, unknown>; treeOnA?: boolean };
const groups = (c: Collisions) => (c as unknown as { groups: G[] }).groups;
const sameBox = (a?: { min: Vector3; max: Vector3 }, b?: { min: Vector3; max: Vector3 }) => !!a && !!b && a.min.equals(b.min) && a.max.equals(b.max);
const sameTree = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  Object.keys(a).every((k) => {
    const [x, y] = [a[k], b[k]];
    if (ArrayBuffer.isView(x)) return (x as unknown as number[]).length === (y as unknown as number[]).length && (x as unknown as number[]).every((v, i) => v === (y as unknown as number[])[i]);
    if (Array.isArray(x)) return JSON.stringify(x) === JSON.stringify(y);
    return x === y;
  });
// A seeded random, so a run is repeatable.
let seed = 12345;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

let models = 0;
let bad = 0;
let keptAll = 0;
let groupsAll = 0;
for (const model of setModels(process.argv.slice(2))) {
  const file = `data/collisions/${keptFileName(model)}.json`;
  if (!existsSync(file)) continue;
  const loaded = await loadModel(model, /^omr\//.test(model));
  const { parts, mech } = loaded;
  const kept = JSON.parse(readFileSync(file, 'utf-8'));
  if (kept.key !== (await collisionKey(parts, release))) {
    console.log(`${model}: collision data out of date, left out`);
    continue;
  }
  const known = await partShapes(model, loaded.text, parts);
  const meshes = parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : known[i].shape));
  const built = parts.map((p) => p.matrix);
  const n = parts.length;
  const near = new Set<number>(kept.near.map(([a, b]: [number, number]) => pairNumber(a, b, n)));
  const make = () => {
    const connected = connectedPairs(mech);
    const c = new Collisions(meshes, mech.bodyOf, connected, built, true);
    for (const key of c.faceToFace(mech, built).keys()) connected.add(key);
    c.ignored = new Set(mech.loose);
    c.setNear(c.candidates(mech.bodyOf, connected, built), near, built);
    return { c, connected };
  };
  const a = make();
  a.c.prepare(Infinity);
  const t0 = performance.now();
  a.c.watch(mech.bodyOf, a.connected, built.map((m) => m.clone())); // a Reset
  const watchMs = performance.now() - t0;
  const b = make();
  const t1 = performance.now();
  b.c.prepare(Infinity);
  const buildMs = performance.now() - t1;
  const [ga, gb] = [groups(a.c), groups(b.c)];
  let diffs = 0;
  let keptHere = 0;
  if (ga.length !== gb.length) diffs++;
  for (let k = 0; k < Math.min(ga.length, gb.length); k++) {
    if (ga[k].onA.join() !== gb[k].onA.join() || ga[k].onB.join() !== gb[k].onB.join()) diffs++;
    if (!ga[k].tree) continue;
    keptHere++;
    if (!sameBox(ga[k].sideA, gb[k].sideA) || !sameBox(ga[k].sideB, gb[k].sideB) || ga[k].treeOnA !== gb[k].treeOnA || !sameTree(ga[k].tree!, gb[k].tree!)) diffs++;
  }
  // The answers: as built, and with one body moved (turned and shifted a little about its first part).
  const bodies = [...new Set(mech.bodyOf)];
  const poses = [built];
  for (let t = 0; t < 12; t++) {
    const body = bodies[Math.floor(random() * bodies.length)];
    const first = mech.bodyOf.indexOf(body);
    const pivot = new Vector3().setFromMatrixPosition(built[first]);
    const turn = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), (random() - 0.5) * 0.6));
    const move = new Matrix4().makeTranslation(pivot.x + (random() - 0.5) * 20, pivot.y + (random() - 0.5) * 20, pivot.z + (random() - 0.5) * 20).multiply(turn).multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    poses.push(built.map((m, i) => (mech.bodyOf[i] === body ? move.clone().multiply(m) : m)));
  }
  let answers = 0;
  for (const p of poses) if (JSON.stringify(a.c.check(p)) !== JSON.stringify(b.c.check(p))) answers++;
  models++;
  keptAll += keptHere;
  groupsAll += ga.length;
  if (diffs || answers) bad++;
  console.log(`${model}: ${keptHere} of ${ga.length} groups kept, ${diffs} differing; ${answers} of ${poses.length} answers differing; watch ${watchMs.toFixed(0)} ms, built afresh ${buildMs.toFixed(0)} ms`);
}
console.log(`${models} models; ${keptAll} of ${groupsAll} groups kept; ${bad} models with a difference`);
process.exit(bad ? 1 : 0);
