// A push: a part moved so that a point on it goes a given way, by whatever the mechanism allows
// (see "Viewer" in the README). The viewer pushes a part that doesn't spin on an axle (the
// frame, a door, an arm of a linkage), and the function check pushes such a control as the
// viewer would (scripts/check-functions.ts), so both use the steps here.

import { Vector2, Vector3 } from 'three';
import { noteNoWay, noWayHere, pushMayStand } from './givesWay.ts';
import { Drag, Kinematics, type KinematicsState, LEAST_SLIDE_STEP } from './kinematics.ts';
import { heldCount, trace, TRACE, withoutHolds } from './trace.ts';
import { combine, mixes, NotFinite, nullSpace, orthonormalize } from './linalg.ts';
import { withCleanUp } from './page-errors.ts';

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
  const standing = body === 0 && kin.groundBody() > 0;
  // Each free motion's speed at the point, from the body's own six entries alone (see
  // Kinematics.freeMotionsOfBody), but for the frame of a model on a ground body, whose own motions
  // need the whole of each.
  const speeds = standing
    ? kin.ownMotions(kin.freeMotions(), body, g).map((m) => kin.pointVelocity(m, body, g))
    : kin.freeMotionsOfBody(body).map((e) => new Vector3(e[3], e[4], e[5]).add(new Vector3(e[0], e[1], e[2]).cross(g)));
  for (const v of speeds) {
    for (const b of basis) v.addScaledVector(b, -v.dot(b));
    if (v.length() > 1e-6) basis.push(v.normalize());
  }
  return basis.length;
}

// The first question of a push, before its holds are chosen: in how many directions the point can go,
// asked with a coarser cut where it can go nowhere (see Kinematics.passLock). The check and the viewer
// both ask it. What is asked while the holds are chosen is pointDirections: a hold that locks the point
// would be let through by a coarser cut there.
// A coarser cut is taken only where a push would go by it (see goesPastLock).
export function pushDirections(kin: Kinematics, body: number, g: Vector3): number {
  const { cut } = kin.drag;
  const goes = () => pointDirections(kin, body, g) > 0 && (kin.drag.cut === cut || goesPastLock(kin, body, g));
  return kin.passLock(goes) ? pointDirections(kin, body, g) : 0;
}

// Whether a push of `body` by the point `g` goes at all, as the model stands.
export function pushGoes(kin: Kinematics, body: number, g: Vector3): boolean {
  const goes = pushDirections(kin, body, g) > 0;
  kin.letGoAfterDrag();
  return goes;
}

// Whether a push gets `body` going by the point `g` though the hinge it turns on has no exact motion. Asked
// where friction pins are looked for and none gives the hinge one, of a part that no push moves as read (see
// pinSearch.ts): the 9392 Quad Bike's swinging arm goes by a push once its hinge pin turns.
export function goesByPushOnly(kin: Kinematics, body: number, g: Vector3): boolean {
  const link = kin.parentLink(body);
  if (!link || kin.frames.includes(body) || kin.turnsLikeAKnob(body) || kin.mech.joints[link.joint].kind !== 'revolute') return false;
  return kin.jointMotion(link.joint, false) === null && pushGoes(kin, body, g);
}

// Whether a push of 1 LDU, the way a coarser cut lets the point `g` on `body` go fastest, takes it at least
// half as far, by a step that a push past a lock may take (see Kinematics.openPastLock). A coarser cut also
// finds ways that are none: a push by one goes nowhere (the 8464 Pneumatic Front End Loader's arms) or tears
// the loops (the 8844 Helicopter's landing gear).
function goesPastLock(kin: Kinematics, body: number, g: Vector3): boolean {
  const dir = new Vector3();
  for (const m of kin.freeMotions()) {
    const v = kin.pointVelocity(m, body, g);
    if (v.length() > dir.length()) dir.copy(v);
  }
  // In a drag of its own, that has the point's body for its grabbed one, as the push will have, and holds what
  // the push holds by now: asked again once those are chosen (see holdForPush), a way that goes only without
  // them, or tears the loops under them, is none.
  const drag = kin.drag;
  const joint = kin.parentLink(body)?.joint;
  kin.drag = new Drag(drag.together);
  [kin.drag.cut, kin.drag.pushCut, kin.drag.springs] = [drag.cut, true, drag.springs];
  const { held, heldToFrame, carried, heldJoints, wormJoints, loosePins, pinsLetGo } = drag.copy();
  Object.assign(kin.drag, { held, heldToFrame, carried, heldJoints, wormJoints, loosePins, pinsLetGo });
  if (joint !== undefined) kin.drag.turning = { joint, grabbed: body };
  const before = kin.snapshot();
  return withCleanUp(
    () => {
      try {
        const grab = g.clone().applyMatrix4(kin.poses[body].clone().invert());
        if (pushStepWhole(kin, body, grab, dir.normalize(), 1, () => true) !== 'moved' || kin.openPastLock()) return false;
        return grab.applyMatrix4(kin.poses[body]).distanceTo(g) >= 0.5;
      } catch (err) {
        if (!(err instanceof NotFinite)) throw err;
        return false;
      }
    },
    () => kin.restore(before),
    () => {
      kin.drag = drag;
    },
  );
}

