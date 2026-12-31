// Which way a list's first step turns. The list gives it as a turn of its part's joint, with a sign: the turn of the
// joint's second body on its first, about the joint's line. That way is the model's as built, and not of each later
// reading: with friction pins freed, or read afresh from where the parts stand, the part may be the joint's first body
// where it was the second, or the line may run the other way, and the same sign then turned it the other way round. The
// 42077's nose flap p813 is the second body of its joint as built; with the pins p793 and p809 freed, on which it hangs,
// it is the first. The function check frees them before the step and the page after it, so -0.35 tipped the flap from the
// bonnet in the one and against it in the other (29 December 2026).

import { Matrix4, Vector3 } from 'three';
import type { Kinematics } from './kinematics.ts';
import { type Mechanism, motorOutput } from './mechanism.ts';
import type { PlacedPart } from './ldr.ts';

// The line about (or along) which a turn of + takes `body` on what it hangs on by `joint`, as the part that stands at
// `place` sees it, so that the part's own motion does not change it. `pose`: of the joint's first body.
export function wayOf(mech: Mechanism, joint: number, body: number, pose: Matrix4, place: Matrix4): Vector3 {
  const { from, to, bodyB } = mech.joints[joint];
  const along = to.clone().sub(from).transformDirection(pose).transformDirection(place.clone().invert());
  return bodyB === body ? along : along.negate();
}

// A mechanism as read, with the joint that each of its bodies hangs on (null for none).
export interface Hung {
  mech: Mechanism;
  joints: (number | null)[];
}
export const hungOn = (mech: Mechanism, kin: Kinematics): Hung => ({ mech, joints: mech.bodies.map((_, b) => kin.parentLink(b)?.joint ?? null) });

// For each part, that line in the model as built, or null for a part whose body hangs on no joint there. `read` gives
// the model so, no pin freed and no part asked to slide, and is asked once, when first needed. A motor stands for its
// output, as a first step turns it.
export function waysAsBuilt(parts: PlacedPart[], read: () => Hung): (part: number) => Vector3 | null {
  let built: Hung | null = null;
  return (part) => {
    const { mech, joints } = (built ??= read());
    const body = mech.roles[part] === 'motor' ? motorOutput(mech, part) : mech.bodyOf[part];
    const joint = joints[body];
    return joint === null ? null : wayOf(mech, joint, body, new Matrix4(), parts[part].matrix);
  };
}

// Whether a joint now turns a part the other way round than as built. Not where it is about another line: the part then
// turns on something else, and the sign is taken as it stands.
export const otherWayRound = (built: Vector3 | null, now: Vector3): boolean => built !== null && built.dot(now) < -0.999;
