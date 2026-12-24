// A function's first steps, done in the viewer as a user does them (decisions 279, 623 and 709): the
// sweep (scripts/drags/sweep.ts, through window.kinebrick.firstSteps) and the Mechanisms card's Play
// (decision 699's stage 2) both use these, so that the two do them alike. Moved here from the sweep
// unchanged. `k` is the viewer as window.kinebrick gives it (mech, kin, setup, interaction,
// matrices, pushStep, pointDirections, placeToward, catchOf, catchShiftsNow).
// Each is written as steps (a generator, see src/pieces.ts) that pause between pieces of a turn or
// a slide: the sweep runs them straight through and whole (`slice` Infinity, the functions below
// without "Steps"), the card a frame apart in pieces of `slice` radians (see runInFrames in main.ts).

import { Matrix4, Vector3 } from 'three';
import { AIR_RATE } from './airPlay.ts';
import { motorOutput } from './mechanism.ts';
import { runSteps, turnInPieces } from './pieces.ts';
import { endOfSlide, letGoOwnSlides, staysWhereSlid } from './slide.ts';

// A slide on the part's axle (decision 279, item 4): Shift pressed on the part asks for the slide
// (setup.slideOnAxle; a list's step may pull a pin too, which Shift does not), then a drag along it, which pushes its slide joint, `by` LDU along the
// part's own axis that runs along the slide (as the check's slidePart), a step at a time with the
// viewer's collision stop; the drag's end reads the model where it now is (afterSlide). How far it
// went, or null if it can't slide.
// A part that is to stay where it now stands, for the function's `controls`, is read there no longer asked
// to slide (see staysWhereSlid), as in the check.
export function slideFirst(k: any, part: number, by: number, controls: number[] = []): number | null {
  return runSteps(slideFirstSteps(k, part, by, controls, false))?.went ?? null;
}

// The longest step of a slide with nothing in its way, in LDU: a plate's height, as a drag's longest push
// step (PUSH_STEP_MOST in interaction.ts), so that no part passes through another between two collision
// tests. Only a straight slide takes one: a push that moves other parts with it goes on a curve (the 8270's
// p90, 0.006 LDU off in 2), which steps of 1 follow as before, and a longer step ends elsewhere.
const SLIDE_STEP_MOST = 8;
const STRAIGHT = 1e-6;

