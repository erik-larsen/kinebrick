// A push: a part moved so that a point on it goes a given way, by whatever the mechanism allows
// (see "Viewer" in the README). The viewer pushes a part that doesn't spin on an axle (the
// frame, a door, an arm of a linkage), and the function check pushes such a control as the
// viewer would (scripts/check-functions.ts), so both use the steps here.

import { Vector2, Vector3 } from 'three';
import { Kinematics } from './kinematics.ts';
import { heldCount, trace, TRACE, withoutHolds } from './trace.ts';
import { combine, NotFinite, nullSpace, orthonormalize } from './linalg.ts';

// In how many independent directions a point on a body can move. For the frame of a model that
// stands on a ground body (decision 717), by the motions that leave that body where it is, if any
// moves the point (see Kinematics.ownMotions): counted by every motion, the holds a push chooses by
// it held a slewing machine's turntable, its free-running tracks giving the point the same
// directions by carrying the whole machine (the 42006 Excavator's superstructure, pushed, rolled
// away rather than slewed). Only those, with no fall-back to every motion where none moves the
// point: the 8270 Rough Terrain Crane's whole roll gave its frame's point the one direction its slew
// had, so the holds froze the slew and its push found no motion. Only the frame's: for the 8837's
// knob, slid up its axle, holds chosen so left the slide stuck.
export function pointDirections(kin: Kinematics, body: number, g: Vector3): number {
  const basis: Vector3[] = [];
  const all = kin.freeMotions();
  const standing = body === 0 && kin.groundBody() > 0;
  const own = standing ? kin.ownMotions(all, body, g) : [];
  for (const m of standing || own.length ? own : all) {
    const v = kin.pointVelocity(m, body, g);
    for (const b of basis) v.addScaledVector(b, -v.dot(b));
    if (v.length() > 1e-6) basis.push(v.normalize());
  }
  return basis.length;
}

// Holds what a push of a body by the point `grab` (in the body's own coordinates) doesn't need,
// chosen afresh where the model stands now: the holds kept before (another drag's, or the push's
// own, chosen where it was) are let go first, and the point's ways are counted without them.
// Counted under them, they may be none: the holds a train's push chose on the straight it started
// on hold its bogies on the curve it has come to, and leave it no way to go (the 7730's 12V motor,
// kept moving in the viewer, stopped after 190 LDU with nothing said). Returns the number of ways.
export function holdForPush(kin: Kinematics, body: number, grab: Vector3): number {
  kin.letGoAfterDrag();
  const now = () => grab.clone().applyMatrix4(kin.poses[body]);
  const directions = pointDirections(kin, body, now());
  if (directions > 0) kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, now()) === directions);
  return directions;
}

// The way the point `g` (where it is now) on a body goes as the body's own joint turns, against
// the frame, or null if the joint can't turn or the point doesn't move that way. A hand pushing a
// door follows it round its hinge: the function check aims each step of a push this way, rather
// than along the line the point first went, which the push's tiers would keep it to by moving
// other parts (the 42021 Snowmobile's handlebars, which swung its skis round with them).
// Against the frame, so that a motion that turns the joint by swinging the rest of the model
// round the part still shows the way the part goes on its joint.
// `aim`: another joint to follow round instead of the body's own, for a push that works on the
// aim joint (see aimJoint).
export function wayOnJoint(kin: Kinematics, body: number, g: Vector3, aim?: number): Vector3 | null {
  const joint = aim ?? kin.parentLink(body)?.joint;
  if (joint === undefined) return null;
  // An exact motion only: a play motion (see Kinematics.loopPlay) is a drag's last resort, not a
  // way to aim one, and on a big model each takes seconds to find.
  const motion = kin.jointMotionForAim(joint);
  if (!motion) return null;
  // Against the frame (body 0), or what the main model stands on (decision 717).
  const against = kin.frameOf[body] === 0 ? kin.groundBody() : 0;
  const v = kin.pointVelocity(motion, body, g).sub(kin.pointVelocity(motion, against, g));
  return v.length() < 1e-6 ? null : v.normalize();
}

// The joints between a body and what its model stands on (see Kinematics.standingBody), nearest the
// body first, but its own joint: up the tree from it to where the standing body's chain meets it,
// then down that chain. Where the model stands on its frame, the joints up to the frame, as before;
// where it stands on a ground body (decision 717), past the frame and down to that body: for a
// slewing machine's superstructure, its turntable first.
export function jointsToStanding(kin: Kinematics, body: number): number[] {
  const standing = kin.standingBody(body);
  // The standing body's chain up to the root: each body, and the joint above each.
  const chainBodies = [standing];
  const chainJoints: number[] = [];
  for (let link = kin.parentLink(standing); link; link = kin.parentLink(link.parent)) {
    chainJoints.push(link.joint);
    chainBodies.push(link.parent);
  }
  // Up from the body, its own joint left out, to a body on that chain (or to its own root).
  const up: number[] = [];
  let at = body;
  while (!chainBodies.includes(at)) {
    const link = kin.parentLink(at);
    if (!link) return up;
    if (at !== body) up.push(link.joint);
    at = link.parent;
  }
  // Then down the chain from there to the standing body, nearest first.
  return [...up, ...chainJoints.slice(0, chainBodies.indexOf(at)).reverse()];
}

