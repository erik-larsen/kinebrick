// The locomotion gate (Erik, 2026-12-12: "ground-contact tires and tracks moving of any sort should
// locomote the full model, and we should add a gate for this"). Each set that stands on tyres or
// tracks on the ground, opened as the site opens it (a packed model by ?model=, any other by ?file=;
// the feel as the site has it, not option=plain), is moved four ways, with Reset between them:
//
//   (a) push: the body it stands on (the ground body, or the frame where a press turns the ground
//       body) pushed along the ground by the pointer, the way its first tyre on the ground rolls;
//   (b) wheel: a ground wheel (or a track's wheel) turned by the pointer, two turns round its middle
//       on the screen, as a knob is turned, each move made once the page has worked off the last (see lead.ts), the
//       same way round its axle from whichever side it is seen (see aimAtWheel);
//   (c) motor: a ground wheel kept turning (Ctrl-click), at the viewer's own speed;
//   (d) rows: each row of the Mechanisms card whose Play turns a ground wheel about its own axle while
//       the model stands on the ground (Free wheels, the tracks, an engine the wheels run, a drive to the
//       wheels: found by trying each row, see treads.ts), played; a row that lifts the model is named and
//       left out, and so is one that only carries a ground wheel (landing gear that folds under it).
//
// A way (a) or (b) passes where the body the model stands on travels at least LEAST: one turn of its
// largest ground wheel (2π times its rolling radius), or for (a), where the stroke is shorter, half
// the stroke; and no part is left behind (each part, but a track's links and loose parts, travels at
// least half as far as that body; for (b) at every sixth move too, see leftOnTheWay in lead.ts). For (b) the way is the one the wheel was driven over the ground, forwards less
// backwards (see driven in lead.ts), as a model with one track turned goes in a circle (the orchestrator's rule of
// 2026-12-29); and the body is the one the turned wheel stands on, where a file holds
// two vehicles (the 8245's robot and buggy); and a way that such a second vehicle cuts short passes at it, as
// at an obstacle the list names (see lookAhead); and so does one ended by the model's own trailer, folded
// against it round its hitch (see foldedAt). A row (d) is judged by whether the model goes with its wheel (the
// orchestrator's rulings of 2026-12-15 and 2026-12-16): the largest ground tread it rolls, by the
// solver's own figure, must roll at least half a turn (run on up to ROW_LONG_MS, else "not judged",
// which doesn't pass), turn on the screen, and carry the body it stands on at least ROW_SHARE of that
// far at the point over its middle, with no part of that body's model left behind; the motor (c) is
// judged so too, over a whole turn of that tread (see motor); each other tread
// it rolls whose body doesn't go about as far is noted as slipping, not judged. A tread that turned on the
// screen at any look turned: after exactly a whole turn it stands as it stood (the 8245's motor way). A set listed in data/locomotion/exceptions.json (with what locks it
// and the booklet's page) is named, not failed. A set's record is written to data/locomotion (or
// KB_LOCOMOTE_OUT) as it ends.
//
// The push (a) also says how straight it went (see straight.ts): how far the pointer asked along the way the
// model rolls, how far the point grabbed went, and how far the model slid sideways over its wheels. A push that
// slid, or went much further than asked, fails.
// It says too, as a report that fails nothing, how far the body the model stands on turned over the ground and
// how far its wheels were steered (degrees), and whether it stands on tracks.
//
//   npx tsx scripts/drags/locomote.ts <viewer> [<set> …]
//
// KB_LOCOMOTE_PUSH=1 does the push alone, for a list of every set in less time: it needs a folder of its own
// (KB_LOCOMOTE_OUT), as its records lack the other ways. KB_LOCOMOTE_ROWS=1 plays the rows alone, so too.
//
// With no sets named: every set whose sweep record (data/viewer) has a roll. One page at a time.
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { Matrix4, Vector3 } from 'three';
import { LAUNCH, LIBRARY, workedOff } from './drag.ts';
import { driven, leadRound, leftOnTheWay, type Place, type Stand, roundWith, type View } from './lead.ts';
import { atObstacle, type Corners, FREE_WAY_SHORT, foldWay, freeWay, type Hitch, leftByTrailer, trailerPart } from './free-way.ts';
import { type RowRecord, rowsTold, rowStands, sameCodeAs } from './same-code.ts';
import { bears, gapsUnder, listedWheels } from './bears.ts';
import { type Kept, ROW_SHARE, rowMeasure, type Tread, wasCarried } from './treads.ts';
import { askedAlong, crooked, slidSideways, steeredBy, turnedBy, wheelTurned, type Straight, type Wheel } from './straight.ts';
import { modelName } from '../green.ts';
import { MESSAGE } from '../../src/mechanisms-panel.ts';
import { functionName } from '../../src/panel-rows.ts';

const base = process.argv[2] ?? 'http://localhost:5174';
// The sets named: every argument but an option and the value an option takes (--part's).
const named = process.argv.slice(3).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--part');
const OUT = process.env.KB_LOCOMOTE_OUT ?? join('data', 'locomotion');
const PUSH_ONLY = process.env.KB_LOCOMOTE_PUSH === '1';
const ROWS_ONLY = process.env.KB_LOCOMOTE_ROWS === '1';
if ((PUSH_ONLY || ROWS_ONLY) && !process.env.KB_LOCOMOTE_OUT) throw new Error('KB_LOCOMOTE_PUSH=1 and KB_LOCOMOTE_ROWS=1 need KB_LOCOMOTE_OUT: their records lack the other ways');
const LOAD_MS = 600_000;
const POLL_MS = 250;
// How long a stroke takes, one pointer move a frame (as the sweep's roll), and the most the viewer
// may take after it to catch up.
const STROKE_MS = 2000;
const CATCH_MS = 60_000;
// The most each move of the turn (b) waits for the page to work it off, as the sweep's moves (decision 506).
const MOVE_SETTLE_MS = 10_000;
// How far a wheel's face must be turned to the camera for the turn (b), as a cosine: 60 degrees off its axle at most.
// Seen nearly edge-on (EDGE_ON in src/turn.ts), the viewer turns a part by how far the pointer goes along it, not
// round it, and a pointer led round turns it there and back.
const FACE = 0.5;
// The most (d) runs for, once going, where no ground wheel has turned about its own axle (see treads.ts).
const RUN_MOST_MS = 20_000;
// A row (d) runs on to this where its tread has not rolled half a turn in RUN_MOST_MS (a drive geared
// far down), and is "not judged" at it.
const ROW_LONG_MS = 60_000;
// The most (d) waits for a row to show any motion (its first steps and pin search included), and
// then how long a ground wheel has to start turning for the row to count as one that turns it, and
// by how much. A row with first steps (the 42082 raises its legs before it rolls) is given up to
// ROW_STEPS_MS for them: they move parts, and the motor starts only after them.
const ROW_START_MS = 30_000;
const ROW_STEPS_MS = 120_000;
const ROW_DRIVES_MS = 2500;
const ROW_DRIVES_RAD = 0.2;
const FRAME_MS = 1000 / 60;
// A row that turns its wheels there and back (see rows): how often it is looked at, how far its tread must
// have rolled (LDU) before a way back counts, and how near its furthest it is judged.
const SWING_MS = 150;
const SWING_ROLLED = 5;
const SWING_NEAR = 0.6;

const packed = new Set(Object.keys(JSON.parse(readFileSync(join('packed', 'models.json'), 'utf-8'))));
const exceptions: Record<string, string> = existsSync(join(OUT, 'exceptions.json')) ? JSON.parse(readFileSync(join(OUT, 'exceptions.json'), 'utf-8')) : {};
const setFiles = readdirSync(join('data', 'sets')).filter((f) => /^\d.*\.json$/.test(f));
const rolls = (set: string) => {
  const f = join('data', 'viewer', `${set}.json`);
  return existsSync(f) && !!JSON.parse(readFileSync(f, 'utf-8')).roll;
};
// A set whose functions list free wheels or tracks stands on them, whether the viewer finds a tread
// there or not: the 42071 Dozer Compactor's four tyreless compactor wheels (57520) have none, so the
// model had no ground and was held, and its first wheel turned under Free wheels while it stood still.
// So such a set is opened, and where the viewer finds no tread, what bears on the ground decides, not the name
// (see offWheels): the 8032's saw blade and the 8825's light are free wheels by their list.
const listed = (set: string) => listedWheels(JSON.parse(readFileSync(join('data', 'sets', `${set}.json`), 'utf-8')).curated.functions);
const onWheels = (set: string) => listed(set).tracks || listed(set).wheels.length > 0;
// --part i/n: every nth set from the ith, for n pages at once.
const part = /^(\d+)\/(\d+)$/.exec(process.argv.find((a, i) => process.argv[i - 1] === '--part') ?? '');
const sets = setFiles
  .map((f) => f.replace(/\.json$/, ''))
  .filter((s) => (named.length ? named.includes(s) : rolls(s) || onWheels(s)))
  .filter((_, i) => !part || i % Number(part[2]) === Number(part[1]) - 1);
