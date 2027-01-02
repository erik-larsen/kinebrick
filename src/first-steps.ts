// A function's first steps, done in the viewer as a user does them (decisions 279, 623 and 709): the
// sweep (scripts/drags/sweep.ts, through window.kinebrick.firstSteps) and the Mechanisms card's Play
// (decision 699's stage 2) both use these, so that the two do them alike. Moved here from the sweep
// unchanged. `k` is the viewer as window.kinebrick gives it (mech, kin, setup, interaction,
// matrices, placeToward, catchOf, catchShiftsNow, catchesOff).
// Each is written as steps (a generator, see src/pieces.ts) that pause between pieces of a turn or
// a slide: the sweep runs them straight through and whole (`slice` Infinity, the functions below
// without "Steps"), the card a frame apart in pieces of `slice` radians (see runInFrames in main.ts).

import { Matrix4, Vector3 } from 'three';
import { type Mechanism, motorOutput } from './mechanism.ts';
import { runSteps, turnFar } from './pieces.ts';
import { slideSteps, staysWhereSlid } from './slide.ts';
import { otherWayRound, wayOf } from './way-as-built.ts';
import { stepsWithCleanUp, withCleanUp } from './page-errors.ts';

// What a first step came to. `went` of `asked`: LDU for a slide, radians for a turn, both from the place in the
// model as loaded; for a ring set to a click-in place, 1 of 1 where it stands there and 0 where not. `met`: the
// two parts that stopped it (one part twice: the ground), if any. `shifted`: the driving rings that the catches
// this step's lever turns have put in another place than as loaded.
export interface StepWent {
  went: number;
  asked: number;
  met: [number, number] | null;
  shifted: number[];
}

// Whether a first step stopped short, by the check's own measure (firstShort in scripts/check-functions.ts):
// under 0.9 of its figure in the set's list. A lever that stopped at its catch with the catch's ring shifted
// did what it is for (decision 264: the 42082's p3557, 0.51 of 0.6 rad, shifts the ring p2495).
export const STEP_LEAST = 0.9;
export const stoppedShort = (step: StepWent): boolean => step.went < STEP_LEAST * step.asked && !step.shifted.length;

// The viewer's test of what stops a step (setup.blockedBy), and the last pair it gave.
function watchedStops(k: any): { allowed: () => boolean; met: () => [number, number] | null } {
  let met: [number, number] | null = null;
  const allowed = () => {
    const hit = k.setup.blockedBy();
    if (hit) met = hit;
    return hit === null;
  };
  return { allowed, met: () => met };
}

// A slide on the part's axle (decision 279, item 4): Shift pressed on the part asks for the slide
// (setup.slideOnAxle; a list's step may pull a pin too, which Shift does not), then a drag along it, which
// pushes its slide joint, `by` LDU along the part's own axis that runs along the slide, a step at a time with
// the viewer's collision stop, as the check slides it (slideSteps in slide.ts, for both); the drag's end reads
// the model where it now is (afterSlide). How far it went, or null if it can't slide.
// A part that is to stay where it now stands, for the function's `controls`, is read there no longer asked
// to slide (see staysWhereSlid), as in the check.
export function slideFirst(k: any, part: number, by: number, controls: number[] = []): number | null {
  return runSteps(slideFirstSteps(k, part, by, controls))?.went ?? null;
}

// The longest step of a slide with nothing in its way, in LDU: a plate's height, as a drag's longest push
// step (PUSH_STEP_MOST in interaction.ts), so that no part passes through another between two collision
// tests. Only a straight slide takes one: a push that moves other parts with it goes on a curve (the 8270's
// p90, 0.006 LDU off in 2), which steps of 1 follow as before, and a longer step ends elsewhere.
const SLIDE_STEP_MOST = 8;

// slideFirst, with a pause after each of its steps. Where the part comes out of a hole on the way, the model is
// read where it now is (setup.slidOut) and the slide goes on: the booklet's page 438 of the 42114 pulls the
// axle p2956 right out, 80 LDU through four holes, and stopped at the first one's end, 40 LDU out, it stood in
// the way of the grille.
export function* slideFirstSteps(k: any, part: number, by: number, controls: number[]): Generator<void, StepWent | null> {
  if (!k.setup.slideOnAxle?.(part, true)) return null;
  const place = (i: number) => {
    const m = k.matrices()[i];
    return { position: new Vector3().setFromMatrixPosition(m), axes: [0, 1, 2].map((c) => new Vector3().setFromMatrixColumn(m, c).normalize()) };
  };
  const stops = watchedStops(k);
  const { went, halt } = yield* slideSteps(() => ({ kin: k.kin, mech: k.mech, place }), () => k.setup.slidOut(), part, by, stops.allowed, {
    longest: SLIDE_STEP_MOST,
    long: (on) => (k.setup.longStep = on),
  });
  if (halt === 'no slide') return null;
  k.setup.onDragEnded(false, staysWhereSlid(k.mech, part, controls) ? part : -1);
  return { went, asked: Math.abs(by), met: halt === 'met' ? stops.met() : null, shifted: [] };
}

// The body a part is worked by: its own, or where a friction pin that was freed holds it fast again,
// the one it moves with (see Kinematics.whole).
const bodyAt = (k: any, part: number): number => k.kin.whole(k.mech.bodyOf[part]);

