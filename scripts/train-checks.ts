// Checks a train set's functions (curated.functions in data/trains/<set>.json), as
// scripts/check-functions.ts does a Technic set's (npm run functions -- --trains runs them). There
// are three kinds, each with `kind` saying which (see trainFunctions, which lists them for a set):
//
//   track    the track's pieces join end to end into one layout
//   run      turning one of a train's wheels (`control`, as "p483 70720c01") runs the train the
//            full length of the track: on a loop, a full lap and back to where it started; on a
//            line, to one end and back to the other. All the way, every wheelset keeps to the
//            track's centre line, its wheels on the rail heads, the cars stay coupled, and the
//            train goes as far as its wheel's rim turns. As in the viewer, it stops where a part
//            runs into another (a collision), so a train that the viewer's motor turns back
//            doesn't pass.
//   switch   a switch (`control`, its part) flips, and a train taking it from its shared end then
//            goes the other way
//   drag     a car of the train (`control`, a part of it), dragged as the viewer drags it, goes
//            back and forth along the track, twice, let go and taken again between: on a loop
//            each way as far as the first went to go ON_CURVE round a curve (at most half a lap),
//            on a line STROKE_ON_LINE or to its end. Every way goes its full length (or to the end of a line), and every
//            part ends where it started against its own car (Erik's report of 2026-12-11: a drag
//            of a 7740 coach stopped while he still dragged, and parts were then left behind)
//   stop     a monorail's stop/go piece (`control`, its part), set to stop, switches the train's
//            motor off as the train comes to it: run by a wheel each way in turn, the motor comes
//            to the piece (see Track.stopReached)
//   uncouple a coupling (`coupling`, its two magnets, as "p305 4023 to p470 4023") opened, and the
//            train run by its wheel (`control`) UNCOUPLED_RUN away from the cars beyond it (gap 9
//            of decision 451, its first step): the cars still coupled to it go along, the others
//            stand, none of their parts moving more than STOOD; every part keeps its place on its
//            car, and every wheelset of both stays on the rail heads
//   couple   the same coupling opened and the train run away from it as for "uncouple", then back
//            until its two magnets come within COUPLED_AT of each other, and coupled again (gap 9,
//            its second step): the cars left behind stand till then, and the whole train then runs
//            the full length of the track, as "run" has it
//   meet     the same coupling opened, and the train run away from the cars it left, going round,
//            until it meets their far end and two free magnets couple there (gap 9, its third step):
//            the cars stand till then, and it then pushes them UNCOUPLED_RUN on
//
// A function works if all it asks for happens; a run partly works if the train moves but not
// all the way, or leaves the track or its coupling on the way.

import { basename } from 'node:path';
import { Matrix4, Vector3 } from 'three';
import { Collisions, connectedPairs, extentOf, INSET, layoutPairs, NEAR, PartMesh, underIt } from '../src/collisions.ts';
import { railLift } from '../src/constraints/tyres.ts';
import { ALIGN_TOLERANCE } from '../src/inference/shared.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import { type Magnet, MAGNET_REACH, magnetsOf, trainsOf } from '../src/inference/trains.ts';
import { freePushStep, stillCandidates } from '../src/interaction.ts';
import { dragJoint, holdForPush, pushStep } from '../src/push.ts';
import type { Mechanism } from '../src/mechanism.ts';
import { Kinematics } from '../src/kinematics.ts';
import { carBodies, coupled, couplingNear, type Face, magnetsNear, type Meeting, trainCars, uncoupled, type Track } from '../src/track.ts';
import { loadModel, readParts } from './load-model.ts';
import { partShapes } from './part-shapes.ts';
import { flangedWheelsets, type Wheelset } from './train-play.ts';

// How far the control is turned at a time (radians).
const STEP = 0.5;
// A wheelset counts as off the track if its wheels stand this far (LDU) above or below the rail
// heads (the height half of the old OFF, kept until it is ruled on: a monorail's wheels on its
// ramps stand 2.6 off, the 10277's 1.0); and a flanged one if its middle stands farther across
// from the centre line than its flanges' play (see train-play.ts) and the reading's allowance for
// how exactly parts are drawn and placed, ALIGN_TOLERANCE (decision 489).
const OFF_HEIGHT = 3;
// Cars count as uncoupled if their magnets' meeting point comes this far (LDU) apart.
const APART = 4;
// A lap is back where it started if the wheel is this close (LDU) to where it was.
const BACK = 10;
// A run reaches an end of the track if a wheelset comes this close to it (LDU); or, stopped by
// something there (a buffer stop, a loading ramp the line runs into), this close: a car's end
// stands well past its wheelset (167's wagon meets the ramp 122 LDU short of the line's end).
const AT_END = 40;
const STOPPED_AT_END = 150;
// The train goes as far as its wheel's rim turns, within this share.
const ROLL_OFF = 0.05;
// The drag (see longDrag): how far its first way goes on a curve, at most half a lap (LDU), and
// on a line (or to its end); its steps (LDU); and how far a part may end from its place against its
// car (LDU).
const ON_CURVE = 400;
const STROKE_ON_LINE = 600;
const DRAG_STEP = 8;
const KEPT_PLACE = 2;
// The uncoupling (see uncouple): how far the train goes away from the cars it left (LDU: two
// straights of 9V track), and how far any part of those may move meanwhile (LDU).
const UNCOUPLED_RUN = 640;
const STOOD = 1;
// Coupled again where the two magnets come this near each other (LDU), the free one's holder swung
// to face the other (see couplingNear in src/track.ts): as far as a run lets a coupling come apart.
const COUPLED_AT = APART;

export interface TrainFunction {
  kind: 'track' | 'run' | 'switch' | 'stop' | 'drag' | 'uncouple' | 'couple' | 'meet';
  does: string;
  control?: string;
  wheelsets?: string[]; // a run's: the train's wheelsets, each by a part of it, all of which should go along
  push?: boolean; // a run's: its control is pushed along, not turned (see trainFunctions)
  cars?: string[]; // a drag's: each car dragged in turn, by a part of it (the first is `control`; see draggedParts)
  way?: number; // a run's: the way its control turns to run the train forward, its motor car in front (1 or -1; see forwardWay)
  coupling?: string; // an uncoupling's: the coupling opened, by its two magnets ("p305 4023 to p470 4023"; see couplingsOf)
}

export interface TrainChecked {
  result: 'works' | 'partly' | 'no' | 'error';
  why?: string[];
  travelled?: number; // how far the train went (LDU)
  length?: number; // how far it had to go: a lap, or the line's length less the train's
  offTrack?: number; // the furthest a wheelset's wheels came above or below the rail heads (LDU)
  across?: { wheel: string; play: number; most: number }[]; // each kind of flanged wheelset watched: its play, the most any of them stood across the track (LDU)
  apart?: number; // the furthest a coupling came apart (LDU)
  rolled?: number; // how far the train went for each radian its wheel turned (LDU), the wheel's running radius if it rolls
  radius?: number; // the wheel's running radius (LDU)
  stood?: number; // an uncoupling's: the furthest any part of the cars left behind moved (LDU)
  placeOff?: number; // an uncoupling's: the furthest any part of either side ended from its place on its car (LDU)
  met?: number; // a coupling again's: how far apart the two magnets were as they coupled (LDU)
  magnets?: string; // a meeting's: the two magnets that met ("p11 2959c01 to p289 2959c01")
  keptStill?: number; // how often the solver chose a motion again so as to leave another train, or cars left standing, still (see otherTrainRolls in src/kinematics.ts): where it isn't 0, their standing still is partly the solver's doing
  swung?: number; // a coupling again's: how far the free magnet swung on its holder to meet the other (LDU)
}

// What is known of a function that the check finds not working, said in its place (by set, by
// function kind), from what the check found: what is true of the model, where the check's own
// reasons don't say it.
export const KNOWN: Record<string, Partial<Record<TrainFunction['kind'], (found: TrainChecked) => string>>> = {
  // Decision 483 (1), its figures the check's own (decision 494), so that the text can't drift
  // from the record: how far across its rear driver stood, and the play its trailing wheels have
  // on its oval's rail.
  '10194-1': {
    run: (found) => {
      const driver = found.across?.find((a) => a.wheel === '85489a');
      const trailing = found.across?.find((a) => a.wheel === '55423');
      return `The frame holds its two flanged driver axles and its trailing axle rigidly; on an R40 curve they need up to ${driver?.most.toFixed(1) ?? '?'} LDU across the track, and the wheels' shapes give none at the drivers and ${trailing?.play.toFixed(1) ?? '?'} at the trailing wheels. The real locomotive gets round on play its parts' shapes do not show.`;
    },
  },
};

// A part named as the function lists name it ("p483 70720c01").
const partOf = (ref: string) => Number(/^p(\d+)\b/.exec(ref.trim())![1]);

// Why a reference doesn't name the part at its number, or null if it does: the model's parts
// renumbered (a part read as its pieces adds parts), a stale reference would check another part.
function wrongPart(parts: { name: string }[], ref: string): string | null {
  const name = ref.trim().replace(/^p\d+\s*/, ''); // (a part's name may have spaces: "7725 - 4181d01c01")
  const part = parts[partOf(ref)];
  const actual = part ? part.name.replace(/\.dat$/i, '') : '';
  if (part && actual.toLowerCase() === name.toLowerCase()) return null;
  return part ? `${ref} names a ${name}, but p${partOf(ref)} is a ${actual}: the model's parts are numbered differently` : `${ref}: the model has no part p${partOf(ref)}`;
}

