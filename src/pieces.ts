// Work done in pieces (ruled 2026-12-09): a function's first steps on the Mechanisms card turn a
// joint in pieces, a pause (a yield) after each, so that the page can draw and answer between them
// (see runInFrames in main.ts), where done whole a first step took up to 12.7 s as one task (the
// 42082's outriggers). The sweep runs the same steps straight through (runSteps), with no pause
// and in one piece.

import { type Matrix4, Vector3 } from 'three';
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
    // a whole turn would (giving way, see turnJointGivingWay), or not. A pause before it: each try against
    // what it met costs as much as many pieces (0.6 to 1 s on a slow machine, for a lever at its catch).
    if (Math.abs(went - piece) > 1e-12) {
      yield;
      return turned + kin.turnJoint(joint, angle - turned, allowed);
    }
    yield;
  }
}

// A first step's turn, as turnInPieces, but a control geared far down is turned in large steps where the
// way is long: the 42082's legs rise in 106 radians of one shaft, 3,030 steps of 2 degrees and 367 s
// of the processor's time, and 141 steps and 25 s so. The check, the sweep and the page all turn a first
// step here, and all in the same steps, so a row starts from the place that the check proved.
// The first step is small. Each after it is up to LARGE_MOST, and by how far the one before went it
// takes no part of the model further than LARGE_GOES. The last LARGE_REST goes in steps of 2 degrees,
// since a first step often ends at a contact, and so does the rest of the way from where a large step
// falls short or a linkage comes to its dead point.
// `places`: where each part of the model now stands.
const LARGE_FROM = 2; // radians: a shorter turn is as it was
const LARGE_MOST = Math.PI / 4;
const LARGE_REST = Math.PI / 30;
const LARGE_GOES = 2; // LDU, what 6 degrees move a part 20 LDU out
const SMALL = 0.035; // turnJoint's own step
export function* turnFar(kin: Kinematics, joint: number, angle: number, allowed: () => boolean, slice: number, places?: () => Matrix4[]): Generator<void, number> {
  if (!places || Math.abs(angle) <= LARGE_FROM) return yield* turnInPieces(kin, joint, angle, allowed, slice);
  const lead = Math.abs(angle) - LARGE_REST;
  let turned = 0;
  let at = pointsOf(places());
  let step = SMALL;
  while (turned < lead - 1e-9) {
    step = Math.min(step, lead - turned);
    const went = Math.abs(kin.turnJoint(joint, Math.sign(angle) * step, allowed, step));
    turned += went;
    if (step - went > 1e-9 || kin.atDeadPoint(joint)) break;
    // The next by how far the fastest part went in this one. (Asking the solver for the motion instead
    // made the 42082's legs cost four times as much.)
    const now = pointsOf(places());
    const fastest = Math.max(...now.map((p, i) => p.distanceTo(at[i]))) / went;
    at = now;
    step = Math.min(LARGE_MOST, LARGE_GOES / Math.max(fastest, 1e-9));
    if (step < 2 * SMALL) break;
    yield;
  }
  const rest = Math.sign(angle) * (Math.abs(angle) - turned);
  return Math.sign(angle) * turned + (yield* turnInPieces(kin, joint, rest, allowed, Math.min(slice, SMALL)));
}

const pointsOf = (places: Matrix4[]) => places.map((place) => new Vector3().setFromMatrixPosition(place));

// Steps run straight through, with no pause: their result.
export function runSteps<T>(steps: Generator<void, T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
