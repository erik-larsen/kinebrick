// A part that swings idly into a hand's push is held back.
//
// A push is the least squares over every free motion (see freePushStep in interaction.ts), so it also
// turns hinges that have no part in it: the 42065's rear panel, tilted by hand, turned its receiver round on
// its own pin until that met the frame, 22 degrees up, where the function check tilts the panel
// 45. Where a step is refused because two parts met, it is tried again with the hinges of those two, and
// of what carries them, standing as they were, as far as a free motion that leaves the pushed part alone
// can stand them. A hinge that turns because the push drives it can't be stood so: it stops the push, as before.

import type { Vector3 } from 'three';
import { jointsUp, whichTells } from './givesWay.ts';
import type { Kinematics } from './kinematics.ts';

// The most pairs of parts held back for one step.
const MOST_PAIRS = 5;
// How fast a hinge must turn in the refused step to count as turning (radians a LDU, about), and how
// little of a hinge's row may be left once the rows before it are taken out, as a share of it, to count as new.
const TURNS = 1e-6;
const NEW_ROW = 1e-6;

// Two parts held back, and where the push was when their holding began: the angle of the hinge that
// tells how far the push has gone (`joint`: the pushed part's own, or where that one hardly turned, one further up,
// see whichTells; -1 where the part turns on none: then the grabbed point), and the way it went from there.
export interface HeldPair {
  parts: [number, number];
  joint: number;
  angle: number;
  point: Vector3;
  way: number | Vector3;
}

// `motion`, a push's step on `body`, with the bodies of `parts` held back: the same way of the pushed body,
// of the frame and of the body the model stands on, and the hinges of what met, and of what carries it up to one
// of those three, still as far as the motions `free` allow. Null if none of those hinges turns in it, or none can be stopped.
export function heldBack(kin: Kinematics, body: number, motion: number[], free: number[][], parts: number[]): number[] | null {
  const { joints, bodyOf } = kin.mech;
  const keep = new Set([0, kin.standingBody(0), body]);
  const met = new Set(parts.map((part) => bodyOf[part]).filter((b) => b >= 0 && !keep.has(b)));
  if (!met.size || !free.length) return null;
  const hinges = new Set<number>();
  joints.forEach((j, i) => {
    if (met.has(j.bodyA) || met.has(j.bodyB)) hinges.add(i);
  });
  for (const from of met) {
    const seen = new Set<number>();
    for (let b = from; !keep.has(b) && !seen.has(b); ) {
      seen.add(b);
      const link = kin.parentLink(b);
      if (!link) break;
      hinges.add(link.joint);
      b = link.parent;
    }
  }
  // What is to be taken out of the motion: a mix of `free` (each by its size) that leaves the kept bodies
  // as they go, and takes each hinge's turn away. Row by row, each less those before it; a hinge that no such mix turns falls out.
  const size = free.map((m) => m.reduce((most, x) => Math.max(most, Math.abs(x)), 0) || 1);
  const rows: { row: number[]; want: number }[] = [];
  for (const b of keep) for (let k = 0; k < 6; k++) rows.push({ row: free.map((m, i) => m[6 * b + k] / size[i]), want: 0 });
  for (const i of hinges) if (joints[i].kind === 'revolute') rows.push({ row: free.map((m, k) => kin.jointRate(m, i) / size[k]), want: kin.jointRate(motion, i) });
  const basis: { row: number[]; want: number }[] = [];
  let any = false;
  for (const { row, want } of rows) {
    const long = Math.hypot(...row);
    if (long < 1e-12) continue;
    const left = row.slice();
    let rest = want;
    for (let again = 0; again < 2; again++) {
      for (const b of basis) {
        const share = b.row.reduce((sum, x, i) => sum + x * left[i], 0);
        b.row.forEach((x, i) => (left[i] -= share * x));
        rest -= share * b.want;
      }
    }
    const now = Math.hypot(...left);
    if (now < NEW_ROW * long) continue;
    basis.push({ row: left.map((x) => x / now), want: rest / now });
    if (Math.abs(want) > TURNS) any = true;
  }
  if (!any) return null;
  const out = motion.slice();
  free.forEach((m, i) => {
    const amount = basis.reduce((sum, b) => sum + b.want * b.row[i], 0) / size[i];
    if (Math.abs(amount * size[i]) > 1e-13) m.forEach((x, k) => (out[k] -= amount * x));
  });
  return out;
}

// Whether the push stands beyond where the pair's holding began.
function beyond(kin: Kinematics, held: HeldPair, point: Vector3): boolean {
  if (typeof held.way === 'number') return held.way * (kin.jointAngles[held.joint] - held.angle) > 1e-9;
  return point.clone().sub(held.point).dot(held.way) > 1e-6;
}

// One step of a hand's push on `body`, at `grab`. `take` takes it with the given parts held back, and says
// whether it stood ('moved'), was refused ('blocked') or has no way to go; where `must`, a step in which
// nothing can be held back is refused. `held`, the drag's own list, is what is held so far: a pair goes on
// being held as the hand goes on, and on the way back it is let go where its holding began, so that everything
// comes home as it went. `met` gives the two parts that the last try met first, if any. With `search` false nothing new is held (a longer trial step, or a stop where this was tried already).
export function stepHoldingBack(kin: Kinematics, body: number, grab: () => Vector3, held: HeldPair[], take: (parts: number[], must: boolean) => 'moved' | 'none' | 'blocked', met: () => [number, number] | null, search = true): 'moved' | 'none' | 'blocked' {
  const point = grab();
  held.splice(0, held.length, ...held.filter((h) => beyond(kin, h, point)));
  const parts = held.flatMap((h) => h.parts);
  const isHinge = (joint: number) => kin.mech.joints[joint].kind === 'revolute';
  const up = jointsUp(kin, body);
  const hinges = up.length && isHinge(up[0]) ? up.filter(isHinge) : [];
  const before = kin.jointAngles.slice();
  const how = take(parts, false);
  if (how !== 'blocked' || !search) return how;
  const pairs: [number, number][] = [];
  while (pairs.length < MOST_PAIRS) {
    const pair = met();
    if (!pair || pair.every((part) => parts.includes(part))) return 'blocked';
    pairs.push(pair);
    parts.push(...pair);
    if (take(parts, true) !== 'moved') continue;
    // The joint further up is proven by a built case alone (tests/held-back.test.ts, the 42065's body with its
    // axle held): dragged in the viewer, that body's own hinge turns, and no model is known to need another.
    const joint = whichTells(hinges, (j) => Math.abs(kin.jointAngles[j] - before[j]));
    const angle = before[joint] ?? 0;
    const turned = joint >= 0 ? kin.jointAngles[joint] - angle : 0;
    const way = Math.abs(turned) > 1e-9 ? Math.sign(turned) : grab().sub(point);
    for (const parts of pairs) held.push({ parts, joint, angle, point, way });
    return 'moved';
  }
  return 'blocked';
}