// The aim joint (decision 712): for a pushed part whose own joint has no exact motion (the tree
// made it a pin that a loop locks, or the push's holds do), the nearest joint up its chain whose
// exact motion moves the point `g` (where it is now) against the model's frame; -1 if none. A
// hand on such a part moves what the nearest free pivot above it carries: the 852 Helicopter's
// control stick, on a pin its linkage locks, swings with its cross shaft; the 42108 Mobile
// Crane's handle, on a crank pin, slews the superstructure on its turntable. Not merely the
// nearest joint with a motion: often that one turns about an axis through the point and doesn't
// move it (the 42108's j79, below the turntable). The frame itself is never moved by it, so such
// a push never carries the whole model.
// Against what the model stands on (decision 717): where that is a ground body, the joints down
// to it count too (see jointsToStanding), so that a slewing machine's superstructure, pushed, slews
// on its turntable over its undercarriage, the frame being the superstructure itself.
export function aimJoint(kin: Kinematics, body: number, g: Vector3): number {
  const standing = kin.standingBody(body);
  if (body === standing) return -1;
  for (const j of jointsToStanding(kin, body)) {
    const motion = kin.jointMotion(j, false);
    if (motion && kin.pointVelocity(motion, body, g).sub(kin.pointVelocity(motion, standing, g)).length() > 1e-6) return j;
  }
  return -1;
}

// One step of a push: moves the mechanism so that the point `grab` of a body (given on the body
// as built) goes `step` LDU, by the mix of the ways it can go nearest `dir`, and then turns `dir`
// to the way the point went, so that steps one after another follow a curve (a steered car
// rolling round, a door swinging on its hinge). Returns 'stuck', with nothing moved, if the point
// has nowhere to go, or only well off `dir`; and 'blocked', with the step undone, if `allowed`
// says no to where the step left the model (it ran into something, or past the end of a slide).
// A step whose sums meet a value that is not finite is undone, and 'stuck' (see Kinematics.refuseNotFinite).
export function pushStep(kin: Kinematics, body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean = () => true): 'moved' | 'stuck' | 'blocked' {
  // The free-parts rule's classification (see Kinematics.classifyDrag), at the push's first step:
  // against the grabbed point's speed along the push.
  const at = () => grab.clone().applyMatrix4(kin.poses[body]);
  if (!kin.drag.free && (kin.options.freeParts === 'all' || (typeof process !== 'undefined' && process.env?.KINEBRICK_FREE_COUNT === '1'))) {
    const g = at();
    kin.classifyDrag((m) => kin.pointVelocity(m, body, g).dot(dir), 'push');
    if (typeof process !== 'undefined' && process.env?.KINEBRICK_FREE_COUNT === '1') kin.countFree(g);
  }
  try {
    return pushStepCounted(kin, body, grab, dir, step, allowed);
  } finally {
    if (typeof process !== 'undefined' && process.env?.KINEBRICK_FREE_COUNT === '1') kin.countFree(at());
  }
}

// The least a push step is cut to where something refuses it (see pushStepToContact), LDU: a push
// step (1 LDU) halved four times, as a turn's step is down to its least (see Kinematics.turnJoint).
export const LEAST_PUSH_STEP = 1 / 16;

// One step of a push (see pushStep) that, refused by `allowed` for a collision, closes on what it
// met: steps of half its size, then half that, and so on down to LEAST_PUSH_STEP, each taken where
// it can be, so that a part pushed into something stops at it, and not up to a step short of it.
// 'met' if any was taken: the push has reached what it met, and ends there, inside the refused step
// (as a turn does, see Kinematics.turnJoint). Not a step refused at an end of travel
// (Kinematics.atLimit), which stops a step short as before; nor before the push has `moved`: a first
// step refused stops at 0. Returns how it went and how far (LDU): `step` if it moved or was refused
// whole, else what the halves took. A smaller step that finds no way to go ends the closing.
export function pushStepToContact(kin: Kinematics, body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean = () => true, moved = true): { how: 'moved' | 'stuck' | 'blocked' | 'met'; step: number } {
  let atEnd = false;
  const asked = () => {
    if (allowed()) return true;
    atEnd = kin.atLimit() !== null;
    return false;
  };
  const first = pushStep(kin, body, grab, dir, step, asked);
  if (first !== 'blocked' || atEnd || !moved) return { how: first, step };
  let went = 0;
  for (let size = step / 2; size >= LEAST_PUSH_STEP; size /= 2) {
    const how = pushStep(kin, body, grab, dir, size, asked);
    if (how === 'moved') went += size;
    else if (how === 'stuck' || atEnd) break;
  }
  return went > 0 ? { how: 'met', step: went } : { how: 'blocked', step };
}