const kinds = JSON.parse(readFileSync(join('data', 'mechanisms.json'), 'utf-8')).kinds;
// The names of the card's rows that have first steps.
function rowsWithSteps(set: string): Set<string> {
  const fns = JSON.parse(readFileSync(join('data', 'sets', `${set}.json`), 'utf-8')).curated.functions;
  return new Set(fns.filter((fn: { mechanisms?: string[]; first?: unknown[] }) => fn.mechanisms && fn.first?.length).map((fn: Parameters<typeof functionName>[0]) => functionName(fn, kinds)));
}
// The record before (the same folder). A row that turned no ground wheel then is not played again, but only
// where nothing has changed since it was played (see sameCodeAs): at gate 760 the 8835's forks and the 42110's
// engine stood on answers of older code. KB_LOCOMOTE_ALLROWS=1 plays every row all the same.
const recordBefore = (set: string) => (existsSync(join(OUT, `${set}.json`)) ? JSON.parse(readFileSync(join(OUT, `${set}.json`), 'utf-8')) : null);
console.log(`${sets.length} sets`);

// What the model stands on, as the page has it now: the ground wheels (each by a part of its body,
// so they are found again after the mechanism is read afresh), the body it stands on and the part
// its travel is measured by, LEAST, and the parts not measured for being left behind.
const INFO_FOR = (stand: string) => `((standOf) => {
  const k = window.kinebrick, kin = k.kin, mech = k.mech;
  if (!kin.contactTreads.length || kin.frameFixed()) return null;
  const wheels = [];
  let radius = 0;
  for (const i of kin.contactTreads) {
    const t = mech.treads[i];
    if (t.fixed) continue;
    radius = Math.max(radius, t.rollRadius ?? t.radius);
    // The wheel to turn: a track that lies on rollers fixed to its frame (the 42069's four, whose frames
    // no pointer turns) is turned by the wheel that drives it.
    const drives = t.track === undefined || kin.turnsLikeAKnob(t.body) ? undefined : mech.loops[t.track].wheels.find((w) => kin.turnsLikeAKnob(w.body));
    const body = drives ? drives.body : t.body;
    if (!kin.parentLink(body) || wheels.some((w) => mech.bodyOf[w.part] === body)) continue;
    const part = mech.bodyOf[t.part] === body ? t.part : mech.bodies[body].parts[0];
    wheels.push({ part, radius: t.rollRadius ?? t.radius, track: t.track ?? null });
  }
  const standing = standOf === null ? kin.standingBody(0) : mech.bodyOf[standOf];
  // Not measured for being left behind: a track's links, loose parts, and a model of its own in the
  // same file (another frame), unless it hangs on a string from this one (a hook block on its rope
  // goes where the crane goes).
  const own = kin.frameOf[standing];
  const frames = new Set([own]);
  for (const str of mech.strings ?? []) {
    const from = str.drum ? str.drum.body : str.start ? str.start.body : str.end.body;
    const hung = str.hook ? str.hook.body : str.end.body;
    if (kin.frameOf[from] === own) frames.add(kin.frameOf[hung]);
  }
  const elsewhere = mech.bodyOf.flatMap((b, i) => (frames.has(kin.frameOf[b]) ? [] : [i]));
  const skip = new Set([...mech.loops.flatMap((l) => l.links), ...mech.loose, ...elsewhere]);
  // Towed (decision 746): what stands on ground wheels of its own and hangs on the standing body by a
  // hitch, a joint turning about the up axis that doesn't steer, on the way from such a wheel to the
  // standing body. Each of its parts is judged by its own travel, not by the standing body's carry: a
  // trailer reversed at an angle jackknifes (the 42106's), and the push stopping there is a stop.
  // A joint is a hitch only where (a) both sides stand on ground treads of their own (a turntable
  // with every tread under it is none), and (b) its axis lies more than HITCH_RADII tread radii from
  // the middle of the ground treads under it: a trailer's wheels lie far from its hitch, a steering
  // knuckle's, a fork's, a swivel axle's or a turntable's at or around its axis. HITCH_RADII = 3 is
  // picked: in Node (2026-12-16) the 24 joints in 12 sets that the test took without (b) and that
  // aren't a trailer's were 1.14 radii at most (knuckles of the 42023, 42054, 42070, 42078, 42081, 42082 and 8810, the
  // 42066's nose wheel, the 8826's fork, the 9395's and 9397's front steering, the 42121's
  // turntable at 0), the five that are were 4.98 at least (the 42114's articulation 4.98, the
  // 8063's drawbar 8.70, the 42106's hitch 9.47, the 42062's coupling 11.05, the 42078's king pin
  // 15.18).
  const HITCH_RADII = 3;
  const steering = kin.steeringBodies();
  const beneath = new Map();
  let treads = 0;
  for (const i of kin.contactTreads) {
    if (mech.treads[i].fixed) continue;
    treads++;
    let body = mech.treads[i].body, hitch = -1, joint = -1;
    for (let link = kin.parentLink(body); link; link = kin.parentLink(body)) {
      const j = mech.joints[link.joint];
      const axis = j.to.clone().sub(j.from).normalize();
      if (j.kind === 'revolute' && Math.abs(axis.y) > 0.9 && !steering.has(body)) [hitch, joint] = [body, link.joint];
      body = link.parent;
      if (body === standing) break;
    }
    if (body === standing && hitch >= 0) beneath.set(hitch, { joint, treads: [...(beneath.get(hitch)?.treads ?? []), i] });
  }
  const hitches = new Map();
  for (const [hitch, h] of beneath) {
    if (h.treads.length >= treads) continue;
    const j = mech.joints[h.joint], pose = kin.poses[kin.parentLink(hitch).parent];
    const from = j.from.clone().applyMatrix4(pose), axis = j.to.clone().sub(j.from).transformDirection(pose);
    const centers = h.treads.map((i) => mech.treads[i].center.clone().applyMatrix4(kin.poses[mech.treads[i].body]));
    const middle = centers.reduce((a, c) => a.add(c), centers[0].clone().multiplyScalar(0)).multiplyScalar(1 / centers.length);
    const place = { at: from.toArray(), wheels: middle.toArray() };
    middle.sub(from);
    const off = middle.sub(axis.clone().multiplyScalar(middle.dot(axis))).length();
    if (off > HITCH_RADII * Math.max(...h.treads.map((i) => mech.treads[i].rollRadius ?? mech.treads[i].radius))) hitches.set(hitch, place);
  }
  const under = (b) => { for (let x = b, link = kin.parentLink(x); ; x = link.parent, link = kin.parentLink(x)) { if (hitches.has(x)) return true; if (!link || x === standing) return false; } };
  const towed = mech.bodyOf.flatMap((b, i) => (!skip.has(i) && under(b) ? [i] : []));
  return { wheels, radius, least: 2 * Math.PI * radius, standingPart: mech.bodies[standing].parts[0], skip: [...skip], towed, hitches: [...hitches.values()] };
})(${stand})`;
const INFO = INFO_FOR('null');

type Info = { wheels: { part: number; radius: number; track: number | null }[]; radius: number; least: number; standingPart: number; skip: number[]; towed: number[]; hitches: Hitch[] };
// `run`: for (b), where the parts were on the way there (see leftOnTheWay in lead.ts).
type Snap = { at: number[][]; axisAt: number[][]; angles: (number | null)[]; wheels: number[][]; bodyOf: number[]; names: string[]; frame: number[]; run?: Stand[] };
// Every part's place (LDU) and each ground wheel's joint angle, by the wheel's part.
// The part the set's travel is measured by (Info.standingPart), for snap's whole matrix of it.
let measuredPart = 0;
const snap = (page: Page, wheels: number[]) =>
  page.evaluate(`(() => {
    const k = window.kinebrick;
    const at = k.matrices().map((m) => [m.elements[12], m.elements[13], m.elements[14]]);
    // Each part's place on the axis it spins about, for a row's left-behind test (see judge): from
    // its body up, across each revolute joint with no ground tread hanging below it but on the body
    // itself, the point on the joint's axis nearest the part (a rotor's blade, a harrow's tines, a
    // wheel's rim go round that point). A turn about the axis leaves the point where it is, so it is
    // a point of the body the chain stops at, whenever it is taken.
    const kin = k.kin, mech = k.mech;
    const carries = new Set();
    for (const i of kin.contactTreads) for (let l = kin.parentLink(mech.treads[i].body); l; l = kin.parentLink(l.parent)) carries.add(l.parent);
    const axisAt = at.map((q, i) => {
      let b = mech.bodyOf[i], p = null;
      if (b === undefined || b < 0) return q;
      for (let l = kin.parentLink(b); l && mech.joints[l.joint].kind === 'revolute' && !carries.has(b); b = l.parent, l = kin.parentLink(b)) {
        const j = mech.joints[l.joint], pose = kin.poses[l.parent];
        const a = j.from.clone().applyMatrix4(pose), d = j.to.clone().applyMatrix4(pose).sub(a).normalize();
        const x = p ?? a.clone().set(q[0], q[1], q[2]);
        p = a.clone().addScaledVector(d, x.clone().sub(a).dot(d));
      }
      return p ? [p.x, p.y, p.z] : q;
    });
    const angles = ${JSON.stringify(wheels)}.map((p) => { const link = k.kin.parentLink(k.mech.bodyOf[p]); return link ? k.kin.jointAngles[link.joint] : null; });
    // Each ground wheel as the body that stands on it sees it. Its joint's angle doesn't say that it turns:
    // the 8835's front axle, which drives the forks, turns inside its two wheels, and they stand still.
    const wheels = ${JSON.stringify(wheels)}.map((p) => { const b = mech.bodyOf[p]; return kin.poses[kin.standingBody(b)].clone().invert().multiply(kin.poses[b]).toArray(); });
    return { at, axisAt, angles, wheels, bodyOf: k.mech.bodyOf, names: k.parts.map((p) => p.name), frame: Array.from(k.matrices()[${measuredPart}].elements) };
  })()`) as Promise<Snap>;

