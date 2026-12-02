// Working a stepper (see findSteppers in inference/steppers.ts), the same in the check and the
// viewer's drag: while a control that carries a pawl is worked, the pawl's own joint is held, so
// it pushes its wheel round (stepsWorked, then Kinematics.stepHeld); when the work ends, each
// wheel it pushed goes to its nearest step, the control back to where it started with the wheels
// held, and the pawls are let go (endSteps). Every move is a turn of a joint, so it lives in the
// joints' angles, never in the parts' matrices; the catches then shift their rings as after any
// turn (catchShifts).

import { Vector3 } from 'three';
import type { Kicker, PinWheel, Stepper } from './inference/steppers.ts';
import type { Kinematics } from './kinematics.ts';

// The steppers whose pawl a control carries: those whose carrier moves against the wheel when the
// control is turned on its joint, as a drag turns it (what the drag doesn't need held), the pawls
// free. The other paddle, which the drag doesn't need, is held, and its pawl stays free and
// ratchets. `control` is the body worked, on its joint in the tree (see parentLink).
export function stepsWorked(kin: Kinematics, control: number): Stepper[] {
  const steppers = kin.mech.steppers ?? [];
  const joint = kin.parentLink(control)?.joint ?? -1;
  if (!steppers.length || joint < 0) return [];
  const held = kin.stepHeld;
  kin.stepHeld = new Set();
  kin.holdWhatTheDragDoesntNeed(control, () => kin.jointMotion(joint) !== null, joint);
  const m = kin.jointMotion(joint, false);
  kin.letGoAfterDrag();
  kin.stepHeld = held;
  if (!m) return [];
  const most = Math.max(...m.map(Math.abs));
  if (!(most > 0)) return [];
  const apart = (a: number, b: number) => [0, 1, 2, 3, 4, 5].some((k) => Math.abs(m[6 * a + k] - m[6 * b + k]) > 1e-6 * most);
  return steppers.filter((s) => s.carriers.some((c) => apart(c, s.wheel)));
}

// Holds the pawls of the steppers a control's joint carries, for the work that follows.
export function holdPawls(kin: Kinematics, steppers: Stepper[]) {
  kin.stepHeld = new Set(steppers.map((s) => s.pawl));
}

// A turn of a body on its joint by `amount`, holding what the turn doesn't need, as a drag does;
// how far it went.
function turnBy(kin: Kinematics, body: number, amount: number): number {
  const joint = kin.parentLink(body)?.joint ?? -1;
  if (joint < 0 || Math.abs(amount) < 1e-9) return 0;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const went = kin.turnJoint(joint, amount);
  kin.letGoAfterDrag();
  return went;
}

// The end of a stepper's work: each wheel the pawls pushed to its nearest step (a turn divided by
// its lobes, counted from where it was built; a pull that ends short of half a step goes back,
// so a second pull starts from a whole step), the control held; then the control back to
// `startAngle` on its joint, the wheels held, the pawls let go so they ratchet back past the
// wheel. `control` is the body worked, on its joint in the tree (see parentLink). Returns where
// each wheel's joint ended, by wheel body.
export function endSteps(kin: Kinematics, steppers: Stepper[], control: number, startAngle: number): Map<number, number> {
  const ended = new Map<number, number>();
  const joint = kin.parentLink(control)?.joint ?? -1;
  kin.stepHeld = new Set([control]);
  for (const s of steppers) {
    if (ended.has(s.wheel)) continue;
    const link = kin.parentLink(s.wheel);
    if (!link) continue;
    const step = (2 * Math.PI) / s.lobes;
    const now = kin.jointAngles[link.joint];
    turnBy(kin, s.wheel, Math.round(now / step) * step - now);
    ended.set(s.wheel, kin.jointAngles[link.joint]);
  }
  kin.stepHeld = new Set(steppers.map((s) => s.wheel));
  if (joint >= 0) turnBy(kin, control, startAngle - kin.jointAngles[joint]);
  kin.stepHeld = new Set();
  settleKicks(kin);
  return ended;
}

// A turn of a body on its joint about a world axis: the joint's angle turned so the body turns by
// `angle` about `axis` (which lies along the joint's, one way or the other).
function turnAbout(kin: Kinematics, body: number, axis: Vector3, angle: number): number {
  const link = kin.parentLink(body);
  if (!link) return 0;
  const j = kin.mech.joints[link.joint];
  const d = new Vector3().subVectors(j.to, j.from).normalize().transformDirection(kin.poses[j.bodyA]);
  const sign = Math.sign(d.dot(axis)) * (j.bodyB === body ? 1 : -1);
  return turnBy(kin, body, sign * angle);
}

// A body's turn about a world axis since it was built, by its joint's angle (see turnAbout).
function turnedAbout(kin: Kinematics, body: number, axis: Vector3): number {
  const link = kin.parentLink(body);
  if (!link) return 0;
  const j = kin.mech.joints[link.joint];
  const d = new Vector3().subVectors(j.to, j.from).normalize().transformDirection(kin.poses[j.bodyA]);
  return Math.sign(d.dot(axis)) * (j.bodyB === body ? 1 : -1) * kin.jointAngles[link.joint];
}

// A pin wheel's middle and axis now, in the world, from its gear.
function wheelNow(kin: Kinematics, w: PinWheel | Kicker): { center: Vector3; axis: Vector3 } {
  const g = kin.mech.gears.find((x) => x.part === w.wheelPart)!;
  return { center: g.center.clone().applyMatrix4(kin.poses[g.body]), axis: g.axis.clone().transformDirection(kin.poses[g.body]) };
}