// The groups the track's lines join into (lines of one piece count as joined).
function trackGroups(track: Track): number {
  const lead = track.lines.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  track.links.forEach((ends, l) => ends.forEach((e) => e.forEach(([m]) => (lead[find(l)] = find(m)))));
  track.lines.forEach((line, l) => track.lines.forEach((other, m) => line.part === other.part && (lead[find(l)] = find(m))));
  return new Set(track.lines.map((_, i) => find(i))).size;
}

// From a place on the track, going forwards: the length of the loop it is on, or null if the
// way forwards ends at a buffer.
function loopLength(track: Track, line: number, s: number, dir: number): number | null {
  let [l, d] = [line, dir];
  let length = d > 0 ? track.lines[l].length - s : s;
  for (let hop = 0; hop < 10000; hop++) {
    const next = track.beyond(l, d > 0 ? 1 : 0);
    if (!next) return null;
    // Entering a line at its start goes along it; at its end, back along it.
    [l, d] = [next[0], next[1] === 0 ? 1 : -1];
    if (l === line && d === dir) return length + (d > 0 ? s : track.lines[l].length - s);
    length += track.lines[l].length;
  }
  return null;
}

// The functions a set's model calls for: its track joining up, each train running, each switch.
// The roles of a train's motor: its car is the train's front (see forwardWay).
const MOTOR_ROLES = new Set(['train motor', 'monorail motor', 'motor']);

// The way a train's wheel turns to run it forward: with its motor car in front (the orchestrator's
// ruling on the Mechanisms card's Run row, 2026-12-10). A car is bodies joined by joints other than
// a ball, as in layoutPairs (collisions.ts). One trial step of the wheel, as the run check takes,
// undone again: the motor car leads where every other wheelset of the train is behind it as it
// goes. 1, the way the run went before, where the train has no motor car, more than one, or its
// motor car between others.
function forwardWay(mech: Mechanism, kin: Awaited<ReturnType<typeof loadModel>>['kin'], wheel: number, train: Mechanism['riders'] & object): number {
  const body = mech.bodyOf[wheel];
  const joint = mech.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === body || j.bodyB === body));
  if (joint < 0) return 1;
  const lead = mech.bodies.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  for (const j of mech.joints) if (j.kind !== 'ball' && j.bodyA !== 0 && j.bodyB !== 0) lead[find(j.bodyA)] = find(j.bodyB);
  const cars = new Set(train.map((r) => find(r.body)));
  const motorCars = [...new Set(mech.roles.flatMap((role, p) => (MOTOR_ROLES.has(role) && cars.has(find(mech.bodyOf[p])) ? [find(mech.bodyOf[p])] : [])))];
  if (motorCars.length !== 1) return 1;
  const poses = (kin as unknown as { poses: Matrix4[] }).poses;
  const at = (r: (typeof train)[number]) => r.center.clone().applyMatrix4(poses[r.body]);
  const inMotor = train.filter((r) => find(r.body) === motorCars[0]);
  const others = train.filter((r) => find(r.body) !== motorCars[0]);
  if (!inMotor.length || !others.length) return 1;
  const middle = () => inMotor.reduce((sum, r) => sum.add(at(r)), new Vector3()).divideScalar(inMotor.length);
  const from = middle();
  const behind = others.map((r) => at(r).sub(from));
  const before = kin.snapshot();
  kin.turnJoint(joint, STEP);
  const going = middle().sub(from);
  kin.restore(before);
  if (going.lengthSq() === 0) return 1;
  if (behind.every((v) => v.dot(going) < 0)) return 1;
  if (behind.every((v) => v.dot(going) > 0)) return -1;
  return 1;
}

// The layouts whose train can't couple to the far end of the cars it left, which "meet" would else be
// listed for, by model, each with what stands in the way.
const MEETS_NOT: Record<string, string> = {
  '7725-Electric Passenger Train.mpd': "Its two driving cabs meet nose to nose, and its whole track is a circle, as the OMR file lays it: on the curve the headlamps on its inner side (p107 and p328, 50 LDU off the middle) touch with the magnets 8.5 LDU apart. (Each magnet reaches 6 LDU farther out than the lamps' studs, so on straight track the magnets should meet first; the layout has none.)",
};

export async function trainFunctions(file: string): Promise<TrainFunction[]> {
  const { parts, mech, kin, table } = await loadModel(file, true);
  const track = mech.track;
  if (!track) return [];
  const name = (p: number) => `p${p} ${parts[p].name.replace(/\.dat$/, '')}`;
  const functions: TrainFunction[] = [{ kind: 'track', does: "The track's pieces join end to end into one layout" }];
  // One run for each train: its first wheelset that rolls, turned by one of its wheels.
  // A train none of whose wheelsets turns, whose motor part rolls whole on the rails (its wheels
  // drawn as one part with it, and the motor its only running gear: the 7760's 12V motor), is run
  // by its motor pushed along the track, as a person runs it with a Ctrl-click (decision 482). A
  // train with a wheelset that turns has its run by that wheelset only.
  const seen = new Set<number>();
  // (Each train's uncoupling, listed after all else: see scripts/train-layouts.ts.)
  const uncouplings: TrainFunction[] = [];
  for (const { riders: train } of trainsOf(mech)) {
    if (train.some((r) => seen.has(r.body))) continue;
    // Each wheelset's body, by one of its parts, so the check can see that every car goes along.
    const wheelsets = [...new Set(train.map((r) => r.body))].map((b) => name(mech.bodies[b].parts[0]));
    const rider = train.find((r) => r.rolls);
    const motor = rider ? null : train.flatMap((r) => mech.bodies[r.body].parts.filter((p) => mech.roles[p] === 'train motor'))[0];
    if (!rider && motor === undefined) continue;
    train.forEach((r) => seen.add(r.body));
    if (rider) {
      const wheel = mech.bodies[rider.body].parts.find((p) => mech.roles[p] === 'train wheel') ?? mech.bodies[rider.body].parts[0];
      const way = forwardWay(mech, kin, wheel, train);
      functions.push({ kind: 'run', does: 'Turning a wheel of the train runs it the full length of the track (on a loop, a full lap back to its start), every wheelset on the track and its cars coupled', control: name(wheel), wheelsets, ...(way !== 1 ? { way } : {}) });
      const opened = couplingToOpen(mech, parts, wheel, train);
      if (opened) {
        const there = { control: name(wheel), coupling: `${name(opened.a)} to ${name(opened.b)}` };
        uncouplings.push({ kind: 'uncouple', does: `Uncoupled there, the train run by its wheel ${UNCOUPLED_RUN} LDU away from the cars beyond the coupling takes the cars still coupled to it along and leaves the others standing, every part on its car and every wheel on the rails`, ...there });
        uncouplings.push({ kind: 'couple', does: `Uncoupled there, run ${UNCOUPLED_RUN} LDU away and back, the train couples to the cars it left where the two magnets meet, and then runs the full length of the track with every car`, ...there, wheelsets, ...(way !== 1 ? { way } : {}) });
        // Their far end, where the track leads round to it and both have a magnet free there.
        const find = trainCars(mech);
        const kept = carsKept(mech, couplingsOf(mech, parts), wheel, opened.joint);
        const left = new Set(train.map((r) => find(r.body)).filter((car) => !kept.has(car)));
        const place = track.near(rider.center, new Matrix4(), 400000) ? track.placeOf(400000)! : null;
        const loops = place !== null && [1, -1].every((dir) => loopLength(track, place.line, place.s, dir) !== null);
        if (loops && !MEETS_NOT[basename(file)] && farFaces(mech, kept, left, magnetsOf(mech.roles, worldCylinders(parts, table))).length) uncouplings.push({ kind: 'meet', does: `Uncoupled there and run the other way round, the train meets the far end of the cars it left, couples to them where two other magnets meet, and pushes them ${UNCOUPLED_RUN} LDU on`, ...there });
      }
    } else functions.push({ kind: 'run', does: "Pushing the train's motor along runs it the full length of the track (on a loop, a full lap back to its start), every wheelset on the track and its cars coupled: none of its wheels turns, its motor rolling whole", control: name(motor!), wheelsets, push: true });
    const cars = draggedParts(mech, kin, train);
    if (cars.length) functions.push({ kind: 'drag', does: `Dragging ${cars.length === 1 ? 'a car' : 'each of two cars'} back and forth along the track, round a curve and back twice and let go between, takes it the whole way each time, and every part keeps its place on its car`, control: name(cars[0]), cars: cars.map(name) });
  }
  // Every set in the list has a train (see scripts/find-train-sets.ts). If none of its wheels ride
  // the track as Kinebrick reads it, its run is still a function, and doesn't work.
  if (!functions.some((f) => f.kind === 'run')) functions.push({ kind: 'run', does: 'Turning a wheel of the train runs it the full length of the track (no train found on the track yet)' });
  for (const s of track.switches) functions.push({ kind: 'switch', does: 'The switch flips, and a train taking it from its shared end goes the other way', control: name(s.part) });
  for (const s of track.stops) functions.push({ kind: 'stop', does: "Set to stop, the stop track switches the monorail's motor off as the train comes to it", control: name(s.part) });
  functions.push(...uncouplings);
  return functions;
}

// A model's couplings: the ball joints between two magnets' bodies on two cars (see magnetCouplings
// in src/inference/trains.ts), each with its two magnets: on each side, the magnet nearest where
// the faces meet (a car fixed to its holder holds its two ends' magnets in one body).
function couplingsOf(mech: Mechanism, parts: { matrix: Matrix4 }[]): { joint: number; a: number; b: number }[] {
  const find = trainCars(mech);
  const magnets = mech.roles.flatMap((role, i) => (role === 'magnet' ? [i] : []));
  const bodies = new Set(magnets.map((p) => mech.bodyOf[p]));
  const place = (p: number) => new Vector3().setFromMatrixPosition(parts[p].matrix);
  const nearest = (body: number, at: Vector3) => magnets.filter((p) => mech.bodyOf[p] === body).sort((p, q) => place(p).distanceTo(at) - place(q).distanceTo(at))[0];
  return mech.joints.flatMap((j, joint) => (j.kind === 'ball' && bodies.has(j.bodyA) && bodies.has(j.bodyB) && find(j.bodyA) !== find(j.bodyB) ? [{ joint, a: nearest(j.bodyA, j.from), b: nearest(j.bodyB, j.to) }] : []));
}