// slideFirst, with a pause after each of its steps where `pause`. The steps grow from 1 LDU to
// SLIDE_STEP_MOST; one that is refused, or does not go straight, is taken again half as long, down to 1
// LDU, so the part stops where it would in steps of 1. `atEnd`: whether it stopped short at the end of its
// slide, where the part is out of its hole (the 42114's axle p2956, asked 80, goes 40), and not on
// something in its way.
export function* slideFirstSteps(k: any, part: number, by: number, controls: number[], pause: boolean): Generator<void, { went: number; atEnd: boolean } | null> {
  if (!k.setup.slideOnAxle?.(part, true)) return null;
  // The slide joint asked for, found by its bodies: it need not hang the part's body in the tree
  // (the 42078's lock bar's closes a loop, and the body has no parent link). A user's drag of such
  // a part pushes it (the viewer's push: pushStep), as here.
  const body = k.mech.bodyOf[part];
  const joint = k.mech.joints.find((j: any) => j.kind === 'slide' && j.asked && (j.bodyA === body || j.bodyB === body));
  if (!joint) return null;
  const other = joint.bodyA === body ? joint.bodyB : joint.bodyA;
  const V = k.setup.camera.position.constructor;
  const axis = joint.to.clone().sub(joint.from).normalize().transformDirection(k.kin.poses[other]);
  const m = k.matrices()[part];
  const own = [0, 1, 2].map((c: number) => new V().setFromMatrixColumn(m, c).normalize());
  const kAxis = own.reduce((best: number, v: any, i: number) => (Math.abs(v.dot(axis)) > Math.abs(own[best].dot(axis)) ? i : best), 0);
  const dir = axis.clone().multiplyScalar(Math.sign(own[kAxis].dot(axis)) * Math.sign(by));
  const start = new V().setFromMatrixPosition(m);
  const grab = start.clone().applyMatrix4(k.kin.poses[body].clone().invert());
  // Its own slide is held where it stands as friction holds it: let go for the push, as in the check, or
  // what else can go goes first (the 42082's superstructure slewed 4 degrees, its gate's knob stayed).
  const putBack = letGoOwnSlides(k.mech, body);
  const directions = k.pointDirections(k.kin, body, start);
  if (directions > 0) k.kin.holdWhatTheDragDoesntNeed(body, () => k.pointDirections(k.kin, body, grab.clone().applyMatrix4(k.kin.poses[body])) === directions);
  let moved = 0;
  let atEnd = false;
  try {
    let most = 1;
    let refused = false;
    while (moved < Math.abs(by) - 1e-9) {
      const step = Math.min(most, Math.abs(by) - moved);
      const [before, way] = [k.kin.snapshot(), dir.clone()];
      const aimed = grab.clone().applyMatrix4(k.kin.poses[body]).addScaledVector(dir, step);
      const long = step > 1;
      k.setup.longStep = long;
      const how = k.pushStep(k.kin, body, grab, dir, step, () => k.setup.blockedBy() === null);
      k.setup.longStep = false;
      if (long && (how !== 'moved' || grab.clone().applyMatrix4(k.kin.poses[body]).distanceTo(aimed) > STRAIGHT)) {
        k.kin.restore(before);
        dir.copy(way);
        refused = true;
        most = Math.max(1, Math.floor(step / 2));
        continue;
      }
      if (how !== 'moved') {
        atEnd = endOfSlide(k.kin, body, grab, dir);
        break;
      }
      moved += step;
      if (!refused) most = Math.min(2 * most, SLIDE_STEP_MOST);
      if (pause && moved < Math.abs(by) - 1e-9) yield;
    }
  } finally {
    k.kin.letGoAfterDrag();
    putBack();
  }
  k.setup.onDragEnded(false, staysWhereSlid(k.mech, part, controls) ? part : -1);
  return { went: moved, atEnd };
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

// A driving ring slid by hand, `by` LDU, to the click-in place nearest that, as a drag on it does
// (the viewer's shiftTowards), and as the check does it; with a place (`target`), to the click-in
// place at which it stands against that part (the viewer's placeToward). Else the part's joint
// turned `by`. Whether it was done.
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

// How near its angle as loaded a turned control counts as back there, in radians (about a degree).
export const BACK_TURN = 0.02;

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
  yield* shiftOrTurnFirstSteps(k, part, upright, null, slice);
}

// The angle a part's body must be turned to for that, or null where it stands so, or has no turn.
export function turnToUpright(k: any, part: number): number | null {
  const link = k.kin.parentLink(bodyAt(k, part));
  if (!link || k.mech.joints[link.joint].kind !== 'revolute') return null;
  const angle = turnsOf(k, link.joint);
  const upright = 2 * Math.PI * Math.round(angle / (2 * Math.PI));
  return Math.abs(angle - upright) > BACK_TURN ? upright : null;
}

export function shiftOrTurnFirst(k: any, part: number, by: number, target: number | null, air?: AirStep): boolean {
  return runSteps(shiftOrTurnFirstSteps(k, part, by, target, Infinity, air));
}

// What a first step on a valve's lever did with the air: how far the list turns the lever, and where
// each cylinder it drove had its piston before, as seen from the cylinder.
export type AirStep = { by: number; stood: Map<number, { piston: number; at: Vector3 }> };
export const noAir = (): AirStep => ({ by: 0, stood: new Map() });

const isAirLever = (k: any, part: number): boolean => !!k.airPlay?.levers.some((v: any) => k.mech.bodyOf[v.lever] === stepBody(k, part));

