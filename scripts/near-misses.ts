// Near misses at the boundary of a failing function: an offline finder of parts a model file may
// have placed a little wrong (decision 423, the design notes' section 4). It changes no file and
// nothing in src/ imports it; what it finds is for a person to check against the booklet before
// any erratum (data/errata/) is written.
//
// For each function whose stored cause is not-driven, loose-part or stopped-endless, the model is
// read as the check reads it (loadModel, infer()), the list's first steps done as the check does
// them (without its collision stop), and the boundary found:
//   not-driven      the driven side: the bodies whose motion takes the control's with it under the
//                   free motions (the check's own rank test, scripts/causes.ts); the still side: the
//                   first listed part not driven and the bodies that move in its free motions
//   loose-part      the loose part's body against every other body
//   stopped-endless the two parts of each collision stop the check recorded
// Then, across it, four detectors:
//   1 axis off its hole   a male and a female connection point lying the same way, overlapping
//                         along it, their axes apart by more than the reading accepts (ALIGN, the
//                         reading's own) and at most RADIAL_MAX
//   2 axle not seated     the same on one line (within ALIGN), short of overlapping by UNSEAT_MIN
//                         to UNSEAT_MAX
//   3 gears off pitch     two gears not meshed, their centres off a mesh of their kinds by more
//                         than the reading's MESH and at most PITCH_MAX, or on pitch but their teeth
//                         missing each other along the axis by BAND_MIN to BAND_MAX
//   4 cam under a rod     a part sliding (a rod, a piston) whose end lies within CAM_MAX of the
//                         circle a part on the driven side sweeps as it turns
// Each hit's implied shift is the move of the still side's part that would join the two. Hits that
// share one shift (within SHIFT_SAME) on parts of one submodel are grouped: a submodel placed a
// little wrong as a whole. A shift that is a usual LDraw step (SNAPS) ranks first.
//
//   npx tsx scripts/near-misses.ts                     every set with such a function
//   npx tsx scripts/near-misses.ts 42114 8849          only these sets (a name with these in it)
//   npx tsx scripts/near-misses.ts --only "42114-1 1"  one function, whatever its stored cause
//   npx tsx scripts/near-misses.ts --model <file>      that model file in place of the set's
//   KINEBRICK_NO_ERRATA=1 ...                          the files as they were, no errata applied
//   ... --json                                         one JSON line per hit, not the table
//
// The windows below are this tool's search widths, not rules of the reading: wider finds more and
// is checked by hand anyway. ALIGN and MESH are the reading's own (src/inference/shared.ts,
// src/inference/gears.ts): what lies within them the reading already joins.