// The cars a train's wheel keeps with it once `opened` (a joint, see couplingsOf) is out: its own
// car and those coupled to it through the others. As cars (see trainCars).
function carsKept(mech: Mechanism, couplings: { joint: number }[], wheel: number, opened: number): Set<number> {
  const find = trainCars(mech);
  const kept = new Set([find(mech.bodyOf[wheel])]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const c of couplings) {
      if (c.joint === opened) continue;
      const [a, b] = [find(mech.joints[c.joint].bodyA), find(mech.joints[c.joint].bodyB)];
      if (kept.has(a) === kept.has(b)) continue;
      kept.add(a);
      kept.add(b);
      grew = true;
    }
  }
  return kept;
}

// The coupling a train's uncoupling opens (gap 9 of decision 451): of those on the car whose wheel
// runs it, the one with most of the train's wheelsets beyond it; none if its car has none.
function couplingToOpen(mech: Mechanism, parts: { matrix: Matrix4 }[], wheel: number, train: Mechanism['riders'] & object) {
  const find = trainCars(mech);
  const car = find(mech.bodyOf[wheel]);
  const all = couplingsOf(mech, parts);
  const beyond = (c: { joint: number }) => {
    const kept = carsKept(mech, all, wheel, c.joint);
    return train.filter((r) => !kept.has(find(r.body))).length;
  };
  const on = all.filter((c) => [mech.joints[c.joint].bodyA, mech.joints[c.joint].bodyB].some((b) => find(b) === car) && beyond(c) > 0);
  return on.sort((c, d) => beyond(d) - beyond(c) || c.joint - d.joint)[0] ?? null;
}

export async function checkTrainSet(set: { set?: string; curated: { model: string; functions: TrainFunction[] } }) {
  const { model, functions } = set.curated;
  // The parts' shapes, for collisions, as the viewer makes them: one for each part, matched by
  // name, as the Technic check reads them (decision 242).
  const read = readParts(model, true);
  const shapes = await partShapes(model, read.text, read.parts);
  const checked: TrainChecked[] = [];
  let loose: string[] = [];
  // The flanged wheelsets and their play, once for the model as built (see train-play.ts).
  let flanged: Wheelset[] | null = null;
  for (const fn of functions) {
    Kinematics.othersKeptStill = 0;
    // Each function on the model as loaded, afresh.
    const { parts, mech, kin } = await loadModel(model, true, undefined, shapes);
    flanged ??= await flangedWheelsets(mech, parts, parts.map((p) => p.matrix), shapesOfParts(mech, parts, shapes), ALIGN_TOLERANCE);
    loose = mech.loose.map((p) => `p${p} ${parts[p].name.replace(/\.dat$/, '')}`);
    const track = mech.track;
    try {
      const wrong = [fn.control, ...(fn.wheelsets ?? [])].flatMap((ref) => (ref ? [wrongPart(parts, ref)] : [])).filter((why) => why !== null);
      if (wrong.length) checked.push({ result: 'no', why: wrong });
      else if (!track) checked.push({ result: 'no', why: ['no track'] });
      else if (fn.kind === 'track') {
        const groups = trackGroups(track);
        checked.push(groups === 1 ? { result: 'works' } : { result: 'no', why: [`the track is in ${groups} pieces`] });
      } else if (fn.kind === 'switch') {
        const part = partOf(fn.control!);
        const sw = track.switchOf(part);
        if (!sw) checked.push({ result: 'no', why: ['not a switch'] });
        else {
          // Into the switch from the track that meets its shared end: which of its lines a
          // train takes, before and after it flips.
          const outside = track.beyond(sw.lines[0], 0);
          const into = () => (outside ? track.beyond(outside[0], outside[1])?.[0] : sw.lines[sw.state]);
          const before = into();
          track.flip(part);
          const after = into();
          if (before === after || !sw.lines.includes(after!)) checked.push({ result: 'no', why: ['flipping it changes nothing'] });
          else {
            // With a train on the track: run it, each way round, and see that it goes the way the
            // switch is set now (a train meets it from its shared end going one way round).
            const train = mech.riders?.length ? onto(mech, kin, track, sw.lines[sw.state]) : null;
            checked.push(train === false ? { result: 'partly', why: ["the train didn't take the way the switch is set"] } : { result: 'works' });
          }
        }
      } else if (fn.kind === 'stop') {
        const stop = track.stops.find((t) => t.part === partOf(fn.control!));
        if (!stop) checked.push({ result: 'no', why: ['not a stop track'] });
        else {
          stop.stop = true;
          // The motors, each with its shape's extent in its own coordinates (see Track.stopReached):
          // whether a piece's lever lies under a motor where it is now.
          const poses = (kin as unknown as { poses: Matrix4[] }).poses;
          const shapeOf = shapesOfParts(mech, parts, shapes);
          const motors = mech.roles.flatMap((r, i) => (r === 'monorail motor' ? [{ part: i, box: extentOf(shapeOf[i]) }] : []));
          const meets = (piece: number, lever: Vector3) => {
            const at = lever.clone().applyMatrix4(poses[0].clone().multiply(parts[piece].matrix));
            return motors.some((m) => underIt(m.box, at.clone().applyMatrix4(poses[mech.bodyOf[m.part]].clone().multiply(parts[m.part].matrix).invert())));
          };
          const came = motors.length ? toStop(mech, kin, track, meets) : null;
          checked.push(came === null ? { result: 'no', why: ["the train has no wheel to turn, or no motor"] } : came ? { result: 'works' } : { result: 'no', why: ["the train's motor never came to it, either way round"] });
        }
      } else if (fn.kind === 'drag') {
        // Each car in turn, the train as the last drag left it; the worst result, with every reason.
        const blockedBy = blocker(mech, kin, parts, shapes);
        const each = (fn.cars ?? [fn.control!]).map((car) => ({ car, found: longDrag(mech, kin, track, partOf(car), blockedBy, parts) }));
        const order = ['error', 'no', 'partly', 'works'];
        const worst = each.reduce((w, e) => (order.indexOf(e.found.result) < order.indexOf(w) ? e.found.result : w), 'works' as TrainChecked['result']);
        const why = each.flatMap((e) => (e.found.why ?? []).map((w) => `${e.car}: ${w}`));
        checked.push({ result: worst, ...(why.length ? { why } : {}), travelled: round(each.reduce((sum, e) => sum + (e.found.travelled ?? 0), 0)), length: round(each.reduce((sum, e) => sum + (e.found.length ?? 0), 0)) });
      } else if (fn.kind === 'uncouple' || fn.kind === 'couple' || fn.kind === 'meet') {
        const o = openCoupling(mech, kin, track, partOf(fn.control!), fn.coupling ?? '', parts, shapes);
        if (o.none) checked.push(o.none);
        else if (fn.kind === 'uncouple') checked.push(await runAway(o, parts));
        else if (fn.kind === 'couple') checked.push(await coupleAgain(mech, o, track, partOf(fn.control!), parts, shapes, (fn.wheelsets ?? []).map((w) => mech.bodyOf[partOf(w)]), flanged, fn.way ?? 1));
        else checked.push(await meet(mech, o, track, parts, shapes, magnetsOf(mech.roles, worldCylinders(parts, read.table))));
      }
      else if (!fn.control) checked.push({ result: 'no', why: ["Kinebrick doesn't find the train's wheels on the track"] });
      else checked.push(await run(mech, kin, track, partOf(fn.control!), (fn.wheelsets ?? []).map((w) => mech.bodyOf[partOf(w)]), blocker(mech, kin, parts, shapes), fn.push, flanged, parts, fn.way ?? 1));
    } catch (err) {
      checked.push({ result: 'error', why: [(err as Error).message] });
    }
    checked[checked.length - 1].keptStill = Kinematics.othersKeptStill;
  }
  // (What is known of a function not working, in place of the check's reasons.)
  checked.forEach((c, k) => {
    const known = set.set ? KNOWN[set.set]?.[functions[k].kind] : undefined;
    if (known && c.result !== 'works') c.why = [known(c)];
  });
  const counts: Record<string, number> = {};
  for (const c of checked) counts[c.result] = (counts[c.result] ?? 0) + 1;
  return { counts, loose, functions: checked };
}

// The viewer's collision test (blockedBy in src/main.ts), for a model's parts: what stops them
// where they stand now (two parts that run into each other, a joint at its limit), or null.
// Each part's shape, in order, passing over shapes with no part's name: primitives a split
// part's pieces draw (the monorail motor's shaft), which the scripts' part list leaves out.
function shapesOfParts(mech: Mechanism, parts: { name: string; path?: unknown }[], shapes: { name: string; shape: PartMesh[] }[]): PartMesh[][] {
  const shapeOf: PartMesh[][] = [];
  let k = 0;
  for (const p of parts) {
    while (k < shapes.length && shapes[k].name !== p.name && shapes[k].name === '') k++;
    if (k >= shapes.length || shapes[k].name !== p.name) throw new Error("the parts' shapes don't match the model's parts");
    // (A path's links, a hose's or a chain's, only show where it runs, as in the viewer: no
    // shape. Nor a cable's pieces, which bend out of the way.)
    shapeOf.push(p.path || mech.roles[shapeOf.length] === 'cable' ? [] : shapes[k].shape);
    k++;
  }
  return shapeOf;
}