// A row's held parts, frozen again just before its motor starts (`start`), and what `start` gives.
// They are frozen as the row is prepared, and stay so where the mechanism is then read afresh (see
// keepFrozen in kept-over.ts), but for one: a part on a pin that only the row before had freed. That
// pin holds again after the part was frozen, which lets the part go; where this row's Play frees the
// pin once more, the part would be loose as the motor starts. Not a part that a pin still holds fast
// to another body: the pin holds it, and frozen as one with the frame it would hold the whole model.
// By part, since the bodies are numbered afresh. `frozen` is the card's own list of what it froze, to
// let go later.
export function startHeld<T>(k: any, held: number[], frozen: number[], start: () => T): T {
  for (const part of held) {
    const body = k.mech.bodyOf[part];
    if (bodyAt(k, part) !== body || k.kin.isFrozen(body)) continue;
    k.kin.toggleFreeze(body);
    if (!frozen.includes(part)) frozen.push(part);
  }
  return start();
}

// Whether a control has no joint of its own as read and is not a driving ring: friction pins hold
// it (the 42000's catch p246, held by its lever's pins), and a user presses Shift on it first.
export function heldByPins(k: any, part: number): boolean {
  return !k.setup.slideOf?.(part) && !k.kin.parentLink(bodyAt(k, part));
}

// The body a first step turned on `part` works: its own, or for a motor named as the step's control,
// its output (the axle that turns in it), as the check works it (its worked()). The sweep measures
// the step on this body's joint too, so that it and the card agree (the 42114's p602).
export function stepBody(k: any, part: number): number {
  return k.mech.roles[part] === 'motor' ? motorOutput(k.mech, part) : bodyAt(k, part);
}

// How far a joint has turned since the model was loaded: its angle, and what it turned before the
// mechanism was read afresh from where the parts stood, where its angle starts at 0 again (the 952's
// hitch lever, lowered on to its power take-off; see turned-before.ts).
const turnsOf = (k: any, joint: number): number => k.kin.jointAngles[joint] + (k.turnsBefore?.(joint) ?? 0);

// How far a first step's control stands from its place in the model as loaded: a driving ring, in
// LDU along its slide; any other part, in radians of the joint the step turns (see stepBody and
// turnsOf). 0 where it has neither. A step is counted from the place as loaded, so a control that an earlier row or a hand
// left over goes to the row's place and not past it; a step of 0 brings it back.
export function stepOffset(k: any, part: number): number {
  const slide = k.setup.slideOf?.(part);
  if (slide) return slide.position - (slide.built ?? slide.position);
  const link = k.kin.parentLink(stepBody(k, part));
  return link ? turnsOf(k, link.joint) : 0;
}

// An angle counted the way a part's joint turns as built, told as the joint runs now; and the other way about, since
// the way is either the same or turned round (see way-as-built.ts).
export function fromAsBuilt(k: any, part: number, angle: number): number {
  const body = stepBody(k, part);
  const link = k.kin.parentLink(body);
  if (!link || !k.wayAsBuilt) return angle;
  const now = wayOf(k.mech, link.joint, body, k.kin.poses[k.mech.joints[link.joint].bodyA], k.matrices()[part]);
  return otherWayRound(k.wayAsBuilt(part), now) ? -angle : angle;
}

// Where a turned control stands, counted as a list counts its steps.
export const standsAsBuilt = (k: any, part: number): number => fromAsBuilt(k, part, stepOffset(k, part));

// How near its angle as loaded a turned control counts as back there, in radians (about a degree).
export const BACK_TURN = 0.02;

// How near its click-in place as loaded a ring or a shifted shaft counts as back there, in LDU. The play
// between the parts leaves it a hair off: the 956's gear lever, put back after its row had played, stood 0.001 to 0.004
// off, and with a millionth allowed here every other row then said that it "cannot go back to its place".
export const BACK_RING = 0.1;

// Whether a control that a row had set stands again where it was loaded.
export const isBack = (k: any, part: number): boolean => Math.abs(stepOffset(k, part)) <= (k.setup.slideOf?.(part) ? BACK_RING : BACK_TURN);

// How far short of its distance a first step's slide may end, in LDU, where something in its way
// stopped it: further short, the part stands in no place the row can work from, so the row says so
// and does not start.
export const SLIDE_SHORT = 1;

// Whether a control's body, turned as it now stands, can go `by` LDU along the axle it turns on (`joint`)
// with nothing in its way: placed at each LDU of the way and tested, nothing else moving.
export function* slidesAsTurned(k: any, part: number, by: number, joint: number, slice: number): Generator<void, boolean> {
  const collisions = k.collisions?.();
  if (!collisions) return false;
  const body = bodyAt(k, part);
  const now: Matrix4[] = k.matrices();
  const { from, to, bodyA } = k.mech.joints[joint];
  const axis = to.clone().sub(from).transformDirection(k.kin.poses[bodyA]);
  // Along the part's own axis, as slideFirstSteps goes.
  const own = [0, 1, 2].map((c) => new Vector3().setFromMatrixColumn(now[part], c).normalize());
  const along = own.reduce((best, v) => (Math.abs(v.dot(axis)) > Math.abs(best.dot(axis)) ? v : best));
  const moves = k.mech.bodyOf.map((b: number) => k.kin.whole(b) === body);
  for (let went = 0; went < Math.abs(by); ) {
    went = Math.min(went + 1, Math.abs(by));
    const move = new Matrix4().makeTranslation(along.clone().multiplyScalar(Math.sign(by) * went));
    if (collisions.check(now.map((m, i) => (moves[i] ? move.clone().multiply(m) : m)))) return false;
    if (slice < Infinity) yield;
  }
  return true;
}

