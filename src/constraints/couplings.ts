// Universal joints, and the like that tie two shafts' turning (see Kinematics.findCouplings).

import type { Kinematics, Shaft } from '../kinematics.ts';
import { AXLE_LINE } from '../inference/lineUp.ts';
import type { Joint } from '../mechanism.ts';
import { Vector3 } from 'three';
import { BodyRow, addPointVelocity, DRIVE_WEIGHT, type Equations } from './equations.ts';

export function couplings(solver: Kinematics, eq: Equations) {
  const { n, add } = eq;
  // A universal joint: its two shafts turn at the same rate, each relative to what it turns
  // in, about its own axis pointing away from the joint's middle (so a straight joint turns
  // both the same way). And its two ends stay together, where each shaft's axis passes the
  // joint's middle (points on the axes, so turning the shafts doesn't move them), unless
  // only their turning is tied (a grooved ball in a wheel hub, see Coupling). Shafts that
  // both turn in one body (a steering column's, in the frame) are kept together by it
  // already: as rows, their ends would come out, from parts placed only so precisely in an
  // LDraw file, as a hair's breadth short of that, and stop some other motion altogether (a
  // car turning a corner).
  // The same where what the two turn in is joined at the joint's middle (see heldByMounts).
  solver.couplings.forEach(({ hangs }, i) => {
    if (hangs) hanging(solver, eq, i, hangs);
  });
  for (const { shafts, turningOnly, plunges, heldByMounts, swing } of solver.couplings) {
    if (turningOnly || heldByMounts) continue;
    if (shafts.every((sh) => sh.joint >= 0 && sh.mount === shafts[0].mount)) continue;
    if (plunges) {
      plunging(solver, eq, shafts, plunges.body);
      continue;
    }
    const [a, b] = shafts.map((sh) => ({ body: sh.body, at: sh.near.clone().applyMatrix4(solver.poses[sh.body]) }));
    // How far the two ends have come apart, closed as a loop's joint is (see closeLoops): a
    // shaft that hangs on nothing but the joints at its ends (between two universal joints)
    // would otherwise drift, each step true only to first order.
    // Only where a shaft floats (it turns in nothing, held by its joints' couplings alone, as the
    // 8448's between two universal joints is), and only the drift since the model was built: the
    // ends may have been built a hair apart (the 956's front double joint), and closing that, or
    // a shaft's that turns in a joint of its own, would fight the drive (the 854's steering).
    const floats = shafts.some((sh) => sh.joint < 0);
    const built = shafts[1].near.clone().sub(shafts[0].near);
    const gap = eq.gaps && floats ? b.at.clone().sub(a.at).sub(built) : new Vector3();
    // The ends stay together as the shafts' mounts carry them: each end's velocity at its own end
    // (on its shaft's axis, so a shaft spinning doesn't move it), less the turning of what the
    // shafts turn in (their mounts', averaged) times how far apart the ends are. So a motion of the
    // whole model as one meets the rows, as it must, where the ends were built a hair apart: written
    // without that, turning the whole model broke them by that hair times the turn, and on the
    // 42131 D11 Bulldozer's drive (0.04 LDU) no motion turned it as one; turning about one stopped
    // track it had to pitch instead, which its tracks' lift ruled out (29.8% scrub). Written at one
    // point between the ends instead, a shaft's spin moved it where the ends are apart across the
    // axis, and the 854 Go-Kart's steering locked. The gap itself is closed as before.
    const mounts = shafts.map((sh) => sh.mount);
    // Where the two ends are compared: midway between them, or on the pin a mount swings on, where that
    // passes by them (see swingPoint).
    const point = swing ? swing.at.clone().applyMatrix4(solver.poses[swing.body]) : a.at.clone().add(b.at).multiplyScalar(0.5);
    const off = [a, b].map((end) => end.at.clone().sub(point));
    for (let k = 0; k < 3; k++) {
      const row = new BodyRow(n);
      addPointVelocity(row, a.body, a.at, k, 1);
      addPointVelocity(row, b.body, b.at, k, -1);
      // Less (ω × off), component k, for ω each end's mount's turning: ω_y g_z − ω_z g_y, and so on.
      const [i, j] = [(k + 1) % 3, (k + 2) % 3];
      mounts.forEach((m, side) => {
        const way = side === 0 ? 1 : -1;
        row.sub(6 * m + i, way * off[side].getComponent(j));
        row.add(6 * m + j, way * off[side].getComponent(i));
      });
      add(row, gap.getComponent(k));
    }
  }
  // A reduction (a planetary wheel hub's, see Coupling.ratio) turns its second shaft `ratio`
  // times slower: that shaft's turning counts `ratio` times. The solver's couplings are the
  // mechanism's, one each, in order.
  solver.couplings.forEach(({ shafts }, i) => {
    const ratio = solver.mech.couplings[i]?.ratio ?? 1;
    const row = new BodyRow(n);
    shafts.forEach((shaft, side) => {
      const d = solver.shaftAxis(shaft);
      const weight = side === 1 ? ratio : 1;
      for (let k = 0; k < 3; k++) {
        row.add(6 * shaft.body + k, weight * shaft.away * d.getComponent(k));
        row.sub(6 * shaft.mount + k, weight * shaft.away * d.getComponent(k));
      }
    });
    add(row, null, DRIVE_WEIGHT);
  });
}