function blocker(mech: Mechanism, kin: Awaited<ReturnType<typeof loadModel>>['kin'], parts: { name: string; matrix: Matrix4; path?: unknown }[], shapes: { name: string; shape: PartMesh[] }[]) {
  const shapeOf = shapesOfParts(mech, parts, shapes);
  const poses = (kin as unknown as { poses: Matrix4[] }).poses;
  const now = () => parts.map((p, i) => poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  // (The pairs on two cars, or with the track and its scenery, or on a car's running gear, as a
  // layout's: see layoutPairs.)
  const collisions = new Collisions(shapeOf, mech.bodyOf, connectedPairs(mech), now(), false, INSET, NEAR, layoutPairs(mech));
  const starts = parts.map((p) => p.matrix);
  const name = (i: number) => `p${i} ${parts[i].name.replace(/\.dat$/, '')}`;
  return (): string | null => {
    const at = now();
    const hit = collisions.check(at);
    if (hit) return `${name(hit[0])} ran into ${name(hit[1])}`;
    if (kin.atLimit() !== null) return 'a joint came to its limit';
    // (The ground is the table under the track, as in the viewer: not the rail heads.)
    const below = kin.groundY === null ? null : collisions.belowGround(at, () => collisions.table(starts), starts);
    return below ? `${name(below[0])} went into the ground` : null;
  };
}

// Runs a train by turning one of its wheels: a lap of a loop, or to each end of a line.
// With `push`, the control is the train's motor, rolling whole: pushed along the track a step at a
// time as the viewer pushes a part (pushStep), rather than turned.
async function run(mech: Mechanism, kin: Awaited<ReturnType<typeof loadModel>>['kin'], track: Track, wheel: number, wheelsets: number[], blockedBy: () => string | null, push = false, flanged: Wheelset[] = [], parts: { name: string }[] = [], forward = 1): Promise<TrainChecked> {
  const body = mech.bodyOf[wheel];
  const joint = push ? -1 : mech.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === body || j.bodyB === body));
  if (!push && joint < 0) return { result: 'no', why: ['the wheel turns on nothing'] };
  const poses = (kin as unknown as { poses: import('three').Matrix4[] }).poses;
  const riders = mech.riders ?? [];
  const lead = riders.find((r) => r.body === body) ?? riders[0];
  const radius = mech.treads.find((t) => t.body === lead.body)?.radius ?? 22;
  const center = (r: (typeof riders)[number]) => r.center.clone().applyMatrix4(poses[r.body]);
  // Where the train's going is measured: at the wheelset's middle if its wheels are on one axle
  // (on a curve they skid, and the middle keeps to the turning); at the wheel itself if it turns
  // on a pin of its own (the 4.5V and 12V trains' wheel block), whose rim then rolls the way it
  // goes, the inner wheel on a curve going less far than the middle.
  const own = mech.treads.filter((t) => t.body === body).length === 1 ? mech.treads.find((t) => t.body === body)! : null;
  const gauge = () => (own ? own.center.clone().applyMatrix4(poses[body]) : center(lead));
  const head = track.head();
  // Couplings: ball joints between magnets' bodies.
  const magnets = new Set(mech.roles.flatMap((role, i) => (role === 'magnet' ? [mech.bodyOf[i]] : [])));
  const couplings = mech.joints.filter((j) => j.kind === 'ball' && magnets.has(j.bodyA) && magnets.has(j.bodyB));
  // The worst of the train's wheelsets off the track, and of its couplings apart, now.
  let offTrack = 0;
  let apart = 0;
  // Each flanged wheelset standing on the track as the train starts (its wheels either side of
  // the line, at the rail heads' height), a rider or not: the most it stands across the track.
  const middleOf = (w: Wheelset) => {
    const [a, b] = w.treads.map((t) => mech.treads[t]);
    return a.center.clone().applyMatrix4(poses[a.body]).lerp(b.center.clone().applyMatrix4(poses[b.body]), 0.5);
  };
  const acrossOf = (w: Wheelset, k: number) => Math.abs(track.near(middleOf(w), poses[0], 100000 + k)!.offset);
  const heightOf = (w: Wheelset) => {
    const t = mech.treads[w.treads[0]];
    const c = t.center.clone().applyMatrix4(poses[t.body]);
    const under = track.under(c.clone().setY(c.y + t.radius), poses[0]);
    return under ? Math.abs(c.y + t.radius - (under.y - railLift(t.radius, under.rise))) : Infinity;
  };
  const watched = flanged.filter((w, k) => {
    const half = mech.treads[w.treads[0]].center.distanceTo(mech.treads[w.treads[1]].center) / 2;
    return acrossOf(w, k) < half && heightOf(w) <= ALIGN_TOLERANCE;
  });
  const mostAcross = watched.map(() => 0);
  const measure = () => {
    watched.forEach((w, k) => (mostAcross[k] = Math.max(mostAcross[k], acrossOf(w, flanged.indexOf(w)))));
    for (const [i, r] of riders.entries()) {
      // Only the train's own wheelsets (another train, or spare wheels, may stand elsewhere).
      if (wheelsets.length && !wheelsets.includes(r.body)) continue;
      const c = center(r);
      const near = track.near(c, poses[0], i)!;
      const rr = mech.treads.find((t) => t.body === r.body)?.radius ?? radius;
      // (Its height against the rail heads under it: a monorail's run at more than one height.)
      // (Up a slope it stands a little higher, its radius square to the rail.)
      const under = track.under(c.clone().setY(c.y + rr), poses[0]);
      const rail = under ? under.y - railLift(rr, under.rise) : head;
      offTrack = Math.max(offTrack, Math.abs(c.y + rr - rail));
    }
    for (const j of couplings) apart = Math.max(apart, j.from.clone().applyMatrix4(poses[j.bodyA]).distanceTo(j.to.clone().applyMatrix4(poses[j.bodyB])));
  };
  measure();
  // Every wheelset of the train, where it starts: each should go as far as the lead one.
  const train = riders.filter((r) => wheelsets.includes(r.body));
  const starts = train.map(center);
  const start = center(lead);
  track.near(start, poses[0], riders.indexOf(lead));
  const place = track.placeOf(riders.indexOf(lead))!;
  // Which way along its line the train goes when the wheel turns positive: found by trying. (A
  // push goes along the line, from the lead wheelset's middle, held on the motor as built.)
  const t = track.pointAt(place.line, place.s).t;
  const grab = lead.center.clone();
  const aim = t.clone();
  let dir = 1;
  if (push) holdForPush(kin, body, grab);
  else {
    const before = kin.snapshot();
    kin.turnJoint(joint, STEP);
    const tried = center(lead).sub(start).setY(0);
    kin.restore(before);
    dir = tried.dot(t) >= 0 ? 1 : -1;
    // As the viewer's motor does: whatever the turning doesn't need is held where it is (a cab
    // roof on a slide rides with its cab, rather than staying put as the cab moves on).
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  }
  // One step of the run, the way `way`: the wheel turned STEP, or the motor pushed as far as its
  // rim would have gone; how far it turned (for a push, STEP if it went).
  let aimWay = 1;
  const advance = (way: number, allowed: () => boolean) => {
    if (!push) return kin.turnJoint(joint, way * STEP, allowed);
    if (way !== aimWay) [aimWay, aim.x, aim.y, aim.z] = [way, -aim.x, -aim.y, -aim.z];
    return pushStep(kin, body, grab, aim, STEP * radius, allowed) === 'moved' ? way * STEP : 0;
  };
  // A lap if the track loops the way the train goes; or, if it leads that way into a siding and
  // the other way round a loop (as 6991's, its points set as built), a lap the other way.
  // Forward first (see forwardWay), so the check runs the train as the Mechanisms card's Run does.
  let lap = loopLength(track, place.line, place.s, forward * dir);
  let way = forward;
  if (lap === null) {
    const other = loopLength(track, place.line, place.s, -forward * dir);
    if (other !== null) [lap, way] = [other, -forward];
  }
  // How far the train goes (LDU, along the way it goes) and how far the wheel turned.
  let travelled = 0;
  let turned = 0;
  // How far the wheel's rim went, for how far it turned; and how many of the train's wheelsets
  // were left behind on the way.
  let rimWent = 0;
  let stragglers = 0;
  let checkedOnce = false;
  // The first two parts that ran into each other on the way, if any.
  let ranInto: string | null = null;
  const allowed = () => {
    const pair = blockedBy();
    if (pair && !ranInto) ranInto = pair;
    return pair === null;
  };
  // Whether it ran into something (and was stopped by it) on its way: set by each go.
  let stopped = false;
  const go = async (way: number, until: () => boolean, most: number) => {
    ranInto = null;
    let last = center(lead);
    let lastRim = gauge();
    for (let i = 0; i < most; i++) {
      // (Now and then, a turn for whatever else waits: a long run held a test runner's worker past its timeout.)
      if (i % 20 === 19) await new Promise((resolve) => setImmediate(resolve));
      const done = advance(way, allowed);
      turned += Math.abs(done);
      const now = center(lead);
      // (As it goes, up and down a ramp too, as the track's lengths are measured.)
      travelled += now.distanceTo(last);
      last = now;
      rimWent += gauge().sub(lastRim).setY(0).length();
      lastRim = gauge();
      if (!checkedOnce && center(lead).distanceTo(start) > 200) {
        checkedOnce = true;
        stragglers = train.filter((r, k) => center(r).distanceTo(starts[k]) < 100).length;
      }
      measure();
      if (Math.abs(done) < STEP - 1e-9 || until()) break;
    }
    stopped = ranInto !== null;
  };
  const total = (lap ?? track.lines.reduce((sum, l) => sum + l.length, 0)) * 1.5;
  const most = Math.ceil(total / (radius * STEP));
  const why: string[] = [];
  let length: number;
  let reached: boolean;
  if (lap !== null) {
    length = lap;
    await go(way, () => travelled > lap - BACK && center(lead).distanceTo(start) < BACK, most);
    reached = travelled > lap - BACK && center(lead).distanceTo(start) < BACK;
    if (!reached) why.push(`went ${Math.round(travelled)} of a ${Math.round(lap)} LDU lap`);
  } else {
    // A line: to the end it goes towards, then back to the other.
    // (Stopped at an end by something there, it has reached that end: that's no fault.)
    // (Only the train's own wheelsets: measure, which keeps each rider's place on the track, keeps
    // no other vehicle's, whose place would be as it stood: decision 591.)
    const own = riders.flatMap((r, i) => (!wheelsets.length || wheelsets.includes(r.body) ? [i] : []));
    const atEnd = () => bufferNear(track, own.map((i) => track.placeOf(i)!), stopped ? STOPPED_AT_END : AT_END);
    await go(forward, () => false, most);
    const there = travelled;
    const firstEnd = atEnd();
    const firstHit = firstEnd ? null : ranInto;
    await go(-forward, () => false, most);
    const back = travelled - there;
    const secondEnd = atEnd();
    ranInto = firstHit ?? (secondEnd ? null : ranInto);
    length = back;
    reached = firstEnd && secondEnd && back > 0;
    if (!firstEnd || !secondEnd) why.push(`stopped short of ${!firstEnd && !secondEnd ? 'both ends' : 'an end'} of the track`);
  }
  const rolled = turned > 0 ? rimWent / turned : 0;
  if (ranInto) why.push(`stopped: ${ranInto}`);
  // A car left behind: a wheelset that, once the lead one was 200 LDU from where it started, was
  // less than 100 from where it did (measured then, as a lap brings each back to its start).
  if (stragglers > 0) why.push(`${stragglers} of the train's ${train.length} wheelsets stayed behind: a coupling didn't hold`);
  if (offTrack > OFF_HEIGHT) why.push(`a wheelset came ${offTrack.toFixed(1)} LDU off the rail heads`);
  // Each kind of flanged wheelset watched: its least play, the most any stood across.
  const kinds = new Map<string, { play: number; most: number }>();
  watched.forEach((w, k) => {
    const name = parts[w.parts[0]]?.name.replace(/\.dat$/i, '') ?? '?';
    const was = kinds.get(name);
    kinds.set(name, { play: Math.min(was?.play ?? Infinity, w.play), most: Math.max(was?.most ?? 0, mostAcross[k]) });
  });
  watched.forEach((w, k) => {
    if (mostAcross[k] > w.play + ALIGN_TOLERANCE) why.push(`a wheelset (p${w.parts[0]} ${parts[w.parts[0]]?.name.replace(/\.dat$/i, '')}) stood ${mostAcross[k].toFixed(1)} LDU across the track, its flanges' play ${w.play.toFixed(1)} and the allowance ${ALIGN_TOLERANCE}`);
  });
  const across = [...kinds].map(([wheel, k]) => ({ wheel, play: round(k.play), most: round(k.most) }));
  if (apart > APART) why.push(`a coupling came ${apart.toFixed(1)} LDU apart`);
  if (!push && Math.abs(rolled - radius) > ROLL_OFF * radius) why.push(`went ${rolled.toFixed(1)} LDU for each radian its wheel turned, not ${radius}`);
  const result = travelled < 1 ? 'no' : reached && why.length === 0 ? 'works' : 'partly';
  return { result, ...(why.length ? { why } : {}), travelled: Math.round(travelled), length: Math.round(length), offTrack: round(offTrack), ...(across.length ? { across } : {}), apart: round(apart), rolled: round(rolled), radius };
}