// Whether the point `g` on `body` can still move the way `forward` goes (a unit vector), with what is
// held now: the part of `forward` that the point's speeds under the free motions span is nearly all of
// it (ROLLS_ALONG). For a push of the body a model stands on, on the ground (see interaction.ts): a
// hold that leaves it a way to roll is kept.
// Only by mixes of free motions that go along without tipping the body much: each motion counted by
// its point's speed and by how fast it tips the body (turns it about a level axis, x or z, as LDraw's
// y is up) times TIP_LENGTH, so a mix that tips the body as fast as a swing about an axis TIP_LENGTH
// from the point counts as much tipping as going along. Rolling on the ground, a body goes along and
// may turn about the upright, as it steers, and tips only as much as its tyres or treads aren't quite
// level (about 1e-4 radians per LDU it goes, the 42066's). Counted by its speed alone, a swing of the
// body on a hinge passed for a roll where the point grabbed was near the hinge's axis and went forward
// with it: the 8110's frame, pressed 10 LDU from the axis of its four hinges at the cab (0.1 radians
// per LDU), so held its drive train, which with its left front universal joint the roll turns, and its
// push went nowhere (decision 748's left joint). Counted by any tipping at all, the 42037's, 42066's,
// 42077's, 42096's, 42107's and 8826's rolls didn't count, and their pushes went nowhere (gate 749).
const ROLLS_ALONG = 0.99;
const TIP_LENGTH = 20;
export function rollsAlong(kin: Kinematics, body: number, g: Vector3, forward: Vector3): boolean {
  return goesForward(kin, body, g, forward, 0);
}

// Whether it can roll so without turning about the upright: each radian of that counts as TURN_LENGTH LDU.
// The 42100's two tracks run free of each other, so with one held it still rolls along by the point
// grabbed, but in a curve; and with neither held a push took some of each and turned it by 31 degrees.
const TURN_LENGTH = 200;
export function rollsStraight(kin: Kinematics, body: number, g: Vector3, forward: Vector3): boolean {
  return goesForward(kin, body, g, forward, TURN_LENGTH);
}

function goesForward(kin: Kinematics, body: number, g: Vector3, forward: Vector3, turnLength: number): boolean {
  const basis: number[][] = [];
  for (const m of kin.freeMotions()) {
    const s = kin.pointVelocity(m, body, g);
    const v = [s.x, s.y, s.z, TIP_LENGTH * m[6 * body], TIP_LENGTH * m[6 * body + 2], turnLength * m[6 * body + 1]];
    for (const b of basis) {
      const d = v.reduce((sum, x, i) => sum + x * b[i], 0);
      for (let i = 0; i < 6; i++) v[i] -= d * b[i];
    }
    const length = Math.hypot(...v);
    if (length > 1e-6) basis.push(v.map((x) => x / length));
  }
  // How much of `forward` (with no tipping) the mixes reach.
  let along = 0;
  for (const b of basis) along += (b[0] * forward.x + b[1] * forward.y + b[2] * forward.z) ** 2;
  return Math.sqrt(along) >= ROLLS_ALONG;
}

// Holds what a push of a body by the point `grab` (in the body's own coordinates) doesn't need,
// chosen afresh where the model stands now: the holds kept before (another drag's, or the push's
// own, chosen where it was) are let go first, and the point's ways are counted without them.
// Counted under them, they may be none: the holds a train's push chose on the straight it started
// on hold its bogies on the curve it has come to, and leave it no way to go (the 7730's 12V motor,
// kept moving in the viewer, stopped after 190 LDU with nothing said). Returns the number of ways.
// `sparing`: for a part kept moving, see sparingDirections.
export function holdForPush(kin: Kinematics, body: number, grab: Vector3, sparing = false): number {
  // One under way on the model's springs, on play, keeps its holds: chosen afresh they'd hold the springs.
  if (kin.pushedOnSprings(body)) return pointDirections(kin, body, grab.clone().applyMatrix4(kin.poses[body]));
  kin.letGoAfterDrag();
  const now = () => grab.clone().applyMatrix4(kin.poses[body]);
  const directions = sparing ? sparingDirections(kin, body, now()) : pushDirections(kin, body, now());
  if (directions === 0) return 0;
  kin.holdWhatTheDragDoesntNeed(body, goesAsBefore(kin, body, now, directions));
  // The holds chosen can still leave the point no way to go, where a rank lies at the cut: a hold that only
  // repeats what is still already, or the model asked about where it stands rather than near the origin, tips
  // it. The 7745's car p188, dragged round a curve, stopped so after 219 LDU, its last way to go cut off by a
  // row 1 to 2 times RANK_TOLERANCE. Asked again, the push goes by a coarser cut there, as one that starts
  // locked does.
  pushDirections(kin, body, now());
  return directions;
}

// Whether a push still goes with what its drag holds, asked of each hold (see holdForPush): in as many directions as
// with nothing held. And a part that goes against the frame only on the model's springs still does: counted by
// its directions alone, those the model rolls in were enough, its springs were held, and the 9392's rear arm,
// pushed on the ground, stood still or rolled the quad bike.
export function goesAsBefore(kin: Kinematics, body: number, now: () => Vector3, directions: number): () => boolean {
  const sprung = onSpringsOnly(kin, body, now());
  return () => pointDirections(kin, body, now()) === directions && (!sprung || movesOnFrame(kin, body, now()));
}