// Whether a universal joint's two ends are kept together by what its shafts turn in: a body the one
// turns in and a body the other turns in are joined by a hinge or a ball that passes the joint's middle
// (within AXLE_LINE), as an axle that swings on the line through its drive's joint is. That holds the
// middle already, and as rows as well the ends come out short of it by the hair the parts are placed
// apart, and stop the swing: the 8275 Bulldozer's ripper, 0.023 LDU off its hinge, stood still, and so
// did the axles of the 42038 Arctic Truck and the 8110 Unimog, each on a ball 0.001 to 0.061 LDU off.
// Every body a shaft turns in counts, not only the one nearest the frame (Shaft.mount): with that one
// alone, half of the 42038's and the 8110's axles stayed fast. In the model as built (see findCouplings).
export function heldByMounts(joints: Joint[], shafts: Shaft[]): boolean {
  const onAxis = (j: Joint, at: Vector3) => {
    const d = new Vector3().subVectors(j.to, j.from).normalize();
    const off = new Vector3().subVectors(at, j.from);
    return off.addScaledVector(d, -off.dot(d)).length() < AXLE_LINE;
  };
  const mounts = shafts.map((sh) => joints.flatMap((j) => (j.kind === 'revolute' && (j.bodyA === sh.body || j.bodyB === sh.body) && onAxis(j, sh.near) ? [j.bodyA === sh.body ? j.bodyB : j.bodyA] : [])));
  return joints.some((j) => {
    if (j.kind !== 'revolute' && j.kind !== 'ball') return false;
    if (shafts.some((sh) => sh.body === j.bodyA || sh.body === j.bodyB)) return false;
    if (![[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]].some(([a, b]) => mounts[0].includes(a) && mounts[1].includes(b))) return false;
    return shafts.every((sh) => (j.kind === 'ball' ? sh.near.distanceTo(j.from) < AXLE_LINE : onAxis(j, sh.near)));
  });
}

