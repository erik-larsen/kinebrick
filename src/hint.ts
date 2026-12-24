// The Play Hints option: with no button pressed, the pointer over a part shows which rows of the
// Mechanisms card move it (see RowsAt), and the pointer over a row of the card lights what that row
// works. What a row moves is found from the mechanism: what a drag of its control would move. That
// search takes from a hundredth of a second to four for a row, so it runs beside the page (see
// hintWorker.ts), once for a model, from when the pointer first rests on a part (see RowAsker).

import { Matrix4, Vector3 } from 'three';
import type { Kinematics, KinematicsState, Options } from './kinematics.ts';
import { type Mechanism, motorOutput } from './mechanism.ts';
import type { PanelRow } from './panel-rows.ts';
import { pointDirections } from './push.ts';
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
// doesn't. The model is left where it was. `seenFrom`: a body to count what moves against, else as
// goesAlong does.
export function wouldMove(kin: Kinematics, body: number, grab: Vector3, seenFrom: number | null = null): Set<number> {
  const { mech } = kin;
  const link = kin.parentLink(body);
  // The body the model stands on is pushed along, and the whole model rolls with it.
  const rolls = kin.contactTreads.length > 0 && !kin.options.lifted && body === kin.standingBody(0);
  if (!link || (rolls && seenFrom === null) || kin.isFrozen(body)) return new Set();
  const now = () => grab.clone().applyMatrix4(kin.poses[body]);
  const start = performance.now();
  const putSlidesBack = letGoOwnSlides(mech, body);
  try {
    holdPawls(kin, stepsWorked(kin, body));
    if (kin.turnsLikeAKnob(body)) kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
    else {
      if (kin.hingeStuck(body, [grab])) return new Set();
      const directions = pointDirections(kin, body, now());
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
    const moving = (against: number | null) => {
      const speeds = mech.bodies.map((_, b) => Math.hypot(...[0, 1, 2, 3, 4, 5].map((k) => motion[6 * b + k] - (against === null ? 0 : motion[6 * against + k]))));
      const most = Math.max(...speeds);
      return speeds.flatMap((speed, b) => (most > 0 && speed > MOVING * most ? [b] : []));
    };
    return seenFrom === null ? goesAlong(kin, body, moving) : new Set(moving(seenFrom));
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

// The parts of some bodies; a link of a track or chain goes with its loop's wheels, not with the body it is
// filed under.
export function partsOf(mech: Mechanism, bodies: Set<number>): Set<number> {
  const links = new Set(mech.loops.flatMap((loop) => loop.links));
  const parts = new Set([...bodies].flatMap((b) => mech.bodies[b].parts.filter((p) => !links.has(p))));
  for (const loop of mech.loops) if (loop.wheels.some((w) => bodies.has(w.body))) loop.links.forEach((link) => parts.add(link));
  return parts;
}

// What is asked to find the parts a row's play moves: what a drag of each of these parts would move, with
// `held` frozen. Its controls; and, where its play is not a turn of the control alone, as built (first
// steps, such as a knob pulled up to turn something else; or air, which works a cylinder), the parts its
// list says move, `listed`, each with what it moves against and what the list says stays frozen: a drag of
// the 8110's claw alone would swing the arm that carries it. Nothing where the row frees friction pins first: as read, its control is one body with
// what it is pinned to (the 42082's cab door with the superstructure).
export type RowAsk = { part: number; held: number[]; listed?: boolean; against?: number };
export function rowAsks(row: PanelRow): RowAsk[] {
  if (row.shift?.length) return [];
  const held = row.held ?? [];
  const controls: RowAsk[] = row.controls ? row.controls.map((c) => ({ part: c.part, held: c.held ?? [] })) : [...new Set([row.control, ...(row.together ?? []), ...(row.wheels ?? [])])].map((part) => ({ part, held }));
  const moved = row.first?.length || row.air ? row.moves.map(([part, against]) => ({ part, held: [...held, ...row.stays.map(([stays]) => stays)], listed: true, against })) : [];
  return [...controls, ...moved.filter((m) => !controls.some((c) => c.part === m.part))];
}

// What the helper is asked for that, with the model as it stands. A listed part of a frame, which has no
// joint of its own to be dragged on, is found from what it moves against, as all that moves against that:
// the 8837's upper body slews on its chassis, and is its frame.
export function askedOf(kin: Kinematics, { part, held, against = -1 }: RowAsk): { body: number; against: number | null; frozen: number[] } {
  const { mech } = kin;
  const bodyAt = (p: number) => kin.whole(mech.roles[p] === 'motor' ? motorOutput(mech, p) : mech.bodyOf[p]);
  const frame = against >= 0 && !kin.parentLink(bodyAt(part));
  const body = bodyAt(frame ? against : part);
  const still = [...held, ...(frame || against < 0 ? [] : [against])].map(bodyAt).filter((b) => b !== body);
  return { body, against: frame ? body : null, frozen: [...new Set([...kin.frozenBodies(), ...(frame ? [] : still)])] };
}

// Which rows of the Mechanisms card move a part, by their names, as the label under the pointer shows them
// with Play Hints on: those that light the part (see rowParts), and those whose motion moves it (`add`, as
// that is found or seen); first those it works, the rest in the card's order. The parts every row
// lights are worked out once for each mechanism read.
export class RowsAt {
  private known = new WeakMap<Mechanism, Set<number>[]>();
  private moved: Set<number>[];
  readonly rows: PanelRow[];

  constructor(rows: PanelRow[]) {
    this.rows = rows;
    this.moved = rows.map(() => new Set());
  }

  // The parts a row has been found to move.
  add(row: PanelRow, parts: Set<number>) {
    const moved = this.moved[this.rows.indexOf(row)];
    for (const part of parts) moved?.add(part);
  }

  names(kin: Kinematics, part: number): string[] {
    const { mech } = kin;
    let parts = this.known.get(mech);
    if (!parts) this.known.set(mech, (parts = this.rows.map((row) => rowParts(mech, row))));
    const bodyAt = (p: number) => kin.whole(mech.bodyOf[p]);
    const works = (row: PanelRow) => bodyAt(row.control) === bodyAt(part);
    const rows = this.rows.filter((_, k) => parts[k].has(part) || this.moved[k].has(part));
    return [...new Set([...rows.filter(works), ...rows.filter((row) => !works(row))].map((row) => row.name))];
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
export type HintQuestion = { body: number; against: number | null; grab: Vector3; state: KinematicsState; frozen: number[]; scrub: number; options: Options; steering: number[] | null };
export type HintAnswer = { moves: Set<number>; ms: number };
type Helper = { postMessage: (message: any) => void; terminate: () => void; onmessage: ((e: MessageEvent) => void) | null; onerror: ((e: any) => void) | null };

// The page's side of the helper: asks what each row of the card moves (see rowAsks), one question at a
// time, once for the model. The helper is started at the first question and stopped after the last
// answer, or if it fails, to give its memory back (about 500 MB on the 8110).
export class RowAsker {
  private helper: Helper | null = null;
  private sent: Mechanism | null = null; // the mechanism the helper has
  private asked = false; // a question is being answered
  private asks: ({ row: PanelRow } & RowAsk)[];
  private moved = new Map<PanelRow, Set<number>>(); // what each row has been found to move
  private start: () => Helper;
  private now: () => { kin: Kinematics; steering: number[] | null; at: (part: number) => Vector3 } | null;
  private found: (row: PanelRow, parts: Set<number>) => void;

  // `start` starts the helper; `now` gives the model as it stands, with where a part is as built, or null
  // while something moves; `found` is called with each answer.
  constructor(rows: PanelRow[], start: () => Helper, now: () => { kin: Kinematics; steering: number[] | null; at: (part: number) => Vector3 } | null, found: (row: PanelRow, parts: Set<number>) => void) {
    this.asks = rows.flatMap((row) => rowAsks(row).map((ask) => ({ row, ...ask })));
    this.start = start;
    this.now = now;
    this.found = found;
  }

  // Asks on from where it was: called as the pointer rests on a part, and after each answer.
  ask() {
    if (this.asked) return;
    // A listed part that the row's earlier answers move is not asked for.
    while (this.asks.length && this.asks[0].listed && this.moved.get(this.asks[0].row)?.has(this.asks[0].part)) this.asks.shift();
    if (!this.asks.length) return this.stop();
    const model = this.now();
    if (!model) return;
    const { kin, steering, at } = model;
    const { mech } = kin;
    const { row, ...ask } = this.asks.shift()!;
    try {
      if (!this.helper) {
        this.helper = this.start();
        this.helper.onerror = () => this.stop();
      }
      this.helper.onmessage = (e: MessageEvent<HintAnswer>) => {
        this.asked = false;
        const parts = partsOf(mech, e.data.moves);
        this.moved.set(row, new Set([...(this.moved.get(row) ?? []), ...parts]));
        this.found(row, parts);
        this.ask();
      };
      if (this.sent !== mech) this.helper.postMessage({ mech });
      this.sent = mech;
      const options = { ...kin.options, lifted: kin.options.lifted || !!row.lifted };
      // An air row's valve lets go of its cylinder, which the air holds as the model stands.
      const state = row.air ? { ...kin.snapshot(), airHeld: [] } : kin.snapshot();
      const question: HintQuestion = { ...askedOf(kin, ask), grab: at(ask.part), state, scrub: kin.scrub, options, steering };
      this.helper.postMessage(question);
      this.asked = true;
    } catch (err) {
      console.warn('No play hints:', err);
      this.stop();
    }
  }

  private stop() {
    this.asks = [];
    this.asked = false;
    this.helper?.terminate();
    this.helper = null;
  }
}