const pistonAt = (k: any, cylinder: number, piston: number): Vector3 => {
  const now: Matrix4[] = k.matrices();
  return new Vector3().setFromMatrixPosition(now[cylinder].clone().invert().multiply(now[piston]));
};

// The air run a frame's worth at a time till every cylinder it drives stops, or `left` (the LDU still
// to go) is 0 or no longer falls.
function* runAirSteps(k: any, slice: number, left: () => number = () => Infinity): Generator<void, void> {
  // The drive taken afresh: one begun while the lever turned stopped under the turn's holds.
  k.airPlay.again();
  const seconds = slice < Infinity ? 0.1 : 0.5;
  let before = left();
  // (At most as long as AirPlay.runToStop runs.)
  for (let ran = 0; before > 0 && ran < 200; ran += seconds) {
    const went = k.airPlay.frame(k.kin, Math.min(seconds, before / AIR_RATE), () => k.setup.blockedBy() === null);
    const now = left();
    if (went === 0 || !k.airPlay.driving() || (now < Infinity && now >= before)) return;
    before = now;
    if (slice < Infinity) {
      k.setup.onMoved();
      yield;
    }
  }
}

// A first step on a valve's lever works its valve too, as the check does (airOfFirst in
// scripts/check-functions.ts) and as a user raises a boom before working the arm on it: the lever
// turned, its air runs until the cylinders stop, and the lever goes back to the middle, where the air
// holds them. A lever that only lets air to other valves (the 8110's p4042) drives no cylinder, and
// stays where the step turned it.
function* airOfFirstSteps(k: any, part: number, by: number, air: AirStep, slice: number): Generator<void, void> {
  k.freeDrivePins();
  const drives = k.airPlay.set(k.kin);
  if (!drives.length) return;
  air.by = by;
  for (const { cylinder, piston } of drives) if (!air.stood.has(cylinder)) air.stood.set(cylinder, { piston, at: pistonAt(k, cylinder, piston) });
  yield* runAirSteps(k, slice);
  yield* turnToSteps(k, part, 0, slice);
  k.airPlay.set(k.kin);
}

// How near its place before the step a cylinder counts as back, in LDU.
const AIR_BACK = 0.05;

// Such a step undone: the lever turned the other way (or the same way, where a later row has moved the
// cylinders further that way) until they stand as they did before it, and then to the middle. Whether
// they do, to SLIDE_SHORT.
export function* airBackSteps(k: any, part: number, air: AirStep, slice: number): Generator<void, boolean> {
  const off = () => {
    const most = Math.max(...[...air.stood].map(([cylinder, { piston, at }]) => pistonAt(k, cylinder, piston).distanceTo(at)));
    return most < AIR_BACK ? 0 : most;
  };
  k.airByStep?.(true);
  try {
    for (const by of [-air.by, air.by]) {
      if (off() === 0) break;
      yield* turnToSteps(k, part, by, slice);
      k.freeDrivePins();
      yield* runAirSteps(k, slice, off);
    }
    yield* turnToSteps(k, part, 0, slice);
    k.airPlay.set(k.kin);
  } finally {
    k.airByStep?.(false);
  }
  const back = off() < SLIDE_SHORT;
  k.setup.onDragEnded(true);
  return back;
}