// What must come before a control is slid `by` LDU along its axle, or put back from a slide: its body
// turned back to its angle as loaded, whatever turned it (a row's first step, a row's motor, a hand),
// where something bars its way as it stands (with no `by`: always). A stick in a gate goes across only
// upright: tilted by the row before, the 42082's gate knob went 2 of its 40 LDU, and the 42042's sticks
// stopped in the middle (22 December 2026). A knob that goes as it stands is not turned back: what a
// row's motor moved stays where it is (Erik, 18 December 2026), and the 8837's knob, turned back 100
// degrees before it was pushed down, slewed the upper body back 33 (23 December 2026). Whole turns are
// left (a shaft that has spun). Where it can't turn back, the slide after it shows whether that matters.
export function* uprightSteps(k: any, part: number, slice: number, by?: number): Generator<void, void> {
  const upright = turnToUpright(k, part);
  if (upright === null) return;
  if (by !== undefined && (yield* slidesAsTurned(k, part, by, k.kin.parentLink(bodyAt(k, part)).joint, slice))) return;
  yield* shiftOrTurnFirstSteps(k, part, upright, null, slice, false);
}

// The angle a part's body must be turned to for that, or null where it stands so, or has no turn.
export function turnToUpright(k: any, part: number): number | null {
  const link = k.kin.parentLink(bodyAt(k, part));
  if (!link || k.mech.joints[link.joint].kind !== 'revolute') return null;
  const angle = turnsOf(k, link.joint);
  const upright = 2 * Math.PI * Math.round(angle / (2 * Math.PI));
  return Math.abs(angle - upright) > BACK_TURN ? upright : null;
}

// How far apart, in LDU, the holes may stand that a slid part goes back into: with the 8270's legs left so that
// they stood 0.18 apart every other row still went, and with 0.6 one did not.
const HOLES_APART = 0.1;

// How far apart the holes stand that a part slid out of goes back into: the most that any joint it has in the
// model as loaded (`loaded`) would stand open with the part put back where it now hangs, a turn out of line
// counted at a stud away. A hole whose part has moved without its body's pose is passed over, as its place cannot be
// told from here: a wheel on the pin, and, once the model was read where it stood (readWhereItIs in main.ts), every
// part that had moved by then.
export const holesApart = (k: any, loaded: Mechanism, part: number): number => worstHole(k, loaded, part).apart;
function worstHole(k: any, loaded: Mechanism, part: number): { apart: number; mate: number } {
  const now: Matrix4[] = k.matrices();
  const built = (i: number): Matrix4 => k.parts[i].matrix;
  const goesBack: Matrix4 = k.kin.poses[k.mech.bodyOf[part]];
  // Where a part's body now is, unless the part has slid itself (the 8270's wheels, on the pins).
  const poseOf = (p: number): Matrix4 | null => {
    const pose: Matrix4 = k.kin.poses[k.mech.bodyOf[p]];
    return pose.clone().multiply(built(p)).elements.every((x, e) => Math.abs(x - now[p].elements[e]) < 1e-3) ? pose : null;
  };
  const apart = (pose: Matrix4, from: Vector3, to: Vector3, along: boolean): number => {
    const [a, b] = [from, to].map((v) => v.clone().applyMatrix4(goesBack));
    const [c, d] = [from, to].map((v) => v.clone().applyMatrix4(pose));
    const axis = b.sub(a).normalize();
    const turned = 20 * d.sub(c).normalize().sub(axis).length();
    const off = c.sub(a);
    if (along) off.addScaledVector(axis, -off.dot(axis));
    return Math.max(off.length(), turned);
  };
  const own = loaded.bodyOf[part];
  // The parts of another body that its own body's parts sit in: each by itself, as what was one body as loaded may
  // have come apart once the part was out.
  const mates = (body: number): number[] => [...new Set(loaded.connections.flatMap(({ male, female }) =>
    loaded.bodyOf[male] === own && loaded.bodyOf[female] === body ? [female] : loaded.bodyOf[female] === own && loaded.bodyOf[male] === body ? [male] : []))];
  let worst = { apart: 0, mate: -1 };
  const see = (mate: number, by: number) => void (by > worst.apart && (worst = { apart: by, mate }));
  for (const j of loaded.joints) {
    if (j.bodyA !== own && j.bodyB !== own) continue;
    for (const mate of mates(j.bodyA === own ? j.bodyB : j.bodyA)) {
      const pose = poseOf(mate);
      if (pose) see(mate, j.kind === 'ball' ? j.from.clone().applyMatrix4(goesBack).distanceTo(j.from.clone().applyMatrix4(pose)) : apart(pose, j.from, j.to, j.kind === 'slide'));
    }
  }
  // And what it was fast to.
  for (const c of loaded.connections) {
    const other = c.male === part ? c.female : c.female === part ? c.male : -1;
    if (other < 0 || loaded.bodyOf[other] !== own) continue;
    const pose = poseOf(other);
    if (!pose) continue;
    const [here, there] = [goesBack, pose].map((m) => m.clone().multiply(built(part)));
    see(other, Math.max(...here.elements.map((x, e) => Math.abs(x - there.elements[e]) * (e >= 12 ? 1 : 20))));
  }
  return worst;
}

// Play on another row puts back what the earlier row's first steps set. Where a step cannot go home because of what that
// row's own controls (`worked`) moved, they are turned back first, with the parts the row holds (`held`) held, and only
// then: everything else that a motor moved stays where it is. The two ways in which a control is in the way follow: the
// holes of a part that a step slid stand out of line (holesInLineSteps), or a turned step meets a part that the control
// moved (goesHomeSteps). Each returns null where the step can go home, or has gone, else where it is kept, in words for
// the row's note.