// In how many directions a part kept moving is to be free to go: with the slides that springs hold still
// (see Joint.springHeld) where it can go at all so, for then the push works no spring; else every one. A
// handlebar hung on ball joints goes two ways, steering and riding down on the suspension, and a push
// aimed away from the camera took some of each: the 42063 BMW's, played with its front suspension left
// half in, steered and pumped the suspension between 1.8 and 10.2 LDU of its travel. An arm that is the
// suspension goes only with its spring, and does; so too where it goes without only by carrying the
// whole model along (the 8285's wheel forks, which tilt on their shock absorber: with it still, pushing
// them rolled the truck). Nothing is held when this is asked (see holdForPush).
export function sparingDirections(kin: Kinematics, body: number, g: Vector3): number {
  let sparing = 0;
  let onFrame = false;
  kin.drag.springs = true;
  try {
    sparing = pointDirections(kin, body, g);
    onFrame = sparing > 0 && movesOnFrame(kin, body, g);
  } finally {
    kin.drag.springs = false;
  }
  return sparing > 0 && (onFrame || !movesOnFrame(kin, body, g)) ? sparing : pushDirections(kin, body, g);
}

// Whether a model that stands on the ground lets the point move against its frame only as its springs give.
function onSpringsOnly(kin: Kinematics, body: number, g: Vector3): boolean {
  if (body === 0 || kin.frameOf[body] !== 0 || !kin.standsOnSprings()) return false;
  const was = kin.drag.springs;
  try {
    kin.drag.springs = true;
    if (movesOnFrame(kin, body, g)) return false;
    kin.drag.springs = false;
    return movesOnFrame(kin, body, g);
  } finally {
    kin.drag.springs = was;
  }
}

// Whether the point can move against the model's frame, not only with it.
function movesOnFrame(kin: Kinematics, body: number, g: Vector3): boolean {
  const at = (e: number[]) => new Vector3(e[3], e[4], e[5]).add(new Vector3(e[0], e[1], e[2]).cross(g));
  const frame = kin.freeMotionsOfBody(0).map(at);
  return kin.freeMotionsOfBody(body).some((e, i) => at(e).distanceTo(frame[i]) > 1e-6);
}

// The ways the point `g` (where it is now) on a body goes against what the model stands on (its frame, or
// a ground body, decision 717), one for each free motion that moves it there; none for a point that only
// goes with it. A card row aims its push by these alone (see startPush in interaction.ts): the 855's
// outriggers slide out on the crane, and aimed away from the camera, which was partly the way the crane
// rolls, the push rolled the crane along too.
export function waysOnFrame(kin: Kinematics, body: number, g: Vector3): Vector3[] {
  const against = kin.frameOf[body] === 0 ? kin.groundBody() : 0;
  return kin.freeMotions().map((m) => kin.pointVelocity(m, body, g).sub(kin.pointVelocity(m, against, g))).filter((v) => v.length() > 1e-6);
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
  return onJoint(kin, body, g, aim)?.way ?? null;
}

// The same, with the motion of the whole mechanism that carries it.
function onJoint(kin: Kinematics, body: number, g: Vector3, aim?: number): { way: Vector3; motion: number[] } | null {
  const joint = aim ?? kin.parentLink(body)?.joint;
  if (joint === undefined) return null;
  // An exact motion only: a play motion (see Kinematics.loopPlay) is a drag's last resort, not a
  // way to aim one, and on a big model each takes seconds to find.
  const motion = kin.jointMotionForAim(joint);
  if (!motion) return null;
  // Against the frame (body 0), or what the main model stands on (decision 717).
  const against = kin.frameOf[body] === 0 ? kin.groundBody() : 0;
  const v = kin.pointVelocity(motion, body, g).sub(kin.pointVelocity(motion, against, g));
  return v.length() < 1e-6 ? null : { way: v.normalize(), motion };
}

// Where a push is going: the way of its point (a unit vector), and the motion of the whole mechanism that
// carries it that way, once a step has been aimed (see goOnJoint).
export interface Going {
  dir: Vector3;
  motion?: number[];
  // What was asked at the last step's end (see pushPastCrossing), and where and for what: the next step asks the same.
  asked?: { state: KinematicsState; for: string; drag: object; g: Vector3; next: ReturnType<typeof onJoint> };
}

const askedFor = (kin: Kinematics, body: number, aim?: number) => [body, aim, [...kin.frozen].join(), kin.fixedBody, kin.scrub].join(' ');

// onJoint, or its answer kept from the last step's end where nothing has moved since. Asked a second time it cost a fifth of a
// step (the 42055's function 9), and now and then answered otherwise: what the solver keeps from one question to the next had changed.
function askedOnJoint(kin: Kinematics, body: number, g: Vector3, going: Going, aim?: number): ReturnType<typeof onJoint> {
  const was = going.asked;
  going.asked = undefined;
  if (was && was.drag === kin.drag && was.for === askedFor(kin, body, aim) && was.g.equals(g) && Kinematics.sameState(was.state, kin.snapshot())) return was.next;
  return onJoint(kin, body, g, aim);
}

