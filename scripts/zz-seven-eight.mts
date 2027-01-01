// The 8880's function 7 played for a time by the page's own motor frames, then function 8: how far the front arm's p1408 strays while 8 plays,
// with the step's own rule (new) and without it (399fec596: old). A measure. With no arguments it starts itself for each case.
import { spawnSync } from 'node:child_process';
if (process.argv.length < 4) {
  for (const way of [-1, 1]) for (const ms of [33, 50]) for (const stop of [1.1, 1.3, 1.5, 1.7]) for (const real of ['', '1']) for (const rule of ['old', 'new']) {
    const p = spawnSync(process.execPath, ['--import', 'tsx', process.argv[1], 'models/8880-Super Car.mpd', '105', '0', 'lifted'], { env: { ...process.env, RULE: rule, REAL: real, STOP: String(stop), MS: String(ms), WAY1: String(way) }, encoding: 'utf-8', timeout: 300000 });
    console.log((p.stdout ?? '').split('\n').filter((l) => /strayed/.test(l)).join(' ') || `NOTHING ${rule} ${stop} ${ms} ${way}: ${p.stderr?.slice(-300)}`);
  }
  process.exit(0);
}
import { existsSync, readFileSync } from 'node:fs';
const T = process.cwd(); const im = (p: string) => import(T + p) as any; const warn = console.warn; console.warn = () => {};
const { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } = await im('/node_modules/three/build/three.module.js');
const { loadModel, readParts } = await im('/scripts/load-model.ts'); const { partShapes } = await im('/scripts/part-shapes.ts');
const { setUpInteraction } = await im('/src/interaction.ts'); const { Kinematics } = await im('/src/kinematics.ts'); const { neverStops, turnsWithAWheel, likeParts } = await im('/src/mechanism.ts'); const { Collisions, connectedPairs, keptFileName, pairNumber } = await im('/src/collisions.ts');
const [file, controls, N, lift, freed] = [process.argv[2], process.argv[3].split(',').map(Number), +process.argv[4], process.argv[5] === 'lifted', (process.argv[6] ?? '').split(',').filter(Boolean).map(Number)];
const L = await loadModel(file, true); const parts = L.parts; const mech = freed.length ? L.read(parts, new Set(freed)).mech : L.mech; const read = readParts(file, true); const shapes = await partShapes(file, read.text, read.parts);
const real = performance.now.bind(performance); let clock = 0; let tick = 0; performance.now = () => clock + (process.env.REAL ? real() - tick : 0); const page = globalThis as any;
const element = () => ({ addEventListener: () => {}, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
page.document = { getElementById: element }; page.window = { addEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
const nothing = () => {}; const space = new Group(); space.rotation.x = Math.PI; const model = new Group(); for (const [i] of parts.entries()) { const o = new Group(); const q = shapes[i]?.shape ?? []; if (q.length) for (const x of q) { const c = new Mesh(x.geometry); c.matrixAutoUpdate = false; c.matrix.copy(x.matrix); o.add(c); } else o.add(new Mesh(new BoxGeometry(1, 1, 1))); o.matrixAutoUpdate = false; model.add(o); } space.add(model); const show = () => { parts.forEach((p: any, i: number) => model.children[i].matrix.copy(kin.poses[mech.bodyOf[i]]).multiply(p.matrix)); space.updateMatrixWorld(true); };
const built = parts.map((p: any) => p.matrix); const joined = connectedPairs(mech); const kin = new Kinematics(mech, { lifted: lift }); if (L.kin.scrub !== undefined) kin.scrub = L.kin.scrub;
const col = new Collisions(parts.map((p: any, i: number) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, joined, built, true, new Set());
col.like = likeParts(mech, parts.map((p: any, i: number) => ({ name: p.name, matrix: built[i] }))); for (const k of col.faceToFace(mech, built).keys()) joined.add(k); col.watch(mech.bodyOf, joined, built); col.ignored = neverStops(mech); col.turning = turnsWithAWheel(mech, built);
const kept = `${T}/data/collisions/${keptFileName(file)}.json`; if (existsSync(kept)) { const near = JSON.parse(readFileSync(kept, 'utf-8')).near; col.setNear(col.candidates(mech.bodyOf, joined, built), new Set(near.map(([x, y]: number[]) => pairNumber(x, y, parts.length))), built, built); }
// What a frame does: how often and how long each of these runs (each with what it calls).
const at: Record<string, [number, number]> = {}; const watch = (o: any, name: string) => { const f = o[name]; if (typeof f !== 'function') return; let deep = 0; o[name] = function (...a: any[]) { if (deep) return f.apply(this, a); deep++; const t = real(); try { return f.apply(this, a); } finally { deep--; const x = (at[name] ??= [0, 0]); x[0]++; x[1] += real() - t; } }; };
for (const f of ['holdWhatTheDragDoesntNeed', 'turnJoint', 'jointMotion', 'advance', 'closeLoops', 'takeAgainLoosened', 'takeAgainOnce', 'turnJointGivingWay', 'turnPastGrazes', 'pushStep', 'pushAlong', 'slideJoint', 'lookForWay', 'makeSetAfresh', 'atDeadPoint', 'snapshot', 'settleStep', 'motionHalfway', 'makeLoneSet', 'makeWorkingSet', 'treeBasis', 'freeMotionsApart', 'brushesPast']) watch(kin, f);
let hits: Record<string, number> = {}; const allHits: Record<string, number> = {}; let checks = 0, checkMs = 0; const placed = () => parts.map((p: any, i: number) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
const s: any = { renderer: { domElement: element() }, camera: new PerspectiveCamera(), controls: { addEventListener: nothing }, ldrawSpace: space, model, partNames: parts.map((p: any) => p.name), mech, kin, appearance: { update: nothing, flashBlocked: nothing }, partTitle: async (n: string) => n, onMoved: () => show(), onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing, allowScrub: (needed: number) => { const raised = Math.min(30, Math.ceil(needed * 100 + 3)); if (raised < needed * 100 || raised / 100 <= kin.scrub) return null; kin.scrub = raised / 100; told += ` scrub ${raised}%`; return raised; }, scrubLimit: 30, feel: true, blockedBy: () => { const t = real(); let h = col.check(placed(), kin.movedBy); if (h && process.env.IGNORE?.split(',').includes(h.join('-'))) h = null; checks++; checkMs += real() - t; if (h) allHits[h.join('-')] = (allHits[h.join('-')] ?? 0) + 1; if (h) hits[h.join('-')] = (hits[h.join('-')] ?? 0) + 1; kin.met = () => h; return h ?? kin.atLimit(); }, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing, pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing };
const lazily = () => new Proxy([] as any[], { get: (_t, k) => (typeof k === 'string' && /^\d+$/.test(k) ? kin.poses[mech.bodyOf[+k]].clone().multiply(parts[+k].matrix) : k === 'length' ? parts.length : (Array.prototype as any)[k]) });
if (!process.env.NOGRAZE && (col as any).grazes) kin.grazes = { ...(col as any).grazes(process.env.LAZY ? lazily : placed, () => kin.movedBy), stands: () => s.blockedBy() === null }; // (as main.ts, blockedBy)
if (process.env.RULE === 'old') { const g = kin as any; const f = g.standingOpen; g.standingOpen = function (among?: any) { return among ? new Map() : f.call(this); }; }
let told = ''; show(); const play = setUpInteraction(s); const eye = new Vector3(900, 700, 1100); const say = () => {};
const run = async (part: number, seconds: number, way: number, each: () => void) => {
  const why = play.startMotor(part, eye, false, say, false, way, [], false, undefined);
  let seed = 7; const end = clock + seconds * 1000; let frames = 0;
  while (clock < end && play.motorRunning()) { seed = (seed * 16807) % 2147483647; const dt = (+process.env.MS! / 1000) * [1, 1, 1, 4 / 3, 2 / 3][seed % 5]; tick = real(); clock += dt * 1000; play.runMotor(dt); each(); frames++; await new Promise((r) => setTimeout(r)); }
  return { why, frames, running: play.motorRunning() };
};
const place = () => kin.poses[0].clone().invert().multiply(kin.poses[mech.bodyOf[1408]]).multiply(parts[1408].matrix).elements.slice(12, 15);
const far = (a: number[], b: number[]) => Math.hypot(...a.map((x: number, k: number) => x - b[k]));
const home = place(); let most7 = 0;
const seven = await run(105, +process.env.STOP!, +process.env.WAY1!, () => (most7 = Math.max(most7, far(place(), home))));
play.stopMotor(); kin.letGoAfterDrag();
const left = place(); const gap = kin.loopOpening(); let most = 0; let first = -1; const from = clock;
const eight = await run(113, 2.5, -1, () => { const d = far(place(), left); if (d > 0.5 && first < 0) first = clock - from; most = Math.max(most, d); });
play.stopMotor();
console.log(`way ${process.env.WAY1}, ${process.env.MS} ms${process.env.REAL ? ' and as it costs' : ''}, 7 for ${process.env.STOP} s (${seven.why ?? seven.frames + ' frames'}), ${process.env.RULE}: p1408 off loaded ${far(left, home).toFixed(2)} of ${most7.toFixed(2)}, open ${gap.most.toExponential(1)} at j${gap.joint}, opened by j${(kin as any).openedBy}; 8 (${eight.why ?? eight.frames + ' frames'}): strayed ${most.toFixed(2)} first ${first.toFixed(0)} ms, left ${far(place(), left).toFixed(2)}`);
process.exit(0);