// The parts a row holds, held: returns what lets go of those that were not held before.
function holdThese(k: any, held: number[]): () => void {
  const frozen = (p: number) => k.kin.isFrozen(bodyAt(k, p));
  const holds = held.filter((p) => !frozen(p));
  for (const p of holds) if (!frozen(p)) k.kin.toggleFreeze(bodyAt(k, p));
  return () => {
    for (const p of holds) if (frozen(p)) k.kin.toggleFreeze(bodyAt(k, p));
  };
}

// The control turned to its place as loaded: `rounds`, to the nearest whole turn, or where that is barred the next the
// other way (a leg of the 8270 more than half a turn out); else all the way it went.
function* controlHomeSteps(k: any, control: number, held: number[], rounds: boolean, slice: number): Generator<void, void> {
  const link = k.kin.parentLink(stepBody(k, control));
  if (!link || k.mech.joints[link.joint].kind !== 'revolute') return;
  const letGo = holdThese(k, held);
  yield* stepsWithCleanUp(function* () {
    // Counted as built, as the end of the first try may read the mechanism afresh (see goesHomeSteps).
    const stands = () => {
      const now = k.kin.parentLink(stepBody(k, control));
      return now ? fromAsBuilt(k, control, turnsOf(k, now.joint)) : 0;
    };
    const turns = stands() / (2 * Math.PI);
    const nearest = Math.round(turns);
    for (const target of rounds ? [nearest, nearest > turns ? nearest - 1 : nearest + 1] : [0]) {
      yield* shiftOrTurnFirstSteps(k, control, 2 * Math.PI * target, null, slice);
      if (Math.abs(stands() - 2 * Math.PI * target) <= BACK_TURN) break;
    }
  }, letGo);
}

// The same for the eye, not a trial: noted in k.turnedHome, by which the test of the pairs of rows (scripts/drags) tells
// a control that the page turned home from one that went there by a fault. The note holds what the putting back before
// the row now playing turned home, and nothing older: see forgetTurnedHome.
function* turnHomeSteps(k: any, control: number, held: number[], rounds: boolean, slice: number): Generator<void, void> {
  k.turnedHome.add(control);
  yield* controlHomeSteps(k, control, held, rounds, slice);
}

// Empties that note, and that of the room made (see makesRoomSteps): called as the putting back for another row begins, and at Reset. (A model is loaded with an empty one.)
export function forgetTurnedHome(k: any) {
  k.turnedHome.clear();
  k.madeRoom?.clear();
}

// What must come before a part that a step slid goes back into its holes: they must stand in line again. Where
// they do not, the row's own controls that the part held as loaded are turned back. The 8270's four lock pins (function
// 5) went back in beside legs that the row had turned, which tied each leg to the chassis where it stood: every other
// row but the slewing then stopped at once, "it's jammed" (gate 763's pairs, 29 December 2026). What moved a control and
// leaves the holes in line stays as it is: the 42078's door stands open with its lock bars back down. Where they do not
// stand in line after that, or no control could be turned back, the part stays out.
export function* holesInLineSteps(k: any, loaded: Mechanism, part: number, worked: number[], held: number[], slice: number): Generator<void, string | null> {
  if (holesApart(k, loaded, part) <= HOLES_APART) return null;
  const own = loaded.bodyOf[part];
  const near = new Set([own, ...loaded.joints.flatMap((j) => (j.bodyA === own ? [j.bodyB] : j.bodyB === own ? [j.bodyA] : []))]);
  for (const control of worked) if (control !== part && near.has(loaded.bodyOf[control])) yield* turnHomeSteps(k, control, held, true, slice);
  const { apart, mate } = worstHole(k, loaded, part);
  return apart <= HOLES_APART ? null : `, where p${part} and p${mate} stand out of line`;
}

// A control that a first step turned or shifted, back to its place as loaded. The 42114's grille (function 7) meets the
// hood that its row opened, where that stands 0.025 to 0.15 radians open, and the 42031's boom (function 2), raised
// first and then slewed, cannot come down over what it then stands above (30 December 2026).
export function* goesHomeSteps(k: any, part: number, worked: number[], held: number[], slice: number): Generator<void, string | null> {
  // Counted as built: the end of a turn may read the mechanism afresh (a ring that a lever shifts), and its joint may
  // run the other way after it.
  const slides = !!k.setup.slideOf?.(part);
  const from = slides ? 0 : fromAsBuilt(k, part, stepOffset(k, part));
  yield* shiftOrTurnFirstSteps(k, part, 0, null, slice);
  if (isBack(k, part)) return null;
  const met = metGoingHome(k, part);
  // (Not isBack's 0.02: the 41999's shell bars its door from 0.01 radians on.)
  const inWay = worked.filter((control) => control !== part && Math.abs(stepOffset(k, control)) > 1e-3 && movesApart(k, control, held, met));
  // A control may be barred in its turn by the part, half way home: the 41999's shell by its door (function 7). Then
  // the part goes out again to where it stood, and the control comes home past it. Each way is tried unseen first, so
  // that nothing is turned back for nothing: the 42055's motor (function 2) once its gear lever is home drives other
  // parts than it did, and five turns back left the knob p2253 barred as it was.
  // The second way helps only where a control was barred in the first, and a ring does not go out.
  for (const out of inWay.length ? [false, true] : []) {
    const way = yield* unseen(k, clearsTheWay(k, part, out ? fromAsBuilt(k, part, from) : null, inWay, held, slice));
    if (!way.part && (way.controls || slides)) break;
    if (!way.part) continue;
    if (out) yield* shiftOrTurnFirstSteps(k, part, from, null, slice);
    for (const control of inWay) yield* turnHomeSteps(k, control, held, false, slice);
    yield* shiftOrTurnFirstSteps(k, part, 0, null, slice);
    if (isBack(k, part)) return null;
  }
  return !met ? '' : met[0] === met[1] ? `, where p${met[0]} meets the ground` : `, where p${met[0]} meets p${met[1]}`;
}

