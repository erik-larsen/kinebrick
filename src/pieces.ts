// Work done in pieces (ruled 2026-12-09): a function's first steps on the Mechanisms card turn a
// joint in pieces, a pause (a yield) after each, so that the page can draw and answer between them
// (see runInFrames in main.ts), where done whole a first step took up to 12.7 s as one task (the
// 42082's outriggers). The sweep runs the same steps straight through (runSteps), with no pause
// and in one piece.

import type { Kinematics } from './kinematics.ts';

// A joint turned `angle`, as kin.turnJoint turns it: in one call where `slice` is at least the
// angle (Infinity: always), else in pieces of `slice`, with a yield after each but the last, till
// it's turned or a piece falls short, and then the rest in one call. How far it turned.
export function* turnInPieces(kin: Kinematics, joint: number, angle: number, allowed: () => boolean, slice: number): Generator<void, number> {
  if (!(slice < Math.abs(angle))) return kin.turnJoint(joint, angle, allowed);
  // The pieces on the whole call's own grid: as many equal pieces as the whole call's steps of
  // `slice` (angle / ceil(angle / slice)), so each ends where a step of the whole turn ends. Cut at a
  // fixed `slice`, the last piece was short and the 42070's first steps ended up to 1.2 degrees from
  // the whole turn; on the grid its fn6 matches it and fn1 is 0.16 degrees off (the solver owner,
  // 2026-12-09).
  const size = Math.abs(angle) / Math.ceil(Math.abs(angle) / slice);
  let turned = 0;
  for (;;) {
    const piece = Math.sign(angle) * Math.min(size, Math.abs(angle - turned));
    const went = kin.turnJoint(joint, piece, allowed);
    turned += went;
    if (Math.abs(angle - turned) < 1e-12) return turned;
    // A piece that fell short (it met something): the rest in one call, which goes on past it where
    // a whole turn would (giving way, see turnJointGivingWay), or not.
    if (Math.abs(went - piece) > 1e-12) return turned + kin.turnJoint(joint, angle - turned, allowed);
    yield;
  }
}

// Steps run straight through, with no pause: their result.
export function runSteps<T>(steps: Generator<void, T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