import { readFileSync, readdirSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { loadModel } from './load-model.ts';
import { motorOutput, type Mechanism } from '../src/mechanism.ts';
import { modelFiles, REMOVED } from '../src/ldr.ts';
import { normalizePartName, type ConnectionTable } from '../src/connections.ts';
import { catchShifts, findCatches, findSliders, nearestPosition, sliderMovedTo, sliderPosition, type Catch, type Slider } from '../src/shift.ts';
import { slidePart } from '../src/slide.ts';
import { ALIGN_TOLERANCE, MIN_OVERLAP } from '../src/inference/shared.ts';
import { progress } from './progress.ts';
import type { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { hungOn, otherWayRound, wayOf, waysAsBuilt } from '../src/way-as-built.ts';

// The tool's search widths (LDU and degrees).
const ANGLE_MAX = 3; // degrees between two axes taken as lying the same way
const RADIAL_MAX = 6; // detector 1: the farthest apart two axes may be
const RADIAL_DRIVE_MAX = 20; // detector 1, for two parts already joined by a turning joint, a fit that would carry the turn (an axle in the wrong hole of the part it should drive): one stud, as the 42070's motor sat a stud off its axle. Not for others: every axle is a stud from the next hole of a beam
const UNSEAT_MIN = 0.5; // detector 2: the least shortfall along the axis worth naming
const UNSEAT_MAX = 20; // detector 2: the most (one stud: a submodel a stud off, as the 42070's motor and the 42114's axle were)
const PITCH_MAX = 5; // detector 3: the farthest off pitch
const BAND_MIN = 1; // detector 3: teeth missing each other along the axis, from
const BAND_MAX = 6; //   to
const CAM_MAX = 15; // detector 4: a rod's end from a swept circle
const NEAR = 60; // the farthest apart two connection points (or gears' centres) are looked at
const SHIFT_SAME = 0.1; // hits whose shifts differ by less share one shift
const ROUNDS = 3; // how many breaks deep to look along a drive (see functionHits)
const SNAPS = [2, 4, 5, 8, 10, 20]; // usual LDraw steps, LDU
// The reading's own.
const ALIGN = ALIGN_TOLERANCE;
const MESH = 2; // MESH_TOLERANCE in src/inference/gears.ts

const TURN = 20;
const TINY = 1e-6;
const rel = (motions: number[][], a: number, b: number) => [0, 1, 2, 3, 4, 5].map((c) => motions.map((m) => (m[6 * b + c] - m[6 * a + c]) * (c < 3 ? TURN : 1)));
const rank = (rows: number[][]) => {
  const kept: number[][] = [];
  for (const row of rows) {
    const u = row.slice();
    for (const k of kept) {
      const d = u.reduce((s, x, i) => s + x * k[i], 0);
      for (let i = 0; i < u.length; i++) u[i] -= d * k[i];
    }
    const l = Math.hypot(...u);
    if (l > TINY) kept.push(u.map((x) => x / l));
  }
  return kept.length;
};
const round = (x: number) => Math.round(x * 100) / 100;
const vec = (v: Vector3) => v.toArray().map(round);

// Each part's place in the model file: the submodel and the 1-based line of the file that places it,
// found by walking the file as parseModel does (submodels in order). Null where the walk and the
// parts read disagree (a part read as its pieces, or a path's links).
function lineOf(file: string, text: string, parts: PlacedPart[]): ({ file: string; line: number } | null)[] {
  const lines = text.split(/\r?\n/);
  const files = modelFiles(text);
  // Each submodel's first line in the whole text, to give lines of the file, not of the submodel.
  const startOf = new Map<string, number>();
  let current = '';
  lines.forEach((l, i) => {
    const t = l.trim().split(/\s+/);
    if (t[0] === '0' && t[1] === 'FILE') {
      current = normalizePartName(t.slice(2).join(' '));
      if (!startOf.has(current)) startOf.set(current, i + 1);
    }
  });
  if (!startOf.has('')) startOf.set('', 0);
  const main = [...files.keys()][0];
  const out: { name: string; file: string; line: number }[] = [];
  const walk = (name: string, depth: number) => {
    if (depth > 64) return;
    const body = files.get(name) ?? [];
    body.forEach((l, k) => {
      const cut = l.trim().startsWith(REMOVED) ? l.trim().slice(REMOVED.length) : l;
      const t = cut.trim().split(/\s+/);
      if (t[0] !== '1' || t.length < 15) return;
      const ref = normalizePartName(t.slice(14).join(' '));
      if (files.has(ref) && ref !== name) return walk(ref, depth + 1);
      out.push({ name: ref, file: name || file, line: (startOf.get(name) ?? 0) + k + 1 });
    });
  };
  walk(main, 0);
  // The walk also meets primitives placed by type 1 lines (drawn, not parts): the parts are matched
  // to it in order by name, those skipped.
  let k = 0;
  return parts.map((p) => {
    const n = normalizePartName(p.name);
    let j = k;
    while (j < out.length && out[j].name !== n) j++;
    if (j >= out.length) return null;
    k = j + 1;
    return { file: out[j].file, line: out[j].line };
  });
}

interface State { parts: PlacedPart[]; mech: Mechanism; kin: Kinematics }

// The list's first steps, as the check does them (scripts/check-functions.ts), without its collision
// stop: a slide on an axle, a driving ring slid, or a control turned (a motor through its output),
// then any ring a catch shifted, or the mechanism read afresh where gears came together or apart.
function firstSteps(m: any, state: State, first: { control: string; by: number; slide?: boolean }[], freed: Set<number>, notes: string[]): State {
  let { parts, mech, kin } = state;
  const table: ConnectionTable = m.table;
  let sliders: Slider[] = findSliders(parts, mech, table, m.slides ?? []);
  let catches: Catch[] = findCatches(parts, sliders, mech.roles, []);
  const slid = new Set<number>();
  const wayAsBuilt = waysAsBuilt(m.parts, () => hungOn(m.mech, m.kin));
  const use = (s: State) => {
    ({ parts, mech, kin } = s);
    sliders = findSliders(parts, mech, table, m.slides ?? []);
    catches = findCatches(parts, sliders, mech.roles, catches);
  };
  const placedNow = () => parts.map((p, i) => ({ ...p, matrix: kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix) }));
  const shiftTo = (shifts: Map<number, number>) => {
    const now = placedNow();
    for (const [ring, to] of shifts) {
      const slider = sliders.find((s) => s.part === ring)!;
      const by = sliderMovedTo(now, table, slider, to).multiply(now[ring].matrix.clone().invert());
      for (const i of slider.riders ?? [ring]) now[i] = { ...now[i], matrix: by.clone().multiply(now[i].matrix) };
    }
    use(m.read(now, freed, slid));
  };
  const partOf = (ref: string) => Number(/^p(\d+)/.exec(ref.trim())![1]);
  const mayGo = () => kin.atLimit() === null;
  for (const step of first) {
    const p = partOf(step.control);
    if (step.slide) {
      slid.add(p);
      use(m.read(placedNow(), freed, slid));
      if (!mech.slid?.includes(p)) { notes.push(`first step ${step.control}: can't slide`); continue; }
      const place = (i: number) => {
        const mm = kin.poses[mech.bodyOf[i]].clone().multiply(parts[i].matrix);
        return { position: new Vector3().setFromMatrixPosition(mm), axes: [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(mm, k).normalize()) };
      };
      const { went } = slidePart(() => ({ kin, mech, place }), () => use(m.read(placedNow(), freed, slid)), p, step.by, mayGo);
      use(m.read(placedNow(), freed, slid));
      if (went < 0.9 * Math.abs(step.by)) notes.push(`first step ${step.control}: slid ${round(went)} of ${step.by}`);
      continue;
    }
    const slider = sliders.find((s) => s.part === p);
    if (slider) {
      const from = sliderPosition(placedNow(), table, slider);
      const to = nearestPosition(slider, from + step.by);
      if (to !== nearestPosition(slider, from)) shiftTo(new Map([[p, to]]));
      else notes.push(`first step ${step.control}: didn't shift`);
      continue;
    }
    const b = mech.roles[p] === 'motor' ? motorOutput(mech, p) : mech.bodyOf[p];
    const link = kin.parentLink(b);
    if (!link) { notes.push(`first step ${step.control}: no joint`); continue; }
    kin.holdWhatTheDragDoesntNeed(b, () => kin.jointMotion(link.joint) !== null, link.joint);
    // (The list's way is the model's as built, and pins are freed here: see src/way-as-built.ts.)
    const place = kin.poses[mech.bodyOf[p]].clone().multiply(parts[p].matrix);
    const by = otherWayRound(wayAsBuilt(p), wayOf(mech, link.joint, b, kin.poses[mech.joints[link.joint].bodyA], place)) ? -step.by : step.by;
    const went = kin.turnJoint(link.joint, by, mayGo);
    kin.letGoAfterDrag();
    if (Math.abs(went) < 0.9 * Math.abs(step.by)) notes.push(`first step ${step.control}: went ${round(went)} of ${step.by}`);
    const shifts = catchShifts(placedNow(), table, catches);
    if (shifts.size) shiftTo(shifts);
    else use(m.read(placedNow(), freed, slid));
  }
  return { parts: placedNow().map((p, i) => ({ ...parts[i], matrix: p.matrix })), mech, kin };
}

interface Hit {
  set: string; fn: number; cause: string; detector: string;
  a: string; aAt: string; b: string; bAt: string; // a on the driven (or fixed) side, b on the still side
  miss: number; shift: number[]; joins: string; submodel: string;
}

// Connection points in model coordinates, with their sections laid along them.
function cylinders(table: ConnectionTable, part: PlacedPart, matrix: Matrix4) {
  return (table.parts[normalizePartName(part.name)] ?? []).map((c: any) => {
    const start = new Vector3(...(c.start as [number, number, number])).applyMatrix4(matrix);
    const dir = new Vector3(...(c.dir as [number, number, number])).transformDirection(matrix);
    let at = 0;
    const secs = c.secs.map((s: any) => { const r = { ...s, from: at, to: at + s.length }; at += s.length; return r; });
    return { gender: c.gender as 'M' | 'F', start, dir, len: at, secs, mid: start.clone().addScaledVector(dir, at / 2) };
  });
}
// What a male section in a female one makes, as the reading's sectionFit (src/inference/fits.ts)
// has it, radii aside where a fit needs the same radius only to be taken.
const fitOf = (m: any, f: any) => {
  const same = Math.abs(m.radius - f.radius) < 0.5;
  if (m.shape === 'A' && f.shape === 'A' && same) return 'rigid (axle in axle hole)';
  if (m.shape === 'T' && f.shape === 'T') return 'rigid (tyre on rim)';
  if (m.shape === 'K' && f.shape === 'K' && same) return 'rigid (ring in clutch)';
  if (m.shape === 'A' && f.shape === 'R' && same) return 'revolute (axle in round hole)';
  if (m.shape === 'R' && f.shape === 'R' && same) return 'revolute (pin in round hole)';
  if (m.shape === 'R' && f.shape === 'A' && m.radius < f.radius) return 'revolute (pin in axle hole)';
  return null;
};

function boundaryHits(set: string, fnNo: number, cause: string, m: any, s: State, driven: number[], still: number[], pairs: [number, number][] | null, lines: ({ file: string; line: number } | null)[]): Hit[] {
  const { parts, mech, kin } = s;
  const table: ConnectionTable = m.table;
  const name = (p: number) => `p${p} ${parts[p].name.replace(/\.dat$/, '')}`;
  const at = (p: number) => (lines[p] ? `${lines[p]!.file}:${lines[p]!.line}` : '?');
  const sub = (p: number) => parts[p].submodel ?? '';
  const connected = (a: number, b: number) => mech.connections.some((c) => (c.male === a && c.female === b) || (c.male === b && c.female === a));
  const hits: Hit[] = [];
  const push = (h: Omit<Hit, 'set' | 'fn' | 'cause' | 'a' | 'aAt' | 'b' | 'bAt' | 'submodel'>, a: number, b: number) => hits.push({ set, fn: fnNo, cause, a: name(a), aAt: at(a), b: name(b), bAt: at(b), submodel: sub(b), ...h });
  const drivenParts = new Set(driven), stillParts = new Set(still);
  const cyl = new Map<number, ReturnType<typeof cylinders>>();
  const cylOf = (p: number) => cyl.get(p) ?? (cyl.set(p, cylinders(table, parts[p], parts[p].matrix)), cyl.get(p)!);
  const candidates: [number, number][] = pairs ?? [];
  if (!pairs) {
    const origin = (p: number) => new Vector3().setFromMatrixPosition(parts[p].matrix);
    for (const a of drivenParts) for (const b of stillParts) if (a !== b && origin(a).distanceTo(origin(b)) < NEAR * 3) candidates.push([a, b]);
  }
  for (const [a, b] of candidates) {
    // Already joined rigidly: nothing to find. Joined only by a turning joint: only a fit that would
    // carry the turn is looked for (an axle in the wrong hole of a motor, a stud from its output).
    const joints = mech.connections.filter((c) => (c.male === a && c.female === b) || (c.male === b && c.female === a));
    if (joints.some((c) => c.kind === 'rigid' || c.kind === 'stud')) continue;
    const onlyRigid = joints.length > 0;
    // Detectors 1 and 2.
    for (const x of cylOf(a)) for (const y of cylOf(b)) {
      if (x.gender === y.gender || x.mid.distanceTo(y.mid) > NEAR) continue;
      const [mm, ff, mPart] = x.gender === 'M' ? [x, y, a] : [y, x, b];
      const angle = (Math.acos(Math.min(1, Math.abs(mm.dir.dot(ff.dir)))) * 180) / Math.PI;
      if (angle > ANGLE_MAX) continue;
      const sign = mm.dir.dot(ff.dir) > 0 ? 1 : -1;
      const w = mm.start.clone().sub(ff.start);
      const along = w.dot(ff.dir);
      const radial = w.clone().addScaledVector(ff.dir, -along); // from the female's axis to the male's
      const off = radial.length();
      // The sections that overlap along the female's axis, and the best fit they'd make.
      let overlap = 0;
      let fit: string | null = null;
      let gap = Infinity; // how far short of overlapping by MIN_OVERLAP, for sections that would fit
      let gapWay = 0;
      let seat = 0;
      for (const ms of mm.secs) {
        const lo = Math.min(along + sign * ms.from, along + sign * ms.to), hi = Math.max(along + sign * ms.from, along + sign * ms.to);
        for (const fs of ff.secs) {
          const k = fitOf(ms, fs);
          if (!k) continue;
          const o = Math.min(hi, fs.to) - Math.max(lo, fs.from);
          if (o >= MIN_OVERLAP) { overlap += o; fit ??= k; }
          else {
            const short = MIN_OVERLAP - o;
            // The move that would seat it: the shorter of the two sections in full.
            if (short < gap) { gap = short; seat = Math.min(ms.length, fs.length) - o; gapWay = (lo + hi) / 2 < (fs.from + fs.to) / 2 ? 1 : -1; fit = fit ?? k; }
          }
        }
      }
      if (!fit) continue;
      // Across a drive's break, only a fit that would carry a turn is worth naming (a pin or axle in a
      // round hole lets it go anyway); for a loose part, any fit that would hold it.
      if ((cause !== 'loose-part' || onlyRigid) && !fit.startsWith('rigid')) continue;
      // The move of b that would join them.
      const toJoin = (v: Vector3) => (mPart === b ? v : v.clone().negate());
      if (overlap >= MIN_OVERLAP && off > ALIGN && off <= (onlyRigid && fit.startsWith('rigid') ? RADIAL_DRIVE_MAX : RADIAL_MAX)) push({ detector: '1 axis off its hole', miss: round(off), shift: vec(toJoin(radial.clone().negate())), joins: `${name(mPart)} in ${name(mPart === a ? b : a)}: ${fit}` }, a, b);
      // A driving ring short of a clutch gear is a selector's setting, not a misplacement.
      else if (overlap < MIN_OVERLAP && off <= ALIGN && seat >= UNSEAT_MIN && seat <= UNSEAT_MAX && mech.roles[mPart] !== 'driving ring') push({ detector: '2 axle not seated', miss: round(seat), shift: vec(toJoin(ff.dir.clone().multiplyScalar(gapWay * seat))), joins: `${name(mPart)} in ${name(mPart === a ? b : a)}: ${fit}` }, a, b);
    }
  }
  // Detector 3: gears.
  const gearsOf = (set: Set<number>) => mech.gears.filter((g) => set.has(g.part));
  const meshed = (g: any, h: any) => mech.meshes.some((x) => [mech.gears[x.gearA].part, mech.gears[x.gearB].part].sort().join() === [g.part, h.part].sort().join());
  for (const g of gearsOf(drivenParts)) for (const h of gearsOf(stillParts)) {
    if (meshed(g, h) || g.center.distanceTo(h.center) > NEAR + g.radius + h.radius) continue;
    const parallel = Math.abs(g.axis.dot(h.axis)) > Math.cos((ANGLE_MAX * Math.PI) / 180);
    const w = h.center.clone().sub(g.center);
    if (parallel && (g.spur && h.spur)) {
      const along = w.dot(g.axis);
      const across = w.clone().addScaledVector(g.axis, -along);
      const off = across.length() - (g.radius + h.radius);
      const band = Math.abs(along) - (g.width + h.width) / 2;
      if (Math.abs(off) >= MESH && Math.abs(off) <= PITCH_MAX && band <= 0) push({ detector: '3 gears off pitch', miss: round(Math.abs(off)), shift: vec(across.clone().normalize().multiplyScalar(-off)), joins: `${name(g.part)} with ${name(h.part)}: spur mesh (${g.teeth}t, ${h.teeth}t)` }, g.part, h.part);
      else if (Math.abs(off) <= MESH && band >= BAND_MIN && band <= BAND_MAX) push({ detector: '3 gears off pitch (teeth miss along)', miss: round(band), shift: vec(g.axis.clone().multiplyScalar(-Math.sign(along) * band)), joins: `${name(g.part)} with ${name(h.part)}: spur mesh (${g.teeth}t, ${h.teeth}t)` }, g.part, h.part);
    } else if (!parallel && (g.worm || h.worm)) {
      const [wm, sp] = g.worm ? [g, h] : [h, g];
      const n = wm.axis.clone().cross(sp.axis);
      if (n.length() < 1e-6) continue;
      const gapLine = sp.center.clone().sub(wm.center).dot(n.normalize());
      const off = Math.abs(gapLine) - (wm.radius + sp.radius);
      if (Math.abs(off) >= MESH && Math.abs(off) <= PITCH_MAX) push({ detector: '3 gears off pitch (worm)', miss: round(Math.abs(off)), shift: vec(n.clone().multiplyScalar(-Math.sign(gapLine) * off * (sp === h ? 1 : -1))), joins: `${name(wm.part)} with ${name(sp.part)}: worm mesh` }, g.part, h.part);
    }
  }
  // Detector 4: a rod's end near a circle a driven part sweeps.
  for (const j of mech.joints) {
    if (j.kind !== 'slide') continue;
    const rodBody = stillParts.has(mech.bodies[j.bodyB].parts[0]) ? j.bodyB : stillParts.has(mech.bodies[j.bodyA].parts[0]) ? j.bodyA : -1;
    if (rodBody < 0) continue;
    const other = rodBody === j.bodyA ? j.bodyB : j.bodyA;
    const way = j.to.clone().sub(j.from).normalize().transformDirection(kin.poses[other]);
    const tip = j.to.clone().applyMatrix4(kin.poses[other]);
    for (const c of drivenParts) {
      const link = kin.parentLink(mech.bodyOf[c]);
      if (!link) continue;
      const jj = mech.joints[link.joint];
      if (jj.kind !== 'revolute') continue;
      const axisAt = jj.from.clone().applyMatrix4(kin.poses[jj.bodyA]);
      const axis = jj.to.clone().sub(jj.from).normalize().transformDirection(kin.poses[jj.bodyA]);
      const o = new Vector3().setFromMatrixPosition(parts[c].matrix).sub(axisAt);
      const r = o.clone().addScaledVector(axis, -o.dot(axis)).length();
      if (r < 2) continue;
      const t = tip.clone().sub(axisAt);
      const tr = t.clone().addScaledVector(axis, -t.dot(axis)).length();
      const along = Math.abs(t.dot(axis) - o.dot(axis));
      const miss = Math.abs(tr - r);
      if (miss <= CAM_MAX && along < 10 && Math.abs(way.dot(axis)) < 0.2) push({ detector: '4 cam under a rod', miss: round(miss), shift: vec(way.clone().multiplyScalar(tr > r ? -miss : miss)), joins: `${name(mech.bodies[rodBody].parts[0])} on the circle ${name(c)} sweeps` }, c, mech.bodies[rodBody].parts[0]);
    }
  }
  // One hit per pair and detector: the smallest miss (a gear's other holes miss further).
  const best = new Map<string, Hit>();
  for (const h of hits) {
    const key = `${h.a}|${h.b}|${h.detector}`;
    if (!best.has(key) || h.miss < best.get(key)!.miss) best.set(key, h);
  }
  return [...best.values()];
}

// The function's boundary after its first steps; then its hits.
function functionHits(set: string, fnNo: number, cause: string, m: any, fn: any, g: any, lines: ({ file: string; line: number } | null)[]): { hits: Hit[]; notes: string[] } {
  const notes: string[] = [];
  const partOf = (ref: string) => Number(/^p(\d+)/.exec(ref.trim())![1]);
  const freed = new Set<number>((g?.freedFor ?? []).map((f: { pin: string }) => partOf(f.pin)));
  let s: State = freed.size ? m.read(m.parts, freed, new Set()) : { parts: m.parts, mech: m.mech, kin: m.kin };
  if (fn.first?.length) s = firstSteps(m, s, fn.first, freed, notes);
  const { mech, kin } = s;
  const bodyParts = (b: number) => mech.bodies[b].parts as number[];
  if (cause === 'stopped-endless') {
    const pairs = (g?.collisionStops ?? []).map((x: number[]) => [x[2], x[3]] as [number, number]).filter(([a, b]: [number, number]) => a !== b);
    return { hits: boundaryHits(set, fnNo, cause, m, s, pairs.flatMap((p: [number, number]) => p), pairs.flatMap((p: [number, number]) => p), pairs, lines), notes };
  }
  if (cause === 'loose-part') {
    const detail = g?.detail ? partOf(g.detail) : mech.loose[0];
    if (detail === undefined) return { hits: [], notes: [...notes, 'no loose part named'] };
    const lb = mech.bodyOf[detail];
    const loose = bodyParts(lb);
    const rest = mech.bodyOf.map((_, i) => i).filter((i) => mech.bodyOf[i] !== lb);
    return { hits: boundaryHits(set, fnNo, cause, m, s, rest, loose, null, lines), notes };
  }
  // not-driven (or any other, asked with --only): the driven side and the still side.
  const motions = kin.freeMotions();
  const control = partOf([fn.control].flat()[0]);
  const cb = mech.roles[control] === 'motor' ? motorOutput(mech, control) : mech.bodyOf[control];
  const link = kin.parentLink(cb);
  const own = rel(motions, link ? link.parent : kin.frameOf[cb], cb);
  if (rank(own) === 0) notes.push('the control cannot move');
  const frames = new Set(kin.frames);
  const tied = new Set<number>([cb]);
  for (let b = 0; b < mech.bodies.length; b++) {
    if (frames.has(b)) continue;
    const its = rel(motions, kin.frameOf[b], b);
    const r = rank(its);
    if (r > 0 && rank([...its, ...own]) === r) tied.add(b);
  }
  // The drive rows (gear meshes, couplings, screws, loops): the driven side is also what the
  // control reaches across them, moving or not (a drive stalled at a first break still reaches on).
  const drive = new Map<number, number[]>();
  const edge = (a: number, b: number) => { if (a === b) return; (drive.get(a) ?? drive.set(a, []).get(a)!).push(b); (drive.get(b) ?? drive.set(b, []).get(b)!).push(a); };
  for (const x of mech.meshes) edge(mech.gears[x.gearA].body, mech.gears[x.gearB].body);
  for (const c of mech.couplings) edge(c.bodyA, c.bodyB);
  for (const sc of mech.screws) edge(sc.input, sc.piston);
  for (const loop of mech.loops) for (let w = 1; w < loop.wheels.length; w++) edge(loop.wheels[0].body, loop.wheels[w].body);
  // A differential's pinions, on joints in its casing, carry the drive on to its side gears.
  const geared = new Set(mech.gears.map((g) => g.body));
  const casings = new Set(mech.roles.flatMap((r, i) => (r === 'differential' ? [mech.bodyOf[i]] : [])));
  for (const j of mech.joints) if ((casings.has(j.bodyA) && geared.has(j.bodyB)) || (casings.has(j.bodyB) && geared.has(j.bodyA))) edge(j.bodyA, j.bodyB);
  const reach = (from: number, stop: Set<number>) => {
    const seen = new Set<number>([from]);
    const queue = [from];
    while (queue.length) { const b = queue.pop()!; for (const n of drive.get(b) ?? []) if (!seen.has(n) && !stop.has(n) && !frames.has(n)) { seen.add(n); queue.push(n); } }
    return seen;
  };
  for (const b of reach(cb, new Set())) tied.add(b);
  const listed = (fn.moves ?? []).map((ref: string) => partOf(ref.split(' against ')[0]));
  // The first listed part this reading leaves undriven (the stored detail was found by the check on
  // the file as read then, which with KINEBRICK_NO_ERRATA is another file); else the stored detail.
  const stillPart = listed.find((p: number) => !tied.has(mech.bodyOf[p])) ?? (g?.detail ? partOf(g.detail) : undefined);
  if (stillPart === undefined || tied.has(mech.bodyOf[stillPart])) return { hits: [], notes: [...notes, 'every listed part is driven here'] };
  const pb = mech.bodyOf[stillPart];
  const its = rel(motions, kin.frameOf[pb], pb);
  const cols = motions.map((_, k) => its.some((row) => Math.abs(row[k]) > TINY));
  const group = new Set<number>([pb]);
  for (let b = 0; b < mech.bodies.length; b++) {
    if (frames.has(b) || tied.has(b)) continue;
    if (rel(motions, kin.frameOf[b], b).some((row) => row.some((x, k) => cols[k] && Math.abs(x) > TINY))) group.add(b);
  }
  // And the bodies coupled to the still part (by joints, gear meshes, couplings and screws) short of
  // the driven side and the frames: its subassembly, whether or not it can move.
  const links = new Map<number, number[]>();
  const link2 = (a: number, b: number) => { if (a === b) return; (links.get(a) ?? links.set(a, []).get(a)!).push(b); (links.get(b) ?? links.set(b, []).get(b)!).push(a); };
  for (const j of mech.joints) link2(j.bodyA, j.bodyB);
  for (const x of mech.meshes) link2(mech.gears[x.gearA].body, mech.gears[x.gearB].body);
  for (const c of mech.couplings) link2(c.bodyA, c.bodyB);
  for (const sc of mech.screws) link2(sc.input, sc.piston);
  const queue = [pb];
  while (queue.length) {
    const b = queue.pop()!;
    for (const n of links.get(b) ?? []) if (!group.has(n) && !tied.has(n) && !frames.has(n)) { group.add(n); queue.push(n); }
  }
  for (const b of reach(pb, tied)) group.add(b);
  // The model's loose parts too: a part attached to nothing is the likeliest misplaced.
  for (const p of mech.loose) if (!tied.has(mech.bodyOf[p])) group.add(mech.bodyOf[p]);
  // Each loose part on the still side, against every other part, as for a loose-part function: a
  // part attached to nothing may be off something on the still side itself (the 8849's 24 tooth
  // gear, 2 LDU off its shaft).
  const looseHits: Hit[] = [];
  for (const lb of new Set(mech.loose.map((p) => mech.bodyOf[p]))) {
    if (!group.has(lb)) continue;
    const rest = mech.bodyOf.map((_, i) => i).filter((i) => mech.bodyOf[i] !== lb);
    looseHits.push(...boundaryHits(set, fnNo, 'loose-part', m, s, rest, bodyParts(lb), null, lines).map((h) => ({ ...h, cause: `${cause}, loose part` })));
  }
  // In rounds: each round's hits taken as joined, the driven side carried on across the drive rows
  // from the still side's parts they name, and looked at again; what lies past a first break.
  const hits: Hit[] = [...looseHits];
  for (let round = 1; round <= ROUNDS; round++) {
    const found = boundaryHits(set, fnNo, cause, m, s, [...tied].flatMap(bodyParts), [...group].flatMap(bodyParts), null, lines).map((h) => ({ ...h, detector: round > 1 ? `${h.detector} (round ${round})` : h.detector }));
    const fresh = found.filter((h) => !hits.some((x) => x.a === h.a && x.b === h.b && x.detector.split(' (round')[0] === h.detector.split(' (round')[0]));
    hits.push(...fresh);
    if (!fresh.length) break;
    let grew = false;
    for (const h of fresh) {
      const b = mech.bodyOf[partOf(h.b)];
      if (tied.has(b)) continue;
      for (const n of reach(b, new Set())) if (!tied.has(n)) { tied.add(n); group.delete(n); grew = true; }
    }
    if (!grew) break;
  }
  return { hits, notes };
}

// Groups: hits on parts of one submodel that share one shift.
function grouped(hits: Hit[]) {
  const groups: { set: string; submodel: string; shift: number[]; hits: Hit[] }[] = [];
  for (const h of hits) {
    const g = groups.find((x) => x.set === h.set && x.submodel === h.submodel && Math.hypot(...x.shift.map((v, i) => v - h.shift[i])) < SHIFT_SAME);
    if (g) g.hits.push(h);
    else groups.push({ set: h.set, submodel: h.submodel, shift: h.shift, hits: [h] });
  }
  const snap = (shift: number[]) => SNAPS.some((s) => Math.abs(Math.hypot(...shift) - s) < SHIFT_SAME);
  return groups.sort((a, b) => Number(snap(b.shift)) - Number(snap(a.shift)) || b.hits.length - a.hits.length || Math.min(...a.hits.map((h) => h.miss)) - Math.min(...b.hits.map((h) => h.miss))).map((g) => ({ ...g, snap: snap(g.shift) }));
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const onlyAt = args.indexOf('--only');
  const only = onlyAt >= 0 ? args[onlyAt + 1] : null;
  const modelAt = args.indexOf('--model');
  const modelFile = modelAt >= 0 ? args[modelAt + 1] : null;
  const names = args.filter((a, i) => !a.startsWith('--') && i !== onlyAt + 1 && i !== modelAt + 1);
  const CAUSES = ['not-driven', 'loose-part', 'stopped-endless'];
  const all: Hit[] = [];
  const notesAll: string[] = [];
  for (const f of readdirSync('data/sets').filter((x) => x.endsWith('.json')).sort()) {
    const d = JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8'));
    if (names.length && !names.some((n) => d.set.includes(n))) continue;
    if (only && !only.startsWith(`${d.set} `)) continue;
    const gens = d.generated?.functions ?? [];
    const wanted = (d.curated?.functions ?? []).map((fn: any, i: number) => ({ fn, i, g: gens[i]?.found ?? gens[i] })).filter(({ i, g }: any) => (only ? only === `${d.set} ${i + 1}` : CAUSES.includes(g?.cause)));
    if (!wanted.length) continue;
    const file = modelFile ?? d.curated.model;
    progress(`near-misses ${d.set}`);
    const m: any = await loadModel(file, file.startsWith('omr/'));
    const lines = lineOf(file.replace(/^.*\//, ''), m.text, m.parts);
    for (const { fn, i, g } of wanted) {
      const cause = g?.cause ?? 'asked';
      try {
        const { hits, notes } = functionHits(d.set, i + 1, cause, m, fn, g, lines);
        all.push(...hits);
        for (const n of notes) notesAll.push(`${d.set} fn${i + 1}: ${n}`);
      } catch (e) {
        notesAll.push(`${d.set} fn${i + 1}: failed: ${(e as Error).message.slice(0, 120)}`);
      }
    }
  }
  if (json) {
    for (const h of all) console.log(JSON.stringify(h));
    return;
  }
  const groups = grouped(all);
  console.log(`${all.length} hits in ${groups.length} groups (search widths: angle ${ANGLE_MAX} deg, radial ${RADIAL_MAX} (${RADIAL_DRIVE_MAX} for an axle in the wrong hole), unseated ${UNSEAT_MIN}-${UNSEAT_MAX}, pitch ${PITCH_MAX}, band ${BAND_MIN}-${BAND_MAX}, cam ${CAM_MAX} LDU)`);
  console.log('| Rank | Set | Fn (cause) | Detector | Part on the driven side | Part on the still side | Miss LDU | Shift of the still side | Would join | Group |');
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  let rankNo = 0;
  for (const g of groups) {
    rankNo++;
    for (const h of g.hits) console.log(`| ${rankNo} | ${h.set} | ${h.fn} (${h.cause}) | ${h.detector} | ${h.a} (${h.aAt}) | ${h.b} (${h.bAt}) | ${h.miss} | [${h.shift.join(', ')}]${g.snap ? ' (a usual step)' : ''} | ${h.joins} | ${g.hits.length} on ${g.submodel || 'the main model'} |`);
  }
  if (notesAll.length) console.log('\nNotes:\n' + notesAll.map((n) => `- ${n}`).join('\n'));
}

await main();