// Room made for the earlier row's first steps before any of them is put back. They go home the last first, and a lever
// that shifted a ring takes the row's motor out of gear: what the motor had moved into the way of an earlier step then
// stays there, and turning the motor back (goesHomeSteps) no longer helps. The 42055's function 3 turns a tip, p2253, out of
// the bucket wheel's way, shifts two levers and runs the motor: with a bucket beside the tip as the next row was played,
// "p2253 cannot go back to its place from here" (1 January 2027: 6 of 6 plays clicked after 1.1 s, none of 12 after 1.5 s).
// So while the rings still stand as the row set them, each such step's way home is looked along (looksClear), and only
// where something stands in it is the step tried on its way home, unseen; where something that
// the row's control moves bars it, the control is turned, on or back, to the nearest place from which the step comes home.
// That is at most ROOM_TURN each way, half a turn. What comes round past a part bars it for a while and then lets it by:
// each bucket of the 42055 for 3 to 5 radians of its motor, so that a clear place is never 3 off. Where there is none
// within it, nothing is turned, and the page says that the step cannot go home, as before.
// `worked`: the controls that may be turned, of those the step's row works; `held`: what that row holds.
// Gives back each control that it turned, with how far in all, in radians as a list counts them.
export const ROOM_TURN = Math.PI;
const ROOM_STEP = 0.25; // radians: how far apart the places are that are tried
const ROOM_NEAR = 1e-3; // radians: how near its place the step must come; at the very edge of its way it stops a little short
export function* makesRoomSteps(k: any, undo: { control: number; slide?: boolean; worked?: number[]; held?: number[] }[], slice: number): Generator<void, Map<number, number>> {
  const made = new Map<number, number>();
  if (!k.catchesOff?.().length) return made;
  // (The step undone first finds the gears as the row left them: goesHomeSteps does for it.)
  for (const { control: part, slide, worked = [], held = [] } of undo.slice(1)) {
    if (slide || k.setup.slideOf?.(part) || isBack(k, part)) continue;
    if (!worked.length || (yield* unseen(k, looksClear(k, part, slice)))) continue;
    for (const control of worked) {
      const link = k.kin.parentLink(stepBody(k, control));
      if (control === part || !link || k.mech.joints[link.joint].kind !== 'revolute') continue;
      const by = yield* unseen(k, roomAt(k, part, control, held, slice));
      if (!by) continue;
      const stood = standsAsBuilt(k, control);
      const target = fromAsBuilt(k, control, turnsOf(k, link.joint) + by);
      yield* stepsWithCleanUp(() => shiftOrTurnFirstSteps(k, control, target, null, slice), holdThese(k, held));
      made.set(control, (made.get(control) ?? 0) + standsAsBuilt(k, control) - stood);
      break;
    }
  }
  return made;
}

// Whether nothing stands in a turned step's way home, as it looks from here: what turns with it is put along its turn by
// its motion as it starts, with no step solved, and only the contacts are asked for. Exact for a part that turns alone or
// with others at a fixed ratio; where a linkage takes them another way, the step itself is still stopped by what it meets.
// Asked first, so that a clear way costs next to nothing: of the 17 rows that can need room only two ever do (the 42055's
// functions 2 and 3), and the trial below, which solves each step, took up to 0.6 s at every click away from the 42082's
// function 6 (2 January 2027).
function* looksClear(k: any, part: number, slice: number): Generator<void, boolean> {
  const body = stepBody(k, part);
  const link = k.kin.parentLink(body);
  if (!link) return false;
  k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(link.joint) !== null, link.joint);
  const motion: number[] | null = withCleanUp(() => k.kin.jointMotion(link.joint), () => k.kin.letGoAfterDrag());
  const rate = motion && k.kin.jointRate(motion, link.joint);
  if (!motion || !rate) return false;
  const stood: Matrix4[] = k.kin.poses.map((pose: Matrix4) => pose.clone());
  const turn = -turnsOf(k, link.joint) / rate;
  const goes = stood.map((_, b) => b).filter((b) => motion.slice(6 * b, 6 * b + 6).some((x) => Math.abs(x) > 1e-9));
  const pieces = Math.ceil(Math.abs(turn * rate) / Math.min(slice, MAX_LOOK));
  for (let i = 1; i <= pieces; i++) {
    // Only inside `unseen`: joint angles and poses disagree from here until its restore, and nothing may be solved in between.
    for (const b of goes) k.kin.poses[b] = screwed(motion.slice(6 * b, 6 * b + 6), (turn * i) / pieces).multiply(stood[b]);
    if (k.setup.blockedBy() !== null) return false;
    yield;
  }
  return true;
}
const MAX_LOOK = 0.035; // radians of the step's own joint: as finely as the solver's own step looks, and no finer