// Each ground tread as the solver has it now (see treads.ts).
const treadSnap = (page: Page) =>
  page.evaluate(`(() => {
    const k = window.kinebrick, kin = k.kin, mech = k.mech, m = k.matrices();
    const partOf = (t) => (mech.bodyOf[t.part] === t.body ? t.part : mech.bodies[t.body].parts[0]);
    return kin.contactTreads.flatMap((i) => {
      const t = mech.treads[i];
      if (t.fixed) return [];
      const part = partOf(t);
      const nth = mech.treads.slice(0, i).filter((x) => partOf(x) === part).length;
      const stand = kin.standingBody(t.body);
      const link = t.track !== undefined ? mech.loops[t.track]?.links?.[0] : undefined;
      const shown = link !== undefined ? m[link] : m[part];
      return [{ part, nth, rolled: kin.treadTravel[i] ?? 0, center: t.center.clone().applyMatrix4(kin.poses[t.body]).toArray(), standPart: mech.bodies[stand].parts[0], stand: Array.from(kin.poses[stand].elements), radius: t.rollRadius ?? t.radius, shown: Array.from(shown.elements), track: t.track !== undefined }];
    });
  })()`) as Promise<Tread[]>;

const round = (x: number) => Math.round(x * 10) / 10;
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// How far the body the model stands on went between two snaps, and the parts left behind.
// A part is left behind where it is more than half the way (the way driven, where a wheel is) off where the body the model stands on
// would carry it, both moved as that body moved (its measured part's matrix after, times the inverse
// of before) and moved as far as that part went, in a straight line: a model that turns as it rolls
// moves its far parts more or less than its middle, as one (the 42094's 127 parts, by the straight
// line), and a trailer on its hitch follows where its truck went without turning as the truck turned
// (the 42106's 33 parts, by the carry). A part left where it was is off by the whole travel both ways.
// But a towed part (see INFO) by its own travel alone (decision 746): the 42106's trailer, built
// swung 30 degrees, jackknifes as its truck reverses, and its parts were 230 to 300 LDU off the carry.
// Each part that isn't towed is judged at its place on the axis it spins about (see snap's axisAt):
// a part going round with the wheels far from its axis was further off its carried place than half
// the travel, though it went with the model, as the angle it stopped at had it: a row judged after
// half a turn of its tread (the 851's harrow on its power take-off in two runs of four, the 8217's
// main rotor, gate 747), and the 8217's wheel and motor ways (its rotor's parts 94 to 381 LDU off).
// A trailer on its own wheels, swinging on its hitch, is still judged part by part. A part is off
// by at least LEFT_MOST LDU to be left behind, for a row whose body didn't go at all (the 42060's
// hitch), where rounding put the rest 0.0 off.
const LEFT_MOST = 1;
// `folding`: the move of a trailer that folded against the model (see foldedAt), by which its parts are judged.
// `drove`: how far a wheel was driven over the ground (for (b) see driven in lead.ts, for (c) and (d) what the tread
// rolled), which stands in place of the way from start to end, both for `least` and for how far off a part left behind
// is: a tracked model with one track turned goes in a circle, and may end where it began; and its middle hardly moves
// as it turns about its other track (the 42100's superstructure, 7.6 LDU off its undercarriage, was left behind where
// the left track was driven 82 LDU and the undercarriage's middle went 13).
// A part of the model itself is also left behind where it was so anywhere on the way (`after.run`, for (b)): at the end of
// a full circle a part that stayed where it was stands where it should. A towed one is judged at the end alone.
function judge(info: Info, before: Snap, after: Snap, least: number, folding: Matrix4 | null = null, drove: number | null = null) {
  const travel = dist(before.at[info.standingPart], after.at[info.standingPart]);
  const went = drove ?? travel;
  const skip = new Set(info.skip);
  const behind: number[] = [];
  const carry = new Matrix4().fromArray(after.frame).multiply(new Matrix4().fromArray(before.frame).invert());
  const carried = (p: number[]) => new Vector3(p[0], p[1], p[2]).applyMatrix4(carry).toArray();
  const shift = [0, 1, 2].map((k) => after.at[info.standingPart][k] - before.at[info.standingPart][k]);
  const offAt = (b: number[], a: number[]) => Math.min(dist(carried(b), a), dist(b.map((x, k) => x + shift[k]), a));
  const off = (i: number) => offAt(before.at[i], after.at[i]);
  const offOnAxis = (i: number) => (before.axisAt?.[i] && after.axisAt?.[i] ? offAt(before.axisAt[i], after.axisAt[i]) : off(i));
  // A towed part (see INFO) is left behind only where its own travel is under half the standing
  // body's and it is also off its built place by half that travel: the hitch test still takes a
  // turntable for a hitch (the 42121), whose lower body rolls rigidly with the rest.
  const towed = new Set(info.towed ?? []);
  const bar = Math.max(went / 2, LEFT_MOST);
  const leftOfTrailer = new Set(folding ? leftByTrailer(info.towed, before.at, after.at, folding, bar) : []);
  const leftBehind = (i: number) => (folding && towed.has(i) ? leftOfTrailer.has(i) : towed.has(i) ? dist(before.at[i], after.at[i]) < travel / 2 && off(i) > bar : offOnAxis(i) > bar);
  if (went >= least) for (let i = 0; i < before.at.length; i++) if (!skip.has(i) && leftBehind(i)) behind.push(i);
  const onTheWay = new Map(leftOnTheWay({ at: before.axisAt, frame: before.frame }, went >= least ? (after.run ?? []) : []).map((left) => [left.part, left]));
  for (const i of onTheWay.keys()) if (!skip.has(i) && !towed.has(i) && !behind.includes(i)) behind.push(i);
  // Each part left behind with its file and body (in the mechanism as it stands after), and how far it went.
  const wayOff = (i: number) => (onTheWay.has(i) && !towed.has(i) ? `, ${round(onTheWay.get(i)!.off)} off on the way where it should have gone ${round(onTheWay.get(i)!.way)}` : '');
  const named = behind.slice(0, 8).map((i) => `p${i} ${after.names[i]} b${after.bodyOf[i]} went ${round(dist(before.at[i], after.at[i]))}, ${round(towed.has(i) ? off(i) : offOnAxis(i))} off${wayOff(i)}`);
  // How far off a part must be, and the farthest there is but for a trailer's, left behind or not.
  let far = -1;
  for (let i = 0; i < before.at.length; i++) if (!skip.has(i) && !towed.has(i) && (far < 0 || offOnAxis(i) > offOnAxis(far))) far = i;
  const farthest = far < 0 ? null : `p${far} ${after.names[far]} b${after.bodyOf[far]}, ${round(offOnAxis(far))} off`;
  return { travel: round(travel), least: round(least), standingBody: after.bodyOf[info.standingPart], bar: round(bar), farthest, behind: named, behindCount: behind.length, passes: went >= least && behind.length === 0 };
}

async function waitCaughtUp(page: Page) {
  const until = Date.now() + CATCH_MS;
  while (Date.now() < until) {
    if (!(await page.evaluate('window.kinebrick.interaction.dragBusy()'))) return true;
    await page.waitForTimeout(POLL_MS);
  }
  return false;
}

