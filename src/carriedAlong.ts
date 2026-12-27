// What hangs loosely on a model that is pushed along the ground goes along with it.
//
// A push takes, of every free motion, the least mix that moves the grabbed point as asked (see freePushStep
// in interaction.ts), and least against the ground: a part that hangs loosely, with a motion of its own, then
// stays behind as the model rolls, until it meets something and stops the push. The 8815's engine cylinder,
// on two hinges in a row, met its connecting rod 32 LDU on; the 42099's rear tie rod, on two ball joints
// between beams, met the frame after 11, and the 42054, 42078 and 8859 stopped so too (the locomotion test of
// 2026-12-26). So in a push that rolls the model, what no roll asks for is measured against the body pushed.

import type { Kinematics } from './kinematics.ts';
import { mixes, nullSpace } from './linalg.ts';
import { Vector3 } from 'three';

// How far a body's turn counts as a move, in LDU for each radian.
const TURN_LENGTH = 30;
// A motion of which less than this share is left, once those before it are taken out, was a mix of them: what
// is left is rounding.
const NEW_SHARE = 1e-6;

// `motion`, a step of a push on `body` that rolls the model, with everything the roll doesn't drive carried along:
// less the mix of the motions `free` that leaves the body pushed, the frame and the body the model stands on
// as they go, chosen by least squares so that every other body moves as little as it can against the body pushed.
// The joints that the push-still rule keeps still need no word here: it has none for the body a model stands on
// (see jointsToStanding in push.ts). A trailer still swings in behind in a curve, as its wheels on the ground
// drive it: the 8049, 8063, 42060, 42062 and 42106, steered, went the same with the rule and without.
export function carriedAlong(kin: Kinematics, body: number, motion: number[], free: number[][]): number[] {
  // The free motions that leave those three bodies alone, each motion counted by its size.
  const size = free.map((m) => m.reduce((most, x) => Math.max(most, Math.abs(x)), 0) || 1);
  const scaled = free.map((m, i) => m.map((x) => x / size[i]));
  const rows: number[][] = [];
  for (const b of new Set([0, kin.standingBody(0), body])) for (let k = 0; k < 6; k++) rows.push(scaled.map((m) => m[6 * b + k]));
  const loose = mixes(scaled, nullSpace(rows, scaled.length));
  if (!loose.length) return motion;
  const places = placesOf(kin);
  const seen = loose.map((m) => against(kin, body, m, places));
  let out = motion;
  let left = against(kin, body, motion, places);
  // The loose motions made square to each other, one after the other, and what each takes away.
  const done: { motion: number[]; seen: number[] }[] = [];
  loose.forEach((m, i) => {
    let [way, moves] = [m, seen[i]];
    for (let again = 0; again < 2; again++) {
      for (const d of done) {
        const share = dot(d.seen, moves);
        way = less(way, d.motion, share);
        moves = less(moves, d.seen, share);
      }
    }
    const length = Math.sqrt(dot(moves, moves));
    if (length <= NEW_SHARE * Math.sqrt(dot(seen[i], seen[i]))) return;
    const unit = { motion: way.map((x) => x / length), seen: moves.map((x) => x / length) };
    done.push(unit);
    const share = dot(unit.seen, left);
    out = less(out, unit.motion, share);
    left = less(left, unit.seen, share);
  });
  return out;
}

const dot = (u: number[], v: number[]) => u.reduce((sum, x, i) => sum + x * v[i], 0);
const less = (u: number[], v: number[], amount: number) => u.map((x, i) => x - amount * v[i]);

// Each body, and the middle of what holds it where it now stands: its joints, and its couplings, as the cross of
// a universal joint has no joint of its own (left out here, the 42078's and the 8845's stayed behind). A body
// with neither is taken at the model's origin: carried along, it goes as the model does wherever it is taken.
function placesOf(kin: Kinematics): { body: number; at: Vector3 }[] {
  const { bodies, joints, couplings } = kin.mech;
  const sums = bodies.map(() => ({ at: new Vector3(), count: 0 }));
  const count = (body: number, point: Vector3) => {
    sums[body].at.add(point);
    sums[body].count++;
  };
  for (const j of joints) for (const b of [j.bodyA, j.bodyB]) for (const end of [j.from, j.to]) count(b, end);
  for (const c of couplings) for (const b of [c.bodyA, c.bodyB]) count(b, c.center);
  return sums.map(({ at, count }, body) => ({ body, at: at.divideScalar(Math.max(1, count)).applyMatrix4(kin.poses[body]) }));
}

// How each of the bodies `places` moves in `motion` against `body`: how its middle goes, and how it turns.
function against(kin: Kinematics, body: number, motion: number[], places: { body: number; at: Vector3 }[]): number[] {
  return places.flatMap(({ body: b, at }) => {
    const v = kin.pointVelocity(motion, b, at).clone().sub(kin.pointVelocity(motion, body, at));
    return [v.x, v.y, v.z, ...[0, 1, 2].map((k) => TURN_LENGTH * (motion[6 * b + k] - motion[6 * body + k]))];
  });
}
