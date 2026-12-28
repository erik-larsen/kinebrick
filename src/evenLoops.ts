// What a step leaves open in the loops: spread evenly over their joints, and counted once for each loop (step 3
// of the stepping join, decision 772).

import { Vector3 } from 'three';
import { axisOf, DRIVE_WEIGHT, pointOnB, STUD } from './constraints/equations.ts';
import { threadOpening } from './constraints/screws.ts';
import type { Kinematics } from './kinematics.ts';
import { BodyRow, fromBasis, inBasis, leastSquares } from './linalg.ts';

// How much a rule without play counts against a joint's play: one whose gap a later round can put back (a rack on its
// gear), and one that is about speeds alone (a gear mesh, a hold), whose slip nothing would ever put back. Held to
// the second, a rack overshot in nearly every round.
const HELD = 100;
const FIRM = 3e4;
// The most rounds, the least a round must take off the openings (a share of their squares) not to be among the last,
// and the most times one round is tried again, held back further.
const ROUNDS = 30;
const ENOUGH = 1e-3;
const TRIES = 8;
// How far each round is held back in every direction: at first, at least, and beyond which a round that takes little
// off says nothing yet.
const DAMPING = 1e-2;
const LEAST_DAMPING = 1e-3;
const HELD_BACK = 0.1;
// The most it may turn any joint (rad), and take back of the turn dragged (a share of the step). Without a bound the
// 42122 Jeep Wrangler's steering kept 0.03 of its 0.30 rad, as its whole front axle swung back.
const MOST_TURN = 0.05;
const MOST_BACK = 0.1;
// How much it costs that a joint the step left as it was moves (LDU, a turn at a stud's arm), against a joint of a loop
// that stands as far open. So small that it hardly opens a loop, it settles which of the poses that open them least it is.
const STAYS = Number(process.env.KINEBRICK_STAYS ?? 0.01);

// What a step on play leaves open is spread over all the joints: from here to the pose near by where the sum of the
// squares of their openings is least, joint `keep` staying as it is. Closed as usual it stays with the joint that
// happens to close the loop, so how far a linkage goes on play hung on which joint that was and on where the steps
// fell: the 42000 Grand Prix Racer's flap ended at 6.00, 6.25 or 6.67 radians in steps of three lengths, and ends at 6.67.
// Of several such poses it is the one that moves least what the step left still: the joints between those bodies. The
// 8838 Shock Cycle's bars, steered on the ground on play, else took their shaft along with them and stayed where they were.
// `step` is how far the step turned `keep`. Gives how far apart the joints are left (as closing the loops does), or null
// where it would go too far, and everything is where it was.
export function evenLoops(kin: Kinematics, keep: number, step: number, still: number[]): number | null {
  const stays = stillJoints(kin, still).map((joint) => ({ joint, at: along(kin, joint) }));
  const read = () => {
    const [gaps, counts, play, kept]: [number[], number[], number[], boolean[]] = [[], [], [], []];
    kin.rowsKept = kept;
    const rows = kin.buildEquations(gaps, null, true, counts, play);
    kin.rowsKept = null;
    const weights = play.map((p, i) => p || (kept[i] ? HELD : counts[i] >= DRIVE_WEIGHT ? FIRM : counts[i]));
    const loops = gaps.length;
    for (const { joint, at } of stays) {
      const turns = kin.mech.joints[joint].kind === 'revolute';
      rows.push(turns ? turning(kin, joint) : kin.slideRow(kin.mech.joints[joint]));
      gaps.push(at - along(kin, joint));
      weights.push(STAYS * (turns ? STUD : 1));
    }
    return { rows, weights, gaps, loops, cost: gaps.reduce((sum, gap, i) => sum + (gap * weights[i]) ** 2, 0) };
  };
  let now = read();
  const [angles, state] = [kin.jointAngles.slice(), kin.snapshot()];
  let damping = DAMPING;
  let last = 0; // the rounds that took next to nothing off
  for (let round = 0; round < ROUNDS && last < 2; round++) {
    const basis = kin.treeBasis();
    const weights = [...now.weights, FIRM * STUD];
    const far = moves(kin, basis);
    const a = inBasis([...now.rows, turning(kin, keep)], basis).map((row, i) => row.map((x, c) => (x * weights[i]) / far[c]));
    const b = [...now.gaps, 0].map((gap, i) => gap * weights[i]);
    const order = kin.basisOrders.get(basis) ?? Array.from({ length: basis[0].length }, (_, i) => i);
    const from = kin.snapshot();
    let went = false;
    for (let n = 0; n < TRIES && !went; n++) {
      kin.move(fromBasis(leastSquares(a, b, damping, order).map((x, c) => x / far[c]), basis), 1);
      const then = read();
      went = then.cost < now.cost;
      if (went) {
        last = now.cost - then.cost < ENOUGH * now.cost ? last + (n === 0 && damping < HELD_BACK ? 2 : 1) : 0;
        now = then;
        damping = Math.max(LEAST_DAMPING, damping / 3);
      } else {
        kin.restore(from);
        damping *= 4;
      }
    }
    if (!went) break;
  }
  if (angles.some((x, j) => Math.abs(kin.jointAngles[j] - x) > MOST_TURN) || Math.abs(kin.jointAngles[keep] - angles[keep]) > MOST_BACK * Math.abs(step)) {
    kin.restore(state);
    return null;
  }
  return now.gaps.slice(0, now.loops).reduce((most, gap) => Math.max(most, Math.abs(gap)), 0);
}

// The joints that turn or slide between two bodies that are both among those `still`, or are the frame.
function stillJoints(kin: Kinematics, still: number[]): number[] {
  const bodies = new Set([0, ...still]);
  return kin.mech.joints.flatMap((j, i) => (j.kind !== 'ball' && kin.inTree(i) && bodies.has(j.bodyA) && bodies.has(j.bodyB) ? [i] : []));
}