// The parts the set's list says stand in the model's way (src/obstacles.ts): none for every set but one.
let inTheWay = new Set<number>();
const obstaclesOf = (set: string) => new Set<number>((JSON.parse(readFileSync(join('data', 'sets', `${set}.json`), 'utf-8')).curated.obstacles ?? []).flatMap((o: { parts: string[] }) => o.parts.map((ref) => Number(/^p(\d+) /.exec(ref)![1]))));
// Before a way: the boxes of what travels and of what stands in its way, by the collision test's shapes, as
// they stand now; and the last refusal (see kbStops) cleared. In its way stand the parts the list names, or,
// where it names none, any other vehicle of the same file: the parts of another frame that stands on ground
// treads of its own (the 8245's robot and buggy, which meet after 108 LDU). `parts`: which those are. What
// travels goes with the body of the part `stand`. A named part is drawn where it stands, whatever body the
// mechanism has it on; a loose part stops nothing, so it is in neither.
type Ahead = { model: Corners[]; obstacle: Corners[]; parts: number[]; named: boolean } | null;
const lookAhead = async (page: Page, stand: number): Promise<Ahead> => {
  const ahead = (await page.evaluate(`(() => {
    const k = window.kinebrick, kin = k.kin, mech = k.mech, c = k.collisions(), boxes = c.shapeBoxes(), now = k.matrices(), drawn = k.drawn(), named = new Set(${JSON.stringify([...inTheWay])});
    window.kbLast = null;
    window.kbBefore = now.map((m) => m.clone());
    const corners = (i, m) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => { const { min, max } = boxes[i]; return min.clone().set(n & 1 ? max.x : min.x, n & 2 ? max.y : min.y, n & 4 ? max.z : min.z).applyMatrix4(m).toArray(); });
    const has = (i) => !boxes[i].isEmpty();
    const solid = now.flatMap((m, i) => (named.has(i) || c.ignored.has(i) || !has(i) ? [] : [i]));
    if (named.size) return { model: solid.map((i) => corners(i, now[i])), obstacle: [...named].filter(has).map((i) => corners(i, drawn[i])), parts: [...named], named: true };
    const frame = (i) => kin.frameOf[mech.bodyOf[i]];
    const own = frame(${stand});
    const onTreads = new Set(kin.contactTreads.map((i) => kin.frameOf[mech.treads[i].body]));
    const others = solid.filter((i) => frame(i) !== own && onTreads.has(frame(i)));
    return { model: solid.filter((i) => frame(i) === own).map((i) => corners(i, now[i])), obstacle: others.map((i) => corners(i, now[i])), parts: others, named: false };
  })()`)) as NonNullable<Ahead>;
  return ahead.parts.length ? ahead : null;
};
// A way's verdict where it ended at the model's own trailer, folded against it round its hitch (see foldWay), in
// place of its own: the free way is the one to where those two parts meet, by their boxes as they stood
// before it. It goes by the last refusal, not by a mechanism's name: one of its two parts is towed and the other
// is the model's own. Null: anything else ended it. The 42106 went 304 LDU of the 343 asked, pushed
// backwards; the 42062's trailer meets a part of another model in its file, and the 42078's stops are its truck's own.
async function foldedAt(page: Page, info: Info, before: Snap, after: Snap, least: number) {
  const { travel } = judge(info, before, after, least);
  const stopped = (await page.evaluate('window.kbLast')) as [number, number] | null;
  const towed = new Set(info.towed);
  if (info.hitches.length !== 1 || travel < 1 || travel >= least || !stopped || towed.has(stopped[0]) === towed.has(stopped[1])) return null;
  const [own, trailers] = towed.has(stopped[1]) ? stopped : [stopped[1], stopped[0]];
  const boxes = (await page.evaluate(`(() => {
    const k = window.kinebrick, frame = (i) => k.kin.frameOf[k.mech.bodyOf[i]], boxes = k.collisions().shapeBoxes();
    if (frame(${own}) !== frame(${info.standingPart})) return null;
    return [${own}, ${trailers}].map((i) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => { const { min, max } = boxes[i]; return min.clone().set(n & 1 ? max.x : min.x, n & 2 ? max.y : min.y, n & 4 ? max.z : min.z).applyMatrix4(window.kbBefore[i]).toArray(); }));
  })()`)) as [Corners, Corners] | null;
  if (!boxes) return null;
  const [a, b] = [before.at[info.standingPart], after.at[info.standingPart]];
  const free = foldWay(boxes[0], boxes[1], info.hitches[0], [b[0] - a[0], 0, b[2] - a[2]]);
  if (free === null) return null;
  const follow = trailerPart(info.towed, before.bodyOf);
  const move = (await page.evaluate(`window.kinebrick.matrices()[${follow}].clone().multiply(window.kbBefore[${follow}].clone().invert()).toArray()`)) as number[];
  const upTo = judge(info, before, after, Math.min(least, Math.max(0, free - FREE_WAY_SHORT)), new Matrix4().fromArray(move));
  const at = atObstacle({ free, least, travel, stopped, leftBehind: upTo.behindCount > 0 }, (p) => towed.has(p));
  return at && { ...upTo, freeWay: round(free), folded: true, stoppedBy: stopped, ...(at.why ? { why: at.why } : {}), passes: at.passes };
}

// A way's verdict where something stands in it within what it asks (see atObstacle), in place of its own. A way
// that passes on its own is asked nothing about another vehicle: the collision test stops the two, as it
// did not the 42082 at its wall, so none can have gone through the other, and their boxes may meet where
// their shapes pass.
async function judgedAt(page: Page, ahead: Ahead, info: Info, before: Snap, after: Snap, least: number, drove: number | null = null) {
  const judged = judge(info, before, after, least, null, drove);
  const folded = judged.passes ? null : await foldedAt(page, info, before, after, least);
  if (folded) return folded;
  if (!ahead || (judged.passes && !ahead.named)) return judged;
  const [a, b] = [before.at[info.standingPart], after.at[info.standingPart]];
  // A model that went nowhere has no way to measure along: asked for the whole, it fails.
  if (dist(a, b) < 1) return judged;
  const free = freeWay(ahead.model, ahead.obstacle, [b[0] - a[0], 0, b[2] - a[2]]);
  const stopped = (await page.evaluate('window.kbLast')) as [number, number] | null;
  const upTo = free === null || free >= least ? judged : judge(info, before, after, Math.min(least, Math.max(0, free - FREE_WAY_SHORT)), null, drove);
  const at = atObstacle({ free, least, travel: judged.travel, stopped, leftBehind: upTo.behindCount > 0 }, (p) => ahead.parts.includes(p));
  return at ? { ...upTo, freeWay: round(free!), stoppedBy: stopped, ...(at.why ? { why: at.why } : {}), passes: at.passes } : judged;
}

// The stops counted since the last call (see kbStops), most first, and cleared.
const stops = async (page: Page) =>
  Object.entries((await page.evaluate('(() => { const s = window.kbStops ?? {}; window.kbStops = {}; return s; })()')) as Record<string, number>)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([pair, n]) => `${pair} ×${n}`);

async function reset(page: Page) {
  await page.keyboard.up('Control').catch(() => {});
  await page.mouse.up().catch(() => {});
  await page.click('#reset', { timeout: LOAD_MS });
  await page.waitForTimeout(300);
}

// The pointer put on a part of one of `bodies` (by a part of each), found where the viewer marks it as
// the part under the pointer, in rings round where `near` (a part) is drawn, or round the screen's
// middle; the camera turned round by hand between tries, up to `turns` times. With `noLinks`, not
// a link of a track or chain: a track's links count with the body it stands on, but a press on one turns
// the track's wheel (see linkOnWheel in interaction.ts), so the push of the 42100 turned a wheel.
// Where it was found, and the part, or null.
async function aimAt(page: Page, bodiesOf: number[], near: number | null, turns = 6, noLinks = false): Promise<{ x: number; y: number; part: number } | null> {
  for (let turn = 0; turn <= turns; turn++) {
    const hit = (await page.evaluate(`(() => {
      const k = window.kinebrick, s = k.setup, camera = s.camera;
      const bodies = new Set(${JSON.stringify(bodiesOf)}.map((p) => k.mech.bodyOf[p]));
      const r = s.renderer.domElement.getBoundingClientRect();
      let cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const near = ${near};
      const links = new Set(${noLinks} ? k.mech.loops.flatMap((l) => l.links) : []);
      if (near !== null) {
        const v = camera.position.clone().setFromMatrixPosition(k.drawn()[near]).applyMatrix4(s.ldrawSpace.matrixWorld).project(camera);
        if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1) [cx, cy] = [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
      }
      for (let ring = 0; ring <= 60; ring++) for (let n = 0; n < Math.max(1, ring * 8); n++) {
        const a = (2 * Math.PI * n) / Math.max(1, ring * 8);
        const x = cx + ring * 4 * Math.cos(a), y = cy + ring * 4 * Math.sin(a);
        if (x < r.left + 5 || y < r.top + 5 || x > r.right - 5 || y > r.bottom - 5) continue;
        s.renderer.domElement.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
        const p = s.appearance.hoveredPart;
        if (p !== null && p !== undefined && p >= 0 && !links.has(p) && bodies.has(k.mech.bodyOf[p])) return { x, y, part: p };
      }
      return null;
    })()`)) as { x: number; y: number; part: number } | null;
    if (hit) {
      await page.mouse.move(hit.x, hit.y);
      if ((await page.evaluate('window.kinebrick.setup.appearance.hoveredPart')) === hit.part) return hit;
    }
    // Turned round by hand, from where no part is.
    for (const [x, y] of [[985, 685], [15, 685], [985, 15], [15, 120]]) {
      await page.mouse.move(x, y);
      if (((await page.evaluate('window.kinebrick.setup.appearance.hoveredPart')) as number) >= 0) continue;
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(x - 10 * i, y);
      await page.mouse.up();
      break;
    }
  }
  return null;
}

// How far a wheel's face is turned to the camera: the cosine of the angle between its axle and the line of sight to
// its middle. 1 or -1 is seen from along the axle, from its one side or its other; 0 edge-on.
const facing = (page: Page, part: number) =>
  page.evaluate(`(() => {
    const k = window.kinebrick, s = k.setup, { point, dir } = k.kin.jointAxisNow(k.kin.parentLink(k.mech.bodyOf[${part}]).joint);
    const at = s.camera.position.clone().setFromMatrixPosition(k.matrices()[${part}]);
    const middle = point.clone().addScaledVector(dir, at.sub(point).dot(dir)).applyMatrix4(s.ldrawSpace.matrixWorld);
    return middle.sub(s.camera.position).normalize().dot(dir.clone().transformDirection(s.ldrawSpace.matrixWorld));
  })()`) as Promise<number>;