// Where a body that turns and slides at a steady rate (its turning, then how fast the point at the origin goes) has gone
// after `time`.
function screwed(motion: number[], time: number): Matrix4 {
  const turning = new Vector3(motion[0], motion[1], motion[2]);
  const going = new Vector3(motion[3], motion[4], motion[5]);
  const rate = turning.length();
  if (rate < 1e-9) return new Matrix4().makeTranslation(going.multiplyScalar(time));
  const axis = turning.clone().divideScalar(rate);
  const on = turning.clone().cross(going).divideScalar(rate * rate); // a point of the axis
  const turned = new Matrix4().makeRotationAxis(axis, rate * time);
  const by = on.clone().sub(on.clone().applyMatrix4(turned)).addScaledVector(axis, axis.dot(going) * time);
  return turned.setPosition(by);
}

// How far `control` is to turn, from where it stands, for `part` to come home: 0 where it comes home as it is, where
// the control doesn't move what bars it, or where no place within ROOM_TURN lets it by.
function* roomAt(k: any, part: number, control: number, held: number[], slice: number): Generator<void, number> {
  const stood = k.kin.snapshot();
  if (yield* turnTo(k, part, 0, slice, ROOM_NEAR)) return 0;
  const moves = movesApart(k, control, held, metGoingHome(k, part));
  k.kin.restore(stood);
  if (!moves) return 0;
  return yield* stepsWithCleanUp(function* () {
    const from = turnsOf(k, k.kin.parentLink(stepBody(k, control)).joint);
    const letsBy = function* (by: number): Generator<void, boolean> {
      if (!(yield* turnTo(k, control, from + by, slice, BACK_TURN, true))) return false; // (turned for the eye in small steps)
      const at = k.kin.snapshot();
      const home = standsClearAtHome(k, part) && (yield* turnTo(k, part, 0, slice, ROOM_NEAR));
      k.kin.restore(at);
      return home;
    };
    const ways = [1, -1].map((way) => ({ way, at: stood, open: true }));
    for (let by = ROOM_STEP; by <= ROOM_TURN; by += ROOM_STEP) {
      for (const side of ways) {
        if (!side.open) continue;
        k.kin.restore(side.at);
        if (yield* letsBy(side.way * by)) {
          // One more on, where that is clear too: not to stop at the edge.
          const on = by + ROOM_STEP;
          return side.way * (on <= ROOM_TURN && (yield* letsBy(side.way * on)) ? on : by);
        }
        side.open = Math.abs(turnsOf(k, k.kin.parentLink(stepBody(k, control)).joint) - from - side.way * by) <= BACK_TURN;
        side.at = k.kin.snapshot();
        yield;
      }
    }
    return 0;
  }, holdThese(k, held));
}

// Whether a step's control meets nothing once put at its place as loaded, however it came there: asked first, as its way
// home step by step costs ten times as much.
function standsClearAtHome(k: any, part: number): boolean {
  const stood = k.kin.snapshot();
  const body = stepBody(k, part);
  const { joint } = k.kin.parentLink(body);
  k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
  return withCleanUp(() => {
    k.kin.turnJoint(joint, -turnsOf(k, joint));
    return k.setup.blockedBy() === null;
  }, () => k.kin.letGoAfterDrag(), () => k.kin.restore(stood));
}

// The steps run with the model standing where it was at each pause, and after them: a trial that nobody sees.
function* unseen<T>(k: any, steps: Generator<void, T>): Generator<void, T> {
  const stood = k.kin.snapshot();
  return yield* stepsWithCleanUp(function* () {
    for (;;) {
      k.setup.longStep = true; // (the sweep counts no stop for it)
      const next = steps.next();
      if (next.done) return next.value;
      const trial = k.kin.snapshot();
      k.setup.longStep = false;
      k.kin.restore(stood);
      yield;
      k.kin.restore(trial);
    }
  }, () => steps.return(undefined as T), () => {
    k.setup.longStep = false;
    k.kin.restore(stood);
  });
}

// A control's joint alone turned to `target` from its place as loaded, with nothing read afresh. Whether it came there,
// to `near`. `inOne`: in a single step, for a place only tried.
function* turnTo(k: any, control: number, target: number, slice: number, near = BACK_TURN, inOne = false): Generator<void, boolean> {
  const body = stepBody(k, control);
  const link = k.kin.parentLink(body);
  if (!link) return false;
  const by = target - turnsOf(k, link.joint);
  const allowed = () => k.setup.blockedBy() === null;
  k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(link.joint) !== null, link.joint);
  yield* stepsWithCleanUp(function* () {
    if (inOne) k.kin.turnJoint(link.joint, by, allowed, Math.abs(by));
    else yield* turnFar(k.kin, link.joint, by, allowed, slice, k.matrices);
  }, () => k.kin.letGoAfterDrag());
  return Math.abs(turnsOf(k, link.joint) - target) <= near;
}

// Whether a part, turned out to `out` first where that is given, comes home once the controls have, and whether they
// all came home: their joints alone turned, with nothing read afresh.
function* clearsTheWay(k: any, part: number, out: number | null, controls: number[], held: number[], slice: number): Generator<void, { part: boolean; controls: boolean }> {
  const turned = turnedBy(k, part);
  if (turned === null) return { part: false, controls: false };
  if (out !== null) yield* turnTo(k, turned, out, slice);
  let all = true;
  for (const control of controls) {
    const letGo = holdThese(k, held);
    if (!(yield* stepsWithCleanUp(() => turnTo(k, control, 0, slice), letGo))) all = false;
  }
  return { part: yield* turnTo(k, turned, 0, slice), controls: all };
}

// The part whose turning puts a step's control back: itself, or for a ring the catch that shifts it (null: no catch).
const turnedBy = (k: any, part: number): number | null => (k.setup.slideOf?.(part) ? (k.catchOf?.(part) ?? null) : part);

