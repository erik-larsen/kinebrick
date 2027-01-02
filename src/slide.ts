// A part slid along its axle, as a function's first step asks (decision 206 of 2026-11-18; see
// slidesAsked): pushed along its slide by the viewer's own push steps (see pushStep) until it has
// gone as far as asked, or something stops it.

import { Matrix4, Vector3 } from 'three';
import type { Kinematics } from './kinematics.ts';
import type { Joint, Mechanism } from './mechanism.ts';
import { runSteps } from './pieces.ts';
import { leastSquares, pointDirections, pushDirections, pushStep } from './push.ts';
import { throwOn } from './page-errors.ts';

// The model as it now is, read with the part asked to slide.
export interface SlideState {
  kin: Kinematics;
  mech: Mechanism;
  place: (part: number) => { position: Vector3; axes: Vector3[] }; // where a part now is, and its own axes (unit), in the model's coordinates
}

// The steps a push is made of, and the smaller ones it goes on with where a step is refused, to
// come as close as it can to where it stops.
const STEPS = [1, 0.5, 0.25, 0.1];
// How much of a step a pull must come out of the body it slides in for it to go on, where that body can't
// be held still (see pullOf).
export const LEAST_GAIN = 0.1;

// Lets go, for a push of a part asked to slide on its axle, its body's own asked slides and those
// of what turns with it (the 42078's tan pin, on its lock bar): held where they are, as friction
// holds them (see Joint.springHeld), they'd only slide where nothing else could go, and the push
// would be stuck at once. A hand that pulls the part overcomes that friction. Others' stay held.
// The check's slide (slidePart) and the viewer's drag of the part (interaction.ts) both do it
// (decision 296 of 2026-11-21). Returns what puts them back, for the push's end.
export function letGoOwnSlides(mech: Mechanism, body: number): () => void {
  const bodies = new Set([body]);
  for (const j of mech.joints) {
    if (j.asked || (j.bodyA !== body && j.bodyB !== body)) continue;
    const next = j.bodyA === body ? j.bodyB : j.bodyA;
    if (mech.joints.some((k) => k.asked && (k.bodyA === next || k.bodyB === next))) bodies.add(next);
  }
  const own = mech.joints.filter((j) => j.asked && j.springHeld && (bodies.has(j.bodyA) || bodies.has(j.bodyB)));
  for (const j of own) j.springHeld = false;
  return () => {
    for (const j of own) j.springHeld = true;
  };
}

// Where the parts asked to slide now are, for a fresh reading that takes every other part as built (see
// afterSlide and readAsBuilt in main.ts): `moves`, for each part that has slid, its move as the frame sees
// it, and `posedAs`, the body it slid on, by whose pose it is then posed.
//
// What rides on one of them and hangs on nothing else goes with it: the 8270's wheels, on the long pins
// that lock its outriggers. Left as built, with the pin read 20 LDU out, a wheel stood 20 LDU off its pin,
// which the next reading took for a slide of the pin's and put it back in: of its four pins pulled one
// after another, the first and the third were in again as the legs were to turn (27 December 2026).
export function whereSlid(mech: Mechanism, kin: Kinematics): { moves: Map<number, Matrix4>; posedAs: Map<number, number> } {
  const moves = new Map<number, Matrix4>();
  const posedAs = new Map<number, number>();
  // The bodies of the parts asked to slide, and those that turn with one (the 42078's tan pin,
  // on its lock bar), as slidePart lets them go.
  const sliding = new Set((mech.slid ?? []).map((p) => mech.bodyOf[p]));
  for (const j of mech.joints) {
    if (j.asked) continue;
    for (const [body, next] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) {
      if (sliding.has(body) && mech.joints.some((k) => k.asked && (k.bodyA === next || k.bodyB === next))) sliding.add(next);
    }
  }
  const joined = (body: number) => mech.joints.flatMap((j) => (j.bodyA === body ? [j.bodyB] : j.bodyB === body ? [j.bodyA] : []));
  const frames = mech.frames ?? [0];
  const rides = (body: number) => !sliding.has(body) && !frames.includes(body) && joined(body).every((b) => sliding.has(b));
  const back = kin.poses[0].clone().invert();
  const move = (body: number, other: number) => {
    const against = kin.poses[other].clone().invert().multiply(kin.poses[body]);
    if (new Vector3().setFromMatrixPosition(against).length() < 0.5) return;
    // The move as the frame sees it that puts the body's parts where they now are on `other`.
    const onFrame = back.clone().multiply(kin.poses[body]);
    for (const i of mech.bodies[body].parts) {
      moves.set(i, onFrame.clone().multiply(against).multiply(onFrame.clone().invert()));
      posedAs.set(i, other);
    }
  };
  for (const j of mech.joints) {
    if (j.kind !== 'slide' || !j.asked) continue;
    for (const [body, other] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) {
      if (!sliding.has(body) || sliding.has(other) || rides(other)) continue;
      move(body, other);
      for (const b of new Set(joined(body))) if (rides(b)) move(b, other);
    }
  }
  return { moves, posedAs };
}

