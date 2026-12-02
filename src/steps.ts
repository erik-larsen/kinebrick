// Working a stepper (see findSteppers in inference/steppers.ts), the same in the check and the
// viewer's drag: while a control that carries a pawl is worked, the pawl's own joint is held, so
// it pushes its wheel round (stepsWorked, then Kinematics.stepHeld); when the work ends, each
// wheel it pushed goes to its nearest step, the control back to where it started with the wheels
// held, and the pawls are let go (endSteps). Every move is a turn of a joint, so it lives in the
// joints' angles, never in the parts' matrices; the catches then shift their rings as after any
// turn (catchShifts).

import type { Stepper } from './inference/steppers.ts';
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
  return ended;
}