// A train with one coupling opened (gap 9 of decision 451), for the checks below: `coupling` ("p305
// 4023 to p470 4023") taken out (see uncoupled in src/track.ts, a fresh Kinematics on the mechanism
// without its joint), and the train ready to be turned by `wheel`, held as a run holds it. What
// it returns: which cars stay with the wheel (`kept`) and which are left, the way that takes the
// wheel's car away from the magnet beyond (its own body's middle, not its magnet, which may ride a
// bogie that turns as the train starts, as the 4565's does), a step of the run, and what is measured
// at each: how far any part of the cars left behind has moved (`stood`) and how far a wheelset came
// off the rail heads. Or a result, where there is no such coupling to open.
// (That the cars left behind stand shows only that no second joint still ties the two sides:
// nothing drives them once the coupling's joint is out. Cars pushed as they stand are the real test
// of it: see meet.)
function openCoupling(mech: Mechanism, kin: Awaited<ReturnType<typeof loadModel>>['kin'], track: Track, wheel: number, coupling: string, parts: { name: string; matrix: Matrix4; path?: unknown }[], shapes: { name: string; shape: PartMesh[] }[]) {
  const none = (why: string): { none: TrainChecked } => ({ none: { result: 'no', why: [why] } });
  const ends = coupling.split(' to ');
  if (ends.length !== 2) return none(`no coupling named: "${coupling}"`);
  const wrong = ends.map((ref) => wrongPart(parts, ref)).find((why) => why !== null);
  if (wrong) return none(wrong);
  const [a, b] = ends.map(partOf);
  const couplings = couplingsOf(mech, parts);
  const found = couplings.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  if (!found) return none(`p${a} and p${b} are no coupling as read`);
  // The train as one, before: its wheelsets, and which of its cars stay with the wheel.
  const find = trainCars(mech);
  const train = trainsOf(mech).find((t) => t.riders.some((r) => r.body === mech.bodyOf[wheel]));
  if (!train) return none('the wheel is on no train');
  const kept = carsKept(mech, couplings, wheel, found.joint);
  const left = new Set(train.riders.map((r) => find(r.body)).filter((car) => !kept.has(car)));
  if (!left.size) return none('no car of the train is beyond the coupling');
  const open = uncoupled(mech, found.joint);
  const k = new Kinematics(open);
  k.scrub = kin.scrub;
  const poses = k.poses;
  const body = open.bodyOf[wheel];
  const joint = open.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === body || j.bodyB === body));
  if (joint < 0) return none('the wheel turns on nothing');
  const blockedBy = blocker(open, k, parts, shapes);
  const wheelsets = new Set(train.riders.map((r) => r.body));
  const riders = (open.riders ?? []).filter((r) => wheelsets.has(r.body));
  const lead = riders.find((r) => r.body === body) ?? riders[0];
  const radius = open.treads.find((t) => t.body === lead.body)?.radius ?? 22;
  const where = (i: number, at = poses) => new Vector3().setFromMatrixPosition(at[open.bodyOf[i]].clone().multiply(parts[i].matrix));
  const standing = parts.flatMap((_, i) => (open.bodyOf[i] !== 0 && left.has(find(open.bodyOf[i])) ? [i] : []));
  const standingAt = standing.map((i) => where(i));
  const offTrack = (at: Matrix4[]) => {
    let most = 0;
    for (const r of riders) {
      const c = r.center.clone().applyMatrix4(at[r.body]);
      const rr = open.treads.find((t) => t.body === r.body)?.radius ?? 22;
      const under = track.under(c.clone().setY(c.y + rr), at[0]);
      const rail = under ? under.y - railLift(rr, under.rise) : track.head();
      most = Math.max(most, Math.abs(c.y + rr - rail));
    }
    return most;
  };
  const seen = { stood: 0, offTrack: 0, travelled: 0, ranInto: null as string | null };
  const allowed = () => {
    const pair = blockedBy();
    if (pair && !seen.ranInto) seen.ranInto = pair;
    return pair === null;
  };
  // Turns the wheel by `turn`; whether it went the whole of it.
  const step = (turn: number) => {
    const from = lead.center.clone().applyMatrix4(poses[lead.body]);
    const done = k.turnJoint(joint, turn, allowed);
    seen.travelled += lead.center.clone().applyMatrix4(poses[lead.body]).distanceTo(from);
    standing.forEach((i, n) => (seen.stood = Math.max(seen.stood, where(i).distanceTo(standingAt[n]))));
    seen.offTrack = Math.max(seen.offTrack, offTrack(poses));
    return Math.abs(done) > Math.abs(turn) - 1e-9;
  };
  const near = kept.has(find(open.bodyOf[a])) ? a : b;
  const far = near === a ? b : a;
  const own = open.bodies[carLeaders(open).get(find(open.bodyOf[near]))!].parts;
  const middle = () => own.reduce((sum, i) => sum.add(where(i)), new Vector3()).divideScalar(own.length);
  const gap = () => middle().distanceTo(where(far));
  k.holdWhatTheDragDoesntNeed(body, () => k.jointMotion(joint) !== null, joint);
  const before = k.snapshot();
  k.turnJoint(joint, STEP);
  const forward = gap();
  k.restore(before);
  k.turnJoint(joint, -STEP);
  const away = forward >= gap() ? 1 : -1;
  k.restore(before);
  return { none: null, opened: found.joint, open, body, joint, k, kept, left, find, riders, wheelsets, radius, lead, away, seen, step, offTrack };
}
type Opened = Extract<ReturnType<typeof openCoupling>, { none: null }>;

// Each car's own body with most parts, or its own as carBodies has it (see longDrag).
function carLeaders(mech: Mechanism): Map<number, number> {
  const find = trainCars(mech);
  const leader = new Map<number, number>();
  mech.bodies.forEach((x, i) => {
    const was = leader.get(find(i));
    if (was === undefined || x.parts.length > mech.bodies[was].parts.length) leader.set(find(i), i);
  });
  for (const [car, x] of carBodies(mech)) leader.set(car, x);
  return leader;
}