// The point a universal joint's ends are compared at, where a body one of its shafts turns in swings on a pin
// or a ball that passes the joint's middle (within AXLE_LINE): the point of that pin nearest the middle, as built,
// and the body that carries it. Null where none does, or where that body is the frame.
export function swingPoint(joints: Joint[], shafts: Shaft[]): { body: number; at: Vector3 } | null {
  const middle = shafts[0].near.clone().add(shafts[1].near).multiplyScalar(0.5);
  let best: { body: number; at: Vector3 } | null = null;
  let nearest = AXLE_LINE;
  for (const j of joints) {
    if (j.kind !== 'revolute' && j.kind !== 'ball') continue;
    if (shafts.some((sh) => sh.body === j.bodyA || sh.body === j.bodyB)) continue;
    const mount = shafts.map((sh) => sh.mount).find((m) => m !== 0 && (m === j.bodyA || m === j.bodyB));
    if (mount === undefined) continue;
    const at = j.from.clone();
    if (j.kind === 'revolute') {
      const d = new Vector3().subVectors(j.to, j.from).normalize();
      at.addScaledVector(d, new Vector3().subVectors(middle, j.from).dot(d));
    }
    const off = at.distanceTo(middle);
    if (off < nearest) [best, nearest] = [{ body: mount, at }, off];
  }
  return best;
}

// The plunging end of a shaft (see plungingShafts in inference/plunge.ts): the joint's middle, on the
// other shaft, stays on this shaft's line (two rows, across it), and is free along it. How far it has
// slid is carried by the shaft itself: the rows compare the joint's middle with the point of the
// shaft beside it, which is on the shaft's axis, so the shaft's spin doesn't enter them. Only the hair
// the two were built apart across the line is carried by the mounts, as above: carried so, the slide
// would come out wrong by its length times the shaft's own swing. The model moved as one meets the
// rows however far the shaft has slid.
function plunging(solver: Kinematics, eq: Equations, shafts: Shaft[], body: number) {
  const { n, add } = eq;
  const { shaft, other, line, beside, middle, built } = solver.plungeAt(shafts, body);
  const hair = beside.clone().sub(middle);
  const floats = shafts.some((sh) => sh.joint < 0);
  const gap = eq.gaps && floats ? hair.clone().negate().sub(built) : new Vector3();
  const mounts = [shaft.mount, other.mount];
  for (const u of acrossOf(line)) {
    const row = new BodyRow(n);
    for (let k = 0; k < 3; k++) {
      const w = u.getComponent(k);
      if (w === 0) continue;
      addPointVelocity(row, shaft.body, beside, k, w);
      addPointVelocity(row, other.body, middle, k, -w);
      // Less (ω × hair), component k, for ω the mounts' average turning.
      const [i, j] = [(k + 1) % 3, (k + 2) % 3];
      for (const m of mounts) {
        row.sub(6 * m + i, (w * hair.getComponent(j)) / mounts.length);
        row.add(6 * m + j, (w * hair.getComponent(i)) / mounts.length);
      }
    }
    add(row, gap.dot(u));
  }
}

// A grooved ball on a shaft that hangs on nothing else (see Kinematics.hangingBalls): held at its
// place in its socket (three rows), or on its socket's axis (two rows, across it). As a loop's
// joint is, its gap closed (see closeLoops): the ball's middle, on the shaft, against where it
// should be in the socket.
function hanging(solver: Kinematics, eq: Equations, i: number, hangs: 'point' | 'axis') {
  const { n, add } = eq;
  const c = solver.mech.couplings[i];
  const ball = c.center.clone().applyMatrix4(solver.poses[c.bodyA]);
  const socket = c.center.clone().applyMatrix4(solver.poses[c.bodyB]);
  const gap = eq.gaps ? socket.clone().sub(ball) : new Vector3();
  const axis = c.axisB.clone().transformDirection(solver.poses[c.bodyB]);
  const across = hangs === 'point' ? [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] : acrossOf(axis);
  for (const d of across) {
    const row = new BodyRow(n);
    for (let k = 0; k < 3; k++) {
      const w = d.getComponent(k);
      if (w === 0) continue;
      addPointVelocity(row, c.bodyA, ball, k, w);
      addPointVelocity(row, c.bodyB, ball, k, -w);
    }
    add(row, gap.dot(d));
  }
}

// Two directions square to `axis` and to each other.
function acrossOf(axis: Vector3): Vector3[] {
  const d = axis.clone().normalize();
  const other = Math.abs(d.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const first = new Vector3().crossVectors(d, other).normalize();
  return [first, new Vector3().crossVectors(d, first).normalize()];
}
