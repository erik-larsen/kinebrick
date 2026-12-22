// A pushed control that slides without turning, for the function check (see workWay in
// check-functions.ts).

import type { Joint } from '../src/mechanism.ts';

// How little a control turned, in radians, counts as not turning at all: the figure the check
// already uses for whether the control itself moved (see controlMovedRule).
export const TURNED_LEAST = 0.01;

// The slide a pushed control is worked along instead, or -1 to leave it counted by its turn.
// A push is counted by how far it turned the control against what its shaft turns in. A control
// that hangs by a hinge from what it carries may not turn at all, and slide on its body's own slide
// joint instead: the 42036 Street Motorcycle's second fork leg (p237, function 3) hangs from the
// front wheel, went 33 LDU up its leg, and was counted as 0. Such a control is worked again along
// that slide and counted in LDU, as its twin (p228), the root of its tree, is.
// `turned` is how far the push turned it each way. One that turned either way is counted by its
// turn, for both ways, so that one short way can't switch the unit; and one on two slides or
// more has no one slide to be counted along.
export function slidInstead(joints: Pick<Joint, 'kind' | 'bodyA' | 'bodyB'>[], body: number, turned: number[]): number {
  if (turned.some((t) => Math.abs(t) >= TURNED_LEAST)) return -1;
  const slides = joints.flatMap((j, k) => (j.kind === 'slide' && (j.bodyA === body || j.bodyB === body) ? [k] : []));
  return slides.length === 1 ? slides[0] : -1;
}