// Aims a push's next step the way the point `g` goes as its joint turns (see wayOnJoint), on from the step
// before; where that gives no way, it goes on as it went. Which of the two ways goes on is told by all that
// moves, and not by the point: the 42056 Porsche's rear wing, pushed along its linkage, carries the grabbed
// point round a bend so tight that it goes back within a step while the wing swings on, and told by the point
// the push took the wing back into its stop.
export function goOnJoint(kin: Kinematics, body: number, g: Vector3, going: Going, aim?: number): void {
  const next = askedOnJoint(kin, body, g, going, aim);
  if (!next) return;
  const { way, motion } = next;
  const on = going.motion?.length === motion.length ? dot(motion, going.motion) : way.dot(going.dir);
  going.dir.copy(on >= 0 ? way : way.negate());
  going.motion = on >= 0 ? [...motion] : motion.map((x) => -x);
}

// Turns a push round.
export function turnRound(going: Going): void {
  going.dir.negate();
  going.motion = going.motion?.map((x) => -x);
}

// Where the point pushed goes less than this for each radian of the joint it is pushed on (LDU), it has no lever on
// the joint, and a push that finds no step turns the joint instead (see pushOn). Less than any part is grabbed with:
// by its middle only where that goes a tenth as fast as a point PUSH_GRAB from it (see grabOffAxle), so about 1.
const NO_LEVER = 1;
// By how much, in radians: a drag's step (MAX_TURN_STEP in kinematics.ts at the usual length), the most that a turn
// takes without looking again whether the parts may stand. The wing's point has a lever again after one.
const PAST_NO_LEVER = 0.035;

// A push's next step, aimed (see goOnJoint) and taken (see pushAsFarAs). Where it is stuck because the point
// hardly goes there while the joint turns, no push of the point takes the joint on, and the joint is turned by
// one step, the way the push went: the 42056 Porsche's rear wing, pushed by a point its linkage carries to a
// cusp at -0.96 radians, went past or jammed there by where its steps happened to fall.
// Not where the push ran into something; and the turn's step is refused like any other where the parts may not
// stand after it, so no push goes past a stop by it.
export function pushOn(kin: Kinematics, body: number, grab: Vector3, going: Going, step: number, allowed: () => boolean, aim?: number, hint?: number, closing?: Arrival): { how: 'moved' | 'stuck' | 'blocked'; went: number } {
  const now = () => grab.clone().applyMatrix4(kin.poses[body]);
  // (A push that goes on arriving at its end keeps the way of the step that was refused.)
  if (!closing?.at) goOnJoint(kin, body, now(), going, aim);
  const pushed = pushPastCrossing(kin, body, grab, going, step, allowed, aim, hint, closing);
  if (pushed.how !== 'stuck' || pushed.went > 0) return pushed;
  const joint = aim ?? kin.parentLink(body)?.joint;
  if (joint === undefined || !going.motion || kin.mech.joints[joint].kind !== 'revolute') return pushed;
  const from = now();
  const against = kin.frameOf[body] === 0 ? kin.groundBody() : 0;
  const speed = kin.pointVelocity(going.motion, body, from).sub(kin.pointVelocity(going.motion, against, from)).length();
  const rate = kin.jointRate(going.motion, joint);
  if (speed >= NO_LEVER * Math.abs(rate)) return pushed;
  let refused = false;
  const turned = kin.turnJoint(joint, Math.sign(rate) * PAST_NO_LEVER, () => {
    if (allowed()) return true;
    refused = true;
    return false;
  });
  if (Math.abs(turned) < 1e-6) return { how: refused ? 'blocked' : 'stuck', went: 0 };
  return { how: refused ? 'blocked' : 'moved', went: Math.max(1e-3, now().distanceTo(from)) };
}

// A push's step (see pushAsFarAs) that stays on its way where two cross. The 42111's rear axle, on two shock absorbers, can go
// two ways to first order where it stands as built. A step that ended within a thousandth of a radian of there came out on
// the other, or between the two: from there the push found no way on or back, or went along that way to its end and was
// stuck on the way home, and said that it was jammed; at 15 turns a minute within seconds. Told by the joint's motion at the
// step's end, which the next step asks for in any case: where that is another than the one it went by, the step is taken
// half as long again, past the crossing. Where that ends on another motion too, the way itself has changed, and the step
// stays as it was. No stop is jumped by it: the shorter step's end may stand, so the longer one goes on by half a step from a
// place that was tested, and is tested at its own end; refused there, it closes on the stop as any step does (see
// pushAsFarAs), and the push ends at it.
function pushPastCrossing(kin: Kinematics, body: number, grab: Vector3, going: Going, step: number, allowed: () => boolean, aim?: number, hint?: number, closing?: Arrival) {
  // (A push that arrives at its end over several frames is on its way still, see Arrival. The longer step is taken in one.)
  if (closing?.at) return pushAsFarAs(kin, body, grab, going.dir, step, allowed, hint, closing);
  const by = going.motion;
  const [before, dir] = [kin.snapshot(), going.dir.clone()];
  const pushed = pushAsFarAs(kin, body, grab, going.dir, step, allowed, hint, closing);
  const same = () => {
    const g = grab.clone().applyMatrix4(kin.poses[body]);
    const next = onJoint(kin, body, g, aim);
    going.asked = { state: kin.snapshot(), for: askedFor(kin, body, aim), drag: kin.drag, g, next };
    if (!next || !by || by.length !== next.motion.length) return true;
    return Math.abs(dot(next.motion, by)) >= SAME_WAY * Math.hypot(...next.motion) * Math.hypot(...by) || Math.abs(next.way.dot(going.dir)) >= SAME_WAY;
  };
  if (!by || pushed.how !== 'moved' || closing?.at || same()) return pushed;
  const [there, turned] = [kin.snapshot(), going.dir.clone()];
  kin.restore(before);
  going.dir.copy(dir);
  const longer = pushAsFarAs(kin, body, grab, going.dir, 1.5 * step, allowed, hint);
  if (longer.went > 0 && same()) return longer;
  kin.restore(there);
  going.dir.copy(turned);
  return pushed;
}
const SAME_WAY = 0.98; // the cosine between two motions, or two ways of the point, from which they count as one