// A ground wheel to grab, by a part of it: as aimAt finds it, or, where the hull hides it in each of those
// views, with the camera put round the wheel at the distance it has: along its axle first, then all round,
// low above the ground first. The 9396 Helicopter's two, 22 LDU in radius under its nose, were the only
// ones of any set not found (25 December 2026). `looked` says from where it was found so.
// With `least`, only a view that shows the wheel's face at least so far is taken (see facing): it is to be led round.
// `otherSide` says that it shows the other side of the wheel than the view it was found in first: led the same way
// round on the screen, the wheel would turn the other way (the 8245's buggy, into its robot 108 LDU ahead).
async function aimAtWheel(page: Page, part: number, least = 0): Promise<{ x: number; y: number; part: number; looked?: string; otherSide?: boolean } | null> {
  const hit = await aimAt(page, [part], part, 2);
  const first = hit && least > 0 ? await facing(page, part) : 0;
  if (hit && Math.abs(first) >= least) return hit;
  for (const height of [5, 20, 40])
    for (let round = 0; round < 360; round += 30) {
      await page.evaluate(`(() => {
        const k = window.kinebrick, s = k.setup, kin = k.kin;
        const link = kin.parentLink(k.mech.bodyOf[${part}]), { point, dir } = kin.jointAxisNow(link.joint);
        const at = s.camera.position.clone().setFromMatrixPosition(k.matrices()[${part}]);
        const middle = point.clone().addScaledVector(dir, at.clone().sub(point).dot(dir)).applyMatrix4(s.ldrawSpace.matrixWorld);
        const axle = dir.clone().transformDirection(s.ldrawSpace.matrixWorld);
        const far = s.camera.position.distanceTo(s.controls.target), up = ${height} * Math.PI / 180, turn = Math.atan2(axle.z, axle.x) + ${round} * Math.PI / 180;
        s.controls.target.copy(middle);
        s.camera.position.set(Math.cos(up) * Math.cos(turn), Math.sin(up), Math.cos(up) * Math.sin(turn)).multiplyScalar(far).add(middle);
        s.controls.update();
        s.camera.updateMatrixWorld(true);
      })()`);
      const found = await aimAt(page, [part], part, 0);
      const now = found && least > 0 ? await facing(page, part) : 0;
      if (found && Math.abs(now) >= least) return { ...found, looked: `${round} degrees round from its axle, ${height} above level${first * now < 0 ? ', its other side' : ''}`, ...(first * now < 0 ? { otherSide: true } : {}) };
    }
  return null;
}

// Where a point (LDU, the model's own coordinates) is drawn, in pixels.
const screenOf = (page: Page, p: number[]) =>
  page.evaluate(`(() => {
    const s = window.kinebrick.setup, camera = s.camera, r = s.renderer.domElement.getBoundingClientRect();
    const v = camera.position.clone().set(${p.join(',')}).applyMatrix4(s.ldrawSpace.matrixWorld).project(camera);
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  })()`) as Promise<[number, number]>;

// (a): the push, each way along the way it rolls (forward, then back after Reset): a model that rolls
// rolls both ways. Passes where both do; `travel` is the forward way's, `back` the other's.
async function push(page: Page, info: Info) {
  // Each way's stops with it.
  const forward = { ...(await pushWay(page, info, 1)), stops: await stops(page) };
  await reset(page);
  const back = { ...(await pushWay(page, info, -1)), stops: await stops(page) };
  return { ...forward, back, passes: !!(forward as { passes?: boolean }).passes && !!(back as { passes?: boolean }).passes };
}

// What the pointer points at, in the model's own coordinates: from the camera (`eye`) along `ray`, of length 1.
const pointerRay = (page: Page, x: number, y: number) =>
  page.evaluate(`(() => {
    const s = window.kinebrick.setup, camera = s.camera, r = s.renderer.domElement.getBoundingClientRect();
    const at = (z) => s.ldrawSpace.worldToLocal(camera.position.clone().set(((${x} - r.left) / r.width) * 2 - 1, 1 - ((${y} - r.top) / r.height) * 2, z).unproject(camera));
    const eye = at(-1);
    return { eye: eye.toArray(), ray: at(1).sub(eye).normalize().toArray() };
  })()`) as Promise<{ eye: number[]; ray: number[] }>;

// Keeps where each ground wheel is and how its axle stands, and which way the body the model stands on
// points, in every frame, until window.kbWheels is taken away: the wheels of the model pushed, not of another in the same file nor of what it tows (its trailer
// swings on its hitch).
const watchWheels = (page: Page, info: Info) =>
  page.evaluate(`(() => {
    const k = window.kinebrick, kin = k.kin, mech = k.mech;
    const towed = new Set(${JSON.stringify(info.towed ?? [])}), own = kin.frameOf[mech.bodyOf[${info.standingPart}]];
    const wheels = kin.contactTreads.filter((i) => !mech.treads[i].fixed && kin.frameOf[mech.treads[i].body] === own && !towed.has(mech.treads[i].part));
    const stand = kin.standingBody(0), nose = k.setup.camera.position.clone();
    const frames = (window.kbWheels = []);
    const keep = () => {
      if (window.kbWheels !== frames) return;
      frames.push({ nose: nose.set(1, 0, 0).transformDirection(kin.poses[stand]).toArray(), tracks: wheels.some((i) => mech.treads[i].track !== undefined), wheels: wheels.map((i) => {
        const t = mech.treads[i], pose = kin.poses[t.body];
        return { center: t.center.clone().applyMatrix4(pose).toArray(), axle: t.axis.clone().transformDirection(pose).toArray() };
      }) });
      requestAnimationFrame(keep);
    };
    keep();
  })()`);

async function pushWay(page: Page, info: Info, sign: 1 | -1) {
  // The body it stands on (the ground body, or the frame), which a press pushes to roll it (see
  // takePart in interaction.ts), its undercarriage on a turntable too.
  const bodiesOf = (await page.evaluate(`(() => {
    const k = window.kinebrick, kin = k.kin;
    return [k.mech.bodies[kin.standingBody(0)].parts[0]];
  })()`)) as number[];
  const hit = await aimAt(page, bodiesOf, null, 6, true);
  if (!hit) return { error: 'no part of the body it stands on found on the screen' };
  // The way its first ground tyre rolls, as drawn there, and a stroke of two turns' worth of LDU,
  // kept on the page.
  const way = (await page.evaluate(`(() => {
    const k = window.kinebrick, kin = k.kin, s = k.setup, camera = s.camera, r = s.renderer.domElement.getBoundingClientRect();
    const tread = k.mech.treads[kin.contactTreads[0]];
    const axis = tread.axis.clone().transformDirection(kin.poses[tread.body]);
    const forward = camera.position.clone().set(0, 1, 0).cross(axis).normalize();
    const at = camera.position.clone().setFromMatrixPosition(k.matrices()[${hit.part}]);
    const toScreen = (p) => { const v = p.clone().applyMatrix4(s.ldrawSpace.matrixWorld).project(camera); return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]; };
    const [x0, y0] = toScreen(at), [x1, y1] = toScreen(at.clone().addScaledVector(forward, 20));
    return { dx: x1 - x0, dy: y1 - y0, w: r.width, h: r.height, at: at.toArray(), forward: forward.toArray() };
  })()`)) as { dx: number; dy: number; w: number; h: number; at: number[]; forward: number[] };
  const perLdu = Math.hypot(way.dx, way.dy) / 20;
  if (perLdu < 1e-3) return { error: 'the way it rolls is end-on to the camera' };
  const [ux, uy] = [way.dx / (perLdu * 20), way.dy / (perLdu * 20)];
  // Room on the page that way, from the grab.
  const room = Math.min(ux > 0 ? (way.w - 10 - hit.x) / ux : ux < 0 ? (hit.x - 10) / -ux : Infinity, uy > 0 ? (way.h - 10 - hit.y) / uy : uy < 0 ? (hit.y - 10) / -uy : Infinity);
  const roomBack = Math.min(ux < 0 ? (way.w - 10 - hit.x) / -ux : ux > 0 ? (hit.x - 10) / ux : Infinity, uy < 0 ? (way.h - 10 - hit.y) / -uy : uy > 0 ? (hit.y - 10) / uy : Infinity);
  const px = Math.min(2 * info.least * perLdu, sign > 0 ? room : roomBack);
  const before = await snap(page, info.wheels.map((w) => w.part));
  // How far that asks the model to go, from the point under the pointer nearest the part's middle.
  const start = await pointerRay(page, hit.x, hit.y);
  const end = await pointerRay(page, hit.x + sign * px * ux, hit.y + sign * px * uy);
  const deep = start.ray.reduce((sum, v, k) => sum + v * (way.at[k] - start.eye[k]), 0);
  const grab = start.eye.map((v, k) => v + start.ray[k] * deep) as [number, number, number];
  const asked = Math.abs(askedAlong(grab, way.forward, end.eye, end.ray));
  // The part grabbed, as it stands now.
  const matrixOf = async () => new Matrix4().fromArray((await page.evaluate(`Array.from(window.kinebrick.matrices()[${hit.part}].elements)`)) as number[]);
  const grabbed = await matrixOf();
  await watchWheels(page, info);
  const ahead = await lookAhead(page, info.standingPart);
  await page.mouse.down();
  const moves = Math.round(STROKE_MS / FRAME_MS);
  for (let i = 1; i <= moves; i++) {
    await page.mouse.move(hit.x + (sign * px * ux * i) / moves, hit.y + (sign * px * uy * i) / moves);
    await page.waitForTimeout(FRAME_MS);
  }
  const caughtUp = await waitCaughtUp(page);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = await snap(page, info.wheels.map((w) => w.part));
  const frames = (await page.evaluate('(() => { const f = window.kbWheels; window.kbWheels = null; return f; })()')) as { nose: number[]; tracks: boolean; wheels: Wheel[] }[];
  const sideways = slidSideways(frames.map((f) => f.wheels));
  const went = new Vector3(...grab).applyMatrix4((await matrixOf()).multiply(grabbed.invert())).distanceTo(new Vector3(...grab));
  const straight: Straight = { asked: round(asked), went: round(went), sideways: round(sideways), turned: round(turnedBy(frames.map((f) => f.nose))), steered: round(steeredBy(frames.map((f) => f.nose), frames.map((f) => f.wheels))), tracks: frames[0]?.tracks ?? false };
  const why = crooked(straight);
  const judged = await judgedAt(page, ahead, info, before, after, Math.min(info.least, px / perLdu / 2));
  return { part: hit.part, way: sign, strokeLdu: round(px / perLdu), straight, ...(why.length ? { crooked: why } : {}), caughtUp, ...judged, passes: judged.passes && why.length === 0 };
}