// A control's joint turned till it stands `to` radians from its place as loaded, in pieces of `slice`.
function* turnToSteps(k: any, part: number, to: number, slice: number): Generator<void, void> {
  const body = stepBody(k, part);
  const link = k.kin.parentLink(body);
  const a0 = k.kin.jointAngles[link.joint];
  const want = to - turnsOf(k, link.joint);
  if (Math.abs(want) < 1e-9) return;
  if (k.mech.roles[part] !== 'motor' && k.kin.turnsLikeAKnob(body)) {
    yield* k.interaction.turnPartSteps(part, want, k.setup.camera.position, slice);
    // A knob turns as the camera sees it, which may be the other way round: then the rest of the way
    // to its place is turned the other way. Counted from where the first turn left it, which may
    // have stopped short on something: a lever at 0.4 of a travel of 0.5, asked back to 0, went 0.1
    // the wrong way to its end, and "twice the turn back" then carried it to -0.3 (the 42000's p246,
    // the 42054's p825 and the 42070's p1770 would not go back, gate 754's card test).
    const went = k.kin.jointAngles[link.joint] - a0;
    if (Math.sign(went) !== Math.sign(want)) yield* k.interaction.turnPartSteps(part, -(want - went), k.setup.camera.position, slice);
  } else {
    // A part that doesn't turn like a knob (a changeover catch's lever) is dragged round its joint
    // in the viewer, not turned as a knob: its joint turned by `by`, as the drag ends up doing,
    // with the viewer's own collision stop (decision 267's look at the 8110's catches).
    k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(link.joint) !== null, link.joint);
    try {
      yield* turnInPieces(k.kin, link.joint, want, () => k.setup.blockedBy() === null, slice);
    } finally {
      k.kin.letGoAfterDrag();
    }
  }
}

// shiftOrTurnFirst, its turns in pieces of `slice` radians with a pause after each (and after each
// of a catch's small turns, where `slice` is finite). `air`: filled where the step works a valve that
// drives a cylinder, for airBackSteps.
export function* shiftOrTurnFirstSteps(k: any, part: number, by: number, target: number | null, slice: number, air: AirStep = noAir()): Generator<void, boolean> {
  const slide = k.setup.slideOf?.(part);
  if (slide) {
    // `by` is counted from where the ring stood in the model as loaded (`built`), as the check and
    // the sweep work every first step from the model as loaded, not from where the ring stands now:
    // the 42039's functions 8 and 9 set one ring by 10 and by -10, and with the ring already slid
    // (by hand, the card's own reset not due), the step landed in neutral or in the other gear.
    const wanted = target !== null ? k.placeToward(part, target) : (slide.built ?? slide.position) + by;
    const nearest = slide.positions.reduce((best: number, p: number) => (Math.abs(p - wanted) < Math.abs(best - wanted) ? p : best));
    if (Math.abs(nearest - slide.position) < 1e-6) return false;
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
              k.setup.onDragEnded();
              return Math.abs((k.setup.slideOf(part)?.position ?? NaN) - nearest) < 1e-6;
            }
            // A place on the way there: taken, and the catch turned on from it.
            if (due && Math.abs(due[1] - nearest) < Math.abs(from - nearest) - 1e-6) {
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
  // A motor named as the step's control works its output (the axle that turns in it), as the check
  // works it (its worked()): the 42114's p602, a motor in the half of the hauler it sits in (414
  // parts), turned that whole half and went 0 (ruled 2026-12-10, as way (a)).
  const link = k.kin.parentLink(stepBody(k, part));
  if (!link) return false;
  const a0 = k.kin.jointAngles[link.joint];
  // `by` is counted from the joint's place in the model as loaded, as a ring's from its place as
  // built: the 8258's selector levers are each set by 0.4 for one row, and a lever the row before had
  // set, or a hand had turned, went on by another 0.4 (Erik's report of 18 December 2026 on rows
  // played one after another). From the model as loaded, as the check and the sweep work, it is `by`.
  if (Math.abs(by - turnsOf(k, link.joint)) < 1e-9) return false;
  let done = false;
  const lever = isAirLever(k, part);
  // The page's frames leave the air alone meanwhile: the step runs it, once the lever is turned.
  if (lever) k.airByStep?.(true);
  try {
    yield* turnToSteps(k, part, by, slice);
    // Measured before the drag's end, which may work the mechanism out afresh (a ring shifted), and
    // before a valve's lever goes back to the middle.
    done = Math.abs(k.kin.jointAngles[link.joint] - a0) > 1e-6;
    if (lever) yield* airOfFirstSteps(k, part, by, air, slice);
  } finally {
    if (lever) k.airByStep?.(false);
  }
  k.setup.onDragEnded(true);
  return done;
}