// How far from a part's middle a card row's push may grab it instead (LDU), as the check's GRAB.
export const PUSH_GRAB = 10;

// Where a Mechanisms card row that pushes its control grabs it, where the part's middle is no
// place to push it from: a wheel's middle is on the axle it spins on, and no push there turns it
// (the 42037's function 2, one rear wheel turned with the car lifted: Play started a push that
// went nowhere, 18 December 2026). As the check grabs a pushed control (grabOf in
// scripts/check-functions.ts): of the six points PUSH_GRAB from the middle along the part's own
// axes (`axes`, unit vectors as the part now stands), the one that goes fastest as the part's own
// joint turns, and the way the joint carries it. Null where the middle itself goes at least a
// tenth as fast as that point (it is grabbed by its middle, as before), where the joint can't
// turn, or where it moves none of the points. `middle` and the grab are in the model's
// coordinates, where the part now is.
export function grabOffAxle(kin: Kinematics, body: number, middle: Vector3, axes: Vector3[]): { grab: Vector3; dir: Vector3 } | null {
  const best = fastestPoint(kin, body, pointsRound(middle, axes));
  if (!best || kin.pointVelocity(best.motion, body, middle).length() >= 0.1 * best.speed) return null;
  return { grab: best.grab, dir: best.dir };
}

// The same row's grab where no push from the part's middle moves it: just as the check has it, of the
// part's own origin and the six points round it. The 42111's axle (p0 92910, function 6) has a ball on
// its end: its box's middle lies 49 LDU from the ball's centre, where every push was stuck, and
// pushed 10 LDU from that centre the axle swings.
export function grabRoundOrigin(kin: Kinematics, body: number, origin: Vector3, axes: Vector3[]): { grab: Vector3; dir: Vector3 } | null {
  return fastestPoint(kin, body, [origin, ...pointsRound(origin, axes)]);
}

// The six points PUSH_GRAB from `point` along the axes, each way.
function pointsRound(point: Vector3, axes: Vector3[]): Vector3[] {
  return axes.flatMap((axis) => [1, -1].map((way) => point.clone().addScaledVector(axis, way * PUSH_GRAB)));
}

// The point that goes fastest as the body's own joint turns, how fast and which way, and that motion.
// Null where the joint can't turn, or moves none of the points.
function fastestPoint(kin: Kinematics, body: number, points: Vector3[]) {
  const joint = kin.parentLink(body)?.joint;
  const motion = joint === undefined ? null : kin.jointMotion(joint, false);
  if (!motion) return null;
  let grab: Vector3 | null = null;
  let fastest = new Vector3();
  for (const point of points) {
    const v = kin.pointVelocity(motion, body, point);
    if (v.length() > Math.max(fastest.length(), 1e-6) + 1e-9) [grab, fastest] = [point, v];
  }
  return grab && { grab, speed: fastest.length(), dir: fastest.normalize(), motion };
}

// The slide a part on no joint of its own goes along: its body's one slide, where hinges are its only
// other joints. -1 if it has none. The check pushes such a control along its slide (slideOf in
// scripts/check-functions.ts), and so does the sweep (handWays in scripts/drags/sweep.ts).
export function ownSlide(kin: Kinematics, body: number): number {
  if (kin.frames.includes(body) || kin.parentLink(body)) return -1;
  const own = kin.mech.joints.flatMap((j, k) => (j.bodyA === body || j.bodyB === body ? [k] : []));
  const slides = own.filter((k) => kin.mech.joints[k].kind === 'slide');
  return slides.length === 1 && own.every((k) => k === slides[0] || kin.mech.joints[k].kind === 'revolute') ? slides[0] : -1;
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
    const way = dir.toArray().map((x) => x * step);
    const gives = !noWayHere(kin, body, way);
    const stands = pushMayStand(kin, body, allowed);
    const how = pushStepCounted(kin, body, grab, dir, step, () => stands(gives));
    if (how === 'blocked' && gives) noteNoWay(kin, body, way);
    return how;
  } finally {
    if (typeof process !== 'undefined' && process.env?.KINEBRICK_FREE_COUNT === '1') kin.countFree(at());
  }
}

