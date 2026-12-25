// The Play Hints option: with no button pressed, the pointer over a part shows which rows of the
// Mechanisms card it belongs to (see RowsAt), and the pointer over a row of the card lights what that
// row works. Where a part is in no row's own parts, its rows are found by what a drag of it
// would move. The search for what a drag would move takes about a tenth of a second on a
// middle-sized set, so it runs beside the page (see hintWorker.ts), and each answer is kept.

import { Matrix4, Vector3 } from 'three';
import type { Kinematics, KinematicsState, Options } from './kinematics.ts';
import type { Mechanism } from './mechanism.ts';
import type { PanelRow } from './panel-rows.ts';
import { pointDirections, pushDirections } from './push.ts';
import { letGoOwnSlides } from './slide.ts';
import { holdPawls, stepsWorked } from './steps.ts';

// How slowly a body may move, as a part of the fastest one's speed, and still count as moving.
const MOVING = 1e-4;
// How far a wheel on the ground is turned to see what goes with it, in radians, and how far a body
// must have gone to count (see wentAlong).
const WHEEL_TURN = 0.01;
const WHEEL_WENT = 1e-6;
// The most the search may have taken, in ms, for such a turn to follow it: the turn takes one to six
// times as long. On the 8110 the search takes about 2 seconds and the turn 10, for 4 bodies more
// beside 28: there the search's answer is given.
const WHEEL_SEARCH = 400;

// Of the bodies of `body`'s own model, those that go along with a drag of it. `moved` gives the
// bodies that move against another body, or against the ground (null). Counted against the ground
// alone, a wheel that rolls the car would light the whole car; counted against what the model
// stands on alone, a part that tilts the 8110's cab, which is that model's frame, would light
// everything but the cab. So both are counted, and the one with fewer parts is taken.
export function goesAlong(kin: Kinematics, body: number, moved: (against: number | null) => number[]): Set<number> {
  const own = (against: number | null) => moved(against).filter((b) => kin.frameOf[b] === kin.frameOf[body]);
  const parts = (bodies: number[]) => bodies.reduce((sum, b) => sum + kin.mech.bodies[b].parts.length, 0);
  const standing = own(kin.standingBody(body));
  const ground = own(null);
  if (!standing.length || !ground.length) return new Set(standing.length ? standing : ground);
  return new Set(parts(ground) < parts(standing) ? ground : standing);
}

// The bodies a drag of `body` would move, by the way a press chooses it (see takePart in
// interaction.ts): the body, grabbed at `grab` (on it as built), turned or pushed on its joint, what
// the drag doesn't need held.
// Empty where it has no exact motion: a press then looks for friction pins to free, which this
// doesn't. The model is left where it was.
export function wouldMove(kin: Kinematics, body: number, grab: Vector3): Set<number> {
  const { mech } = kin;
  const link = kin.parentLink(body);
  // The body the model stands on is pushed along, and the whole model rolls with it.
  const rolls = kin.contactTreads.length > 0 && !kin.options.lifted && body === kin.standingBody(0);
  if (!link || rolls || kin.isFrozen(body)) return new Set();
  const now = () => grab.clone().applyMatrix4(kin.poses[body]);
  const start = performance.now();
  const putSlidesBack = letGoOwnSlides(mech, body);
  try {
    holdPawls(kin, stepsWorked(kin, body));
    if (kin.turnsLikeAKnob(body)) kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
    else {
      if (kin.hingeStuck(body, [grab])) return new Set();
      const directions = pushDirections(kin, body, now());
      if (!directions) return new Set();
      kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, now()) === directions);
    }
    const motion = kin.jointMotion(link.joint, false);
    if (!motion) return new Set();
    // A wheel on the ground (or a sprocket of a track on it) is turned a little and put back: which way its drive train goes is
    // chosen only in the turn's first step (see Options.freeParts). By the motion alone, the 956's gear
    // lever stood still, where a turn of a rear wheel carries it round with the shaft it rides on.
    if (kin['wheelTurned'](link.joint) && performance.now() - start < WHEEL_SEARCH) {
      const was = kin.snapshot();
      const from = kin.poses.map((pose) => pose.clone());
      const turned = kin.turnJoint(link.joint, WHEEL_TURN) || kin.turnJoint(link.joint, -WHEEL_TURN);
      const went = turned ? wentAlong(kin, body, from, WHEEL_WENT) : new Set<number>();
      kin.restore(was);
      if (went.size) return went;
    }
    return goesAlong(kin, body, (against) => {
      const speeds = mech.bodies.map((_, b) => Math.hypot(...[0, 1, 2, 3, 4, 5].map((k) => motion[6 * b + k] - (against === null ? 0 : motion[6 * against + k]))));
      const most = Math.max(...speeds);
      return speeds.flatMap((speed, b) => (most > 0 && speed > MOVING * most ? [b] : []));
    });
  } finally {
    kin.letGoAfterDrag();
    kin.stepHeld = new Set();
    putSlidesBack();
  }
}