// (b): a ground wheel turned by the pointer, two turns round where its middle is drawn.
async function wheel(page: Page, info: Info) {
  for (const w of info.wheels) {
    const hit = (await aimAtWheel(page, w.part, FACE)) ?? (await aimAtWheel(page, w.part));
    if (!hit) continue;
    // Judged on the body that wheel stands on, as a row is: the 8245's first wheel is its buggy's, and its
    // robot stood still while the buggy rolled two turns of it.
    const stand = (await page.evaluate(`(() => { const k = window.kinebrick; return k.mech.bodies[k.kin.standingBody(k.mech.bodyOf[${w.part}])].parts[0]; })()`)) as number;
    const own = stand === info.standingPart ? info : (((await page.evaluate(INFO_FOR(String(stand)))) as Info | null) ?? info);
    measuredPart = own.standingPart;
    const before = await snap(page, info.wheels.map((v) => v.part));
    const ahead = await lookAhead(page, own.standingPart);
    await page.mouse.down();
    // Round where the viewer turns the part about (interaction.turnCentre: its axle level with the
    // point grabbed), as drag.ts's turn does; the first move goes straight out to the circle, 40
    // pixels at least, and sweeps no angle.
    const centre = (await page.evaluate(`window.kinebrick.interaction.turnCentre(${hit.x}, ${hit.y})`)) as [number, number] | null;
    if (!centre) {
      await page.mouse.up();
      return { part: hit.part, error: 'the viewer turns no axle there' };
    }
    const [cx, cy] = centre;
    const r = Math.max(40, Math.hypot(hit.x - cx, hit.y - cy));
    const a0 = Math.atan2(hit.y - cy, hit.x - cx);
    // The hub as it rolls away, followed as a hand follows it: the axle's point level with the grab,
    // where it is drawn now.
    const along = (await page.evaluate(`(() => {
      const k = window.kinebrick, kin = k.kin, link = kin.parentLink(k.mech.bodyOf[${hit.part}]);
      const { point, dir } = kin.jointAxisNow(link.joint);
      const s = k.setup, r = s.renderer.domElement.getBoundingClientRect();
      // The grab's depth along the axle, found as turnCentre finds the hub: the axle point drawn there.
      let best = 0, bestD = Infinity;
      for (let t = -200; t <= 200; t += 0.5) {
        const v = point.clone().addScaledVector(dir, t).applyMatrix4(s.ldrawSpace.matrixWorld).project(s.camera);
        const d = Math.hypot(r.left + ((v.x + 1) / 2) * r.width - ${cx}, r.top + ((1 - v.y) / 2) * r.height - ${cy});
        if (d < bestD) [best, bestD] = [t, d];
      }
      return best;
    })()`)) as number;
    const hub = () =>
      page.evaluate(`(() => {
        const k = window.kinebrick, kin = k.kin, s = k.setup, link = kin.parentLink(k.mech.bodyOf[${hit.part}]);
        if (!link) return null;
        const { point, dir } = kin.jointAxisNow(link.joint);
        const r = s.renderer.domElement.getBoundingClientRect();
        const v = point.addScaledVector(dir, ${along}).applyMatrix4(s.ldrawSpace.matrixWorld).project(s.camera);
        return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
      })()`) as Promise<[number, number] | null>;
    const places: Place[] = [];
    const stands = async () => {
      places.push(
        (await page.evaluate(`(() => {
          const k = window.kinebrick, { point, dir } = k.kin.jointAxisNow(k.kin.parentLink(k.mech.bodyOf[${w.part}]).joint);
          const at = point.clone().setFromMatrixPosition(k.matrices()[${w.part}]);
          return { middle: point.clone().addScaledVector(dir, at.sub(point).dot(dir)).toArray(), axle: dir.toArray() };
        })()`)) as Place,
      );
    };
    // The view goes round with the wheel, about the wheel's own middle, by as much as its axle went round on the ground: the
    // face stays turned to the camera, and the wheel is drawn where it was. A model with one track or one wheel turned goes
    // round (the 42095 most of a circle), and seen from where it began its wheel would come to stand edge-on, where the page
    // takes the pointer's way for a push along the wheel, there and back again as it goes round, and then to show its other
    // side, where the same way round on the screen turns it back.
    let [viewWent, leastSeen] = [0, 1];
    let axleWas: [number, number, number] | null = null;
    const goRound = async () => {
      const now = (await page.evaluate(`(() => {
        const k = window.kinebrick, s = k.setup, { point, dir } = k.kin.jointAxisNow(k.kin.parentLink(k.mech.bodyOf[${w.part}]).joint);
        const at = point.clone().setFromMatrixPosition(k.matrices()[${w.part}]);
        const middle = point.clone().addScaledVector(dir, at.sub(point).dot(dir)).applyMatrix4(s.ldrawSpace.matrixWorld);
        const axle = dir.clone().transformDirection(s.ldrawSpace.matrixWorld);
        return { eye: s.camera.position.toArray(), target: s.controls.target.toArray(), middle: middle.toArray(), axle: axle.toArray() };
      })()`)) as View & { middle: [number, number, number]; axle: [number, number, number] };
      const view = roundWith(now, now.middle, axleWas ?? now.axle, now.axle);
      axleWas = now.axle;
      viewWent += view.by;
      const seen = (await page.evaluate(`(() => {
        const s = window.kinebrick.setup;
        if (${Math.abs(view.by) > 1e-6}) {
          s.camera.position.set(${view.eye.join()});
          s.controls.target.set(${view.target.join()});
          s.controls.update();
          s.camera.updateMatrixWorld(true);
        }
        const at = s.camera.position.clone().set(${now.middle.join()}).sub(s.camera.position).normalize();
        return Math.abs(at.dot(at.clone().set(${now.axle.join()})));
      })()`)) as number;
      leastSeen = Math.min(leastSeen, seen);
    };
    // Where the parts are at every sixth move, and at the end.
    const run: Stand[] = [];
    const parts = async () => {
      const now = await snap(page, []);
      run.push({ at: now.axisAt, frame: now.frame });
    };
    const hand = {
      hub: async () => {
        await stands();
        if (places.length % 6 === 0) await parts();
        await goRound();
        return hub();
      },
      moveTo: (x: number, y: number) => page.mouse.move(x, y),
      takenIn: () => page.evaluate(workedOff(MOVE_SETTLE_MS)) as Promise<boolean>,
      turned: () => page.evaluate(`(() => { const k = window.kinebrick, link = k.kin.parentLink(k.mech.bodyOf[${w.part}]); return link ? k.kin.jointAngles[link.joint] : null; })()`) as Promise<number | null>,
    };
    const led = await leadRound(hand, { centre: [cx, cy], from: a0, radius: r }, hit.otherSide ? -2 : 2, 144);
    const caughtUp = await waitCaughtUp(page);
    await page.mouse.up();
    await page.waitForTimeout(300);
    await stands();
    const way = driven(places);
    await parts();
    const after = { ...(await snap(page, info.wheels.map((v) => v.part))), run };
    const k = info.wheels.findIndex((v) => v.part === w.part);
    const turned = before.angles[k] !== null && after.angles[k] !== null ? round(Math.abs(after.angles[k]! - before.angles[k]!)) : null;
    return { part: hit.part, ...(hit.looked ? { looked: hit.looked } : {}), wheelTurned: turned, drove: round(way.drove), wentRound: round(way.round), ...(led.late ? { movesLate: led.late } : {}), mostAtAMove: round(led.most), turnedBack: led.turnedBack, viewWent: Math.round((viewWent * 180) / Math.PI), leastSeen: Math.round(leastSeen * 100) / 100, caughtUp, ...(await judgedAt(page, ahead, own, before, after, 2 * Math.PI * w.radius, way.drove)) };
  }
  return { error: 'no ground wheel found on the screen' };
}