// How far a joint has turned (rad) or slid (LDU).
function along(kin: Kinematics, joint: number): number {
  return kin.mech.joints[joint].kind === 'revolute' ? kin.jointAngles[joint] : kin.slideOffset(joint);
}

// How far each of the basis's motions moves the bodies (LDU, a body's turn at a stud's arm). A round is held back by that,
// so it goes to the pose that moves the model least: held back by the motions' own size, a radian of a joint counted as
// a LDU of a slide, and the 8838 Shock Cycle's bars, steered on play, turned back to where they stood rather than have
// two rods come along by 0.1 LDU.
function moves(kin: Kinematics, basis: number[][]): number[] {
  const { joints } = kin.mech;
  const on = new Map<number, Vector3>();
  for (const j of joints) {
    if (!on.has(j.bodyA)) on.set(j.bodyA, j.from.clone().applyMatrix4(kin.poses[j.bodyA]));
    if (!on.has(j.bodyB)) on.set(j.bodyB, pointOnB(j).clone().applyMatrix4(kin.poses[j.bodyB]));
  }
  const squares = new Array<number>(basis[0].length).fill(0);
  kin.poses.forEach((pose, body) => {
    const p = on.get(body) ?? new Vector3().setFromMatrixPosition(pose);
    const [wx, wy, wz, vx, vy, vz] = [0, 1, 2, 3, 4, 5].map((k) => basis[6 * body + k]);
    for (let c = 0; c < squares.length; c++) {
      const [x, y, z] = [wx[c], wy[c], wz[c]];
      if (x === 0 && y === 0 && z === 0 && vx[c] === 0 && vy[c] === 0 && vz[c] === 0) continue;
      squares[c] += (vx[c] + y * p.z - z * p.y) ** 2 + (vy[c] + z * p.x - x * p.z) ** 2 + (vz[c] + x * p.y - y * p.x) ** 2 + STUD ** 2 * (x * x + y * y + z * z);
    }
  });
  return squares.map((x) => Math.sqrt(x) || 1);
}

// How fast a joint turns.
function turning(kin: Kinematics, joint: number): BodyRow {
  const { bodyA, bodyB, from, to } = kin.mech.joints[joint];
  const along = axisOf(from, to).transformDirection(kin.poses[bodyA]);
  const row = new BodyRow(6 * kin.poses.length);
  for (let k = 0; k < 3; k++) {
    row.add(6 * bodyB + k, along.getComponent(k));
    row.sub(6 * bodyA + k, along.getComponent(k));
  }
  return row;
}

// A loop that two joints or more close, each with the way it is gone through, and the play of all the joints round it (LDU).
export interface LoopRound {
  joints: { joint: number; way: 1 | -1 }[];
  play: number;
}

// The loops of the mechanism that two or more of the joints `closing` close, by the shortest way round from each of
// them. One that a single joint closes has only that joint's own opening, which its budget bounds already.
export function loopsRound(kin: Kinematics, closing: ReadonlySet<number>, clearance: (joint: number) => number): LoopRound[] {
  const { joints } = kin.mech;
  const on: number[][] = Array.from({ length: kin.poses.length }, () => []);
  joints.forEach(({ bodyA, bodyB }, j) => {
    on[bodyA].push(j);
    on[bodyB].push(j);
  });
  const loops: LoopRound[] = [];
  for (const j of closing) {
    const { bodyA, bodyB } = joints[j];
    const by = new Map<number, number>([[bodyB, -1]]);
    const queue = [bodyB];
    for (const body of queue) {
      if (body === bodyA) break;
      for (const k of on[body]) {
        const next = joints[k].bodyA === body ? joints[k].bodyB : joints[k].bodyA;
        if (k === j || by.has(next)) continue;
        by.set(next, k);
        queue.push(next);
      }
    }
    if (!by.has(bodyA)) continue;
    const round: LoopRound['joints'] = [{ joint: j, way: 1 }];
    for (let body = bodyA; by.get(body)! >= 0; ) {
      const k = by.get(body)!;
      round.push({ joint: k, way: joints[k].bodyB === body ? 1 : -1 });
      body = joints[k].bodyA === body ? joints[k].bodyB : joints[k].bodyA;
    }
    const open = round.filter(({ joint }) => closing.has(joint));
    if (open.length > 1) loops.push({ joints: open, play: round.reduce((sum, { joint }) => sum + clearance(joint), 0) });
  }
  return loops;
}

// Whether every loop has opened by no more than its own play: the openings of the joints that close it, added as
// arrows round it. Each joint measured alone, a loop that several close had its play as often as it had them.
export function withinLoops(kin: Kinematics, loops: LoopRound[]): boolean {
  const { joints } = kin.mech;
  return loops.every(({ joints: round, play }) => {
    const [apart, aslant] = [new Vector3(), new Vector3()];
    for (const { joint, way } of round) {
      const j = joints[joint];
      const along = axisOf(j.from, j.to).transformDirection(kin.poses[j.bodyA]);
      const off = pointOnB(j).clone().applyMatrix4(kin.poses[j.bodyB]).sub(j.from.clone().applyMatrix4(kin.poses[j.bodyA]));
      if (j.kind === 'slide') off.sub(along.clone().multiplyScalar(off.dot(along) - threadOpening(kin, joint)));
      apart.addScaledVector(off, way);
      if (j.kind !== 'ball') aslant.addScaledVector(axisOf(j.from, j.to).transformDirection(kin.poses[j.bodyB]).cross(along), way * STUD);
    }
    return apart.length() + aslant.length() <= play;
  });
}