// The bodies that have gone along with a motion of `body` since the bodies were at `from`, by more
// than `least` in any number of their places.
export function wentAlong(kin: Kinematics, body: number, from: Matrix4[], least: number): Set<number> {
  const differ = (a: Matrix4, b: Matrix4) => a.elements.some((x, k) => Math.abs(x - b.elements[k]) > least);
  return goesAlong(kin, body, (against) => {
    const was = against === null ? null : from[against].clone().invert();
    const is = against === null ? null : kin.poses[against].clone().invert();
    return kin.poses.flatMap((pose, b) => (differ(is ? is.clone().multiply(pose) : pose, was ? was.clone().multiply(from[b]) : from[b]) ? [b] : []));
  });
}

// What a drag of each body carries, as far as it is known, for each mechanism read. Forgotten where
// what is frozen, the lift or the tyres' scrub changes: then other parts may move.
export class Carried {
  private known = new WeakMap<Mechanism, { when: string; bodies: Map<number, Set<number>> }>();

  when(kin: Kinematics): string {
    return `${kin.frozenBodies().sort((a, b) => a - b)};${kin.options.lifted};${kin.scrub}`;
  }

  // The answers that hold now, by body.
  of(kin: Kinematics): Map<number, Set<number>> {
    const when = this.when(kin);
    let known = this.known.get(kin.mech);
    if (known?.when !== when) this.known.set(kin.mech, (known = { when, bodies: new Map() }));
    return known.bodies;
  }
}

// The parts a row of the Mechanisms card lights: its controls and the parts its list says move, each
// with the rest of its body (a link of a track or chain with its loop). But the part alone where its
// body is a frame, or where the row frees friction pins first: the 42082's cab door is read as one
// body with the superstructure, 792 parts, until Play frees it. And a motor alone, as its shaft turns
// and it stands still: the 8258's is one body with 116 parts of the truck's bed.
export function rowParts(mech: Mechanism, row: Pick<PanelRow, 'control' | 'controls' | 'moves' | 'together' | 'wheels' | 'shift'>): Set<number> {
  const lit = new Set<number>();
  const links = new Set(mech.loops.flatMap((loop) => loop.links));
  for (const part of [row.control, ...(row.together ?? []), ...(row.wheels ?? []), ...(row.controls ?? []).flatMap((c) => [c.part, ...c.shows.map(([shows]) => shows)]), ...row.moves.map(([moves]) => moves)]) {
    lit.add(part);
    const body = mech.bodyOf[part];
    const loop = mech.loops.find((l) => l.links.includes(part));
    if (loop) loop.links.forEach((link) => lit.add(link));
    else if (!row.shift?.length && mech.roles[part] !== 'motor' && !(mech.frames ?? [0]).includes(body)) mech.bodies[body].parts.forEach((p) => links.has(p) || lit.add(p));
  }
  return lit;
}

// Which rows of the Mechanisms card a part belongs to, by their names, as the label under the pointer
// shows them with Play Hints on: the rows that light the part (see rowParts), first those it works, the
// rest in the card's order. A part of none (a gear between a row's control and what it moves) belongs to
// the rows whose control a drag of it would move (`carried`, once that is known). The parts of every row are
// worked out once for each mechanism read.
export class RowsAt {
  private known = new WeakMap<Mechanism, Set<number>[]>();
  private rows: PanelRow[];

  constructor(rows: PanelRow[]) {
    this.rows = rows;
  }

  names(kin: Kinematics, part: number, carried: Set<number> | null): string[] {
    const { mech } = kin;
    let parts = this.known.get(mech);
    if (!parts) this.known.set(mech, (parts = this.rows.map((row) => rowParts(mech, row))));
    const bodyAt = (p: number) => kin.whole(mech.bodyOf[p]);
    let rows = this.rows.filter((_, k) => parts[k].has(part));
    if (rows.length) {
      const works = (row: PanelRow) => bodyAt(row.control) === bodyAt(part);
      rows = [...rows.filter(works), ...rows.filter((row) => !works(row))];
    } else if (carried) rows = this.rows.filter((row) => carried.has(bodyAt(row.control)));
    return [...new Set(rows.map((row) => row.name))];
  }
}