// What a control that a step set, or the catch that shifts it, meets on its way to its place as loaded.
function metGoingHome(k: any, part: number): [number, number] | null {
  const turned = turnedBy(k, part);
  if (turned === null) return null;
  const body = stepBody(k, turned);
  const link = k.kin.parentLink(body);
  return link && whyShort(k, body, link.joint, -Math.sign(turnsOf(k, link.joint))).met;
}

// Whether a control, turned, moves one of two parts that meet against the other (one part twice: against the ground).
function movesApart(k: any, control: number, held: number[], met: [number, number] | null): boolean {
  const body = stepBody(k, control);
  const link = k.kin.parentLink(body);
  if (!met || !link) return false;
  const before = k.kin.snapshot();
  const letGo = holdThese(k, held);
  k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(link.joint) !== null, link.joint);
  return withCleanUp(() => {
    const motion = k.kin.jointMotion(link.joint);
    if (!motion) return false;
    const [a, b] = met.map((p) => k.mech.bodyOf[p]);
    const at = new Vector3().setFromMatrixPosition(k.matrices()[met[0]]);
    // At four points: at one alone the two may go the same way, on the line that one turns about on the other.
    return [[0, 0, 0], [20, 0, 0], [0, 20, 0], [0, 0, 20]].some(([x, y, z]) => {
      const p = at.clone().add(new Vector3(x, y, z));
      const by: Vector3 = k.kin.pointVelocity(motion, a, p).clone();
      return (met[0] === met[1] ? by : by.sub(k.kin.pointVelocity(motion, b, p))).length() > 1e-6;
    });
  }, () => k.kin.letGoAfterDrag(), letGo, () => k.kin.restore(before));
}

// A driving ring slid by hand, `by` LDU, to the click-in place nearest that, as a drag on it does
// (the viewer's shiftTowards), and as the check does it; with a place (`target`), to the click-in
// place at which it stands against that part (the viewer's placeToward). Else the part's joint
// turned `by`. Whether it moved.
export function shiftOrTurnFirst(k: any, part: number, by: number, target: number | null): boolean {
  return workFirst(k, part, by, target).done;
}

// The same, with what the step came to.
export function workFirst(k: any, part: number, by: number, target: number | null): StepWent & { done: boolean } {
  return runSteps(shiftOrTurnFirstSteps(k, part, by, target, Infinity));
}

// shiftOrTurnFirst, its turns in pieces of `slice` radians with a pause after each (and after each
// of a catch's small turns, where `slice` is finite). `done`: whether it moved. `listed`: `by` is a list's, whose
// way is the model's as built; false for an angle read on the joint as it is now (see turnToUpright, controlHomeSteps).
export function* shiftOrTurnFirstSteps(k: any, part: number, by: number, target: number | null, slice: number, listed = true): Generator<void, StepWent & { done: boolean }> {
  const slide = k.setup.slideOf?.(part);
  if (slide) {
    // `by` is counted from where the ring stood in the model as loaded (`built`), as the check and
    // the sweep work every first step from the model as loaded, not from where the ring stands now:
    // the 42039's functions 8 and 9 set one ring by 10 and by -10, and with the ring already slid
    // (by hand, the card's own reset not due), the step landed in neutral or in the other gear.
    const wanted = target !== null ? k.placeToward(part, target) : (slide.built ?? slide.position) + by;
    const nearest = slide.positions.reduce((best: number, p: number) => (Math.abs(p - wanted) < Math.abs(best - wanted) ? p : best));
    const done = Math.abs(nearest - slide.position) < 1e-6 ? false : yield* ringSteps(k, part, slide, nearest, slice);
    const there = Math.abs((k.setup.slideOf(part)?.position ?? NaN) - nearest) <= BACK_RING;
    // A list's amount too small to bring it to another place than as loaded is no step, as in the check.
    const none = target === null && Math.abs(nearest - (slide.built ?? NaN)) < 1e-6;
    return { done, went: there && !none ? 1 : 0, asked: 1, met: null, shifted: [] };
  }
  // A motor named as the step's control works its output (the axle that turns in it), as the check
  // works it (its worked()): the 42114's p602, a motor in the half of the hauler it sits in (414
  // parts), turned that whole half and went 0 (ruled 2026-12-10, as way (a)).
  const motor = k.mech.roles[part] === 'motor';
  const body = stepBody(k, part);
  const link = k.kin.parentLink(body);
  if (!link) return { done: false, went: 0, asked: Math.abs(by), met: null, shifted: [] };
  // The list's way is the model's as built (see way-as-built.ts); an angle read on the joint as it is now is its own.
  if (listed) by = fromAsBuilt(k, part, by);
  const a0 = k.kin.jointAngles[link.joint];
  // `by` is counted from the joint's place in the model as loaded, as a ring's from its place as
  // built: the 8258's selector levers are each set by 0.4 for one row, and a lever the row before had
  // set, or a hand had turned, went on by another 0.4 (Erik's report of 18 December 2026 on rows
  // played one after another). From the model as loaded, as the check and the sweep work, it is `by`.
  const want = by - turnsOf(k, link.joint);
  if (Math.abs(want) < 1e-9) return { done: false, went: Math.abs(by), asked: Math.abs(by), met: null, shifted: [] };
  if (!motor && k.kin.turnsLikeAKnob(body)) {
    // A knob turns as the camera sees it, which may be the other way round than its joint counts: asked first
    // (turnSense), and turned once. Turned and then looked at, as it was until 30 December 2026, it could go the whole
    // way wrong and come back; and barred at once the right way, it was turned the other way as far (the 41999's door
    // p1235, asked home from 1.05, swung out to 1.73).
    const eye = k.setup.camera.position;
    yield* k.interaction.turnPartSteps(part, want * (k.interaction.turnSense?.(part, eye) ?? 1), eye, slice);
  } else {
    // A part that doesn't turn like a knob (a changeover catch's lever) is dragged round its joint
    // in the viewer, not turned as a knob: its joint turned by `by`, as the drag ends up doing,
    // with the viewer's own collision stop (decision 267's look at the 8110's catches).
    k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(link.joint) !== null, link.joint);
    yield* stepsWithCleanUp(
      () => turnFar(k.kin, link.joint, want, () => k.setup.blockedBy() === null, slice, k.matrices),
      () => k.kin.letGoAfterDrag(),
    );
  }
  // Measured before the drag's end, which may work the mechanism out afresh (a ring shifted).
  const done = Math.abs(k.kin.jointAngles[link.joint] - a0) > 1e-6;
  const left = by - turnsOf(k, link.joint);
  const went = Math.abs(by) - Math.abs(left);
  const short = by !== 0 && went < STEP_LEAST * Math.abs(by);
  if (short) yield; // one more try against what it met: in a frame of its own (see turnInPieces)
  const why = short ? whyShort(k, body, link.joint, Math.sign(left)) : { met: null, shifted: [] };
  if (short) yield; // and what the step's end does, in the next
  yield* shiftRead(k, slice);
  k.setup.onDragEnded(true);
  return { done, went, asked: Math.abs(by), ...why };
}