// Turns the train, a step at a time, until `until` is so, it can go no further, or it has gone
// `most` LDU; `turn` says how far the next step turns the wheel.
async function goOn(step: (turn: number) => boolean, turn: () => number, until: () => boolean, seen: { travelled: number }, most: number) {
  const from = seen.travelled;
  for (let i = 0; !until() && seen.travelled - from < most; i++) {
    // (Now and then, a turn for whatever else waits: see run.)
    if (i % 20 === 19) await new Promise((resolve) => setImmediate(resolve));
    if (!step(turn())) break;
  }
}

// The train run away from the cars left (gap 9's first step): it goes UNCOUPLED_RUN, no part of
// the cars left behind moves more than STOOD, every part of both sides ends within KEPT_PLACE of its
// place on its car (see longDrag), and every wheelset stays within OFF_HEIGHT of the rail heads.
// (A car's running gear is no part kept in place: its bogies turn on a curve, a coupling's holder
// swings, its magnet free once the coupling is open, and a 12V motor's connecting rod rides its
// wheels: much as layoutPairs in src/collisions.ts has it, the wheelsets and the bodies with a train
// wheel or motor in them, the bodies one joint from those, and the parts with a coupling's role.)
async function runAway({ open, k, kept, left, find, wheelsets, away, seen, step }: Opened, parts: { name: string; matrix: Matrix4 }[]): Promise<TrainChecked> {
  const leader = carLeaders(open);
  const running = new Set([...wheelsets, ...open.roles.flatMap((role, i) => (['train wheel', 'train motor'].includes(role) ? [open.bodyOf[i]] : []))]);
  running.delete(0);
  const wheeled = new Set(running);
  for (const j of open.joints) {
    if (wheeled.has(j.bodyA) && j.bodyB !== 0) running.add(j.bodyB);
    if (wheeled.has(j.bodyB) && j.bodyA !== 0) running.add(j.bodyA);
  }
  const placesOnCars = () => parts.map((p, i) => {
    const x = open.bodyOf[i];
    if (x === 0 || !(kept.has(find(x)) || left.has(find(x))) || running.has(x) || ['coupling', 'magnet'].includes(open.roles[i])) return null;
    return new Vector3().setFromMatrixPosition(k.poses[leader.get(find(x))!].clone().invert().multiply(k.poses[x]).multiply(p.matrix));
  });
  const startPlaces = placesOnCars();
  await goOn(step, () => away * STEP, () => false, seen, UNCOUPLED_RUN);
  const endPlaces = placesOnCars();
  let placeOff = 0;
  let worst = -1;
  startPlaces.forEach((p, i) => {
    const off = p ? p.distanceTo(endPlaces[i]!) : 0;
    if (off > placeOff) {
      placeOff = off;
      worst = i;
    }
  });
  const why: string[] = [];
  if (seen.travelled < UNCOUPLED_RUN - 0.5) why.push(`went ${Math.round(seen.travelled)} of ${UNCOUPLED_RUN} LDU`);
  if (seen.ranInto) why.push(`stopped: ${seen.ranInto}`);
  if (seen.stood > STOOD) why.push(`the cars left behind moved: a part ${seen.stood.toFixed(1)} LDU`);
  if (placeOff > KEPT_PLACE) why.push(`p${worst} ${parts[worst].name.replace(/\.dat$/, '')} ended ${placeOff.toFixed(1)} LDU from its place on its car`);
  if (seen.offTrack > OFF_HEIGHT) why.push(`a wheelset came ${seen.offTrack.toFixed(1)} LDU off the rail heads`);
  const result = seen.travelled < 1 ? 'no' : why.length === 0 ? 'works' : 'partly';
  return { result, ...(why.length ? { why } : {}), travelled: Math.round(seen.travelled), length: UNCOUPLED_RUN, offTrack: round(seen.offTrack), stood: round(seen.stood), placeOff: round(placeOff) };
}

// What two magnets were as they met, and why they can't be coupled there, if they can't.
function metAs(meeting: Meeting | null, seen: Opened['seen']): { met: Partial<TrainChecked>; why: string | null } {
  const met = { stood: round(seen.stood), ...(meeting ? { met: round(meeting.apart), swung: round(Math.max(0, ...meeting.swings.map((s) => s.by))) } : {}) };
  if (!meeting || meeting.apart > COUPLED_AT) return { met, why: `the magnets came no nearer than ${meeting?.apart.toFixed(1) ?? '?'} LDU${seen.ranInto ? `: ${seen.ranInto}` : ''}` };
  if (seen.stood > STOOD) return { met, why: `the cars left behind moved before the magnets met: a part ${seen.stood.toFixed(1)} LDU` };
  return { met, why: null };
}

// A mechanism's fresh Kinematics posed as the train stands, the free holders swung to their magnets.
// (Its collisions are taken from the train as built, as a run's are.)
function posedAs(mech: Mechanism, k: Kinematics, angles: (number | undefined)[], meeting: Meeting, parts: { name: string; matrix: Matrix4; path?: unknown }[], shapes: { name: string; shape: PartMesh[] }[]) {
  const c = new Kinematics(mech);
  c.scrub = k.scrub;
  const blockedBy = blocker(mech, c, parts, shapes);
  c.poseAs(k.poses.map((p, i) => (meeting.swings.find((s) => s.body === i)?.turn.clone() ?? new Matrix4()).multiply(p)), angles);
  return { c, blockedBy };
}

// The coupling again (gap 9's second step): run away as above, then back, a step at a time and
// shorter as it nears, until the opened coupling's two magnets are within COUPLED_AT (the free one's
// holder swung to the other); then the mechanism as read once more, posed as the train stands, run
// as `run` has it.
async function coupleAgain(mech: Mechanism, o: Opened, track: Track, wheel: number, parts: { name: string; matrix: Matrix4; path?: unknown }[], shapes: { name: string; shape: PartMesh[] }[], wheelsets: number[], flanged: Wheelset[], forward: number): Promise<TrainChecked> {
  const went = await runAway(o, parts);
  if (went.result !== 'works') return went;
  const facing = () => couplingNear(mech, o.opened, o.k.poses);
  await goOn(o.step, () => -o.away * Math.min(STEP, facing().apart / o.radius), () => facing().apart <= COUPLED_AT, o.seen, 2 * UNCOUPLED_RUN);
  const meeting = facing();
  const { met, why } = metAs(meeting, o.seen);
  if (why) return { result: 'partly', why: [why], ...met };
  const angles: (number | undefined)[] = [...o.k.jointAngles];
  angles.splice(o.opened, 0, undefined);
  const { c, blockedBy } = posedAs(mech, o.k, angles, meeting, parts, shapes);
  return { ...(await run(mech, c, track, wheel, wheelsets, blockedBy, false, flanged, parts, forward)), ...met };
}

// The magnets by which a train, a coupling opened, can meet the cars it left at their far end: every
// pair of one on the cars it keeps and one on those left, neither of them near a coupling as read
// (within MAGNET_REACH of it). Each by the middle of the face it meets with, the one farther from
// its car's middle (that of its wheelsets).
function farFaces(mech: Mechanism, kept: Set<number>, left: Set<number>, magnets: Magnet[]): [Face & { part: number }, Face & { part: number }][] {
  const find = trainCars(mech);
  const couplings = mech.joints.filter((j) => j.kind === 'ball').map((j) => j.from);
  const free = (cars: Set<number>) => magnets.flatMap((m) => {
    const body = mech.bodyOf[m.part];
    if (body === 0 || !cars.has(find(body)) || couplings.some((c) => m.ends.some((e) => e.distanceTo(c) < MAGNET_REACH))) return [];
    const wheels = (mech.riders ?? []).filter((r) => find(r.body) === find(body)).map((r) => r.center);
    const middle = wheels.reduce((sum, c) => sum.add(c), new Vector3()).divideScalar(wheels.length || 1);
    const point = m.ends[0].distanceTo(middle) > m.ends[1].distanceTo(middle) ? m.ends[0] : m.ends[1];
    return [{ body, part: m.part, point }];
  });
  return free(kept).flatMap((a) => free(left).map((b): [typeof a, typeof b] => [a, b]));
}