function pushStepCounted(kin: Kinematics, body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean): 'moved' | 'stuck' | 'blocked' {
  const before = kin.snapshot();
  const way = dir.clone();
  try {
    // Each end of a slide's travel is one-sided for the step (decisions 517 and 518).
    const how = kin.pushStepHoldingEnds(body, (ok) => pushStepWhole(kin, body, grab, dir, step, ok), allowed, (h) => h === 'moved');
    if (how !== 'moved') return how;
    if (!kin.openPastLock()) {
      kin.notePush(before);
      return how;
    }
    kin.restore(before);
    dir.copy(way);
    return 'stuck';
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
  const all = kin.freeStill(own.length ? own : free);
  const choose = (moving: number[][]) => {
    const speeds = moving.map((m) => kin.pointVelocity(m, body, g));
    const amounts = moving.length ? leastSquares(speeds, dir) : null;
    if (!amounts) return null;
    const move = new Vector3();
    amounts.forEach((a, i) => move.addScaledVector(speeds[i], a));
    return { moving, amounts, move, shown: move.toArray() };
  };
  const way = dir.toArray();
  const rolled = rollStraight(kin, body, g, all, choose, way, way, (v) => v.toArray());
  // 'there' here is a push that goes more up or down than along the way the model rolls: that is no roll.
  const chosen = rolled && rolled !== 'there' ? rolled : choose(all);
  // Nowhere to go, or only well off the way it was going.
  if (!chosen || chosen.move.length() < 1e-6 || !goesNear(chosen.shown, way)) {
    if (TRACE) tracePushStuck(kin, body, g, dir, all);
    return 'stuck';
  }
  const { moving: motions, amounts, move } = chosen;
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

// THE ROLL RULE, for every push of the body a model stands on: the check's and a part kept moving
// (pushStep), and the viewer's drag (freePushStep in interaction.ts). It rolls without turning about the
// upright where that goes the push's way, and turns only where it is pushed well aside.
//
// `all`: the motions; `choose`: how the push mixes a list of them, with what the point then goes, as the
// push sees it (`shown`: on screen for a drag, `seen` of a velocity); `target`: what is left to go;
// `heading`: where the push is going. Returns
// - the mix of the ways that don't turn the body, where the push is heading within ALONG_MOST of the way it
//   rolls, or where they bring the point within 60 degrees of `target`;
// - 'there' where it is heading so and nothing is left to go along that way: what is left lies aside, and
//   turning to reach it swung a model whose grabbed point trails right round, on wheels as on tracks (a
//   pointer 2 LDU in 100 aside turned the 8204 by 168 degrees in 300 LDU, and the 856 by 178). On a floor
//   its grip holds it: a solid axle that turns drags one wheel on and the other back, a track twists;
// - null, else: the push takes any motion. The 42100's two tracks run free of each other, and pushed to the
//   side it turns.
export function rollStraight<T extends { moving: number[][]; shown: number[] }>(kin: Kinematics, body: number, g: Vector3, all: number[][], choose: (motions: number[][]) => T | null, target: number[], heading: number[], seen: (v: Vector3) => number[]): T | 'there' | null {
  if (all.length < 2 || body !== kin.standingBody(0) || kin.contactTreads.length === 0) return null;
  const straight = choose(mixes(all, nullSpace([all.map((m) => m[6 * body + 1])], all.length)));
  if (!straight) return null;
  // The way it rolls, whatever is left to go along it.
  // Over the ground: a body that can tip too rises with some of its motions.
  const way = straight.moving.map((m) => kin.pointVelocity(m, body, g).setY(0)).reduce((a, b) => (b.length() > a.length() ? b : a));
  if (goesAlong(way, heading, seen)) {
    const s = seen(way);
    return Math.abs(dot(s, target)) < 0.5 * Math.hypot(...s) ? 'there' : straight;
  }
  return Math.hypot(...straight.shown) > 1e-6 && goesNear(straight.shown, target) ? straight : null;
}

// Whether `shown` goes within 60 degrees of `target`.
export function goesNear(shown: number[], target: number[]): boolean {
  const along = dot(shown, target);
  return along > 0 && along >= 0.5 * Math.hypot(...shown) * Math.hypot(...target);
}

const dot = (u: number[], v: number[]) => u.reduce((sum, x, k) => sum + x * v[k], 0);

// How far off the way a model rolls the pointer may be going for a push of it to roll it only: 30 degrees.
const ALONG_MOST = Math.cos(Math.PI / 6);

// Whether `h`, a push's heading as it is seen (on screen for a drag), goes along `way` (a velocity over the
// ground), one way or the other, within ALONG_MOST as the ground lies, not as the screen shows it: it is taken
// apart into the way and the level way square to it, each as it is seen. Seen so flat that the two are one
// line on screen: no.
function goesAlong(way: Vector3, h: number[], seen: (v: Vector3) => number[]): boolean {
  if (way.length() < 1e-9) return false;
  const along = way.clone().normalize();
  const a = seen(along);
  const b = seen(new Vector3(-along.z, 0, along.x));
  const [aa, ab, bb, ah, bh] = [dot(a, a), dot(a, b), dot(b, b), dot(a, h), dot(b, h)];
  const det = aa * bb - ab * ab;
  if (det < 1e-4 * aa * bb || det <= 0) return false;
  const x = (bb * ah - ab * bh) / det;
  const y = (aa * bh - ab * ah) / det;
  return Math.abs(x) >= ALONG_MOST * Math.hypot(x, y) && Math.hypot(x, y) > 0;
}

// The amounts a_i that make  Σ a_i · columns_i  as close as possible to `target`, slightly
// damped so a motion that barely shows on screen doesn't get a huge amount. `relative`: damped by
// a thousandth of the largest column's square where that is less than a thousandth outright, for the push's longer
// steps (see PUSH_STEP_MOST in interaction.ts) and those of 1 LDU that one motion or the body the model stands on takes (see freePushStep), which a cap on the step's length bounds: a motion
// of a model with a large drive train moves the grabbed point little for its size (the 42129's roll
// moved the point 0.002 px on the screen a unit), and damped outright each step closed a quarter
// of a pixel of a 59 px gap. Never more than a thousandth outright, so that on a model of a usual
// size (a column of 20 px a unit, damped by its square 400 times as much) the push mixes its
// motions as its 1 LDU steps do.
export function leastSquares(columns: (Vector2 | Vector3)[], target: Vector2 | Vector3, relative = false): number[] | null {
  const dot = (u: Vector2 | Vector3, v: Vector2 | Vector3) => u.toArray().reduce((sum: number, x: number, i: number) => sum + x * v.toArray()[i], 0);
  const k = columns.length;
  const a: number[][] = [];
  const b: number[] = [];
  const damping = relative ? Math.min(1e-3, 1e-3 * Math.max(...columns.map((c) => dot(c, c)))) : 1e-3;
  for (let i = 0; i < k; i++) {
    a.push([]);
    for (let j = 0; j < k; j++) a[i].push(dot(columns[i], columns[j]) + (i === j ? damping : 0));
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

// ---------------------------------------------------------------------------
// A push as far as a slide's end

// The most tries at one stop to bring a slide to its end (see stepToEnd), and how near the end a slide rests
// on it (LDU; Kinematics.pushStepHoldingEnds holds one that near).
export const END_TRIES = 4;
const RESTS_AT_END = 0.01;
// The shortest step worth taking (a share of a step).
const LEAST_SHARE = 0.002;

// Before a step: how far along each slide with an end to its travel stands, by joint, and where the body the
// model stands on is.
export interface BeforeStep {
  slides: number[];
  stands: number[];
}
export function beforeStep(kin: Kinematics): BeforeStep {
  return { slides: kin.mech.joints.map((j, i) => (j.kind === 'slide' && j.range && j.sliding ? kin.slideOffset(i) : 0)), stands: kin.poses[kin.standingBody(0)].toArray() };
}

// The share of the step just tried, from `before`, that brings the first slide it took past an end of its travel
// exactly to that end. Null if it took none past, but for one that rested at its end already; and null for a step that
// moves the whole model, by the body it stands on: the 42077 pushed by its chassis then went on down onto its shock
// absorbers, 27 LDU, and stuck on the way back 18 LDU from home. Null too where a shock absorber is what ends the step:
// that is an end the hand feels, not play to take up. Brought to it, the 8110's axle (p951) went on sideways, and as
// the springs came back and that did not, it ended 19 LDU from home, another part 82. With `atSpring`, only where one
// ends it: a push goes to that end, and no further (see pushAsFarAs).
export function shareToEnd(kin: Kinematics, before: BeforeStep, atSpring = false): number | null {
  let share: number | null = null;
  let sprung = false;
  const stands = kin.poses[kin.standingBody(0)].elements;
  if (before.stands.some((x, k) => Math.abs(stands[k] - x) > (k < 12 ? 1e-5 : 1e-3))) return null;
  kin.mech.joints.forEach((j, i) => {
    if (j.kind !== 'slide' || !j.range || !j.sliding) return;
    const went = kin.slideOffset(i) - before.slides[i];
    if (Math.abs(went) < 1e-9) return;
    const room = (went > 0 ? j.range[1] : j.range[0]) - before.slides[i];
    if (Math.abs(room) < RESTS_AT_END || (went - room) * Math.sign(went) <= 0) return;
    share = Math.min(share ?? 1, Math.max(0, room / went));
    sprung ||= j.spring !== undefined;
  });
  return sprung === atSpring ? share : null;
}

// A push's step that an end of a slide's travel refused, taken again as long as brings the slide to that end: it
// rests there then, and the next step holds it (Kinematics.pushStepHoldingEnds holds only one that rests at its
// end), where the whole step was refused for ever with the slide less than a step off (the 8855's stick, whose
// axle has 1 LDU of play in its bush). `share` is shareToEnd of the refused step; `take` takes a step of the
// given share, and gives null where it stood, else the share of it that would reach an end (0: refused for another
// reason). At most END_TRIES tries, as a slide in a linkage doesn't move in step with the push; after them the push stops, as before.
export function stepToEnd(share: number, take: (share: number) => number | null): boolean {
  const tries = triesToEnd(share, take);
  for (;;) {
    const { done, value } = tries.next();
    if (done) return value;
  }
}

// The same, stopping before each try (see Arrival).
function* triesToEnd(share: number, take: (share: number) => number | null): Generator<void, boolean> {
  let length = share;
  for (let tries = 0; tries < END_TRIES && length > LEAST_SHARE; tries++) {
    yield;
    const left = take(length);
    if (left === null) return true;
    length *= left;
  }
  return false;
}

// A push's first arrival at an end over several frames: where it goes on (`at`, null when it is not arriving at one), and
// whether this frame has time for another try (`more`, asked before each but the first). Within one frame it took 0.4 to
// 1.7 s on an iMac (the 42063's fork, the 42110's latch, 31 December 2026): about ten tries of a step, each looking for a
// way past what it met. The tries are the same however many frames they take, so the end is too.
export interface Arrival {
  at: ArrivalTries | null;
  more: () => boolean;
}
// `went`: how far it has gone in them; `allowed`: the test of the frame it now is.
interface ArrivalTries {
  tries: Generator<void, 'moved' | 'stuck' | 'blocked'>;
  went: number;
  allowed: () => boolean;
}

// A push's step that ends where something stops it, not up to a whole step short of it (step 2 of the stepping join,
// decision 772): the step whole where it may stand; refused by the end of a slide's travel, as far as that end, from
// which the next step goes on with the slide held (see stepToEnd), but for a shock absorber's end, where the push ends
// too; refused otherwise, closed on by halves, each half the last whether it stood or not, so that the point never goes
// past the step that was refused. Halved and then gone on with in small steps, a push went on past its stop another way
// (the 8002's back leg by 0.15 rad).
// `hint`: how far into this step such a push ended before, where it was stopped there (a part that Play pushes to and
// fro stops at the same place each round). It is tried first, and is the end again where it may stand there and no least
// step further, or not there but a least step short of it: two tries in place of seven halves. The 42110 Land Rover
// Defender's latch comes to an end every quarter of a second, and its halves took 0.1 to 0.2 s each time, for the
// same two contacts: 8 frames a second (gate 764). Else the halves look for the end as they did.
// `closing`: the tries over as many calls as they take, for a push that has a frame's time and no more (see Arrival).
// Returns how far the point was pushed, and how it ended: 'moved' where the next step may go on.
export function pushAsFarAs(kin: Kinematics, body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean, hint?: number, closing?: Arrival): { how: 'moved' | 'stuck' | 'blocked'; went: number } {
  let run = closing?.at;
  if (run) run.allowed = allowed;
  else {
    const begun = { went: 0, allowed } as ArrivalTries;
    begun.tries = triesOfPush(kin, body, grab, dir, step, hint, begun);
    run = begun;
  }
  if (closing) closing.at = null;
  const before = run.went;
  for (;;) {
    const { done, value } = run.tries.next();
    if (done) return { how: value, went: run.went - before };
    if (closing && !closing.more()) {
      closing.at = run;
      return { how: 'moved', went: run.went - before };
    }
  }
}

// The tries of pushAsFarAs, stopping before each but the first.
function* triesOfPush(kin: Kinematics, body: number, grab: Vector3, dir: Vector3, step: number, hint: number | undefined, run: ArrivalTries): Generator<void, 'moved' | 'stuck' | 'blocked'> {
  const before = beforeStep(kin);
  // The share of the step refused last that brings a slide to its end, a shock absorber's or another's.
  let toEnd = 0;
  let toSpring = 0;
  const take = (length: number) => {
    [toEnd, toSpring] = [0, 0];
    return pushStep(kin, body, grab, dir, length, () => {
      if (run.allowed()) return true;
      if (kin.atLimit() !== null) [toEnd, toSpring] = [shareToEnd(kin, before) ?? 0, shareToEnd(kin, before, true) ?? 0];
      return false;
    });
  };
  const how = take(step);
  if (how === 'moved') run.went = step;
  if (how !== 'blocked') return how;
  const atSpring = toSpring > 0;
  const there = yield* triesToEnd(atSpring ? toSpring : toEnd, (share) => {
    if (take(share * step) !== 'moved') return atSpring ? toSpring : toEnd;
    run.went = share * step;
    return null;
  });
  if (there) return atSpring ? 'blocked' : 'moved';
  if (hint !== undefined && hint > -LEAST_SLIDE_STEP && hint < step) {
    const least = LEAST_SLIDE_STEP;
    yield;
    if (hint < least || take(hint) === 'moved') {
      run.went = hint < least ? 0 : hint;
      yield;
      if (take(least) !== 'moved') return how;
      run.went += least;
    } else {
      yield;
      if (hint < 2 * least || take(hint - least) === 'moved') {
        run.went = hint < 2 * least ? 0 : hint - least;
        return how;
      }
    }
  }
  for (let half = step / 2; 2 * half > LEAST_SLIDE_STEP * (1 + 1e-6); half /= 2) {
    if (run.went + half >= step) continue;
    yield;
    if (take(half) === 'moved') run.went += half;
  }
  return how;
}