// Whether a part a first step slid is read where it now stands and no longer asked to slide: one on
// the body of a control of the function (the 8837's knob, pulled up and then turned; decision 709), so
// that its axle turns again there; and one slid across on a changeover catch's axle (the 42082's gate
// knob; see catchAcross in slideOnDemand.ts), which sits as fast on the axle there as before and is
// then tilted. A slid part off the control's body (the 42078's door pins) stays as it is.
export function staysWhereSlid(mech: Mechanism, part: number, controls: number[]): boolean {
  const body = mech.bodyOf[part];
  return controls.some((c) => mech.bodyOf[c] === body) || mech.bodies[body].parts.some((p) => mech.roles[p] === 'changeover catch');
}

// A pull of the point `grab` of a body along its slide `joint`, the way `way` points, against the body it
// slides in: that body is held still where the pull can go so, as a hand holds what it pulls a pin out of,
// and how far it has come is measured in it. Over the ground, the second of the 42095's two pins went the
// 40 LDU asked, but the pull rolled the whole car along and it came only 20 out: the car rocking on its
// tyres moves the pin a little too, which counted as a way of the pin's, so the car was not held (see
// Kinematics.holdWhatTheDragDoesntNeed). A model lifted off the ground stays held as it is besides.
export interface Pull {
  dir: () => Vector3; // along the slide, the way pulled, as the body it slides in now stands
  out: () => number; // how far it has come out of that body since the pull began, in LDU
  letGo: () => void; // lets go of that body, for the pull's end
}

export function pullOf(kin: Kinematics, joint: Joint, body: number, grab: Vector3, way: Vector3): Pull {
  const other = joint.bodyA === body ? joint.bodyB : joint.bodyA;
  const axis = joint.to.clone().sub(joint.from).normalize();
  if (axis.clone().transformDirection(kin.poses[other]).dot(way) < 0) axis.negate();
  const dir = () => axis.clone().transformDirection(kin.poses[other]);
  const at = () => grab.clone().applyMatrix4(kin.poses[body]);
  const along = () => at().applyMatrix4(kin.poses[other].clone().invert()).dot(axis);
  const start = along();
  const was = kin.fixedBody;
  const frame = was >= 0 && was !== other && !kin.stillFrames.has(was);
  kin.fixedBody = other;
  if (frame) kin.stillFrames.add(was);
  const letGo = () => {
    kin.fixedBody = was;
    if (frame) kin.stillFrames.delete(was);
  };
  // Whether the point can still go along the slide so.
  const speeds = kin.freeMotions().map((m) => kin.pointVelocity(m, body, at()));
  const move = new Vector3();
  leastSquares(speeds, dir())?.forEach((a, i) => move.addScaledVector(speeds[i], a));
  const goes = move.length() > 1e-3 && move.normalize().dot(dir()) > 0.99;
  if (!goes) letGo();
  return { dir, out: () => along() - start, letGo: goes ? letGo : () => {} };
}

// How far a part went along its slide, out of the body it slides in (LDU), and what stopped it short, if
// anything: 'met' (two parts' shapes met: `allowed` said no where the slide itself would have gone on),
// 'stuck', or 'no slide' (the part has no slide asked for).
export interface Slid {
  went: number;
  halt: '' | 'met' | 'stuck' | 'no slide';
}

// How the viewer slides a part, where nothing is in its way: in steps of up to `longest` LDU, grown from 1.
// `long` is called before and after each step over 1 that is tried.
export interface LongSteps {
  longest: number;
  long: (on: boolean) => void;
}
const STRAIGHT = 1e-6;