// The far end (gap 9's third step): the train, its coupling opened, run away from the cars it left
// until it meets their far end, going round, and two free magnets come within COUPLED_AT; coupled
// there (a joint made afresh, see coupled in src/track.ts, and one of the holders held), it pushes them UNCOUPLED_RUN on. Works where the cars
// left stand till the magnets meet, every wheelset of theirs then goes as far as the train does,
// the coupling holds within APART, and every wheelset stays on the rail heads.
async function meet(mech: Mechanism, o: Opened, track: Track, parts: { name: string; matrix: Matrix4; path?: unknown }[], shapes: { name: string; shape: PartMesh[] }[], magnets: Magnet[]): Promise<TrainChecked> {
  const pairs = farFaces(mech, o.kept, o.left, magnets);
  if (!pairs.length) return { result: 'no', why: ['no two free magnets, one on each side'] };
  const nearest = () => pairs.map((faces) => ({ faces, meeting: magnetsNear(o.open, faces, o.k.poses) })).sort((x, y) => x.meeting.apart - y.meeting.apart)[0];
  const all = track.lines.reduce((sum, l) => sum + l.length, 0);
  await goOn(o.step, () => o.away * Math.min(STEP, nearest().meeting.apart / o.radius), () => nearest().meeting.apart <= COUPLED_AT, o.seen, all);
  const { faces, meeting } = nearest();
  const { met, why: apartStill } = metAs(meeting, o.seen);
  if (apartStill) return { result: 'partly', why: [apartStill], ...met };
  const one = coupled(o.open, faces, o.k.poses);
  const joint = one.joints[one.joints.length - 1];
  const { c, blockedBy } = posedAs(one, o.k, [...o.k.jointAngles], meeting, parts, shapes);
  // Where both holders swing, one is held as it now stands, as the reading holds one of a coupling's
  // two: with both free, the two fold aside as the cars are pushed (the 4563's, within 47 LDU). The
  // one held hangs on its car: holding a body that all its car hangs on would hold the car.
  const hung = meeting.swings.find((s) => c.parentLink(s.body));
  if (meeting.swings.length === 2 && hung) c.toggleFreeze(hung.body);
  c.holdWhatTheDragDoesntNeed(o.body, () => c.jointMotion(o.joint) !== null, o.joint);
  // On, pushing them, a step at a time.
  const at = (r: (typeof o.riders)[number]) => r.center.clone().applyMatrix4(c.poses[r.body]);
  const gone = new Map(o.riders.map((r) => [r, 0]));
  const seen = { travelled: 0, apart: 0, offTrack: 0, ranInto: null as string | null };
  const allowed = () => {
    const pair = blockedBy();
    if (pair && !seen.ranInto) seen.ranInto = pair;
    return pair === null;
  };
  const step = (turn: number) => {
    const from = o.riders.map(at);
    const done = c.turnJoint(o.joint, turn, allowed);
    o.riders.forEach((r, i) => gone.set(r, gone.get(r)! + at(r).distanceTo(from[i])));
    seen.travelled = gone.get(o.lead)!;
    seen.apart = Math.max(seen.apart, joint.from.clone().applyMatrix4(c.poses[joint.bodyA]).distanceTo(joint.onB!.clone().applyMatrix4(c.poses[joint.bodyB])));
    seen.offTrack = Math.max(seen.offTrack, o.offTrack(c.poses));
    return Math.abs(done) > Math.abs(turn) - 1e-9;
  };
  await goOn(step, () => o.away * STEP, () => false, seen, UNCOUPLED_RUN);
  const why: string[] = [];
  if (seen.travelled < UNCOUPLED_RUN - 0.5) why.push(`went ${Math.round(seen.travelled)} of ${UNCOUPLED_RUN} LDU once coupled`);
  if (seen.ranInto) why.push(`stopped: ${seen.ranInto}`);
  const least = Math.min(...o.riders.filter((r) => o.left.has(o.find(r.body))).map((r) => gone.get(r)!));
  if (least < seen.travelled * (1 - ROLL_OFF)) why.push(`a wheelset of the cars it met went ${Math.round(least)} LDU where the train went ${Math.round(seen.travelled)}`);
  if (seen.apart > APART) why.push(`the coupling came ${seen.apart.toFixed(1)} LDU apart`);
  if (Math.max(seen.offTrack, o.seen.offTrack) > OFF_HEIGHT) why.push(`a wheelset came ${Math.max(seen.offTrack, o.seen.offTrack).toFixed(1)} LDU off the rail heads`);
  const magnetsMet = faces.map((f) => `p${f.part} ${parts[f.part].name.replace(/\.dat$/, '')}`).join(' to ');
  return { result: why.length ? 'partly' : 'works', ...(why.length ? { why } : {}), travelled: Math.round(seen.travelled), length: UNCOUPLED_RUN, offTrack: round(Math.max(seen.offTrack, o.seen.offTrack)), apart: round(seen.apart), ...met, magnets: magnetsMet };
}

// Whether a train, run by its first rolling wheelset's axle each way in turn, gets onto a line
// with any of its wheelsets (null if it has no wheel to turn). Any: the wheelset turned may be at
// the back of the train, and the front reach the end of a short siding (the test layout's) before
// it gets there.
function onto(mech: Mechanism, kin: Awaited<ReturnType<typeof loadModel>>['kin'], track: Track, line: number): boolean | null {
  const riders = mech.riders ?? [];
  const lead = riders.findIndex((r) => r.rolls);
  if (lead < 0) return null;
  const joint = mech.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === riders[lead].body || j.bodyB === riders[lead].body));
  if (joint < 0) return null;
  const poses = (kin as unknown as { poses: import('three').Matrix4[] }).poses;
  const start = kin.snapshot();
  const lap = track.lines.reduce((sum, l) => sum + l.length, 0);
  // A lap's turns of the wheel, by its own running radius (a 9V motor's wheel is 20 LDU, a
  // wheelset's 22).
  const radius = mech.treads.find((t) => t.body === riders[lead].body)?.radius ?? 22;
  // (Each way with the switches as set: a train run through one from a branch sets it, see Track.trail.)
  const states = track.switches.map((sw) => sw.state);
  for (const way of [1, -1]) {
    kin.restore(start);
    track.switches.forEach((sw, k) => (sw.state = states[k]));
    track.places.clear();
    for (let i = 0; i < lap / (radius * STEP); i++) {
      if (Math.abs(kin.turnJoint(joint, way * STEP)) < STEP - 1e-9) break;
      for (let r = 0; r < riders.length; r++) {
        track.near(riders[r].center.clone().applyMatrix4(poses[riders[r].body]), poses[0], r);
        if (track.placeOf(r)!.line === line) return true;
      }
    }
  }
  return false;
}

// Whether a train, run by its first rolling wheelset's axle each way in turn, brings a monorail
// motor to a stop/go piece set to stop (null if it has no wheel to turn, or no motor), as onto runs
// it. `motors`: where each motor is now.
// The line of the stop/go piece set to stop (null if none is).
function stopLine(track: Track): number | null {
  return track.stops.find((t) => t.stop)?.line ?? null;
}

function toStop(mech: Mechanism, kin: Awaited<ReturnType<typeof loadModel>>['kin'], track: Track, meets: (part: number, lever: Vector3) => boolean): boolean | null {
  const riders = mech.riders ?? [];
  const lead = riders.findIndex((r) => r.rolls);
  if (lead < 0) return null;
  const joint = mech.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === riders[lead].body || j.bodyB === riders[lead].body));
  if (joint < 0) return null;
  const start = kin.snapshot();
  const lap = track.lines.reduce((sum, l) => sum + l.length, 0);
  const radius = mech.treads.find((t) => t.body === riders[lead].body)?.radius ?? 22;
  // The switches set the way to the piece, as one testing it would set them: under each setting
  // (the file's own first) under which the train's line leads to the piece's line, one way or the
  // other, the train run each way. The 6991's second stop/go piece (p282) is on a siding behind a
  // switch the file sets for the main loop; and a train that comes to it nose first, its motor far
  // back, meets the siding's buffer before its motor comes to the piece's lever, so it is tried
  // coming round the loop the other way too, its motor nearer its front.
  const poses = (kin as unknown as { poses: Matrix4[] }).poses;
  track.near(riders[lead].center.clone().applyMatrix4(poses[riders[lead].body]), poses[0], lead);
  const from = track.placeOf(lead)?.line;
  const leadsTo = (line: number) => {
    for (const end of [0, 1]) {
      let [at, out] = [from!, end];
      const seen = new Set<string>();
      while (!seen.has(`${at} ${out}`)) {
        if (at === line) return true;
        seen.add(`${at} ${out}`);
        const next = track.beyond(at, out);
        if (!next) break;
        [at, out] = [next[0], 1 - next[1]];
      }
    }
    return false;
  };
  const target = stopLine(track);
  const states = track.switches.map((sw) => sw.state);
  for (let m = 0; m < 1 << track.switches.length; m++) {
    track.switches.forEach((sw, k) => (sw.state = m & (1 << k) ? 1 - states[k] : states[k]));
    // (Where the piece or the train's line isn't known, only as the file sets them.)
    if (from === undefined || target === null ? m > 0 : !leadsTo(target)) continue;
    const set = track.switches.map((sw) => sw.state);
    for (const way of [1, -1]) {
      kin.restore(start);
      track.switches.forEach((sw, k) => (sw.state = set[k]));
      if (track.stopReached(meets) !== null) return true;
      for (let i = 0; i < lap / (radius * STEP); i++) {
        if (Math.abs(kin.turnJoint(joint, way * STEP)) < STEP - 1e-9) break;
        if (track.stopReached(meets) !== null) return true;
      }
    }
  }
  track.switches.forEach((sw, k) => (sw.state = states[k]));
  kin.restore(start);
  return false;
}

const round = (x: number) => Math.round(x * 10) / 10;

// Whether any of these places is near a buffer: the end of a line that meets no other.
function bufferNear(track: Track, places: { line: number; s: number }[], reach = AT_END): boolean {
  return places.some((p) => track.walk(p.line, p.s, -reach).short > 0 || track.walk(p.line, p.s, reach).short > 0);
}

// The parts a person grabs to drag the train along, one in each of up to two of its cars: of the
// cars' main bodies (each car's body with most parts, its wheelsets apart), the one with most parts
// that hangs on a pivot of its own and turns like a knob (a drag of it turned the pivot, and
// stopped: the 7740's coaches), and the one with most parts that doesn't (the 7740's motor car, whose
// drag's holds stopped it at a curve; see pushTowards in src/interaction.ts). Erik's report of
// 2026-12-11.
function draggedParts(mech: Mechanism, kin: Awaited<ReturnType<typeof loadModel>>['kin'], train: Mechanism['riders'] & object): number[] {
  const find = trainCars(mech);
  const cars = new Set(train.map((r) => find(r.body)));
  // (Turned like a knob, as a drag of it was until 2026-12-11: see carBody in src/track.ts.)
  const onPivot = (b: number) => !!kin.parentLink(b) && kin.turnsLikeAKnob(b);
  // Each of the train's cars' own body (see carBody in src/track.ts).
  const main = [...carBodies(mech)].filter(([car]) => cars.has(car)).map(([, b]) => b);
  const bodies = main.sort((a, b) => mech.bodies[b].parts.length - mech.bodies[a].parts.length || a - b);
  const first = bodies.find(onPivot);
  const second = bodies.find((b) => !onPivot(b) && (first === undefined || find(b) !== find(first)));
  return [first, second].filter((b) => b !== undefined).map((b) => mech.bodies[b!].parts[0]);
}