// Why a body turned on `joint` goes no further `way` (1 or -1): what it meets there, and the rings that the
// catches it turns now hold in another place than as loaded, whenever they were shifted (the row played
// before may have set the same lever). The model is left as it is.
function whyShort(k: any, body: number, joint: number, way: number): { met: [number, number] | null; shifted: number[] } {
  const before = k.kin.snapshot();
  const stops = watchedStops(k);
  k.setup.longStep = true; // (a trial: the sweep counts no stop for it)
  k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
  return withCleanUp(() => {
    const motion = k.kin.jointMotion(joint);
    const turns = ({ part, fork }: { part: number; fork: Vector3 }) => {
      const b = k.mech.bodyOf[part];
      return b === body || (motion !== null && k.kin.pointVelocity(motion, b, fork.clone().applyMatrix4(k.matrices()[part])).length() > 1e-6);
    };
    const shifted = (k.catchesOff?.() ?? []).filter(turns).map(({ ring }: { ring: number }) => ring);
    k.kin.turnJoint(joint, way * 0.02, stops.allowed);
    return { met: stops.met(), shifted };
  }, () => {
    k.setup.longStep = false;
    k.kin.letGoAfterDrag();
  }, () => k.kin.restore(before));
}

// Pauses till the page's helper has read the mechanism with the ring shifted that the step's end now shifts, where it is
// at that (see shiftReads in main.ts): the page stays live meanwhile. Not for steps done at once.
function* shiftRead(k: any, slice: number): Generator<void, void> {
  while (slice < Infinity && k.setup.shiftReads?.()) yield;
}

// A driving ring from where it stands (`slide`) to its click-in place `nearest`. Whether it went there.
function* ringSteps(k: any, part: number, slide: any, nearest: number, slice: number): Generator<void, boolean> {
  // A ring a changeover catch holds: slid by hand in the viewer, it goes back where the catch's
  // fork is when the drag ends (meshAfresh), so a user turns the catch instead, till the drag's
  // end shifts the ring there (decision 279, item 4). The catch is dragged round its joint each
  // way in small steps, with the viewer's collision stop, till a shift to that place is due.
  const catchPart = k.catchOf?.(part);
  if (catchPart !== null && catchPart !== undefined) {
    // The ring may stand more than one place from where it must go (slid by hand to the far gear,
    // the 42039's ring at 10 for a row that wants -10): the catch then brings it there a place at
    // a time, each shift done (the drag's end) before the catch is turned on.
    for (let places = 0; places < slide.positions.length; places++) {
      const from = k.setup.slideOf(part).position;
      const body = bodyAt(k, catchPart);
      const link = k.kin.parentLink(body);
      if (!link) return false;
      let nearer = false;
      for (const way of [1, -1]) {
        const snap = k.kin.snapshot();
        for (let turned = 0; turned < 1.6; turned += 0.02) {
          if (turned > 0 && slice < Infinity) yield;
          k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(link.joint) !== null, link.joint);
          const went = k.kin.turnJoint(link.joint, way * 0.02, () => k.setup.blockedBy() === null);
          k.kin.letGoAfterDrag();
          const due = k.catchShiftsNow().find(([ring]: [number, number]) => ring === slide.part || ring === part);
          if (due && Math.abs(due[1] - nearest) < 1e-6) {
            yield* shiftRead(k, slice);
            k.setup.onDragEnded();
            return Math.abs((k.setup.slideOf(part)?.position ?? NaN) - nearest) < 1e-6;
          }
          // A place on the way there: taken, and the catch turned on from it.
          if (due && Math.abs(due[1] - nearest) < Math.abs(from - nearest) - 1e-6) {
            yield* shiftRead(k, slice);
            k.setup.onDragEnded();
            nearer = Math.abs((k.setup.slideOf(part)?.position ?? NaN) - due[1]) < 1e-6;
            break;
          }
          if (due || Math.abs(went) < 1e-4) break;
        }
        if (nearer) break;
        k.kin.restore(snap);
      }
      if (!nearer) return false;
    }
    return false;
  }
  k.setup.shift(part, nearest);
  k.setup.onDragEnded();
  return true;
}