function pushStepCounted(kin: Kinematics, body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean): 'moved' | 'stuck' | 'blocked' {
  const before = kin.snapshot();
  try {
    // Each end of a slide's travel is one-sided for the step (decisions 517 and 518).
    return kin.pushStepHoldingEnds(body, (ok) => pushStepWhole(kin, body, grab, dir, step, ok), allowed, (how) => how === 'moved');
  } catch (err) {
    if (!(err instanceof NotFinite)) throw err;
    kin.restore(before);
    kin.refuseNotFinite(err);
    return 'stuck';
  }
}

function pushStepWhole(kin: Kinematics, body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean): 'moved' | 'stuck' | 'blocked' {
  // Least motion, for a part on a turning joint (see Options.leastPush).
  if (kin.pushesByTiers(body)) return kin.pushStepByTiers(body, grab, dir, step, allowed);
  const g = grab.clone().applyMatrix4(kin.poses[body]);
  // The free-parts rule (see Options.freeParts): the motions that leave the joints the push doesn't
  // drive still, where any does. For the frame of a model that stands on a ground body (decision
  // 717), of the motions that leave that body where it is, where any moves the point, as the viewer's
  // drag takes them (see Kinematics.ownMotions): of every motion, a push on the 42006 Excavator's
  // superstructure mixed the machine's roll on its free-running tracks into its slew, and left the
  // tracks run when pushed back.
  const free = kin.freeMotions();
  const own = body === 0 && kin.groundBody() > 0 ? kin.ownMotions(free, body, g) : [];
  const motions = kin.freeStill(own.length ? own : free);
  const speeds = motions.map((m) => kin.pointVelocity(m, body, g));
  const amounts = motions.length ? leastSquares(speeds, dir) : null;
  const move = new Vector3();
  if (amounts) amounts.forEach((a, i) => move.addScaledVector(speeds[i], a));
  // Nowhere to go, or only well off the way it was going.
  if (!amounts || move.length() < 1e-6 || move.clone().normalize().dot(dir) < 0.5) {
    if (TRACE) tracePushStuck(kin, body, g, dir, motions);
    return 'stuck';
  }
  const scale = step / move.length();
  const combined = new Array(motions[0].length).fill(0);
  motions.forEach((m, i) => m.forEach((x, k) => (combined[k] += x * amounts[i] * scale)));
  const before = kin.snapshot();
  kin.advance(combined, 1);
  if (!allowed()) {
    if (TRACE) trace({ event: 'push blocked', body, limit: kin.atLimit() });
    kin.restore(before);
    return 'blocked';
  }
  const now = grab.clone().applyMatrix4(kin.poses[body]).sub(g);
  if (now.length() > 1e-9) dir.copy(now.normalize());
  return 'moved';
}

// The amounts a_i that make  Σ a_i · columns_i  as close as possible to `target`, slightly
// damped so a motion that barely shows on screen doesn't get a huge amount.
export function leastSquares(columns: (Vector2 | Vector3)[], target: Vector2 | Vector3): number[] | null {
  const dot = (u: Vector2 | Vector3, v: Vector2 | Vector3) => u.toArray().reduce((sum: number, x: number, i: number) => sum + x * v.toArray()[i], 0);
  const k = columns.length;
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < k; i++) {
    a.push([]);
    for (let j = 0; j < k; j++) a[i].push(dot(columns[i], columns[j]) + (i === j ? 1e-3 : 0));
    b.push(dot(columns[i], target));
  }
  // Gaussian elimination on the small k × k system.
  for (let c = 0; c < k; c++) {
    let best = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r;
    if (Math.abs(a[best][c]) < 1e-12) return null;
    [a[c], a[best]] = [a[best], a[c]];
    [b[c], b[best]] = [b[best], b[c]];
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let j = c; j < k; j++) a[r][j] -= f * a[c][j];
      b[r] -= f * b[c];
    }
  }
  return b.map((x, i) => x / a[i][i]);
}

// With KINEBRICK_TRACE: why a push step is stuck. How near `dir` the point `g` (where it is now)
// can go, and how fast, by the free motions the push has (with its holds), by all of them with
// the holds let go, and by those of them that leave the frame where it is.
function tracePushStuck(kin: Kinematics, body: number, g: Vector3, dir: Vector3, motions: number[][]) {
  const best = (ms: number[][]) => {
    const speeds = ms.map((m) => kin.pointVelocity(m, body, g));
    const amounts = ms.length ? leastSquares(speeds, dir) : null;
    const move = new Vector3();
    if (amounts) amounts.forEach((a, i) => move.addScaledVector(speeds[i], a));
    return { motions: ms.length, along: move.length() > 1e-9 ? move.clone().normalize().dot(dir) : 0, speed: move.length() };
  };
  const free = withoutHolds(kin, () => kin.freeMotions());
  const still = free.length ? orthonormalize(nullSpace([0, 1, 2, 3, 4, 5].map((k) => free.map((m) => m[k])), free.length).map((a) => combine(free, a))) : [];
  trace({ event: 'push stuck', body, held: heldCount(kin), withHolds: best(motions), free: best(free), frameStill: best(still) });
}