// The long drag (Erik's report of 2026-12-11): a car taken by `part` and dragged as the viewer
// drags it (dragJoint says whether it is pushed or turned; pushed, a step at a time along the
// track where its middle is, held as the viewer's drag holds what it doesn't need), forward and
// back, let go, then forward and back again: on a loop each way as far as the first goes to take
// it ON_CURVE round a curve, or STROKE_ON_LINE on a line. Every way goes its full length, or on a line to
// its end; and every part ends where it started against its own car's body with most parts.
function longDrag(mech: Mechanism, kin: Awaited<ReturnType<typeof loadModel>>['kin'], track: Track, part: number, blockedBy: () => string | null, parts: { name: string; matrix: Matrix4 }[]): TrainChecked {
  const body = mech.bodyOf[part];
  const joint = dragJoint(kin, body);
  if (joint >= 0) return { result: 'no', why: [`a drag of it turns joint ${joint}, between bodies ${mech.joints[joint].bodyA} and ${mech.joints[joint].bodyB}, rather than pushing it along the track`] };
  const poses = (kin as unknown as { poses: Matrix4[] }).poses;
  const name = (i: number) => `p${i} ${parts[i].name.replace(/\.dat$/, '')}`;
  // Grabbed at the middle of its parts.
  const own = mech.bodies[body].parts;
  const grab = own.reduce((sum, p) => sum.add(new Vector3().setFromMatrixPosition(parts[p].matrix)), new Vector3()).divideScalar(own.length);
  const at = () => grab.clone().applyMatrix4(poses[body]);
  // Each part's place against its car's own body (see carBody in src/track.ts), or, for what is no
  // car's, against its group's body with most parts (the track's parts left out). Against the body
  // with most parts, the 7817's crane (942 of its 1,004 parts its rope's segments), the wagon it
  // turns on read as moved some 300 LDU wherever the crane turned.
  const find = trainCars(mech);
  const leader = new Map<number, number>();
  mech.bodies.forEach((b, i) => {
    const car = find(i);
    const was = leader.get(car);
    if (was === undefined || b.parts.length > mech.bodies[was].parts.length) leader.set(car, i);
  });
  for (const [car, b] of carBodies(mech)) leader.set(car, b);
  // (Not the parts of a wheelset: it turns about its axle, and a part off the axle goes round with it,
  // the 10277's towball pins (6628) that its side rods ride on, 36.8 LDU from where they started
  // where the drag, ended at a buffer, left the wheels turned otherwise.)
  const wheelsets = new Set((mech.riders ?? []).map((r) => r.body));
  const placesOnCars = () => parts.map((p, i) => {
    const b = mech.bodyOf[i];
    if (b === 0 || wheelsets.has(b)) return null;
    const on = poses[leader.get(find(b))!].clone().invert().multiply(poses[b]).multiply(p.matrix);
    return new Vector3().setFromMatrixPosition(on);
  });
  const startPlaces = placesOnCars();
  // How far each way: half a lap, from where the car's middle is on the track; on a line, less.
  const KEY = 200000;
  if (!track.near(at(), poses[0], KEY)) return { result: 'no', why: ['the car is nowhere near the track'] };
  const place = track.placeOf(KEY)!;
  const lap = loopLength(track, place.line, place.s, 1);
  // The first way goes until it has gone ON_CURVE on a curve (at most half a lap, which always takes
  // in a curve); the others as far as it went.
  let stroke = lap !== null ? lap / 2 : STROKE_ON_LINE;
  let curved = 0;
  const why: string[] = [];
  let travelled = 0;
  let along: Vector3 | null = null;
  // One move of the pointer, as the viewer works it off (pushTowards in interaction.ts): steps of
  // the part's own motions, or the whole model's, mixed by least squares to bring the grabbed
  // point to `target` (here in the model's space, not on the screen), with the push-still rule's
  // mode chosen at a drag's first step. 'moved' where it got there, 'stuck' where no motion moves
  // it nearer, 'blocked' where a step ran into something.
  const still = stillCandidates(kin, body);
  let mode: 'still' | 'all' | null = null;
  let reheld = false;
  let hit: string | null = null;
  const dragStep = (target: Vector3): 'moved' | 'stuck' | 'blocked' | 'buffer' => {
    for (let steps = 0; steps < 50; steps++) {
      const g = at();
      const gap = target.clone().sub(g);
      if (gap.length() < 0.5) return 'moved';
      const free = kin.freeMotions();
      const own = kin.ownMotions(free, body, g);
      const motion = freePushStep(kin, body, g, own.length ? own : free, gap, (v) => v, still, mode ?? 'try');
      // Held afresh where it stands, once, where it can go no way, as the viewer's drag of a train
      // car is (see pushTowards).
      if (!motion && !reheld) {
        reheld = true;
        holdForPush(kin, body, grab);
        continue;
      }
      if (!motion) return 'stuck';
      reheld = false;
      mode ??= motion.still ? 'still' : 'all';
      const before = kin.snapshot();
      kin.advance(motion.motion, 1);
      hit = blockedBy();
      const buffer = kin.pastBuffer();
      if (hit !== null || buffer) {
        kin.restore(before);
        return hit !== null ? 'blocked' : 'buffer';
      }
      // (A step that comes no nearer ends this move; the next goes on from there, as in the viewer.)
      if (at().distanceTo(target) > gap.length() - 1e-3) return 'moved';
    }
    return 'moved';
  };
  for (const [k, way] of [1, -1, 1, -1].entries()) {
    // Taken at the start, and again after it was let go (the stop between).
    if (k === 0 || k === 2) {
      holdForPush(kin, body, grab);
      mode = null;
    }
    let went = 0;
    let atEnd = false;
    let stopped: string | null = null;
    let idle = 0;
    // (To within what the viewer's drag closes a gap to: half an LDU.)
    while (went < stroke - 0.5 && !stopped) {
      const near = track.near(at(), poses[0], KEY);
      if (!near) {
        stopped = 'it came off the track';
        break;
      }
      // Along the track, the same way as the last step (the track's own way may turn about).
      const t = near.t.clone();
      if (along && t.dot(along) < 0) t.negate();
      along = t.clone();
      if (k === 0 && lap !== null && curved >= ON_CURVE) break;
      const from = at();
      const how = dragStep(from.clone().addScaledVector(t, way * Math.min(DRAG_STEP, stroke - went)));
      const step = at().distanceTo(from);
      // (A move that comes only near the pointer goes on from there, as the viewer's next move
      // does; one that goes almost nowhere, again and again, is a stop.)
      // (At a buffer stop, the end of a line, the way ends there.)
      if (how === 'buffer') atEnd = true;
      if (how === 'blocked') stopped = hit ?? 'it ran into something';
      else if (how === 'buffer') stopped = 'the train came to the end of the line';
      else if (step < DRAG_STEP / 10) {
        if (how === 'stuck') stopped = 'it could go no further';
        else if (++idle > 20) stopped = 'it went almost nowhere';
      }
      went += step;
      if (Math.abs(near.curvature) > 1e-6) curved += step;
    }
    if (k === 0 && lap !== null && curved >= ON_CURVE) stroke = went;
    travelled += went;
    if (stopped) {
      track.near(at(), poses[0], KEY);
      // (Or, on a line, where it ran into what stands with the track (body 0: a loading ramp, a buffer
      // built of bricks) with a wheelset of the train near a buffer: the 167's wagon, dragged back,
      // met the loading ramp at its line's end, its middle 200 LDU from the buffer. A stop between
      // two cars there is no end.)
      const ends = mech.riders!.map((_, i) => track.placeOf(i)).filter((q) => q !== undefined);
      const onFrame = stopped !== null && [...stopped.matchAll(/\bp(\d+)\b/g)].some((m) => mech.bodyOf[Number(m[1])] === 0);
      const end = atEnd || (lap === null && (bufferNear(track, [track.placeOf(KEY)!], STOPPED_AT_END) || (onFrame && bufferNear(track, ends, STOPPED_AT_END))));
      if (!end) why.push(`way ${k + 1} (${way > 0 ? 'forward' : 'back'}) stopped after ${round(went)} of ${round(stroke)} LDU: ${stopped}`);
    }
    if (k === 1) kin.letGoAfterDrag();
  }
  const endPlaces = placesOnCars();
  const off = startPlaces.flatMap((p, i) => (p && endPlaces[i] && p.distanceTo(endPlaces[i]!) > KEPT_PLACE ? [{ i, d: p.distanceTo(endPlaces[i]!) }] : []));
  off.sort((a, b) => b.d - a.d);
  if (off.length) why.push(`${off.length} part${off.length === 1 ? '' : 's'} ended away from ${off.length === 1 ? 'its place' : 'their places'} on ${off.length === 1 ? 'its car' : 'their cars'}: ${off.slice(0, 5).map((o) => `${name(o.i)} ${round(o.d)} LDU`).join(', ')}${off.length > 5 ? ', …' : ''}`);
  const result = !why.length ? 'works' : travelled > DRAG_STEP ? 'partly' : 'no';
  return { result, ...(why.length ? { why } : {}), travelled: round(travelled), length: round(4 * stroke) };
}