// (c): a ground wheel kept turning by a Ctrl-click, judged as a row (d) is (the orchestrator's ruling of
// 2026-12-17, as decision 720 has the Play test): run until the largest ground tread it rolls has rolled a
// whole turn by the solver's own figure (see rowMeasure), then passed where the body that tread stands on
// went at least ROW_SHARE of what it rolled, the tread turned on the screen, and nothing was left behind.
// How long that takes is the frame measure's matter, not this test's: judged by reaching LEAST within
// RUN_MOST_MS of clock time, the 42078's motor passed in 6.4 s at load 5.2 (427.1 LDU) and failed at
// 20.5 s at load 4.5 (363.8), and in the orchestrator's four runs by name went 432.6, 427.8, 401.9 and
// then 59.6. MOTOR_MOST_MS only ends a motor that turns no tread a whole turn, "not judged".
const MOTOR_MOST_MS = 120_000;
async function motor(page: Page, info: Info) {
  for (const w of info.wheels) {
    const hit = await aimAtWheel(page, w.part);
    if (!hit) continue;
    const before = await snap(page, info.wheels.map((v) => v.part));
    const treadsBefore = await treadSnap(page);
    await page.keyboard.down('Control');
    await page.mouse.click(hit.x, hit.y);
    await page.keyboard.up('Control');
    const running = await page.evaluate('window.kinebrick.interaction.motorRunning()');
    const t0 = Date.now();
    const whole = (m: ReturnType<typeof rowMeasure>) => !!m && m.rolled >= 2 * m.halfTurn && m.done;
    const kept: Kept = new Map();
    let measure = rowMeasure(treadsBefore, await treadSnap(page), kept);
    while (Date.now() - t0 < MOTOR_MOST_MS && !whole(measure)) {
      await page.waitForTimeout(500);
      if (!(await page.evaluate('window.kinebrick.interaction.motorRunning()'))) break;
      measure = rowMeasure(treadsBefore, await treadSnap(page), kept);
    }
    measure = rowMeasure(treadsBefore, await treadSnap(page), kept);
    const seconds = round((Date.now() - t0) / 1000);
    const after = await snap(page, info.wheels.map((v) => v.part));
    const said = await notes(page);
    if (!measure) return { part: hit.part, started: running, seconds, passes: false, why: 'no ground tread rolled', ...(said ? { said } : {}) };
    const standInfo = ((await page.evaluate(INFO_FOR(String(measure.standPart)))) as Info | null) ?? info;
    const verdict = judge(standInfo, { ...before, frame: measure.standBefore }, { ...after, frame: measure.standAfter }, 0, null, measure.rolled);
    const notJudged = measure.rolled < 2 * measure.halfTurn;
    const passes = !notJudged && measure.seen && measure.travel >= ROW_SHARE * measure.rolled && verdict.behindCount === 0;
    return {
      part: hit.part,
      ...(hit.looked ? { looked: hit.looked } : {}),
      started: running,
      seconds,
      verdict: notJudged ? 'not judged' : passes ? 'passes' : 'fails',
      tread: measure.part,
      rolled: round(measure.rolled),
      turn: round(2 * measure.halfTurn),
      travel: round(measure.travel),
      least: round(ROW_SHARE * measure.rolled),
      share: Math.round(measure.share * 100) / 100,
      seen: measure.seen,
      standingBody: verdict.standingBody,
      bar: verdict.bar,
      farthest: verdict.farthest,
      behind: verdict.behind,
      behindCount: verdict.behindCount,
      ...(notJudged ? { why: `rolled ${round(measure.rolled)} of a turn, ${round(2 * measure.halfTurn)} LDU, in ${seconds} s` } : !measure.seen ? { why: 'tread did not move on screen' } : {}),
      ...(said ? { said } : {}),
      passes,
    };
  }
  return { error: 'no ground wheel found on the screen' };
}

// What the viewer says on the screen now (a stop, a jam), if anything.
const notes = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('div, li .note')].filter((d) => d.children.length === 0 && d.getClientRects().length > 0 && !d.matches('#label .name')).map((d) => d.textContent ?? '').filter((t) => t.length < 200 && /^Stopped|can't|jammed|won't/i.test(t)).join(' | ')) as Promise<string>;

// (d): each row of the card, played; those that turn a ground wheel judged.
async function rows(page: Page, info: Info, set: string) {
  const buttons = 'ul.mechanisms li:not(.cannot) button.play';
  const names: string[] = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((b) => (b as HTMLElement).title.replace(/^(Play|Pause): /, '')), buttons);
  const out: Record<string, unknown>[] = [];
  const stepped = rowsWithSteps(set);
  const last = (recordBefore(set)?.rows ?? []) as RowRecord[];
  for (const [i, name] of names.entries()) {
    // Steering turns the wheels on the ground round their kingpins, which rolls them a little; it is
    // not a drive (Erik's (d): Free wheels, tracks, or an engine where it turns the wheels).
    if (/steering/i.test(name)) {
      out.push({ name, steering: true });
      continue;
    }
    // Played again but where it turned no ground wheel on this same code. `playedAt`: the commit it was played at.
    const was = last[i]?.name === name ? last[i] : undefined;
    if (!process.env.KB_LOCOMOTE_ALLROWS && rowStands(was, sameCodeAs)) {
      out.push({ ...was, notPlayed: `turned no ground wheel at ${was!.playedAt}` });
      continue;
    }
    await reset(page);
    await stops(page);
    let before = await snap(page, info.wheels.map((w) => w.part));
    let treadsBefore = await treadSnap(page);
    await page.locator(buttons).nth(i).click({ timeout: LOAD_MS });
    const t0 = Date.now();
    let started = 0;
    let drives = 0;
    let lifted = false;
    let now = before;
    let message = '';
    const spun = (s: Snap) => Math.max(0, ...s.wheels.map((w, k) => wheelTurned(before.wheels[k], w)));
    const startMost = stepped.has(name) ? ROW_STEPS_MS : ROW_START_MS;
    while (Date.now() - t0 < startMost + ROW_DRIVES_MS) {
      await page.waitForTimeout(POLL_MS);
      if (await page.evaluate('window.kinebrick.kin.options.lifted')) {
        lifted = true;
        break;
      }
      message = (await page.evaluate(([k, sel]) => {
        const li = document.querySelectorAll('ul.mechanisms li:not(.cannot)')[k as number];
        const n = li?.querySelector(sel as string) as HTMLElement | null;
        return n && !n.hidden ? (n.textContent ?? '') : '';
      }, [i, MESSAGE] as const)) as string;
      if (message) break;
      // The parts may be read afresh (a first step's shift): counted from the wheels found again.
      now = await snap(page, info.wheels.map((w) => w.part));
      if (!started && (stepped.has(name) ? await page.evaluate('window.kinebrick.interaction.motorRunning()') : now.at.some((p, k) => dist(p, before.at[k] ?? p) > 0.5))) {
        started = Date.now();
        // Measured from the motor's start: what a first step moved was not left behind (the 952's harrow, 200
        // LDU lower once its lever is set).
        if (stepped.has(name)) [before, treadsBefore] = [now, await treadSnap(page)];
      }
      if (spun(now) >= ROW_DRIVES_RAD) {
        drives = Date.now();
        break;
      }
      if (started && Date.now() - started > ROW_DRIVES_MS) break;
      if (!started && Date.now() - t0 > startMost) break;
    }
    if (lifted) {
      out.push({ name, lifted: true });
      continue;
    }
    if (!drives) {
      out.push({ name, drives: false, ...(message ? { said: message } : {}) });
      continue;
    }
    // Run until the largest tread it rolls has rolled half a turn, by the solver's own figure (see
    // rowMeasure): up to RUN_MOST_MS, then on up to ROW_LONG_MS for a row geared down (the 8054's
    // belt), and "not judged" at that limit where no tread it rolls has, which doesn't pass.
    // But a row that turns its wheels there and back, by less than half a turn, goes no further: once its
    // tread has come back over half of the furthest it rolled, that is the row's own travel, and it is judged
    // on it, taken near its furthest the next time. The 9396's Free wheels turns each wheel 1.5 radians there
    // and back, and looked at when it was back, "no ground tread" had rolled.
    const kept: Kept = new Map();
    let measure = rowMeasure(treadsBefore, await treadSnap(page), kept);
    let furthest = 0;
    let swings = false;
    while (Date.now() - drives < ROW_LONG_MS && !measure?.done) {
      await page.waitForTimeout(SWING_MS);
      measure = rowMeasure(treadsBefore, await treadSnap(page), kept);
      const rolled = measure?.rolled ?? 0;
      furthest = Math.max(furthest, rolled);
      if (!measure && wasCarried(treadsBefore, kept) && Date.now() - drives > RUN_MOST_MS) break;
      if (furthest >= SWING_ROLLED && rolled < furthest / 2) swings = true;
      if (!swings || rolled < SWING_NEAR * furthest) continue;
      // Paused there, so that the treads and the parts are taken of one moment.
      await page.locator(buttons).nth(i).click({ timeout: LOAD_MS });
      await page.waitForTimeout(300);
      measure = rowMeasure(treadsBefore, await treadSnap(page), kept);
      break;
    }
    const seconds = round((Date.now() - drives) / 1000);
    now = await snap(page, info.wheels.map((w) => w.part));
    if (!measure) {
      // Its ground wheels were carried about, or left the ground: named, not judged. (The 42066's roll a little
      // before they are carried far, so that such a row may have begun as one that rolls.)
      const each = [...kept.values()].map((w) => `p${w.part} carried ${round(w.carried)}, rolled ${round(w.rolled)}`).join('; ');
      if (wasCarried(treadsBefore, kept)) out.push({ name, drives: false, turnsWheel: true, note: `carries a ground wheel, not held to rolling: ${each}` });
      else out.push({ name, drives: true, seconds, passes: false, why: `a ground wheel turned and no ground tread rolled: ${each}` });
      continue;
    }
    // Left behind: judged on the body the tread stands on (its own frame's parts, its own towed ones).
    const rowInfo = ((await page.evaluate(INFO_FOR(String(measure.standPart)))) as Info | null) ?? info;
    const verdict = judge(rowInfo, { ...before, frame: measure.standBefore }, { ...now, frame: measure.standAfter }, 0, null, measure.rolled);
    const notJudged = measure.rolled < (swings ? furthest / 2 : measure.halfTurn);
    const passes = !notJudged && measure.seen && measure.travel >= ROW_SHARE * measure.rolled && verdict.behindCount === 0;
    out.push({
      name,
      drives: true,
      seconds,
      verdict: notJudged ? 'not judged' : passes ? 'passes' : 'fails',
      tread: measure.part,
      rolled: round(measure.rolled),
      halfTurn: round(measure.halfTurn),
      ...(swings ? { thereAndBack: round(furthest) } : {}),
      travel: round(measure.travel),
      least: round(ROW_SHARE * measure.rolled),
      share: Math.round(measure.share * 100) / 100,
      ...(measure.carried >= 0.1 ? { carried: round(measure.carried) } : {}),
      seen: measure.seen,
      standingBody: verdict.standingBody,
      bar: verdict.bar,
      farthest: verdict.farthest,
      behind: verdict.behind,
      behindCount: verdict.behindCount,
      ...(notJudged ? { why: `rolled ${round(measure.rolled)} of half a turn, ${round(measure.halfTurn)} LDU, in ${seconds} s` } : !measure.seen ? { why: 'tread did not move on screen' } : {}),
      ...(measure.slips.length ? { slips: measure.slips } : {}),
      stops: await stops(page),
      passes,
    });
  }
  return out.map((row) => ('notPlayed' in row || 'steering' in row || !sameCodeAs(commit) ? row : { ...row, playedAt: commit }));
}