// Whether a pull of `control` that ended with `pair` meeting struck a pin wheel's lobe with a
// pawl, and if so which wheel and which way: the pawl is the other part's body, one the control
// moves that turns freely on what carries it (not the wheel or a lobe, nor a frame); the way is the
// pawl's motion at the lobe, about the wheel's axis, as the control's joint turned `way` (decision
// 448). Null for a pull stopped by anything else, which steps nothing.
export function pawlStrike(kin: Kinematics, control: number, pair: [number, number] | null, way: number): { wheel: PinWheel; sense: number } | null {
  if (!pair || !way) return null;
  const mech = kin.mech;
  const joint = kin.parentLink(control)?.joint ?? -1;
  if (joint < 0) return null;
  for (const w of mech.pinWheels ?? []) {
    const onWheel = (part: number) => w.lobeBodies.includes(mech.bodyOf[part]);
    const [lobe, other] = onWheel(pair[0]) ? pair : onWheel(pair[1]) ? [pair[1], pair[0]] : [-1, -1];
    if (lobe < 0) continue;
    const pawl = mech.bodyOf[other];
    const link = kin.parentLink(pawl);
    if (pawl === w.wheel || w.lobeBodies.includes(pawl) || kin.frames.includes(pawl) || !link || mech.joints[link.joint].stiff) continue;
    const motion = kin.jointMotion(joint, false);
    if (!motion) continue;
    // The lobe struck: where its pin turns in the wheel, now.
    const pin = mech.joints.find((j) => [j.bodyA, j.bodyB].includes(w.wheel) && [j.bodyA, j.bodyB].includes(mech.bodyOf[lobe]))!;
    const lobeAt = pin.from.clone().add(pin.to).multiplyScalar(0.5).applyMatrix4(kin.poses[pin.bodyA]);
    const v = kin.pointVelocity(motion, pawl, lobeAt).multiplyScalar(way);
    const { center, axis } = wheelNow(kin, w);
    const sense = Math.sign(axis.dot(new Vector3().subVectors(lobeAt, center).cross(v)));
    if (!sense) continue;
    // Only a pawl the control moves.
    const still = kin.pointVelocity(motion, w.wheel, lobeAt);
    if (v.distanceTo(still.multiplyScalar(way)) < 1e-9) continue;
    return { wheel: w, sense };
  }
  return null;
}

// The end of a pull whose pawl struck a lobe (see pawlStrike): the wheel turns one step (a turn over
// its lobes) the way the pawl pushed, in its joint's angle, the control held; then the control goes
// back to `startAngle` on its joint, the wheel held; then the kicks the wheel's turn made are
// settled (see settleKicks). The same in the check and the viewer.
export function endStrike(kin: Kinematics, strike: { wheel: PinWheel; sense: number }, control: number, startAngle: number) {
  const joint = kin.parentLink(control)?.joint ?? -1;
  const { axis } = wheelNow(kin, strike.wheel);
  kin.stepHeld = new Set([control]);
  turnAbout(kin, strike.wheel.wheel, axis, (strike.sense * 2 * Math.PI) / strike.wheel.lobes);
  kin.stepHeld = new Set([strike.wheel.wheel]);
  if (joint >= 0) turnBy(kin, control, startAngle - kin.jointAngles[joint]);
  kin.stepHeld = new Set();
  settleKicks(kin);
}

// Each intermittent drive's knob wheel where its kicker's passes put it (decision 448, K1): one
// step (a turn over its lobes) for each pass of the kicker through the line of centres (from the
// arm's axis to the wheel's), the other way about the axis from the kicker's (the two turn as
// gears do, against each other), counted from the pose as built; a pass undone is a step undone.
// The kicker's angle about the arm's axis, from that line, is its arm's turn since it was built
// added to its angle as built, in (-π, π]; it passes at each whole turn, so the side the kicker is
// built on is "not yet passed" either way, and a kicker built on the line has passed it the one way
// (the angle 0 counts as a whole turn). Only where the arm turns on the body the wheel turns in (as
// findKickers has it), its turn then being its joint's angle, unwrapped.
export function settleKicks(kin: Kinematics) {
  const mech = kin.mech;
  for (const k of mech.kickers ?? []) {
    const arm = kin.parentLink(k.arm);
    const wheel = kin.parentLink(k.wheel);
    if (!arm || !wheel || arm.parent !== wheel.parent) continue;
    const j = mech.joints[arm.joint];
    // As built: the arm's axis, the line of centres, and the kicker's angle from it.
    const g = mech.gears.find((x) => x.part === k.wheelPart)!;
    const axis = g.axis.clone();
    const flat = (p: Vector3) => {
      const d = new Vector3().subVectors(p, j.from);
      return d.addScaledVector(axis, -d.dot(axis));
    };
    const toWheel = flat(g.center).normalize();
    const toKicker = flat(k.kicker).normalize();
    const built = Math.atan2(axis.dot(new Vector3().crossVectors(toWheel, toKicker)), toWheel.dot(toKicker));
    // The arm's turn about the wheel's axis since it was built, and the wheel's.
    const axisNow = axis.clone().transformDirection(kin.poses[g.body]);
    const armTurned = turnedAbout(kin, k.arm, axisNow);
    const passes = Math.floor((built + armTurned) / (2 * Math.PI)) - Math.floor(built / (2 * Math.PI));
    const step = (2 * Math.PI) / k.lobes;
    const want = -passes * step;
    const now = turnedAbout(kin, k.wheel, axisNow);
    if (Math.abs(want - now) > 1e-9) {
      kin.stepHeld = new Set([k.arm]);
      turnAbout(kin, k.wheel, axisNow, want - now);
      kin.stepHeld = new Set();
    }
  }
}