// Slides `part`, asked to slide, `by` LDU along its slide, for the check (slidePart) and the viewer alike
// (slideFirstSteps in first-steps.ts), with a pause after each step. The way is along the part's own axis
// that runs along the slide, `by`'s sign saying which. A slide ends where an axle leaves a hole (see
// slidesAsked): there the model is read afresh from where it now is (`reread`; `state` then gives it as it
// is), so that hole no longer holds it, and the push goes on, through every hole on the way.
export function* slideSteps(state: () => SlideState, reread: () => void, part: number, by: number, allowed: () => boolean, steps: LongSteps = { longest: 1, long: () => {} }): Generator<void, Slid> {
  const far = Math.abs(by) - 1e-6;
  let went = 0;
  let way: Vector3 | null = null;
  for (let reads = 0; reads < 20; reads++) {
    const { kin, mech, place } = state();
    const body = mech.bodyOf[part];
    // The slide joint asked for, found by its bodies: it need not hang the part's body in the tree (the
    // 42078's lock bar's closes a loop, and the body has no parent link).
    const joint = mech.joints.find((j) => j.kind === 'slide' && j.asked && (j.bodyA === body || j.bodyB === body));
    if (!joint) return { went, halt: reads ? 'stuck' : 'no slide' };
    const other = joint.bodyA === body ? joint.bodyB : joint.bodyA;
    const axis = joint.to.clone().sub(joint.from).normalize().transformDirection(kin.poses[other]);
    if (!way) {
      // The part's own axis that runs along the slide, and the way `by` points along it.
      const own = place(part).axes;
      const k = own.reduce((best, v, i) => (Math.abs(v.dot(axis)) > Math.abs(own[best].dot(axis)) ? i : best), 0);
      way = axis.clone().multiplyScalar(Math.sign(own[k].dot(axis)) * Math.sign(by));
    }
    // Its own slide is held where it stands as friction holds it: let go for the push, or what else can go
    // goes first (the 42082's superstructure slewed 4 degrees, its gate's knob stayed).
    const putBack = letGoOwnSlides(mech, body);
    // The part's middle, on its body as built.
    const grab = place(part).position.clone().applyMatrix4(kin.poses[body].clone().invert());
    const now = () => grab.clone().applyMatrix4(kin.poses[body]);
    const pull = pullOf(kin, joint, body, grab, way);
    const before = went;
    // Pushes in steps, smaller ones where a step is refused; why the last was refused, if one was.
    let refused: 'stuck' | 'blocked' | null = null;
    let atEnd = false;
    const over = [() => pull.letGo(), () => kin.letGoAfterDrag(), putBack];
    let threw = false;
    try {
      const directions = pushDirections(kin, body, now());
      if (directions > 0) kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, now()) === directions);
      // The longest step to try next. A long one that is refused, or does not go straight, is taken again
      // half as long, down to 1, and none grows after it.
      let most = 1;
      let grows = true;
      for (const size of STEPS) {
        refused = null;
        while (went < far) {
          const step = Math.min(size === 1 ? most : size, Math.abs(by) - went);
          const isLong = step > 1;
          const from = isLong ? kin.snapshot() : null;
          const aimed = now().addScaledVector(pull.dir(), step);
          if (isLong) steps.long(true);
          const how = pushStep(kin, body, grab, pull.dir(), step, allowed);
          if (isLong) steps.long(false);
          if (from && (how !== 'moved' || now().distanceTo(aimed) > STRAIGHT)) {
            kin.restore(from);
            grows = false;
            most = Math.max(1, Math.floor(step / 2));
            continue;
          }
          if (how !== 'moved') {
            refused = how;
            break;
          }
          const gained = before + pull.out() - went;
          went += gained;
          // The body it slides in goes along with it, and it comes no further out.
          if (gained < LEAST_GAIN * step) {
            refused = 'stuck';
            break;
          }
          if (grows) most = Math.min(2 * most, steps.longest);
          if (went < far) yield;
        }
        if (!refused || refused === 'stuck') break;
      }
      // Refused for the end of the slide, or for parts meeting: tried again with only the slide's
      // end to say no.
      atEnd = refused === 'blocked' && endOfSlide(kin, body, grab, pull.dir());
    } catch (err) {
      threw = true;
      throwOn(err, ...over);
    } finally {
      // Let go however it ends: a row may be stopped between two steps.
      if (!threw) for (const back of over) back();
    }
    if (!refused) return { went, halt: '' };
    if (refused === 'stuck') return { went, halt: 'stuck' };
    if (!atEnd) return { went, halt: 'met' };
    reread();
  }
  return { went, halt: 'stuck' };
}

// slideSteps run straight through, in steps of 1 LDU, as the check slides a part.
export function slidePart(state: () => SlideState, reread: () => void, part: number, by: number, allowed: () => boolean): Slid {
  return runSteps(slideSteps(state, reread, part, by, allowed));
}

// Whether a push of the smallest step would go past the end of a slide.
export function endOfSlide(kin: Kinematics, body: number, grab: Vector3, dir: Vector3): boolean {
  const before = kin.snapshot();
  const how = pushStep(kin, body, grab, dir.clone(), STEPS[STEPS.length - 1], () => kin.atLimit() === null);
  kin.restore(before);
  return how === 'blocked';
}