// Where a set lists free wheels and no tracks, and none of the wheels bears on the ground: how far each is above
// its model's lowest point, by the shapes the collision test has. Null where one does, or where it lists tracks:
// a track's rubber links have no such shape, so a listed track still counts as one the model stands on.
async function offWheels(page: Page, set: string): Promise<string | null> {
  const { wheels, tracks } = listed(set);
  if (tracks || !wheels.length) return null;
  const [lowest, body, frame] = (await page.evaluate(`(() => {
    const k = window.kinebrick, c = k.collisions(), m = k.matrices(), boxes = c.shapeBoxes(), FAR = 1e6;
    return [m.map((x, i) => (boxes[i].isEmpty() ? null : c.belowBy(i, x, -FAR) - FAR)), k.mech.bodyOf, k.mech.bodyOf.map((b) => k.kin.frameOf[b])];
  })()`)) as [(number | null)[], number[], number[]];
  const gaps = gapsUnder(wheels, lowest, body, frame);
  return gaps.some((g) => bears(g.gap)) ? null : `stands on none of its free wheels: ${gaps.map((g) => `p${g.part} is ${round(g.gap)} LDU above its lowest point`).join(', ')}`;
}

async function testSet(set: string) {
  const record = JSON.parse(readFileSync(join('data', 'sets', `${set}.json`), 'utf-8'));
  const file: string = record.curated.model;
  const model = modelName(file);
  const address = packed.has(model) ? `?model=${encodeURIComponent(model)}` : `?file=${encodeURIComponent(file)}`;
  const browser = await chromium.launch(LAUNCH);
  const started = Date.now();
  const errors: string[] = [];
  const out: Record<string, unknown> = { set, model, opened: packed.has(model) ? 'model' : 'file' };
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    page.on('pageerror', (e) => errors.push(e.message.split('\n')[0]));
    await page.goto(`${base}/${address}&option=debug${process.env.KB_LOCOMOTE_OPTIONS ?? ''}${LIBRARY}`);
    await page.waitForFunction(`!!window.kinebrick && window.kinebrick.kin.poses.length > 0`, null, { timeout: LOAD_MS });
    await page.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: LOAD_MS });
    out.loadSeconds = round((Date.now() - started) / 1000);
    // What refuses a step (the viewer's own test, setup.blockedBy: a collision's pair, a slide past its
    // end, a part below the ground), counted by pair, read and cleared after each way. And the last of them,
    // as its two parts (kbLast, see lookAhead).
    await page.evaluate(`(() => {
      const k = window.kinebrick, s = k.setup, w = window;
      w.kbStops = {};
      const blockedBy = s.blockedBy;
      s.blockedBy = () => {
        const hit = blockedBy();
        if (hit && Array.isArray(hit)) { w.kbLast = [hit[0], hit[1]]; const key = hit[0] === hit[1] ? 'ground p' + hit[0] : 'p' + hit[0] + ' ' + k.parts[hit[0]].name + ' / p' + hit[1] + ' ' + k.parts[hit[1]].name; w.kbStops[key] = (w.kbStops[key] ?? 0) + 1; }
        return hit;
      };
    })()`);
    const info = (await page.evaluate(INFO)) as Info | null;
    if (!info) {
      out.ground = null;
      // Its functions say it stands on wheels or tracks, and the viewer found none on the ground.
      // But one that lists only free wheels, none of which reaches the ground, stands on something else.
      const off = await offWheels(page, set);
      if (off) out.offWheels = off;
      else if (onWheels(set)) out.noGround = 'its functions list free wheels or tracks, and the viewer found no tread on the ground (a wheel with no tyre has none: what bears on the ground is what touches it)';
      return out;
    }
    measuredPart = info.standingPart;
    inTheWay = obstaclesOf(set);
    out.ground = { wheels: info.wheels.map((w) => w.part), radius: round(info.radius), least: round(info.least), standingPart: info.standingPart, notMeasured: info.skip.length };
    await stops(page);
    if (!ROWS_ONLY) {
      out.push = await push(page, info).catch((e) => ({ error: String(e).slice(0, 200) }));
      if (PUSH_ONLY) return out;
      await reset(page);
      await stops(page);
      // The view may be turned to the wheel's face (see FACE): the ways after it see the model as before.
      const view = await page.evaluate('(() => { const s = window.kinebrick.setup; return [s.camera.position.toArray(), s.controls.target.toArray()]; })()');
      out.wheel = { ...(await wheel(page, info).catch((e) => ({ error: String(e).slice(0, 200) }))), stops: await stops(page) };
      await page.evaluate(`(() => { const s = window.kinebrick.setup, [at, to] = ${JSON.stringify(view)}; s.camera.position.fromArray(at); s.controls.target.fromArray(to); s.controls.update(); })()`);
      measuredPart = info.standingPart; // (the wheel's own, while it was turned)
      await reset(page);
      await stops(page);
      out.motor = { ...(await motor(page, info).catch((e) => ({ error: String(e).slice(0, 200) }))), stops: await stops(page) };
      await reset(page);
    }
    out.rows = await rows(page, info, set).catch((e) => [{ error: String(e).slice(0, 200) }]);
  } catch (e) {
    errors.push((e as Error).message.split('\n')[0]);
  } finally {
    await browser.close().catch(() => {});
    if (errors.length) out.errors = errors.slice(0, 3);
    out.seconds = round((Date.now() - started) / 1000);
  }
  return out;
}

// A set's verdict: each way that applies passes, or the set is an exception.
function verdictOf(r: Record<string, any>): { passes: boolean | null; fails: string[] } {
  if (!r.ground) return r.noGround ? { passes: false, fails: ['no ground'] } : { passes: null, fails: [] };
  const fails: string[] = [];
  for (const way of PUSH_ONLY ? ['push'] : ROWS_ONLY ? [] : ['push', 'wheel', 'motor']) if (!r[way]?.passes) fails.push(way);
  for (const row of r.rows ?? []) if (row.drives && !row.passes) fails.push(`row: ${row.name}`);
  if (r.errors) fails.push('error');
  return { passes: fails.length === 0, fails };
}

const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim();
mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
let failed = 0;
const allRows: Parameters<typeof rowsTold>[0] = [];
for (const set of sets) {
  const r = await testSet(set);
  allRows.push(...((r.rows as typeof allRows) ?? []));
  const v = verdictOf(r);
  const excepted = !v.passes && exceptions[set] !== undefined;
  if (v.passes === false && !excepted) failed++;
  const recordOut = { set, commit, date: new Date().toISOString(), load: round(loadavg()[0]), ...r, passes: v.passes, fails: v.fails, ...(excepted ? { exception: exceptions[set] } : {}) };
  writeFileSync(join(OUT, `${set}.json`), JSON.stringify(recordOut, null, 2) + '\n');
  const way = (x: any) => (!x ? '-' : x.error ? `error (${x.error.slice(0, 60)})` : `${x.passes ? 'passes' : 'fails'} ${x.travel}/${x.least} LDU${x.behindCount ? `, ${x.behindCount} left behind` : ''}`);
  const rowWay = (row: any) => (row?.verdict ? `${row.verdict} ${row.travel}/${row.least} LDU (share ${row.share} of ${row.rolled} rolled, ${row.seconds} s)${row.behindCount ? `, ${row.behindCount} left behind` : ''}${row.slips?.length ? `, ${row.slips.length} slipping` : ''}${row.why ? `: ${row.why}` : ''}` : way(row));
  // How straight the push was, each way (see straight.ts).
  const straight = (x: any) => (x?.straight ? `went ${x.straight.went} of ${x.straight.asked} asked, ${x.straight.sideways} sideways, turned ${x.straight.turned} degrees${x.crooked ? ' (NOT straight)' : ''}` : '-');
  const driven = ((r.rows as any[]) ?? []).filter((row) => row.drives).map((row) => `${row.name}: ${rowWay(row)}`);
  const lifted = ((r.rows as any[]) ?? []).filter((row) => row.lifted || row.steering || row.turnsWheel).map((row) => row.name);
  console.log(`${set}: ${!r.ground ? (r.noGround ? `fails: ${r.noGround}` : (r.offWheels ?? 'stands on no wheels or tracks on the ground')) : `push ${way(r.push)}${(r.push as any)?.back?.travel !== undefined ? ` (back ${(r.push as any).back.travel}/${(r.push as any).back.least})` : ''}, straight ${straight(r.push)}, back ${straight((r.push as any)?.back)}; wheel ${way(r.wheel)}; motor ${rowWay(r.motor)}; rows ${driven.length ? driven.join('; ') : 'none turn a ground wheel'}${lifted.length ? `; lifted, steering or only carrying a wheel, left out: ${lifted.join(', ')}` : ''}`}${excepted ? ` (exception: ${exceptions[set]})` : ''}${r.errors ? `; error: ${(r.errors as string[])[0]}` : ''}; ${r.seconds} s, load ${round(loadavg()[0])}`);
}
console.log(`locomote done: ${sets.length} sets, ${failed} fail, ${round((Date.now() - t0) / 60000)} minutes`);
console.log(rowsTold(allRows));