// A mechanism that came as a message, with its points and places made three's again: a message
// carries their numbers only.
export function revive(x: any): any {
  if (x === null || typeof x !== 'object' || x instanceof Set || ArrayBuffer.isView(x)) return x;
  if (x instanceof Map) return new Map([...x].map(([key, value]) => [key, revive(value)]));
  if (Array.isArray(x)) return x.map(revive);
  const keys = Object.keys(x);
  if (keys.length === 3 && 'x' in x && 'y' in x && 'z' in x) return new Vector3(x.x, x.y, x.z);
  if (x.elements?.length === 16) return new Matrix4().fromArray(x.elements);
  for (const key of keys) x[key] = revive(x[key]);
  return x;
}

// A question to the helper: which body, where it is grabbed (on it as built), and how the model now
// stands. `steering`: the parts of the steering bodies the page's solver was given (see
// Kinematics.keepSteeringParts), or null where it finds its own.
export type HintQuestion = { body: number; grab: Vector3; state: KinematicsState; frozen: number[]; scrub: number; options: Options; steering: number[] | null };
export type HintAnswer = { moves: Set<number>; ms: number };
type Helper = { postMessage: (message: any) => void; terminate: () => void; onmessage: ((e: MessageEvent) => void) | null; onerror: ((e: any) => void) | null };

// An answer that takes the helper longer than this comes too late to be a hint, in ms; after
// SLOW_ANSWERS of them, no more is asked for this model.
export const SLOW_ANSWER = 2000;
export const SLOW_ANSWERS = 3;
// How long after its last answer the helper is stopped, in ms, to give its memory back (about 500 MB
// on the 8110). The next question starts it again.
export const HELPER_IDLE = 60_000;

// The page's side of the helper: one question at a time, and of those that come meanwhile only the
// latest waits. The helper is started at the first question, and again at the first after a stop.
export class HintAsker {
  private helper: Helper | null = null;
  private sent: Mechanism | null = null; // the mechanism the helper has
  private asked: { mech: Mechanism; when: string; body: number } | null = null;
  private waiting: { body: number; grab: Vector3 } | null = null;
  private slow = 0;
  private idle: ReturnType<typeof setTimeout> | undefined;
  stopped = false; // no more is asked: its answers were too slow, or it failed
  private start: () => Helper;
  private now: () => { kin: Kinematics; steering: number[] | null };
  private carried: Carried;
  private answered: () => void;

  // `start` starts the helper, `now` gives the model as it stands, `answered` is called once an
  // answer that still holds is kept in `carried`.
  constructor(start: () => Helper, now: () => { kin: Kinematics; steering: number[] | null }, carried: Carried, answered: () => void) {
    this.start = start;
    this.now = now;
    this.carried = carried;
    this.answered = answered;
  }

  ask(body: number, grab: Vector3) {
    if (this.stopped) return;
    if (this.asked) {
      this.waiting = { body, grab };
      return;
    }
    const { kin, steering } = this.now();
    if (this.carried.of(kin).has(body)) return;
    clearTimeout(this.idle);
    try {
      if (!this.helper) {
        this.helper = this.start();
        this.helper.onmessage = (e) => this.answer(e.data);
        this.helper.onerror = () => this.stop();
      }
      if (this.sent !== kin.mech) this.helper.postMessage({ mech: kin.mech });
      this.sent = kin.mech;
      const question: HintQuestion = { body, grab, state: kin.snapshot(), frozen: kin.frozenBodies(), scrub: kin.scrub, options: kin.options, steering };
      this.helper.postMessage(question);
      this.asked = { mech: kin.mech, when: this.carried.when(kin), body };
    } catch (err) {
      console.warn('No play hints:', err);
      this.stop();
    }
  }

  // Forgets the question that waits (the pointer has left its part).
  forget() {
    this.waiting = null;
  }

  private stop() {
    this.stopped = true;
    this.asked = null;
    this.waiting = null;
    this.stopHelper();
  }

  private stopHelper() {
    clearTimeout(this.idle);
    this.helper?.terminate();
    this.helper = null;
    this.sent = null;
  }

  private answer({ moves, ms }: HintAnswer) {
    const { asked } = this;
    this.asked = null;
    if (!asked) return;
    this.idle = setTimeout(() => this.stopHelper(), HELPER_IDLE);
    const { kin } = this.now();
    // An answer for a mechanism since read afresh, or for other parts frozen, is let go; and one a
    // drag has given meanwhile stays.
    if (asked.mech === kin.mech && asked.when === this.carried.when(kin) && !this.carried.of(kin).has(asked.body)) {
      this.carried.of(kin).set(asked.body, moves);
      this.answered();
    }
    if (ms > SLOW_ANSWER && ++this.slow >= SLOW_ANSWERS) return this.stop();
    const next = this.waiting;
    this.waiting = null;
    if (next) this.ask(next.body, next.grab);
  }
}
